/**
 * Tasks and events live in their own tables (db.tasks / db.events). Each row points back to its note.
 *
 * The AI only PROPOSES items; the rules here decide, whatever it answers. When a note is read again (an edit, or Re-analyze):
 *   - The AI is told what the note already has (knownItems) and says which one each item is. Items are also matched by words here.
 *   - An item that is already saved is never added twice. Once a row is yours (checked off, moved, answered in the
 *     check-in, or added from a suggestion) it is never changed. One you haven't touched gets the fresher wording / date,
 *     but a missing date or detail never erases the saved one.
 *   - The note's words did NOT change: nothing is added or removed. Something new is only a suggestion (Add / x).
 *   - The words changed: new items are added, and rows you never touched that the note no longer mentions are removed (with Undo).
 *   - Something you deleted or dismissed stays away.
 */
import { db } from '../db'
import type { CalEvent, CheckinRecord, ExtractedTask, FoundDate, Memory, RemovedPlan, Task } from '../types'
import type { Found } from './aiTasks'
import { cleanDate, splitTask, uid } from './format'
import { sameItem, sameTitle, sameWithDetail } from './plans'
import { dismissed, eventCheckKey, refOf, taskCheckKey } from './planKeys'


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

/** One line of the "already saved" list the AI gets when it reads a note again */
export interface KnownItem {
  /** What the AI answers with: T1, E1, X1 */
  id: string
  kind: 'task' | 'event'
  text: string
  day?: string
  state: string
  /** The saved row's check-in key, or GONE / DISMISSED */
  ref: string
}
const GONE = 'gone', DISMISSED = 'dismissed'

/** A saved task / event as the matching below sees it */
interface Row {
  key: string
  kind: 'task' | 'event'
  text: string
  /** Its day, and the one it had before you moved it (or the one you moved it to) */
  days: string[]
  yours: boolean
  /** Checked off / answered: a different day is then another item (next month's bill) */
  settled: boolean
  task?: Task
  event?: CalEvent
}

/** The tasks and events a note already has. An event shared with other notes counts too. */
async function rowsOf(memoryId: string): Promise<Row[]> {
  const [tasks, events, recs] = await Promise.all([
    db.tasks.where('memoryId').equals(memoryId).toArray(),
    db.events.filter((e) => notesOf(e).includes(memoryId)).toArray(),
    db.checkins.toArray(),
  ])
  const rec = new Map(recs.map((r) => [r.id, r]))
  const days = (...list: Array<string | null | undefined>) => [...new Set(list.flatMap((d) => (d ? [d.slice(0, 10)] : [])))]
  return [
    ...tasks.map((t): Row => {
      const key = taskCheckKey(t.id)
      return { key, kind: 'task', text: t.text, days: days(t.movedFrom, t.due), yours: !!(t.done || t.movedFrom || t.added || rec.has(key)), settled: !!t.done, task: t }
    }),
    ...events.map((e): Row => {
      const key = eventCheckKey(e.id)
      const r = rec.get(key)
      return { key, kind: 'event', text: e.what, days: days(e.date, r?.moveTo, r?.prev?.moveTo), yours: !!(e.added || r), settled: !!r && r.outcome !== 'moved', event: e }
    }),
  ]
}

/** What the AI is told about a note it read before: what is saved from it, and what you removed or dismissed */
export async function knownItems(m: Memory): Promise<KnownItem[]> {
  const rows = await rowsOf(m.id)
  const n = { T: 0, E: 0, X: 0 }
  const no = (kind: 'task' | 'event', text: string, ref: string, date?: string): KnownItem =>
    ({ id: `X${++n.X}`, kind, text, day: day(date), state: 'removed by the writer', ref })
  return [
    ...rows.map((r): KnownItem => ({
      id: r.kind === 'task' ? `T${++n.T}` : `E${++n.E}`, kind: r.kind, text: r.text, day: r.days[0], state: r.settled ? 'done' : 'open', ref: r.key,
    })),
    ...(m.removedPlans ?? []).map((x) => no(x.kind, x.text, GONE, x.date)),
    ...(['task', 'event'] as const).flatMap((kind) => dismissed(m.ai?.handled ?? [], kind).map((text) => no(kind, text, DISMISSED))),
  ]
}

interface Item { kind: 'task' | 'event'; text: string; day?: string; auto: boolean; ref?: string; t?: ExtractedTask; d?: FoundDate }

