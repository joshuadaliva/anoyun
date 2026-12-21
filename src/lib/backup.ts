import { exportDB, importInto } from 'dexie-export-import'
import { db, getSetting, setSetting } from '../db'
import { moveLegacyPlans } from './legacyPlans'

/** Export everything (including audio and photos) as a JSON file. The API key is never exported. */
export async function exportBackup() {
  const blob = await exportDB(db, {
    prettyJson: false,
    // The search index is rebuilt automatically, so it's left out to keep backups small
    filter: (table, value) => table !== 'embeddings' && !(table === 'settings' && (value as { key?: string })?.key === 'geminiApiKey'),
  })
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `anoyun-backup-${stamp}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  await setSetting('lastBackupAt', Date.now())
}

/** Replace all data with a backup file. Keeps this device's API key. */
export async function importBackup(file: File) {
  const apiKey = await getSetting<string>('geminiApiKey', '')
  // A backup from before v5 has no tasks / events tables, so the import would leave this device's rows behind
  await db.transaction('rw', db.tasks, db.events, () => Promise.all([db.tasks.clear(), db.events.clear()]))
  await importInto(db, file, { clearTablesBeforeImport: true, acceptVersionDiff: true, acceptMissingTables: true })
  // ...and its tasks / events are still inside the notes: move them to their tables
  await db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, () =>
    moveLegacyPlans({ memories: db.memories, tasks: db.tasks, events: db.events, checkins: db.checkins }))
  if (apiKey) await setSetting('geminiApiKey', apiKey)
}

export async function requestPersistence() {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function storageInfo() {
  const persisted = (await navigator.storage?.persisted?.()) ?? false
  const est = await navigator.storage?.estimate?.()
  return { persisted, usage: est?.usage ?? 0, quota: est?.quota ?? 0 }
}
