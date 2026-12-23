import { TextToSpeech } from '@capacitor-community/text-to-speech'
import { Capacitor } from '@capacitor/core'
import { db, setSetting } from '../db'
import { toast } from '../store'
import { inParts } from './speakParts'

/** Read answers aloud with the phone's built-in text-to-speech: through a plugin in the app, or the browser's own on a computer. */
const plugin = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('TextToSpeech')
export const speechSupported = plugin || 'speechSynthesis' in globalThis

export type SpeakLang = 'auto' | 'fil' | 'en'
let lang: SpeakLang = 'auto'

/** Load the saved choice once at startup (speak() must stay synchronous for mobile browsers). */
export async function loadSpeakPrefs() {
  lang = ((await db.settings.get('speakLang'))?.value as SpeakLang | undefined) ?? 'auto'
  void loadVoices()
}
export async function setSpeakLang(l: SpeakLang) {
  lang = l
  await setSetting('speakLang', l)
}

type Voice = Pick<SpeechSynthesisVoice, 'lang' | 'name'>
const isFilVoice = (v: Voice) => /^(fil|tl)\b/i.test(v.lang) || /filipino|tagalog/i.test(v.name)
const looksTagalog = (t: string) => /\b(ang|ng|mga|sa|ko|mo|niya|nasa|kahapon|bukas|po|hindi|wala|yung|siya|ako|ikaw|kanina|noong)\b/i.test(t)

let phoneVoices: Voice[] = []
/** The phone's speech service needs a moment after the app opens, so an empty list is asked for again. Also after you installed a voice. */
export async function loadVoices(tries = 5): Promise<void> {
  if (!plugin) return
  const list = await TextToSpeech.getSupportedVoices().then((r) => r.voices, () => [])
  if (list.length) phoneVoices = list
  else if (tries > 1) { await new Promise((r) => setTimeout(r, 800)); return loadVoices(tries - 1) }
}

/** Voices load late on some phones; ask again when they arrive. */
export function voices(): Voice[] {
  return plugin ? phoneVoices : speechSupported ? speechSynthesis.getVoices() : []
}
export const hasFilipinoVoice = () => voices().some(isFilVoice)

function pickVoice(text: string) {
  const all = voices()
  const fil = all.find(isFilVoice)
  const en = all.find((v) => /^en-PH/i.test(v.lang)) || all.find((v) => /^en-US/i.test(v.lang)) || all.find((v) => /^en/i.test(v.lang))
  const wantFil = lang === 'fil' || (lang === 'auto' && looksTagalog(text))
  return { voice: wantFil ? fil ?? en : en, langCode: wantFil ? 'fil-PH' : 'en-PH' }
}

/* Which text is being read right now, so buttons can show "Reading…" and a Stop control */
let speaking: string | null = null
let current: object | null = null
let watchdog = 0
const listeners = new Set<() => void>()
function setSpeaking(t: string | null) {
  speaking = t
  listeners.forEach((l) => l())
}
export function subscribeSpeaking(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
export const speakingText = () => speaking

async function speakOnPhone(text: string, clean: string) {
  const mine = {}
  current = mine
  setSpeaking(text)
  const { voice, langCode } = pickVoice(clean)
  try {
    for (const part of inParts(clean)) {
      await TextToSpeech.speak({ text: part, lang: voice?.lang ?? langCode })
      if (current !== mine) return // stopped, or another answer started
    }
  } catch (e) {
    console.warn('Could not read aloud', e)
    if (current === mine) toast('Your phone couldn’t read this aloud. Check its text-to-speech settings.')
  }
  if (current === mine) { current = null; setSpeaking(null) }
}

export function speak(text: string) {
  if (!speechSupported) return
  const clean = text.replace(/\[[\d\s,–—-]+\]/g, '').replace(/[*_#`]/g, '')
  if (plugin) return void speakOnPhone(text, clean)
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(clean)
  // Only the latest utterance may clear the flag (cancel() fires onend on the old one)
  const done = () => { if (current === u) { current = null; setSpeaking(null) } }
  u.onend = done
  u.onerror = done
  current = u
  setSpeaking(text)
  // Some phones never fire onend: also stop showing "Reading" once the engine goes quiet
  clearInterval(watchdog)
  let quiet = 0
  watchdog = window.setInterval(() => {
    if (current !== u) return clearInterval(watchdog)
    quiet = speechSynthesis.speaking || speechSynthesis.pending ? 0 : quiet + 1
    if (quiet >= 3) { clearInterval(watchdog); done() }
  }, 500)
  const { voice, langCode } = pickVoice(clean)
  // Without a matching installed voice, the lang hint still lets some phones pick the right engine
  u.lang = voice?.lang ?? langCode
  if (voice) u.voice = voice as SpeechSynthesisVoice
  speechSynthesis.speak(u)
}

export function stopSpeaking() {
  clearInterval(watchdog)
  // Nothing to stop: the plugin would complain while it is still starting
  if (plugin) { if (current) TextToSpeech.stop().catch(() => {}) } else if (speechSupported) speechSynthesis.cancel()
  current = null
  setSpeaking(null)
}
