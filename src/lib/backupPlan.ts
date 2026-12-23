/** Saving, restoring and tidying up backups. No phone code here, so Node can test it (tests/backup.test.ts). */
import { BackupError, readBackup, writeBackup, type Rows } from './backupFormat.ts'
import type { LocalDb } from './localDb'
import { StoredFile } from './media.ts'

/** The search index is rebuilt by itself */
const NOT_SAVED = ['embeddings']
/** About this phone, not about your notes. Never in a backup, and a restore doesn't change them. */
export const PHONE_ONLY = ['geminiApiKey', 'lastBackupAt', 'backupPrint', 'backupFailed', 'reminderAskHidden']
const AUTO = 'anoyun-auto-'
const MANUAL = 'anoyun-backup-'
const UNFINISHED = '.part'
/** Automatic backups to keep */
const KEEP = 3

/** Where backups are kept (documentFiles in lib/files.ts on the phone) */
export interface BackupFolder {
  write(name: string, text: string, start: boolean): Promise<void>
  size(name: string): Promise<number>
  rename(from: string, to: string): Promise<void>
  list(): Promise<Array<{ name: string; size: number }>>
  remove(name: string): Promise<void>
}

/** Everything to back up, as it is at one moment */
export async function takeRows(db: LocalDb) {
  const tables = db.tables.filter((t) => !NOT_SAVED.includes(t.name))
  return db.transaction('r', tables, async () => Promise.all(tables.map(async (t) => {
    const rows = (await t.toArray()) as object[]
    return { name: t.name, key: t.keyField as string, rows: t.name === 'settings' ? rows.filter((r) => !PHONE_ONLY.includes((r as { key: string }).key)) : rows }
  })))
}
type Taken = Awaited<ReturnType<typeof takeRows>>

/** The same as long as nothing changed */
export function printOf(tables: Taken): string {
  let a = 0xdeadbeef, b = 0x41c6ce57, letters = 0
  for (const t of tables) {
    const text = t.name + JSON.stringify(t.rows, (_, v: unknown) => (v instanceof StoredFile ? v.name : v))
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      a = Math.imul(a ^ c, 2654435761)
      b = Math.imul(b ^ c, 1597334677)
    }
    letters += text.length
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${letters}`
}

/** False for a new or emptied app: nothing worth a backup yet */
export const hasNotes = (tables: Taken) => tables.some((t) => !['settings', 'checkTypes'].includes(t.name) && t.rows.length > 0)

/** Writes a backup. The name says it's finished only after the whole file is there. */
export async function saveBackup(folder: BackupFolder, tables: Taken, kind: 'auto' | 'manual', stamp: string, onProgress?: (part: number) => void) {
  // Left behind when the app closed in the middle of a backup
  for (const f of await folder.list()) if (f.name.startsWith('anoyun-') && f.name.endsWith(UNFINISHED)) await folder.remove(f.name).catch(() => {})
  const name = `${kind === 'auto' ? AUTO : MANUAL}${stamp}.json`
  const unfinished = name + UNFINISHED
  let size = 0
  try {
    const { missing } = await writeBackup(tables, async (text) => {
      await folder.write(unfinished, text, size === 0)
      size += new Blob([text]).size
    }, onProgress)
    if ((await folder.size(unfinished)) !== size) throw new Error('The backup could not be written completely. Is the phone full?')
    await folder.rename(unfinished, name)
    return { name, size, missing }
  } catch (e) {
    await folder.remove(unfinished).catch(() => {})
    throw e
  }
}

/** Removes old automatic backups. Backups you made yourself are never removed. */
export async function dropOld(folder: BackupFolder) {
  const all = (await folder.list()).filter((f) => f.name.startsWith(AUTO) && f.name.endsWith('.json')).sort((a, b) => (a.name < b.name ? 1 : -1))
  const old = all.slice(KEEP)
  if (!old.length) return
  // If much was deleted lately, by mistake for example, the fullest older backup may be the only good one: it stays
  const fullest = old.reduce((x, y) => (y.size > x.size ? y : x))
  const spare = Math.max(...all.slice(0, KEEP).map((f) => f.size)) < fullest.size / 2 ? fullest : null
  for (const f of old) if (f !== spare) await folder.remove(f.name)
}

export interface Restored { memories: number; photos: number; recordings: number; tasks: number; events: number; debts: number; people: number; facts: number }

/**
 * Replaces everything with a backup file. The file is read and checked to its end first, and then swapped in one
 * transaction. So a wrong file, a cut-off file, a full phone or closing the app midway changes nothing.
 */
export async function restoreBackup(db: LocalDb, file: Blob, after: () => Promise<unknown> = async () => {}, onProgress?: (part: number) => void): Promise<Restored> {
  const tables = db.tables.filter((t) => !NOT_SAVED.includes(t.name))
  await db.start()
  const rows: Rows = await readBackup(file, tables.map((t) => t.name), async (b) => db.disk.keep?.(b) ?? b, onProgress)
  for (const t of tables) {
    if (rows[t.name]?.some((r) => typeof (r as Record<string, unknown>)[t.keyField as string] !== 'string')) throw new BackupError('this backup is damaged. Nothing was changed.')
  }
  const settings = db.tables.find((t) => t.name === 'settings')
  await db.transaction('rw', db.tables, async () => {
    const mine = ((await settings?.toArray()) ?? []).filter((r: { key: string }) => PHONE_ONLY.includes(r.key))
    for (const t of db.tables) {
      await t.clear()
      let put = (rows[t.name] ?? []) as Array<{ key?: string }>
      if (t === settings) put = [...put.filter((r) => !PHONE_ONLY.includes(r.key!)), ...mine]
      if (put.length) await t.bulkPut(put)
    }
    await after()
  })
  const now = async (name: string) => ((await db.tables.find((t) => t.name === name)?.toArray()) ?? []) as Array<{ photos?: unknown[]; audio?: unknown; photo?: unknown }>
  const notes = await now('memories')
  const single = (await Promise.all(['people', 'placements', 'parking'].map(now))).flat()
  return {
    memories: notes.length,
    photos: notes.reduce((n, m) => n + (m.photos?.length ?? 0), 0) + single.filter((x) => x.photo).length,
    recordings: notes.filter((m) => m.audio).length,
    tasks: (await now('tasks')).length, events: (await now('events')).length, debts: (await now('debts')).length,
    people: (await now('people')).length, facts: (await now('facts')).length,
  }
}