const sameDay = (x: Item, r: Row) => (x.day ? r.days.includes(x.day) : !r.days.length)
const otherDay = (x: Item, r: Row) => !!x.day && r.days.length > 0 && !r.days.includes(x.day)

/**
 * Which saved row is each found item?
 * First what the AI said (ref). Then by words, the surest matches first and for ALL items, so an item can't take another one's row.
 * unsure = the AI says it is a finished item, but the day is different: you decide.
 */
function pair(items: Item[], rows: Row[]) {
  const match = new Map<Item, Row>()
  const unsure = new Set<Item>()
  const left = new Set(rows)
  const byKey = new Map(rows.map((r) => [r.key, r]))
  const said = items.flatMap((x) => { const r = x.ref && byKey.get(x.ref); return r ? [{ x, r }] : [] })
  for (const { x, r } of said.sort((a, b) => +sameDay(b.x, b.r) - +sameDay(a.x, a.r))) {
    // A finished item with another day, or a second item with another day for the same row: may be a separate thing
    if (otherDay(x, r) && (r.settled || !left.has(r))) { unsure.add(x); continue }
    match.set(x, r)
    left.delete(r)
  }
  const kind = (x: Item, r: Row) => x.kind === r.kind
  const tests: Array<(x: Item, r: Row) => boolean> = [
    (x, r) => kind(x, r) && sameDay(x, r) && sameItem(x.text, r.text),
    (x, r) => kind(x, r) && sameDay(x, r) && sameTitle(x.text, r.text),
    (x, r) => kind(x, r) && !(r.settled && otherDay(x, r)) && sameItem(x.text, r.text),
    (x, r) => kind(x, r) && !otherDay(x, r) && sameTitle(x.text, r.text),
    (x, r) => kind(x, r) && r.yours && sameDay(x, r) && sameWithDetail(x.text, r.text),
    // The AI now calls a task an event, or the other way around
    (x, r) => !kind(x, r) && !otherDay(x, r) && sameTitle(x.text, r.text),
  ]
  for (const test of tests) for (const x of items) {
    if (match.has(x) || unsure.has(x)) continue
    const hit = [...left].find((r) => test(x, r))
    if (hit) { match.set(x, hit); left.delete(hit) }
  }
  return { match, unsure }
}

/** New date, but never lose what is saved: no date keeps the old one, no time keeps the old time */
const keepDate = (now: string | undefined, was: string | undefined) =>
  !now ? was : was?.includes('T') && !now.includes('T') && day(was) === now ? was : now

/** New words, but never lose the details in parentheses. The note didn't change = the one with more details stays. */
function keepDetails(now: string, was: string, changed: boolean) {
  const [a, b] = [splitTask(now), splitTask(was)]
  if (!b.details.length || (changed ? a.details.length > 0 : a.details.length >= b.details.length)) return now
  return `${a.title} (${b.details.join(', ')})`
}

export interface SaveResult {
  /** Not saved: you Add or dismiss them on the note */
  photoTasks: ExtractedTask[]
  photoDates: FoundDate[]
  /** Untouched items the edited note no longer mentions, now deleted */
  dropped: { texts: string[]; undo: () => Promise<unknown> } | null
}

/**
 * Save what the AI found in a note (see the rules at the top of this file).
 * changed = the note's words are new since the AI last read it. photoOnly = the note has no words of yours.
 */
