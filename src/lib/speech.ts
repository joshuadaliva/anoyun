import { holdSounds } from './sounds'

/** Live dictation with the Web Speech API (needs internet on most browsers). */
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

const Ctor = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR })
const SpeechRecognitionCtor = Ctor.SpeechRecognition ?? Ctor.webkitSpeechRecognition

export const dictationSupported = !!SpeechRecognitionCtor

export function startDictation(opts: {
  lang: string
  onText: (finalText: string) => void
  onInterim?: (text: string) => void
  onEnd: (error?: string) => void
}) {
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
