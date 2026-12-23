/**
 * Daily check-in: swipe cards for today's tasks and events (spec: docs/Daily Check-in Feature.docx).
 *
 * The AI already found the tasks/events when the note was saved; this file only reads them,
 * so it works offline and never calls the AI.
 *
 * When a card is ready:
 *   - has a time ("7:30 PM")  -> 1 hour after that time
 *   - only a day ("mamaya")   -> the check-in hour (6 PM by default, Settings)
 *   - overdue                 -> any time (only the last OVERDUE_DAYS days, so old notes don't flood the stack)
 * Tasks with no date never get a card.
 */
import { addDays, format, parseISO, subDays } from 'date-fns'
import { db, getSetting } from '../db'
import type { CalEvent, CheckinOutcome, CheckinRecord, Task } from '../types'
import { cleanDate, dayKey } from './format'
import { taskIsEvent } from './plans'
import { movedDate } from './upcoming'
import { eventCheckKey, refOf, taskCheckKey } from './planKeys'
import { patchTask } from './planStore'

export const OVERDUE_DAYS = 7
export interface CheckinPrefs { on: boolean; hour: number }
export const DEFAULT_CHECKIN: CheckinPrefs = { on: true, hour: 18 }
export const getCheckinPrefs = async () => ({ ...DEFAULT_CHECKIN, ...(await getSetting<Partial<CheckinPrefs>>('checkin', {})) })

export interface CheckItem {
  key: string
  kind: 'task' | 'event'
  text: string
  memoryId: string
  /** Current date (yyyy-MM-dd or yyyy-MM-ddTHH:mm), after any move */
  due: string
  /** When the card may show (ms) */
  ready: number
  overdue: boolean
  /** Task: who it's for (someone promised it) */
  person?: string
  /** Event: the date it had before it was moved */
  movedFrom?: string
}


export function readyAt(due: string, hour: number) {
  if (due.includes('T')) return parseISO(due).getTime() + 60 * 60 * 1000
  const d = parseISO(due.slice(0, 10))
  d.setHours(hour, 0, 0, 0)
  return d.getTime()
}


const FINAL: CheckinOutcome[] = ['went', 'missed', 'cancelled']

/** Everything the check-in needs, worked out for "now" */
export async function computeCheckin(now = Date.now()) {
  // All reads start together, straight from the database: an await on anything else first would stop
  // useLiveQuery from noticing later changes (the cards would not update after an answer)
  const [prefRow, savedTasks, savedEvents, recs] = await Promise.all([
    db.settings.get('checkin'),
    db.tasks.toArray(),
    db.events.toArray(),
    db.checkins.toArray(),
  ])
  return checkinAt({ prefs: prefRow?.value as Partial<CheckinPrefs> | undefined, tasks: savedTasks, events: savedEvents, checkins: recs }, now)
}

