import { useEffect, useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { Volume2 } from 'lucide-react'
import { db } from '../db'
import { Capacitor } from '@capacitor/core'
import { hasFilipinoVoice, loadVoices, setSpeakLang, speak, speechSupported, type SpeakLang } from '../lib/speak'

const onPhone = Capacitor.isNativePlatform()

const OPTIONS: Array<{ id: SpeakLang; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto', hint: 'Filipino voice for Tagalog/Taglish answers, English voice for English' },
  { id: 'fil', label: 'Filipino', hint: 'Always use the Filipino voice' },
  { id: 'en', label: 'English', hint: 'Always use the English voice' },
]
const SAMPLE: Record<SpeakLang, string> = {
  auto: 'Nasa bedroom drawer ang susi mo. Sinave mo kahapon.',
  fil: 'Nasa bedroom drawer ang susi mo. Sinave mo kahapon.',
  en: 'Your keys are in the bedroom drawer. You saved it yesterday.',
}

/** Settings row: which language "Read aloud" uses. */
export function ReadAloudSetting() {
  const value = (useLiveQuery(() => db.settings.get('speakLang'))?.value as SpeakLang | undefined) ?? 'auto'
  const [filOk, setFilOk] = useState(hasFilipinoVoice())
  useEffect(() => {
    if (!speechSupported) return
    const update = () => setFilOk(hasFilipinoVoice())
    if (onPhone) {
      // Also when you come back from the phone's settings with a new voice
      const ask = () => { if (!document.hidden) void loadVoices().then(update) }
      ask()
      document.addEventListener('visibilitychange', ask)
      return () => document.removeEventListener('visibilitychange', ask)
    }
    speechSynthesis.addEventListener('voiceschanged', update)
    return () => speechSynthesis.removeEventListener('voiceschanged', update)
  }, [])
  if (!speechSupported) return null

  return (
    <div>
      <span className="label">Read-aloud language</span>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 text-sm font-semibold dark:bg-stone-800">
        {OPTIONS.map((o) => (
          <button key={o.id} onClick={() => setSpeakLang(o.id)} aria-pressed={value === o.id}
            className={`rounded-lg py-2 transition ${value === o.id ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white' : 'text-stone-500'}`}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-start gap-3">
        <p className="muted flex-1 text-xs">
          {OPTIONS.find((o) => o.id === value)!.hint}.
          {value !== 'en' && !filOk && <> <b className="text-orange-700 dark:text-orange-400">This device has no Filipino voice yet</b>, so it may sound English. On Android: Settings → Text-to-speech → Google → Install voice data → Filipino.</>}
        </p>
        <button onClick={() => speak(SAMPLE[value])} className="btn-ghost shrink-0 px-3 py-1.5 text-xs"><Volume2 className="h-4 w-4" /> Test</button>
      </div>
    </div>
  )
}
