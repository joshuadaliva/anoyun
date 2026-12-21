/**
 * Tasks and events live in their own tables (db.tasks / db.events). Each row points back to its note.
 *
 * The AI only PROPOSES items. Once a row is yours (checked off, moved, answered in the check-in,
 * or added from a photo suggestion) the AI never changes or removes it. On Re-analyze:
 *   - an item that is already saved is skipped (a row you haven't touched gets the AI's fresher wording / date)
 *   - a new item is added
 *   - a row you never touched that the AI no longer finds is removed (e.g. you edited it out of the note)
 */
import { db } from '../db'
import type { CalEvent, ExtractedTask, FoundDate, Memory, Task } from '../types'
import { uid } from './format'
import { same, sameItem } from './plans'
import { eventCheckKey, taskCheckKey } from './planKeys'


const day = (s?: string) => s?.slice(0, 10)

/** Save what the AI found in a note (see the rules at the top of this file) */
export async function saveFound(memoryId: string, found: { tasks: ExtractedTask[]; dates: FoundDate[] }) {
  const now = Date.now()
  await db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, async () => {
    const [note, tasks, events, recs] = await Promise.all([
      db.memories.get(memoryId),
      db.tasks.where('memoryId').equals(memoryId).toArray(),
      db.events.toArray(),
      db.checkins.toArray(),
    ])
    if (!note) return // deleted while the AI was reading it
    const answered = new Set(recs.map((r) => r.id))
    const yoursT = (t: Task) => !!(t.done || t.movedFrom || t.added || answered.has(taskCheckKey(t.id)))
    const yoursE = (e: CalEvent) => !!(e.added || answered.has(eventCheckKey(e.id)))

    // ---- Tasks
    const usedT = new Set<string>()
    for (const f of found.tasks) {
      const free = tasks.filter((t) => !usedT.has(t.id))
      // Same item reworded; or (only for one that's yours) close wording on the same day, so a checked task isn't added twice
      const hit = free.find((t) => sameItem(t.text, f.text))
        ?? free.find((t) => yoursT(t) && day(t.movedFrom ?? t.due) === day(f.due) && same(t.text, f.text))
      if (hit) {
        usedT.add(hit.id)
        if (!yoursT(hit)) await db.tasks.update(hit.id, { text: f.text, owner: f.owner, person: f.person, due: f.due, updatedAt: now })
        continue
      }
      const row: Task = { id: uid(), memoryId, text: f.text, owner: f.owner, person: f.person, due: f.due, createdAt: now, updatedAt: now }
      await db.tasks.add(row)
      usedT.add(row.id)
    }
    await db.tasks.bulkDelete(tasks.filter((t) => !usedT.has(t.id) && !yoursT(t)).map((t) => t.id))

    // ---- Events
    const mine = events.filter((e) => e.memoryId === memoryId)
    const others = events.filter((e) => e.memoryId !== memoryId)
    const usedE = new Set<string>()
    for (const f of found.dates) {
      const free = mine.filter((e) => !usedE.has(e.id))
      const hit = free.find((e) => sameItem(e.what, f.what))
        ?? free.find((e) => yoursE(e) && day(e.date) === day(f.date) && same(e.what, f.what))
      if (hit) {
        usedE.add(hit.id)
        if (!yoursE(hit)) await db.events.update(hit.id, { what: f.what, date: f.date, updatedAt: now })
        continue
      }
      // The same event already saved from another note: one event, not two
      if (others.some((e) => day(e.date) === day(f.date) && sameItem(e.what, f.what))) continue
      const row: CalEvent = { id: uid(), memoryId, date: f.date, what: f.what, createdAt: now, updatedAt: now }
      await db.events.add(row)
      usedE.add(row.id)
    }
    await db.events.bulkDelete(mine.filter((e) => !usedE.has(e.id) && !yoursE(e)).map((e) => e.id))
  })
}

/** Add one task / event by hand (a photo suggestion's Add). Marked as yours. */
export async function addTask(memoryId: string, t: ExtractedTask) {
  const now = Date.now()
  await db.tasks.add({ id: uid(), memoryId, text: t.text, owner: t.owner, person: t.person, due: t.due, added: true, createdAt: now, updatedAt: now })
}
export async function addEvent(memoryId: string, d: FoundDate) {
  const now = Date.now()
  await db.events.add({ id: uid(), memoryId, date: d.date, what: d.what, added: true, createdAt: now, updatedAt: now })
}

/** Check or uncheck a task */
export function setTaskDone(id: string, done: boolean) {
  return db.tasks.update(id, { done: done ? Date.now() : undefined, updatedAt: Date.now() })
}

/** Change a task (check-in answers) */
export async function patchTask(id: string, patch: (t: Task) => Partial<Task>) {
  await db.transaction('rw', db.tasks, async () => {
    const t = await db.tasks.get(id)
    if (t) await db.tasks.update(id, { ...patch(t), updatedAt: Date.now() })
  })
}

/** A note's own tasks and events (note page, note cards, Ask sources) */
export async function plansOf(memoryId: string) {
  const [tasks, events] = await Promise.all([
    db.tasks.where('memoryId').equals(memoryId).toArray(),
    db.events.where('memoryId').equals(memoryId).toArray(),
  ])
  tasks.sort((a, b) => a.createdAt - b.createdAt)
  events.sort((a, b) => a.date.localeCompare(b.date))
  return { tasks, events }
}

/** Delete a note with its tasks and events. Returns a function that puts everything back (Undo). */
export async function deleteMemory(id: string) {
  let saved: { m?: Memory; tasks: Task[]; events: CalEvent[] } = { tasks: [], events: [] }
  await db.transaction('rw', db.memories, db.tasks, db.events, async () => {
    const [m, tasks, events] = await Promise.all([
      db.memories.get(id),
      db.tasks.where('memoryId').equals(id).toArray(),
      db.events.where('memoryId').equals(id).toArray(),
    ])
    saved = { m, tasks, events }
    await db.memories.delete(id)
    await db.tasks.bulkDelete(tasks.map((t) => t.id))
    await db.events.bulkDelete(events.map((e) => e.id))
  })
  return () => db.transaction('rw', db.memories, db.tasks, db.events, async () => {
    if (saved.m) await db.memories.put(saved.m)
    await db.tasks.bulkPut(saved.tasks)
    await db.events.bulkPut(saved.events)
  })
}
