/**
 * One-time move (database v5): tasks and events used to live inside each note (memory.ai.tasks / ai.dates).
 * Now they have their own tables. This copies them over with their checkmarks and "Tomorrow" moves,
 * renames their check-in answers to the new ids, and removes the old copies from the notes.
 *
 * Runs in the v5 upgrade, and again after restoring an old backup file. Safe to run twice:
 * a note whose tasks were already moved has nothing left to move.
 * (Takes the tables as arguments: inside a Dexie upgrade the `db` tables can't be used.)
 */
import type { EntityTable, Table } from 'dexie'
import type { CalEvent, CheckinRecord, Memory, Task } from '../types'
import { uid } from './format'

const norm = (s: string) => s.trim().toLowerCase()
/** The ids the check-in used before v5 */
const oldTaskKey = (memoryId: string, text: string) => `t:${memoryId}:${norm(text)}`
const oldEventKey = (date: string, what: string) => `e:${date.slice(0, 10)}|${norm(what)}`

/** A table from `db` (EntityTable) or from an upgrade transaction (Table) */
type T<R extends { id: string }> = Table<R, string> | EntityTable<R, 'id'>

export async function moveLegacyPlans(tables: {
  memories: T<Memory>
  tasks: T<Task>
  events: T<CalEvent>
  checkins: T<CheckinRecord>
}) {
  // Both kinds work the same at runtime; only their TypeScript types differ
  const t = tables as { memories: Table<Memory, string>; tasks: Table<Task, string>; events: Table<CalEvent, string>; checkins: Table<CheckinRecord, string> }
  const mems = (await t.memories.toArray()).filter((m) => m.ai && (m.ai.tasks || m.ai.dates))
  if (!mems.length) return
  const now = Date.now()
  const tasks: Task[] = []
  const events = new Map<string, CalEvent>() // old event key -> row (the same event in two notes was one event)
  const newId = new Map<string, string>() // old check-in id -> new one
  // Oldest notes first, so a newer note's copy of an event wins (like the old Events page)
  mems.sort((a, b) => a.createdAt - b.createdAt)
  for (const m of mems) {
    for (const x of m.ai!.tasks ?? []) {
      if (!x.text?.trim()) continue
      const row: Task = {
        id: uid(), memoryId: m.id, text: x.text.trim(), owner: x.owner ?? 'me', person: x.person, due: x.due,
        done: x.done, movedFrom: x.movedFrom, createdAt: m.createdAt, updatedAt: now,
      }
      tasks.push(row)
      newId.set(oldTaskKey(m.id, x.text), `task:${row.id}`)
    }
    for (const d of m.ai!.dates ?? []) {
      if (!d.what?.trim() || !/^\d{4}-\d{2}-\d{2}/.test(d.date ?? '')) continue
      const key = oldEventKey(d.date, d.what)
      const prev = events.get(key)
      // Prefer the one with a time, then the newest note
      const notes = (keep: string) => [...new Set([...(prev?.alsoIn ?? []), prev?.memoryId ?? keep, m.id])].filter((x) => x !== keep)
      if (prev && prev.date.includes('T') && !d.date.includes('T')) { prev.alsoIn = notes(prev.memoryId); continue }
      const row: CalEvent = prev
        ? { ...prev, date: d.date, what: d.what.trim(), memoryId: m.id, alsoIn: notes(m.id) }
        : { id: uid(), memoryId: m.id, date: d.date, what: d.what.trim(), createdAt: m.createdAt, updatedAt: now }
      events.set(key, row)
      newId.set(key, `event:${row.id}`)
    }
  }
  await t.tasks.bulkPut(tasks)
  await t.events.bulkPut([...events.values()])
  for (const m of mems) {
    const ai = { ...m.ai! }
    delete ai.tasks
    delete ai.dates
    await t.memories.update(m.id, { ai })
  }
  // Check-in answers: same answers, new ids
  for (const r of await t.checkins.toArray()) {
    const id = newId.get(r.id)
    if (!id) continue
    await t.checkins.delete(r.id)
    await t.checkins.put({ ...r, id, prev: r.prev ? { ...r.prev, id } : undefined })
  }
}