export async function saveFound(memoryId: string, found: Pick<Found, 'tasks' | 'dates'>, { changed, photoOnly }: { changed: boolean; photoOnly: boolean }): Promise<SaveResult> {
  const now = Date.now()
  const out: SaveResult = { photoTasks: [], photoDates: [], dropped: null }
  await db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, async () => {
    const note = await db.memories.get(memoryId)
    if (!note) return // deleted while the AI was reading it
    const rows = await rowsOf(memoryId)
    const others = await db.events.filter((e) => !notesOf(e).includes(memoryId)).toArray()
    const items: Item[] = [
      ...found.tasks.map((x): Item => ({ kind: 'task', text: x.t.text, day: day(x.t.due), auto: x.auto, ref: x.ref, t: x.t })),
      ...found.dates.map((x): Item => ({ kind: 'event', text: x.d.what, day: day(x.d.date), auto: x.auto, ref: x.ref, d: x.d })),
    ].sort((a, b) => +b.auto - +a.auto) // your own words choose their row first
    const { match, unsure } = pair(items, rows)
    const deleted = (x: Item) => x.ref === GONE || (!!x.ref && !unsure.has(x) && x.ref !== DISMISSED) // the last: deleted while the AI was reading
      || (note.removedPlans ?? []).some((p) => sameTitle(p.text, x.text) && (!x.day || day(p.date) === x.day)) // another day = next month's bill, not the one you deleted
    const saidNo = (x: Item) => x.ref === DISMISSED || dismissed(note.ai?.handled ?? [], x.kind).some((text) => sameTitle(text, x.text))

    const used = new Set<string>()
    // A little later each, so they stay in the order you said them
    for (const [i, x] of items.entries()) {
      const r = match.get(x)
      if (r) {
        const again = used.has(r.key)
        used.add(r.key)
        // Only its own kind of row, only once, and never one that is yours or another note's
        if (again || r.yours || r.kind !== x.kind) continue
        if (r.task && x.t) {
          await db.tasks.update(r.task.id, {
            text: keepDetails(x.t.text, r.task.text, changed), owner: x.t.owner,
            person: x.t.person ?? (x.t.owner === r.task.owner ? r.task.person : undefined), due: keepDate(x.t.due, r.task.due), updatedAt: now,
          })
        } else if (r.event?.memoryId === memoryId && x.d) {
          await db.events.update(r.event.id, { what: x.d.what, date: keepDate(x.d.date, r.event.date)!, updatedAt: now })
        }
        continue
      }
      if (deleted(x)) continue
      const no = saidNo(x)
      // The same event already saved from another note: one event, not two
      const shared = x.d && x.auto ? others.find((e) => day(e.date) === x.day && sameItem(e.what, x.text)) : undefined
      if (shared) {
        used.add(eventCheckKey(shared.id))
        shared.alsoIn = [...(shared.alsoIn ?? []), memoryId]
        await db.events.update(shared.id, { alsoIn: shared.alsoIn })
      } else if (x.auto && changed && !unsure.has(x) && !(photoOnly && no)) {
        if (x.t) await db.tasks.add({ id: uid(), memoryId, text: x.t.text, owner: x.t.owner, person: x.t.person, due: x.t.due, createdAt: now + i, updatedAt: now })
        else await db.events.add({ id: uid(), memoryId, date: x.d!.date, what: x.d!.what, createdAt: now, updatedAt: now })
      } else if (!no) {
        const why = x.auto && { again: true }
        if (x.t) out.photoTasks.push({ ...x.t, ...why })
        else out.photoDates.push({ ...x.d!, ...why })
      }
    }
    // Same note, same words: nothing it already gave you goes away
    if (!changed) {
      if (!items.length) Object.assign(out, { photoTasks: note.ai?.photoTasks ?? [], photoDates: note.ai?.photoDates ?? [] })
      return
    }
    const gone = rows.filter((r) => !used.has(r.key) && !r.yours)
    const goneTasks = gone.flatMap((r) => r.task ?? [])
    const goneEvents = gone.flatMap((r) => (r.event?.memoryId === memoryId ? r.event : []))
    await db.tasks.bulkDelete(goneTasks.map((t) => t.id))
    await letGo(goneEvents)
    // An event that moved to another note isn't gone
    const left = await db.events.bulkGet(goneEvents.map((e) => e.id))
    const lostEvents = goneEvents.filter((_, i) => !left[i])
    if (goneTasks.length || lostEvents.length) {
      out.dropped = {
        texts: [...goneTasks.map((t) => splitTask(t.text).title), ...lostEvents.map((e) => e.what)],
        // Back because you said so: yours from now on
        undo: () => db.transaction('rw', db.memories, db.tasks, db.events, async () => {
          if (!(await db.memories.get(memoryId))) return
          await db.tasks.bulkPut(goneTasks.map((t) => ({ ...t, added: true })))
          await db.events.bulkPut(lostEvents.map((e) => ({ ...e, alsoIn: [], added: true })))
        }),
      }
    }
    // Another note's event that this note no longer mentions
    for (const r of rows) {
      if (r.event && r.event.memoryId !== memoryId && !used.has(r.key)) await db.events.update(r.event.id, { alsoIn: r.event.alsoIn!.filter((x) => x !== memoryId) })
    }
  })
  return out
}

/**
 * Delete one task / event. Its note stays and remembers it, so reading the note again doesn't bring it back.
 * (One made by hand IS its note: delete that with deleteMemory.) Returns Undo.
 */
