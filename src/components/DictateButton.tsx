import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { dictationSupported, startDictation } from '../lib/speech'
import { useOnline } from '../lib/useOnline'
import { toast } from '../store'
import { Icon } from './Icon'

/** Live speech-to-text into a text field. Needs internet on most browsers. */
export function DictateButton({ onText, startSignal = 0, className = '' }: { onText: (t: string) => void; startSignal?: number; className?: string }) {
  const lang = useLiveQuery(() => db.settings.get('dictationLang'))?.value as string | undefined
  const online = useOnline()
  const [on, setOn] = useState(false)
  const [interim, setInterim] = useState('')
  const stopRef = useRef<() => void>(() => {})
  useEffect(() => () => stopRef.current(), [])
  // Started from somewhere else (e.g. "Add more by voice"): each new signal number = start listening
  const toggleRef = useRef<() => void>(() => {})
  useEffect(() => { if (startSignal > 0 && !on) toggleRef.current() }, [startSignal]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!dictationSupported) return null
  toggleRef.current = toggle
  function toggle() {
    if (on) return stopRef.current()
    if (!online) return toast('Dictation needs internet. Use "Record voice" instead, it works offline.')
    setOn(true)
    stopRef.current = startDictation({
      lang: lang ?? 'fil-PH',
      onText,
      onInterim: setInterim,
      onEnd: (err) => {
        setOn(false)
        setInterim('')
        if (err) toast(err)
      },
    })
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={toggle} className={`${on ? 'btn bg-stone-900 text-orange-400 dark:bg-stone-700' : 'btn-ghost'} ${className}`} aria-label={on ? 'Stop dictation' : 'Dictate'}>
        <Icon name={on ? 'stop' : 'mic'} className="h-4 w-4" /> {on ? 'Listening…' : 'Dictate'}
      </button>
      {interim && <span className="muted max-w-[12rem] truncate italic">{interim}</span>}
    </span>
  )
}
