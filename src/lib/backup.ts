import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { format } from 'date-fns'
import { db, getSetting } from '../db'
import { BACKUP_EVERY } from './constants'
import { dropOld, hasNotes, printOf, restoreBackup, saveBackup, takeRows, type BackupFolder } from './backupPlan'
import { documentFiles } from './files'
import { moveLegacyPlans } from './legacyPlans'

const onPhone = Capacitor.isNativePlatform()

/** Only for trying the app in a browser on a computer: a backup is downloaded */
function downloads(): BackupFolder {
  let parts: string[] = []
  return {
    async write(_name, text, start) { parts = start ? [text] : [...parts, text] },
    size: async () => new Blob(parts).size,
    async rename(_from, to) {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob(parts, { type: 'application/json' }))
      a.download = to
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    },
    list: async () => [],
    remove: async () => {},
  }
}

/** One at a time: backing up, restoring */
let turn: Promise<unknown> = Promise.resolve()
function alone<T>(work: () => Promise<T>): Promise<T> {
  const mine = turn.then(work)
  turn = mine.catch(() => {})
  return mine
}

export interface Saved { name: string; folder: string; size: number; missing: number }

async function save(kind: 'auto' | 'manual', tables: Awaited<ReturnType<typeof takeRows>>, onProgress?: (part: number) => void): Promise<Saved> {
  const folder = onPhone ? documentFiles : downloads()
  const at = Date.now()
  const saved = await saveBackup(folder, tables, kind, format(at, 'yyyy-MM-dd-HH-mm-ss'), onProgress) // this phone's own time
  await db.settings.bulkPut([{ key: 'lastBackupAt', value: at }, { key: 'backupPrint', value: printOf(tables) }, { key: 'backupFailed', value: null }])
  return { ...saved, folder: onPhone ? `Documents/${await documentFiles.folder()}` : 'Downloads' }
}

/** Everything, with photos and recordings, in one file. The API key is never in it. */
export const makeBackup = (onProgress?: (part: number) => void) => alone(async () => save('manual', await takeRows(db), onProgress))

/** Opens Android's Share screen: Google Drive, email, another phone… False when it was closed. */
export async function shareBackup(name: string): Promise<boolean> {
  try {
    await Share.share({ title: name, files: [await documentFiles.uri(name)], dialogTitle: 'Send the backup to' })
    return true
  } catch (e) {
    if (/cancel/i.test(e instanceof Error ? e.message : String(e))) return false
    throw e
  }
}
export const canShare = onPhone

/** Once a week, if something changed since the last backup. Safe to call often. */
export const autoBackup = () => alone(async () => {
  if (!onPhone) return
  const failed = await getSetting<string | null>('backupFailed', null)
  if (!failed && Date.now() - (await getSetting('lastBackupAt', 0)) < BACKUP_EVERY) return
  const tables = await takeRows(db)
  if (!hasNotes(tables)) return
  if (!failed && printOf(tables) === (await getSetting('backupPrint', ''))) return
  try {
    await save('auto', tables)
  } catch (e) {
    console.warn('Automatic backup failed', e)
    await db.settings.put({ key: 'backupFailed', value: e instanceof Error ? e.message : String(e) })
    return
  }
  await dropOld(documentFiles).catch((e: unknown) => console.warn('Could not remove old backups', e))
})

/** Replaces everything with a backup from the app or the website. This phone's API key stays. */
export const importBackup = (file: Blob, onProgress?: (part: number) => void) => alone(() => restoreBackup(db, file,
  // A backup from before v5 has its tasks and events inside the notes: move them to their tables
  () => moveLegacyPlans({ memories: db.memories, tasks: db.tasks, events: db.events, checkins: db.checkins }), onProgress))
