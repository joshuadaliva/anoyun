import { Capacitor } from '@capacitor/core'
import { browserDisk } from './lib/browserDisk'
import { phoneFiles } from './lib/files'
import { uid } from './lib/format'
import { LocalDb } from './lib/localDb'
import { openSql, removeSql } from './lib/sqlite'
import { sqliteDisk } from './lib/sqliteDisk'
import { toast } from './store'
import type {
  CalEvent, CheckinRecord, CheckLog, CheckType, Conversation, Debt, EmbeddingRow, Fact, Item, Memory, Parking, Payment, Person, Placement, Setting, Task,
} from './types'

const NAME = 'anoyun'
const disk = Capacitor.isNativePlatform() ? sqliteDisk(() => openSql(NAME), () => removeSql(NAME), phoneFiles) : browserDisk(NAME)

const base: LocalDb = new LocalDb(disk, async () => {
  // A new database starts with these "Did I already do it?" buttons
  const now = Date.now()
  const defaults = [['pill', 'Medicine'], ['lock', 'Door locked'], ['flame', 'Stove off'], ['dog', 'Fed the dog']]
  await db.checkTypes.bulkAdd(defaults.map(([emoji, label], i) => ({ id: uid(), emoji, label, order: i, createdAt: now + i })))
})

/**
 * Everything the app remembers. The rows live in memory and in SQLite (lib/localDb.ts).
 * A new table is made by itself the next time the app opens.
 */
export const db = Object.assign(base, {
  memories: base.table<Memory, 'id'>('memories', 'id'),
  people: base.table<Person, 'id'>('people', 'id'),
  items: base.table<Item, 'id'>('items', 'id'),
  placements: base.table<Placement, 'id'>('placements', 'id'),
  checkTypes: base.table<CheckType, 'id'>('checkTypes', 'id'),
  checkLogs: base.table<CheckLog, 'id'>('checkLogs', 'id'),
  parking: base.table<Parking, 'id'>('parking', 'id'),
  debts: base.table<Debt, 'id'>('debts', 'id'),
  payments: base.table<Payment, 'id'>('payments', 'id'),
  facts: base.table<Fact, 'id'>('facts', 'id'),
  settings: base.table<Setting, 'key'>('settings', 'key'),
  /** The search index, rebuilt by itself */
  embeddings: base.table<EmbeddingRow, 'id'>('embeddings', 'id'),
  /** Saved "Ask your memory" conversations (kept on this device; never indexed as memories) */
  conversations: base.table<Conversation, 'id'>('conversations', 'id'),
  /** Daily check-in answers (lib/checkin.ts) */
  checkins: base.table<CheckinRecord, 'id'>('checkins', 'id'),
  /** Tasks and events point back to the note they came from */
  tasks: base.table<Task, 'id'>('tasks', 'id'),
  events: base.table<CalEvent, 'id'>('events', 'id'),
})

db.onSaveError = (e) => {
  console.error('Could not save', e)
  toast(`Not saved. ${e instanceof Error ? e.message : String(e)}`, undefined, 8000)
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return row === undefined ? fallback : (row.value as T)
}

export function setSetting(key: string, value: unknown) {
  return db.settings.put({ key, value })
}
