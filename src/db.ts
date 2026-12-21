import { uid } from './lib/format'
import { moveLegacyPlans } from './lib/legacyPlans'
import Dexie, { type EntityTable } from 'dexie'
import type {
  CalEvent, CheckinRecord, CheckLog, CheckType, Conversation, Debt, EmbeddingRow, Fact, Item, Memory, Parking, Payment, Person, Placement, Setting, Task,
} from './types'

export const db = new Dexie('ano-nga-ba-yun') as Dexie & {
  memories: EntityTable<Memory, 'id'>
  people: EntityTable<Person, 'id'>
  items: EntityTable<Item, 'id'>
  placements: EntityTable<Placement, 'id'>
  checkTypes: EntityTable<CheckType, 'id'>
  checkLogs: EntityTable<CheckLog, 'id'>
  parking: EntityTable<Parking, 'id'>
  debts: EntityTable<Debt, 'id'>
  payments: EntityTable<Payment, 'id'>
  facts: EntityTable<Fact, 'id'>
  settings: EntityTable<Setting, 'key'>
  embeddings: EntityTable<EmbeddingRow, 'id'>
  conversations: EntityTable<Conversation, 'id'>
  checkins: EntityTable<CheckinRecord, 'id'>
  tasks: EntityTable<Task, 'id'>
  events: EntityTable<CalEvent, 'id'>
}

db.version(1).stores({
  memories: 'id, createdAt, date, *peopleIds, *tags, important',
  people: 'id, name',
  items: 'id, name, lastPlacedAt',
  placements: 'id, itemId, createdAt',
  checkTypes: 'id, order',
  checkLogs: 'id, typeId, at, date, [typeId+date]',
  parking: 'id, createdAt, active',
  debts: 'id, personId, settled, date, dueDate',
  payments: 'id, debtId, at',
  facts: 'id, category',
  settings: 'key',
})

// Phase 2: AI processing queues + semantic search index
db.version(2).stores({
  memories: 'id, createdAt, date, *peopleIds, *tags, important, transcription, aiStatus, photoStatus',
  embeddings: 'id, model',
})

// Saved "Ask your memory" conversations (kept on this device; never indexed as memories)
db.version(3).stores({
  conversations: 'id, updatedAt',
})

// Daily check-in answers (lib/checkin.ts)
db.version(4).stores({
  checkins: 'id, day, answeredAt',
})

// Tasks and events get their own tables (they used to live inside each note's AI results)
db.version(5).stores({
  tasks: 'id, memoryId',
  events: 'id, memoryId',
}).upgrade((tx) => moveLegacyPlans({
  memories: tx.table('memories'), tasks: tx.table('tasks'), events: tx.table('events'), checkins: tx.table('checkins'),
}))

db.on('populate', (tx) => {
  const now = Date.now()
  const defaults: Array<[string, string, number | undefined]> = [
    ['pill', 'Medicine', undefined],
    ['lock', 'Door locked', undefined],
    ['flame', 'Stove off', undefined],
    ['dog', 'Fed the dog', undefined],
  ]
  tx.table('checkTypes').bulkAdd(
    defaults.map(([emoji, label, dailyTarget], i) => ({
      id: uid(), emoji, label, dailyTarget, order: i, createdAt: now + i,
    })),
  )
})

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return row === undefined ? fallback : (row.value as T)
}

export function setSetting(key: string, value: unknown) {
  return db.settings.put({ key, value })
}
