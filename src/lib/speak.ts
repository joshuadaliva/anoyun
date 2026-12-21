import { db, setSetting } from '../db'

/** Read answers aloud with the phone's built-in text-to-speech. */
export const speechSupported = 'speechSynthesis' in window

export type SpeakLang = 'auto' | 'fil' | 'en'
let lang: SpeakLang = 'auto'

/** Load the saved choice once at startup (speak() must stay synchronous for mobile browsers). */
export async function loadSpeakPrefs() {
  lang = ((await db.settings.get('speakLang'))?.value as SpeakLang | undefined) ?? 'auto'
}
export async function setSpeakLang(l: SpeakLang) {
  lang = l
  await setSetting('speakLang', l)
}

const isFilVoice = (v: SpeechSynthesisVoice) => /^(fil|tl)\b/i.test(v.lang) || /filipino|tagalog/i.test(v.name)
const looksTagalog = (t: string) => /\b(ang|ng|mga|sa|ko|mo|niya|nasa|kahapon|bukas|po|hindi|wala|yung|siya|ako|ikaw|kanina|noong)\b/i.test(t)

/** Voices load late on some phones; ask again when they arrive. */
export function voices() {
  return speechSupported ? speechSynthesis.getVoices() : []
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
let current: SpeechSynthesisUtterance | null = null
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

export function speak(text: string) {
  if (!speechSupported) return
  speechSynthesis.cancel()
  const clean = text.replace(/\[[\d\s,–—-]+\]/g, '').replace(/[*_#`]/g, '')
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
  if (voice) u.voice = voice
  speechSynthesis.speak(u)
}

export function stopSpeaking() {
  clearInterval(watchdog)
  current = null
  setSpeaking(null)
  if (speechSupported) speechSynthesis.cancel()
}
