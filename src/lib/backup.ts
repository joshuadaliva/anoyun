import { format } from 'date-fns'
import { exportDB, importInto } from 'dexie-export-import'
import { db, setSetting } from '../db'
import { moveLegacyPlans } from './legacyPlans'

/** Export everything (including audio and photos) as a JSON file. The API key is never exported. */
export async function exportBackup() {
  const blob = await exportDB(db, {
    prettyJson: false,
    // The search index is rebuilt automatically, so it's left out to keep backups small
    filter: (table, value) => table !== 'embeddings' && !(table === 'settings' && (value as { key?: string })?.key === 'geminiApiKey'),
  })
  const stamp = format(new Date(), 'yyyy-MM-dd-HH-mm') // this device's own time, not UTC
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `anoyun-backup-${stamp}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  await setSetting('lastBackupAt', Date.now())
}

/** Is this a whole JSON file? A download that stopped partway still has open brackets or an open "text" at its end. */
async function jsonState(file: File): Promise<'whole' | 'cut off' | 'not json'> {
  let depth = 0, inText = false, escaped = false, started = false
  const reader = file.stream().getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    for (const c of value) {
      if (inText) {
        if (escaped) escaped = false
        else if (c === 92) escaped = true // backslash
        else if (c === 34) inText = false // "
      } else if (c === 123 || c === 91) { depth++; started = true } // { [
      else if (c === 125 || c === 93) depth-- // } ]
      else if (c === 34) inText = true
      else if (!started && c > 32 && c < 128) { await reader.cancel(); return 'not json' }
    }
  }
  return !started ? 'not json' : depth || inText ? 'cut off' : 'whole'
}

/**
 * Replace all data with a backup file. Keeps this device's API key.
 * The whole file is checked and read BEFORE anything is changed, and the swap is one transaction:
 * either everything is restored, or (wrong file, cut-off file, full storage, app closed midway) nothing changes.
 */
export async function importBackup(file: File) {
  const state = await jsonState(file)
  if (state === 'cut off') throw new Error('this backup file is not complete. Nothing was changed. Try downloading or copying it again.')
  const notOurs = 'this is not an AnoYun backup, or it is damaged. Nothing was changed.'
  if (state === 'not json') throw new Error(notOurs)

  // The filter only collects the rows; returning false means the library itself writes nothing
  const rows: Record<string, unknown[]> = {}
  try {
    await importInto(db, file, {
      acceptVersionDiff: true, acceptMissingTables: true, noTransaction: true,
      filter: (table, value) => { (rows[table] ??= []).push(value); return false },
    })
  } catch (e) {
    console.warn('Backup could not be read', e)
    throw new Error(notOurs)
  }

  await db.transaction('rw', db.tables, async () => {
    const apiKey = await db.settings.get('geminiApiKey')
    for (const t of db.tables) {
      await t.clear()
      if (rows[t.name]?.length) await t.bulkPut(rows[t.name])
    }
    // A backup from before v5 has its tasks / events inside the notes: move them to their tables
    await moveLegacyPlans({ memories: db.memories, tasks: db.tasks, events: db.events, checkins: db.checkins })
    if (apiKey?.value) await db.settings.put(apiKey)
  })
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
