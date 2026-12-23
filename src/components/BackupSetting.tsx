import { useRef, useState } from 'react'
import { Download, Share2, Upload } from 'lucide-react'
import { db } from '../db'
import { kickAi } from '../lib/aiWorker'
import { canShare, importBackup, makeBackup, shareBackup, type Saved } from '../lib/backup'
import type { Restored } from '../lib/backupPlan'
import { ago } from '../lib/format'
import { useLiveQuery } from '../lib/useLiveQuery'
import { toast, useApp } from '../store'
import { Sheet } from './ui'

const words = (e: unknown) => (e instanceof Error ? e.message : String(e))
const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`)
const percent = (part: number) => `${Math.floor(part * 100)}%`

const COUNTS: Array<[keyof Restored, string]> = [
  ['memories', 'Notes'], ['photos', 'Photos'], ['recordings', 'Recordings'], ['tasks', 'Tasks'], ['events', 'Events'], ['debts', 'Debts'], ['people', 'People'], ['facts', 'Facts'],
]

/** Settings > Backup: save a backup, send a copy somewhere else, restore one */
export function BackupSetting() {
  const last = useLiveQuery(() => db.settings.get('lastBackupAt'))?.value as number | undefined
  const failed = useLiveQuery(() => db.settings.get('backupFailed'))?.value as string | null | undefined
  const setVaultKey = useApp((s) => s.setVaultKey)
  const picker = useRef<HTMLInputElement>(null)
  /** How far a backup or a restore is, 0 to 1 */
  const [saving, setSaving] = useState<number | null>(null)
  const [restoring, setRestoring] = useState<number | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState('')
  const [restored, setRestored] = useState<Restored | null>(null)

  async function backUp() {
    if (saving !== null) return
    setSaving(0)
    try { setSaved(await makeBackup(setSaving)) } catch (e) { toast(`No backup was made: ${words(e)}`, undefined, 8000) }
    setSaving(null)
  }
  async function send() {
    try { if (await shareBackup(saved!.name)) setSaved(null) } catch (e) { toast(`Could not send it: ${words(e)}`, undefined, 8000) }
  }
  async function restore() {
    if (!file || restoring !== null) return
    setProblem('')
    setRestoring(0)
    try {
      setRestored(await importBackup(file, setRestoring))
      setVaultKey(null)
      setFile(null)
      kickAi(1000)
    } catch (e) {
      setProblem(`Could not restore: ${words(e)}`)
    }
    setRestoring(null)
  }

  return (
    <section className="card space-y-3">
      <h2 className="font-bold">Backup</h2>
      <p className="muted">Your notes are only on this phone. A backup goes to your phone's <b>Documents</b> folder, so it stays even if you remove the app. The app also makes one by itself once a week and keeps the last 3.</p>
      <p className="muted">If the phone is lost, those are lost too, so send a copy to Google Drive now and then.</p>
      <p className="text-sm">Last backup: <b>{last ? ago(last) : 'never'}</b></p>
      {failed && <p className="text-sm font-medium text-red-600 dark:text-red-400">The automatic backup didn't work: {failed}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={backUp} disabled={saving !== null} className="btn-primary"><Download className="h-4 w-4" /> {saving === null ? 'Back up now' : `Saving ${percent(saving)}`}</button>
        <button onClick={() => picker.current?.click()} disabled={saving !== null} className="btn-ghost"><Upload className="h-4 w-4" /> Restore</button>
      </div>
      <p className="muted text-xs">Backups from the website work here too. Your Gemini key is never included. Only locked facts are encrypted, so anyone who gets the file can read the rest.</p>
      {/* Any kind of file: Google Drive doesn't always say that a backup is JSON, and it would be grayed out */}
      <input ref={picker} type="file" aria-label="Backup file" className="hidden" onChange={(e) => { setProblem(''); setFile(e.target.files?.[0] ?? null); e.target.value = '' }} />

      <Sheet open={!!saved} onClose={() => setSaved(null)} title="Backup saved">
        <p className="break-words">It's in <b>{saved?.folder}</b> ({size(saved?.size ?? 0)}):<br />{saved?.name}</p>
        {!!saved?.missing && <p className="mt-2 text-sm font-medium text-red-600 dark:text-red-400">{saved.missing} photo{saved.missing > 1 ? 's or recordings' : ' or recording'} could not be read and {saved.missing > 1 ? 'are' : 'is'} not in it.</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={() => setSaved(null)} className="btn-ghost">Done</button>
          {canShare && <button onClick={send} className="btn-primary"><Share2 className="h-4 w-4" /> Send a copy</button>}
        </div>
      </Sheet>

      <Sheet open={!!file} onClose={() => { if (restoring === null) setFile(null) }} title="Restore backup?">
        <p className="mb-4 break-words">This <b>replaces everything in the app now</b> with what's in <b>{file?.name}</b>. If you're unsure, make a backup first.</p>
        {problem && <p className="mb-4 text-sm font-medium text-red-600 dark:text-red-400" role="alert">{problem}</p>}
        {restoring !== null && <p className="muted mb-4 text-sm">Keep the app open until it's done.</p>}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setFile(null)} disabled={restoring !== null} className="btn-ghost">Cancel</button>
          <button data-sound="thud" onClick={restore} disabled={restoring !== null} className="btn bg-rose-600 text-white">{restoring === null ? 'Replace' : `Restoring ${percent(restoring)}`}</button>
        </div>
      </Sheet>

      <Sheet open={!!restored} onClose={() => setRestored(null)} title="Backup restored">
        <p className="mb-3">This is what you have now:</p>
        <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
          {restored && COUNTS.map(([k, label]) => <div key={k} className="flex justify-between"><dt className="muted">{label}</dt><dd className="font-bold">{restored[k]}</dd></div>)}
        </dl>
        <button onClick={() => setRestored(null)} className="btn-primary w-full">Done</button>
      </Sheet>
    </section>
  )
}
