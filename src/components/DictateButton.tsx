import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { db } from '../db'
import { dictationSupported, startDictation } from '../lib/speech'
import { useOnline } from '../lib/useOnline'
import { toast } from '../store'
import { Icon } from './Icon'

/** stop() turns the mic off and waits until your last words were given to onText (right away when it isn't listening) */
export interface DictateHandle { stop: () => Promise<void> }
/** How long to wait for the last words (ms). After that, the words heard so far are used. */
const LAST_WORDS = 1500

/** Live speech-to-text into a text field. Needs internet on most browsers. */
export function DictateButton({ onText, startSignal = 0, className = '', ref }: { onText: (t: string) => void; startSignal?: number; className?: string; ref?: Ref<DictateHandle> }) {
  const lang = useLiveQuery(() => db.settings.get('dictationLang'))?.value as string | undefined
  const online = useOnline()
  const [on, setOn] = useState(false)
  const [interim, setInterim] = useState('')
  const stopRef = useRef<() => Promise<void>>(async () => {})
  useEffect(() => () => void stopRef.current(), [])
  useImperativeHandle(ref, () => ({ stop: () => stopRef.current() }), [])
  // Started from somewhere else (e.g. "Add more by voice"): each new signal number = start listening
  const toggleRef = useRef<() => void>(() => {})
  useEffect(() => { if (startSignal > 0 && !on) toggleRef.current() }, [startSignal]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!dictationSupported) return null
  toggleRef.current = toggle
  function toggle() {
    if (on) return void stopRef.current()
    if (!online) return toast('Dictation needs internet. Use "Record voice" instead, it works offline.')
    setOn(true)
    let ended = false
    let unfinished = '' // heard, but the browser hasn't settled on the words yet
    let timer: ReturnType<typeof setTimeout> | undefined
    let finish = () => {}
    const done = new Promise<void>((r) => { finish = r })
    const end = (err?: string) => {
      if (ended) return
      ended = true
      clearTimeout(timer)
      if (unfinished.trim()) onText(unfinished.trim())
      setOn(false)
      setInterim('')
      stopRef.current = async () => {}
      if (err) toast(err)
      finish()
    }
    const micOff = startDictation({
      lang: lang ?? 'fil-PH',
      // Nothing after the end: late words would land in the next note
      onText: (t) => { if (!ended) { unfinished = ''; onText(t) } },
      onInterim: (t) => { if (!ended) { unfinished = t; setInterim(t) } },
      onEnd: end,
    })
    stopRef.current = () => {
      if (!timer) {
        timer = setTimeout(end, LAST_WORDS)
        micOff()
      }
      return done
    }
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
