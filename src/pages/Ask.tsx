import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUp, History, Mic, Plus, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { setSetting } from '../db'
import { ASK_SUGGESTIONS, removeConversation, useAsk } from '../lib/useAsk'
import { Bubble, NoKeyNotice, Thinking } from '../components/AskParts'
import { speechSupported, stopSpeaking } from '../lib/speak'
import { duration } from '../lib/format'
import { PageHeader } from '../components/ui'

export default function Ask() {
  const [params, setParams] = useSearchParams()
  const { msgs, busy, send, retry, toggleVoice, cancel, cancelVoice, reset: startOver, convId, rec, aiOn, hasKey, online, prefs } = useAsk({ open: params.get('c') })
  const [input, setInput] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  // Opened as a new chat (Conversations → New): start with the keyboard up
  useEffect(() => {
    if (!params.has('new')) return
    setParams({}, { replace: true })
    const t = setTimeout(() => box.current?.focus(), 350)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [msgs, busy])

  // New conversation: also drop ?c= so coming back doesn't reopen the old one
  const reset = () => { startOver(); setParams({}, { replace: true }) }

  // Deleted: stay here with an empty chat
  const remove = async () => { if (convId && await removeConversation(convId)) setParams({}, { replace: true }) }

  function submit(q: string) {
    if (!q.trim()) return
    setInput('')
    send(q)
  }

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col">
      <PageHeader title="Ask" subtitle={msgs.length > 0 && online ? undefined : aiOn ? 'Answers come only from what you saved' : online ? 'Add a Gemini key in Settings to turn on AI' : 'Offline: keyword matches only'}
        right={
          <div className="flex items-center">
            {speechSupported && (
              <button onClick={() => { setSetting('aiPrefs', { ...prefs, speak: !prefs.speak }); if (prefs.speak) stopSpeaking() }}
                className={`icon-btn ${prefs.speak ? 'text-orange-600 dark:text-orange-400' : 'text-stone-400'}`} aria-label="Read answers aloud" title={prefs.speak ? 'Reading answers aloud' : 'Read answers aloud'}>
                {prefs.speak ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
              </button>
            )}
            <Link to="/conversations" className="icon-btn" aria-label="All conversations" title="All conversations"><History className="h-5 w-5" /></Link>
            {msgs.length > 0 && <button onClick={reset} className="icon-btn" aria-label="New conversation" title="New conversation"><Plus className="h-5 w-5" /></button>}
            {msgs.length > 0 && convId && <button onClick={remove} className="icon-btn text-stone-400 hover:text-red-600" aria-label="Delete conversation" title="Delete conversation"><Trash2 className="h-5 w-5" /></button>}
          </div>
        } />

      {!hasKey && <NoKeyNotice />}

      <div className="flex-1 space-y-3 pb-40">
        {msgs.length === 0 && (
          <div className="pt-6 text-center">
            <p className="font-semibold">Ask anything you saved</p>
            <p className="muted mb-5">In Filipino, English, or Taglish, by typing or by voice.</p>
            <div className="flex flex-col items-center gap-2">
              {ASK_SUGGESTIONS.map((s) => <button key={s} onClick={() => submit(s)} className="chip px-3.5 py-2 text-sm">{s}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => <Bubble key={i} m={m} onRetry={i === msgs.length - 1 && m.retry && !busy ? retry : undefined} />)}
        {busy && <Thinking label={busy} />}
        <div ref={endRef} />
      </div>

      {createPortal(
        <form onSubmit={(e) => { e.preventDefault(); submit(input) }}
          className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-paper dark:border-stone-800 dark:bg-[#12100e]">
          <div className="mx-auto flex max-w-lg items-end gap-2 p-3">
            <button type="button" onClick={toggleVoice} disabled={!!busy}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition ${rec.recording ? 'recording-pulse bg-orange-500 text-white' : 'bg-stone-900 text-orange-400 dark:bg-stone-800'}`}
              aria-label={rec.recording ? 'Stop and ask' : 'Ask by voice'}>
              {rec.recording ? <Square className="h-4 w-4" fill="currentColor" /> : <Mic className="h-5 w-5" />}
            </button>
            {rec.recording ? (
              <div className="flex h-12 flex-1 items-center rounded-xl border border-stone-200 bg-white px-4 text-sm font-medium dark:border-stone-700 dark:bg-stone-900">
                Listening… {duration(rec.seconds)} · tap the mic to ask, X to cancel
              </div>
            ) : (
              <textarea ref={box} value={input} onChange={(e) => setInput(e.target.value)} rows={1} placeholder="Ask your memory…"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(input) } }}
                className="input max-h-32 min-h-12 flex-1 resize-none py-3" />
            )}
            {rec.recording ? (
              // Throw the recording away instead of asking
              <button type="button" onClick={cancelVoice} aria-label="Cancel recording"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-stone-200 text-stone-700 transition active:scale-90 dark:bg-stone-800 dark:text-stone-200">
                <X className="h-5 w-5" />
              </button>
            ) : busy ? (
              // Stop waiting for the answer
              <button type="button" onClick={cancel} aria-label="Stop"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-stone-900 text-white transition active:scale-90 dark:bg-stone-100 dark:text-stone-900">
                <Square className="h-4 w-4" fill="currentColor" strokeWidth={0} />
              </button>
            ) : (
              <button disabled={!input.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white transition active:scale-90 disabled:opacity-40" aria-label="Send">
                <ArrowUp className="h-5 w-5" />
              </button>
            )}
          </div>
          {rec.error && <p className="pb-2 text-center text-sm text-red-600">{rec.error}</p>}
        </form>,
        document.body,
      )}
    </div>
  )
}
