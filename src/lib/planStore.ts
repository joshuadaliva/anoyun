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
import { cleanDate, uid } from './format'
import { sameItem, sameWithDetail } from './plans'
import { eventCheckKey, taskCheckKey } from './planKeys'


const day = (s?: string) => s?.slice(0, 10)

/** These events' own note is gone or no longer mentions them: move each to another note that does, or delete it */
async function letGo(events: CalEvent[]) {
  for (const e of events) {
    const notes = (await db.memories.bulkGet(e.alsoIn ?? [])).flatMap((m) => (m && m.id !== e.memoryId ? [m.id] : []))
    if (notes.length) await db.events.update(e.id, { memoryId: notes[0], alsoIn: notes.slice(1), updatedAt: Date.now() })
    else await db.events.delete(e.id)
  }
}

/** Every note that mentions this event, its own note first */
const notesOf = (e: CalEvent) => [e.memoryId, ...(e.alsoIn ?? [])]

/**
 * Undo of a delete: note `id` mentions event `e` again (e = the event as it was before the delete).
 * all = every event the note had, so two of its own are never joined.
 * Things may have changed in between (another note was read, deleted or restored), so this joins what's there now.
 */
async function comeBack(e: CalEvent, id: string, all: CalEvent[]) {
  const cur = await db.events.get(e.id)
  if (cur) {
    const others = notesOf(cur).filter((x) => x !== id)
    if (e.memoryId !== id) {
      if (!notesOf(cur).includes(id)) await db.events.update(cur.id, { alsoIn: others.slice(1).concat(id) })
      return
    }
    const changed = cur.date !== e.date || cur.what !== e.what // read again meanwhile: keep the newer details
    await db.events.put({ ...e, ...(changed && { date: cur.date, what: cur.what, updatedAt: cur.updatedAt }), ...((e.alsoIn || others.length) && { alsoIn: others }) })
    return
  }
  // It was removed, so no other note from before still mentions it
  const mine: CalEvent = { ...e, memoryId: id, ...(e.alsoIn && { alsoIn: [] }) }
  const twin = (await db.events.toArray()).find((x) => !all.some((a) => a.id === x.id) && day(x.date) === day(e.date) && sameItem(x.what, e.what))
  if (!twin) await db.events.put(mine)
  else if (notesOf(twin).includes(id)) return // already counted there
  else if (twin.added || await db.checkins.get(eventCheckKey(twin.id))) await db.events.update(twin.id, { alsoIn: [...(twin.alsoIn ?? []), id] })
  else {
    await db.events.delete(twin.id)
    await db.events.put({ ...mine, alsoIn: notesOf(twin) })
  }
}

/**
 * Which saved row is each found item? The surest matches are taken first, for ALL items, so an item can't take
 * another one's row: 1. same words and day, 2. same words, 3. (only a row that's yours) same day with one more detail.
 */
function pair<F, R>(found: F[], rows: R[], f: (x: F) => [string, string?], r: (x: R) => [string, string?], yours: (x: R) => boolean) {
  const out = new Map<F, R>()
  const left = new Set(rows)
  const tests: Array<(x: F, y: R) => boolean> = [
    (x, y) => f(x)[1] === r(y)[1] && sameItem(f(x)[0], r(y)[0]),
    (x, y) => sameItem(f(x)[0], r(y)[0]),
    (x, y) => yours(y) && f(x)[1] === r(y)[1] && sameWithDetail(f(x)[0], r(y)[0]),
  ]
  for (const test of tests) for (const x of found) {
    if (out.has(x)) continue
    const hit = [...left].find((y) => test(x, y))
    if (hit) { out.set(x, hit); left.delete(hit) }
  }
  return out
}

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
    const taskRow = pair(found.tasks, tasks, (f) => [f.text, day(f.due)], (t) => [t.text, day(t.movedFrom ?? t.due)], yoursT)
    for (const f of found.tasks) {
      const hit = taskRow.get(f)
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
    const eventRow = pair(found.dates, mine, (f) => [f.what, day(f.date)], (e) => [e.what, day(e.date)], yoursE)
    for (const f of found.dates) {
      const hit = eventRow.get(f)
      if (hit) {
        usedE.add(hit.id)
        if (!yoursE(hit)) await db.events.update(hit.id, { what: f.what, date: f.date, updatedAt: now })
        continue
      }
      // The same event already saved from another note: one event, not two
      const shared = others.find((e) => day(e.date) === day(f.date) && sameItem(e.what, f.what))
      if (shared) {
        usedE.add(shared.id)
        if (!shared.alsoIn?.includes(memoryId)) await db.events.update(shared.id, { alsoIn: [...(shared.alsoIn ?? []), memoryId] })
        continue
      }
      const row: CalEvent = { id: uid(), memoryId, date: f.date, what: f.what, createdAt: now, updatedAt: now }
      await db.events.add(row)
      usedE.add(row.id)
    }
    await letGo(mine.filter((e) => !usedE.has(e.id) && !yoursE(e)))
    // Another note's event that this note no longer mentions
    for (const e of others) {
      if (e.alsoIn?.includes(memoryId) && !usedE.has(e.id)) await db.events.update(e.id, { alsoIn: e.alsoIn.filter((x) => x !== memoryId) })
    }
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

/** A note's own tasks and events (note page, note cards, Ask sources). An event without a real day waits on the Events page ("Needs a date"). */
export async function plansOf(memoryId: string) {
  const [savedTasks, savedEvents] = await Promise.all([
    db.tasks.where('memoryId').equals(memoryId).toArray(),
    db.events.where('memoryId').equals(memoryId).toArray(),
  ])
  const tasks = savedTasks.map((t) => ({ ...t, due: cleanDate(t.due) }))
  const events = savedEvents.flatMap((e) => { const date = cleanDate(e.date); return date ? [{ ...e, date }] : [] })
  tasks.sort((a, b) => a.createdAt - b.createdAt)
  events.sort((a, b) => a.date.localeCompare(b.date))
  return { tasks, events }
}

/** Delete a note with its tasks and events (an event another note also mentions stays, with that note). Returns a function that puts everything back (Undo). */
export async function deleteMemory(id: string) {
  /** events = this note's own, and other notes' events that it also mentions */
  let saved: { m?: Memory; tasks: Task[]; events: CalEvent[] } = { tasks: [], events: [] }
  await db.transaction('rw', db.memories, db.tasks, db.events, async () => {
    const [m, tasks, events] = await Promise.all([
      db.memories.get(id),
      db.tasks.where('memoryId').equals(id).toArray(),
      db.events.filter((e) => notesOf(e).includes(id)).toArray(),
    ])
    saved = { m, tasks, events }
    await db.memories.delete(id)
    await db.tasks.bulkDelete(tasks.map((t) => t.id))
    await letGo(events.filter((e) => e.memoryId === id))
  })
  return () => db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, async () => {
    if (saved.m) await db.memories.put(saved.m)
    await db.tasks.bulkPut(saved.tasks)
    if (saved.m) for (const e of saved.events) await comeBack(e, id, saved.events)
  })
}