/** The same from rows already read, for any moment (reminderPlan.ts asks it about the coming days) */
export function checkinAt({ prefs, tasks: savedTasks, events: savedEvents, checkins: recs }: { prefs?: Partial<CheckinPrefs>; tasks: Task[]; events: CalEvent[]; checkins: CheckinRecord[] }, now: number) {
  const tasks = savedTasks.map((t) => ({ ...t, due: cleanDate(t.due) }))
  const events = savedEvents.map((e) => ({ ...e, date: cleanDate(e.date) ?? '' })) // '' = not a real day
  const { hour } = { ...DEFAULT_CHECKIN, ...prefs }
  const today = dayKey(now)
  const from = dayKey(subDays(now, OVERDUE_DAYS))
  const rec = new Map(recs.map((r) => [r.id, r]))
  const pending: CheckItem[] = []
  const later: CheckItem[] = []
  const place = (x: CheckItem) => {
    const day = x.due.slice(0, 10)
    if (day < from) return
    if (x.ready <= now) pending.push(x)
    else if (day === today) later.push(x)
  }

  for (const t of tasks) {
    if (t.done || !t.due) continue
    const key = taskCheckKey(t.id)
    const r = rec.get(key)
    // Skipped today: not again today (it comes back tomorrow while it's still open)
    if (r?.outcome === 'skip' && r.day === today) continue
    const ready = readyAt(t.due, hour)
    place({ key, kind: 'task', text: t.text, memoryId: t.memoryId, due: t.due, ready, overdue: t.due.slice(0, 10) < today, person: t.owner === 'other' ? t.person ?? 'Someone' : undefined })
  }

  for (const e of events) {
    const key = eventCheckKey(e.id)
    // Same thing already a task that day: the task's card covers it (like the Events page)
    if (tasks.some((t) => t.due?.slice(0, 10) === e.date.slice(0, 10) && taskIsEvent(t.text, e.what))) continue
    const r = rec.get(key)
    if (r && FINAL.includes(r.outcome)) continue
    let due = e.date
    if (r?.outcome === 'moved') {
      if (!r.moveTo) continue // "Hindi ko pa alam": waits under "Needs a date"
      due = movedDate(e.date, r.moveTo)
    }
    if (!due) continue // waits under "Needs a date"
    const ready = readyAt(due, hour)
    // Moved and already asked again after the new time? (answeredAt is before the new ready time otherwise)
    if (r?.outcome === 'moved' && r.answeredAt >= ready) continue
    place({ key, kind: 'event', text: e.what, memoryId: e.memoryId, due, ready, overdue: due.slice(0, 10) < today, movedFrom: r?.outcome === 'moved' ? e.date || undefined : undefined })
  }

  // Oldest first, so overdue things come before today's
  pending.sort((a, b) => a.ready - b.ready)
  later.sort((a, b) => a.ready - b.ready)
  // Only answers that still hold. A task unticked on the Tasks page (or moved back to today) is waiting again,
  // so its old answer would show the same thing twice. One whose task or event was deleted doesn't show.
  const waiting = new Set([...pending, ...later].map((x) => x.key))
  const taskOf = new Map(tasks.map((t) => [taskCheckKey(t.id), t]))
  const eventKeys = new Set(events.map((e) => eventCheckKey(e.id)))
  const holds = (r: CheckinRecord) => {
    if (waiting.has(r.id)) return false
    const t = taskOf.get(r.id)
    return t ? (r.outcome === 'done') === !!t.done : eventKeys.has(r.id)
  }
  const answeredToday = recs.filter((r) => r.day === today && holds(r)).sort((a, b) => b.answeredAt - a.answeredAt)
  return { pending, later, answeredToday, hour }
}

export type CheckinData = Awaited<ReturnType<typeof computeCheckin>>

/** Save an answer. Returns the saved record (pass it to undoAnswer to take it back). */
export async function answer(x: CheckItem, outcome: CheckinOutcome, moveTo?: string | null): Promise<CheckinRecord> {
  const now = Date.now()
  const prev = await db.checkins.get(x.key)
  const r: CheckinRecord = {
    id: x.key, kind: x.kind, memoryId: x.memoryId, text: x.text, outcome, answeredAt: now, day: dayKey(now),
    prev: prev ? { ...prev, prev: undefined } : undefined,
  }
  if (x.kind === 'task') {
    if (outcome === 'done') await patchTask(refOf(x.key), () => ({ done: now }))
    if (outcome === 'tomorrow') {
      const tomorrow = dayKey(addDays(now, 1))
      r.fromDue = x.due
      await patchTask(refOf(x.key), (t) => ({ due: x.due.includes('T') ? `${tomorrow}${x.due.slice(10)}` : tomorrow, movedFrom: t.movedFrom ?? x.due }))
    }
  } else if (outcome === 'moved') {
    r.moveTo = moveTo ?? null
  }
  await db.checkins.put(r)
  return r
}

/** Take an answer back: the card is due again */
export async function undoAnswer(r: CheckinRecord) {
  if (r.kind === 'task' && r.outcome === 'done') await patchTask(refOf(r.id), () => ({ done: undefined }))
  if (r.kind === 'task' && r.outcome === 'tomorrow' && r.fromDue) {
    await patchTask(refOf(r.id), (t) => ({ due: r.fromDue, movedFrom: t.movedFrom === r.fromDue ? undefined : t.movedFrom }))
  }
  if (r.prev) await db.checkins.put(r.prev)
  else await db.checkins.delete(r.id)
}

export const OUTCOME_LABEL: Record<CheckinOutcome, string> = {
  done: 'Done', skip: 'Skipped', tomorrow: 'Tomorrow',
  went: 'Pumunta', missed: 'Hindi pumunta', moved: 'Na-reschedule', cancelled: 'Hindi natuloy',
}

export function describe(r: CheckinRecord) {
  if (r.outcome === 'moved') return r.moveTo ? `Moved to ${format(parseISO(r.moveTo), 'MMM d')}` : 'Moved · no date yet'
  return OUTCOME_LABEL[r.outcome]
}
