import { useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { Sparkles } from 'lucide-react'
import { db } from '../db'
import type { Memory } from '../types'
import { aiAvailable, AiError } from '../lib/ai'
import { doTranscribe, kickAi } from '../lib/aiWorker'
import { useOnline } from '../lib/useOnline'
import { toast, useApp } from '../store'
import { NoteReminderLine } from './Reminders'

/** Inside a voice note's box: "Transcribing…" while it runs, why it's waiting, or a retry button. */
export function TranscriptPending({ m, onRemind }: { m: Memory; onRemind: () => void }) {
  const working = useApp((s) => s.transcribingId === m.id)
  const online = useOnline()
  const hasKey = !!(useLiveQuery(() => db.settings.get('geminiApiKey'))?.value as string | undefined)
  const [busy, setBusy] = useState(false)

  async function now() {
    if (!(await aiAvailable())) return toast('Needs internet and a Gemini key (Settings).')
    setBusy(true)
    try {
      await db.memories.update(m.id, { aiTries: 0 })
      await doTranscribe((await db.memories.get(m.id))!)
      kickAi(500)
    } catch (e) {
      toast(e instanceof AiError ? e.message : 'AI request failed.')
    }
    setBusy(false)
  }

  if (working || busy) {
    return (
      <div className="mt-4" role="status">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-orange-600 dark:text-orange-400">
          <Sparkles className="h-4 w-4 animate-pulse" /> Transcribing…
        </p>
        {/* Placeholder lines where the words will appear */}
        <div className="mt-3 space-y-2" aria-hidden>
          {['w-full', 'w-11/12', 'w-2/3'].map((w) => <div key={w} className={`h-3.5 ${w} animate-pulse rounded-full bg-stone-100 dark:bg-stone-800`} />)}
        </div>
      </div>
    )
  }

  const failed = !!m.transcriptionError
  const why = failed
    ? 'Couldn’t turn this into text yet.'
    : !hasKey ? 'Add a Gemini key in Settings to turn this into text.'
    : !online ? 'Will turn into text when you’re online.'
    : 'Waiting to turn into text…'
  return (
    <>
      <div className="mt-4 flex items-center gap-3 rounded-xl bg-stone-50 px-3 py-2.5 text-sm dark:bg-stone-800/50">
        <Sparkles className="h-4 w-4 shrink-0 text-stone-400" />
        <span className="flex-1 text-stone-600 dark:text-stone-300">{why}</span>
        {hasKey && online && (
          <button onClick={now} className="shrink-0 text-xs font-bold text-orange-600 dark:text-orange-400">{failed ? 'Try again' : 'Transcribe now'}</button>
        )}
      </div>
      <NoteReminderLine m={m} onOpen={onRemind} className="mt-1.5" />
    </>
  )
}

/** Small caption under AI-made text */
export function ByAi({ label = 'Transcribed by AI' }: { label?: string }) {
  return (
    <p className="mt-3 flex items-center justify-end gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400" title="Made by AI. It may have mistakes.">
      <Sparkles className="h-3 w-3" /> {label}
    </p>
  )
}
