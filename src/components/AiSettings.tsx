import { useEffect, useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { db, setSetting } from '../db'
import { clearAiCache, DEFAULT_PREFS, listModels, type AiPrefs } from '../lib/ai'
import { kickAi } from '../lib/aiWorker'
import { indexStatus } from '../lib/rag'
import { useApp } from '../store'
import { Field } from './ui'

const TOGGLES: Array<[keyof AiPrefs, string, string]> = [
  ['transcribe', 'Transcribe voice notes', 'Turns recordings into text automatically when online'],
  ['extract', 'Organize memories', 'Finds people, promises, dates, and tags in each note'],
  ['autoFile', 'File things automatically', 'Saves where you put things, checks you did, and where you parked, with Undo'],
  ['photoText', 'Read text in photos', 'Makes receipts, whiteboards, and letters searchable'],
  ['includeFacts', 'Use Facts vault in answers', 'Non-sensitive facts only; sensitive ones are never sent'],
  ['speak', 'Read answers aloud', 'In "Ask your memory"'],
]

/** Model choice, feature toggles, and search index status */
export function AiSettings({ hasKey }: { hasKey: boolean }) {
  const prefs: AiPrefs = { ...DEFAULT_PREFS, ...((useLiveQuery(() => db.settings.get('aiPrefs'))?.value as Partial<AiPrefs>) ?? {}) }
  const override = (useLiveQuery(() => db.settings.get('aiModelOverride'))?.value as { chat?: string; embed?: string }) ?? {}
  const detected = useLiveQuery(() => db.settings.get('aiModels'))?.value as { chat?: string; embed?: string } | undefined
  const pending = useLiveQuery(async () => ({
    voice: await db.memories.where('transcription').equals('pending').count(),
    notes: await db.memories.where('aiStatus').equals('pending').count(),
  }))
  const activity = useApp((s) => s.aiActivity)
  const [models, setModels] = useState<{ chat: string[]; embed: string[] } | null>(null)
  const [status, setStatus] = useState<{ docs: number; indexed: number } | null>(null)

  useEffect(() => {
    if (!hasKey || !navigator.onLine) return
    listModels().then(setModels).catch(() => setModels(null))
  }, [hasKey])
  useEffect(() => { indexStatus().then(setStatus) }, [activity])

  const setPref = (k: keyof AiPrefs, v: boolean) => setSetting('aiPrefs', { ...prefs, [k]: v }).then(() => kickAi(300))
  const setModel = (k: 'chat' | 'embed', v: string) => setSetting('aiModelOverride', { ...override, [k]: v || undefined }).then(() => kickAi(300))

  async function rebuild() {
    await db.embeddings.clear()
    await clearAiCache()
    kickAi(0)
  }

  if (!hasKey) return null
  return (
    <div className="space-y-3 border-t border-stone-100 pt-3 dark:border-stone-800">
      {TOGGLES.map(([k, label, hint]) => (
        <label key={k} className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-orange-600" checked={prefs[k]} onChange={(e) => setPref(k, e.target.checked)} />
          <span className="text-sm"><b>{label}</b><span className="muted block text-xs">{hint}</span></span>
        </label>
      ))}

      <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-800/50">
        <p>Search index: <b>{status ? `${status.indexed} of ${status.docs}` : '…'}</b> notes{activity ? ` · ${activity}` : ''}</p>
        {pending && (pending.voice > 0 || pending.notes > 0) && (
          <p className="muted text-xs">Waiting: {pending.voice} voice note(s), {pending.notes} note(s) to organize{navigator.onLine ? '' : ' (when online)'}</p>
        )}
        <button onClick={rebuild} className="mt-1 text-xs font-semibold text-orange-600 underline dark:text-orange-400">Rebuild index</button>
      </div>

      <details>
        <summary className="cursor-pointer text-sm font-semibold">Models (advanced)</summary>
        <div className="mt-2 space-y-2">
          <Field label={`Chat model${detected?.chat ? ` (auto: ${detected.chat})` : ''}`}>
            <select className="input" value={override.chat ?? ''} onChange={(e) => setModel('chat', e.target.value)}>
              <option value="">Automatic</option>
              {(models?.chat ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label={`Embedding model${detected?.embed ? ` (auto: ${detected.embed})` : ''}`}>
            <select className="input" value={override.embed ?? ''} onChange={(e) => setModel('embed', e.target.value)}>
              <option value="">Automatic</option>
              {(models?.embed ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <p className="muted text-xs">Changing the embedding model rebuilds the search index.</p>
        </div>
      </details>
    </div>
  )
}