export async function deletePlan(kind: 'task' | 'event', id: string): Promise<() => Promise<unknown>> {
  const key = kind === 'task' ? taskCheckKey(id) : eventCheckKey(id)
  return db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, async () => {
    const task = kind === 'task' ? await db.tasks.get(id) : undefined
    const event = kind === 'event' ? await db.events.get(id) : undefined
    const answer = await db.checkins.get(key)
    const plan: RemovedPlan | undefined = task ? { id, kind, text: task.text, date: task.movedFrom ?? task.due, task, answer }
      : event ? { id, kind, text: event.what, date: event.date, event, answer } : undefined
    if (!plan) return async () => {}
    const notes = task ? [task.memoryId] : notesOf(event!)
    await (task ? db.tasks.delete(id) : db.events.delete(id))
    await db.checkins.delete(key)
    await db.memories.where('id').anyOf(notes).modify((m) => { m.removedPlans = [...(m.removedPlans ?? []), plan] })
    return () => restorePlan(notes[0], id)
  })
}

/** Put a deleted task / event back, as it was (Undo, or Restore on the note) */
export function restorePlan(memoryId: string, id: string) {
  return db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, async () => {
    const plan = (await db.memories.get(memoryId))?.removedPlans?.find((x) => x.id === id)
    if (!plan) return // already back
    const now = Date.now()
    // An event other notes mention too comes back for all of them that still exist
    const notes = plan.event ? (await db.memories.where('id').anyOf(notesOf(plan.event)).primaryKeys()) : [memoryId]
    await db.memories.where('id').anyOf(notes).modify((m) => { m.removedPlans = m.removedPlans?.filter((x) => x.id !== id) })
    if (plan.kind === 'task') {
      await db.tasks.put(plan.task ?? { id, memoryId, text: plan.text, owner: 'me', due: plan.date, createdAt: now, updatedAt: now })
    } else if (plan.event) {
      const own = notes.includes(plan.event.memoryId) ? plan.event.memoryId : memoryId
      await db.events.put({ ...plan.event, memoryId: own, ...(plan.event.alsoIn && { alsoIn: notes.filter((x) => x !== own) }) })
    } else await db.events.put({ id, memoryId, date: plan.date ?? '', what: plan.text, createdAt: now, updatedAt: now })
    if (plan.answer) await db.checkins.put(plan.answer)
  })
}

/** The note's deleted items worth offering back: not the ones it still has (you deleted a copy) */
export const restorable = (m: Memory, tasks: Task[], events: CalEvent[]) => (m.removedPlans ?? []).filter((p) => {
  const have = p.kind === 'task' ? tasks.map((t) => [t.text, t.movedFrom ?? t.due]) : events.map((e) => [e.what, e.date])
  return !have.some(([text, date]) => sameTitle(text!, p.text) && (!p.date || !date || day(date) === day(p.date)))
})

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

/** Delete a note with its tasks, events and their check-in answers (an event another note also mentions stays, with that note). Returns a function that puts everything back (Undo). */
export async function deleteMemory(id: string) {
  /** events = this note's own, and other notes' events that it also mentions */
  let saved: { m?: Memory; tasks: Task[]; events: CalEvent[]; answers: CheckinRecord[] } = { tasks: [], events: [], answers: [] }
  await db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, async () => {
    const [m, tasks, events] = await Promise.all([
      db.memories.get(id),
      db.tasks.where('memoryId').equals(id).toArray(),
      db.events.filter((e) => notesOf(e).includes(id)).toArray(),
    ])
    await db.memories.delete(id)
    await db.tasks.bulkDelete(tasks.map((t) => t.id))
    await letGo(events.filter((e) => e.memoryId === id))
    // An event that moved to another note keeps its answer
    const left = await db.events.bulkGet(events.map((e) => e.id))
    const goneKeys = [...tasks.map((t) => taskCheckKey(t.id)), ...events.filter((_, i) => !left[i]).map((e) => eventCheckKey(e.id))]
    const answers = (await db.checkins.bulkGet(goneKeys)).flatMap((r) => r ?? [])
    await db.checkins.bulkDelete(goneKeys)
    saved = { m, tasks, events, answers }
  })
  return () => db.transaction('rw', db.memories, db.tasks, db.events, db.checkins, async () => {
    if (saved.m) await db.memories.put(saved.m)
    await db.tasks.bulkPut(saved.tasks)
    if (saved.m) for (const e of saved.events) await comeBack(e, id, saved.events)
    // Only for what is really back: an event can come back as another note's copy, which has its own answer
    for (const r of saved.answers) {
      const row = r.kind === 'task' ? await db.tasks.get(refOf(r.id)) : await db.events.get(refOf(r.id))
      if (row) await db.checkins.put(r)
    }
  })
}
