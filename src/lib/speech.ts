import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { holdSounds } from './sounds'

/**
 * Live dictation. On the phone: Android's own speech service, through our plugin (DictationPlugin.java), because the
 * browser part of an app can't do it. In a browser on the computer: the Web Speech API.
 */
interface Options {
  lang: string
  onText: (finalText: string) => void
  onInterim?: (text: string) => void
  onEnd: (error?: string) => void
}

const Dictation = registerPlugin<{
  /** Asks for the microphone if needed. `session` comes back with every event. */
  start(o: { lang: string; session: number }): Promise<void>
  /** Stops listening. The last words still come, then "end". */
  stop(): Promise<void>
  addListener(event: 'words', then: (e: { session: number; text: string; done: boolean }) => void): Promise<PluginListenerHandle>
  addListener(event: 'end', then: (e: { session: number; error?: number }) => void): Promise<PluginListenerHandle>
}>('Dictation')

const onPhone = Capacitor.isNativePlatform()

/** Android's error numbers (SpeechRecognizer.ERROR_…) */
export function whyItEnded(error: number | undefined, lang: string): string | undefined {
  if (error === undefined) return undefined
  if (error === 1 || error === 2) return 'Dictation needs internet. Use voice recording instead.'
  if (error === 9) return 'The microphone is off for AnoYun. Turn it on in your phone’s settings.'
  // 12 = the phone's speech service doesn't know the language, 13 = it knows it, but hasn't downloaded it
  if (error === 12 || error === 13) return `Your phone can’t dictate in ${/^en/i.test(lang) ? 'English' : 'Filipino'} yet. Record your voice instead, or pick another language in Settings.`
  if (error === 8) return 'Another app is using dictation. Try again in a moment.'
  return 'Dictation stopped working. Try again, or record your voice instead.'
}

let now: { session: number; lang: string; o: Options } | null = null
let sessions = 0
let ready: Promise<unknown> | null = null
const listen = () => (ready ??= Promise.all([
  Dictation.addListener('words', ({ session, text, done }) => {
    if (now?.session !== session) return
    if (!done) now.o.onInterim?.(text)
    else { if (text.trim()) now.o.onText(text.trim()); now.o.onInterim?.('') }
  }),
  Dictation.addListener('end', ({ session, error }) => {
    if (now?.session === session) finish(whyItEnded(error, now.lang))
  }),
]))
function finish(error?: string) {
  const was = now
  now = null
  was?.o.onEnd(error)
}

function startOnPhone(o: Options) {
  finish()
  const release = holdSounds()
  const session = ++sessions
  let stopped = false
  now = { session, lang: o.lang, o: { ...o, onEnd: (e) => { release(); o.onEnd(e) } } }
  const mine = () => now?.session === session
  listen().then(() => Dictation.start({ lang: o.lang, session })).then(
    // Stopped while Android was still asking for the microphone
    () => { if (stopped || !mine()) void Dictation.stop() },
    (e: { code?: string }) => { if (mine()) finish(e?.code === 'DENIED' ? whyItEnded(9, o.lang) : e?.code === 'MISSING' ? 'This phone has no speech service. Record your voice instead.' : whyItEnded(5, o.lang)) },
  )
  return () => { stopped = true; if (mine()) void Dictation.stop() }
}

interface SR extends EventTarget {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}

const Ctor = globalThis as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }
const SpeechRecognitionCtor = Ctor.SpeechRecognition ?? Ctor.webkitSpeechRecognition

// On the phone the browser part says it can, but it doesn't work there
export const dictationSupported = onPhone ? Capacitor.isPluginAvailable('Dictation') : !!SpeechRecognitionCtor

export function startDictation(opts: Options) {
  if (onPhone) return startOnPhone(opts)
  if (!SpeechRecognitionCtor) {
    opts.onEnd('Dictation is not supported in this browser.')
    return () => {}
  }
  const rec = new SpeechRecognitionCtor()
  rec.lang = opts.lang
  rec.continuous = true
  rec.interimResults = true
  let error: string | undefined
  rec.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]
      if (r.isFinal) opts.onText(r[0].transcript.trim())
      else interim += r[0].transcript
    }
    opts.onInterim?.(interim)
  }
  rec.onerror = (e) => {
    error = e.error === 'network' ? 'Dictation needs internet. Use voice recording instead.'
      : e.error === 'not-allowed' ? 'Microphone permission was denied.'
      : e.error === 'no-speech' ? undefined : `Dictation error: ${e.error}`
  }
  rec.onend = () => { release(); opts.onEnd(error) }
  rec.start()
  // No button clicks while it listens
  const release = holdSounds()
  return () => rec.stop()
}
