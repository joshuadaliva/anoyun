/**
 * Which reminders there should be, worked out from what is saved. Nothing here talks to the phone: lib/reminders.ts
 * compares this list with what the phone has waiting, so an edit, done, move, delete, Undo or restore needs no code of its own.
 *
 *   - Task or event with a time -> that time, or earlier (Settings). Written down too late for "earlier": at the time itself.
 *   - Only a day, and debts     -> together in one reminder in the morning of that day
 *   - Parking                   -> 10 minutes before the timer ends
 *   - Daily check-in            -> at the check-in hour, on days when there is something to check
 *   - "Remind me" on a note     -> the time you picked
 */
import { addDays, format, isToday, isTomorrow, parseISO } from 'date-fns'
import type { CalEvent, CheckinRecord, Debt, Memory, Parking, Task } from '../types'
import { checkinAt, DEFAULT_CHECKIN, type CheckinPrefs } from './checkin'
import { cleanDate, dayKey, splitTask, time } from './format'
import { eventCheckKey, taskCheckKey } from './planKeys'
import { taskIsEvent } from './plans'
import { movedDate } from './upcoming'

export interface ReminderPrefs {
  tasks: boolean
  events: boolean
  debts: boolean
  parking: boolean
  checkin: boolean
  /** Minutes before the time */
  taskEarly: number
  eventEarly: number
  /** When the day's things without a time are reminded */
  hour: number
}
export const DEFAULT_REMINDERS: ReminderPrefs = { tasks: true, events: true, debts: true, parking: true, checkin: true, taskEarly: 0, eventEarly: 60, hour: 8 }

export interface ReminderRows {
  prefs?: Partial<ReminderPrefs>
  checkinPrefs?: Partial<CheckinPrefs>
  tasks: Task[]
  events: CalEvent[]
  checkins: CheckinRecord[]
  debts: Debt[]
  parking: Parking[]
  /** Only the ones with remindAt are needed */
  notes: Memory[]
}

export interface Reminder {
  /** Stays the same while the time or the words change */
  key: string
  at: number
  /** A time you chose: on the minute, with the alarm clock timer */
  exact: boolean
  title: string
  body: string
  /** The page it opens, or CHECKIN */
  path: string
  /** What it is about: "task:<id>", "event:<id>", "debt:<id>", "parking:<id>", "note:<id>" */
  about: string[]
}

export const CHECKIN = 'checkin'
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** The phone allows 500 waiting alarms. The rest get their turn when the app is opened again. */
export const MOST = 100
/** Days ahead for the check-in, in case the app isn't opened */
const CHECKIN_DAYS = 14
const PARKING_EARLY = 10

/** "today at 3:00 PM", "Fri, Dec 26 at 8:00 AM" */
export const whenText = (at: number) => `${isToday(at) ? 'today' : isTomorrow(at) ? 'tomorrow' : format(at, 'EEE, MMM d')} at ${time(at)}`

/** Earlier, unless it was only written down after that: then at the time itself */
const early = (due: number, minutes: number, written: number) => (due - minutes * MINUTE <= written + MINUTE / 2 ? due : due - minutes * MINUTE)

/** Every reminder still to come, soonest first, and the ones of the last day that are still open (at <= now) */
export function planReminders(rows: ReminderRows, now = Date.now()): Reminder[] {
  const prefs = { ...DEFAULT_REMINDERS, ...rows.prefs }
  const list: Reminder[] = []
  /** Things with only a day, per day */
  const days = new Map<string, Array<{ what: string; path: string; about: string }>>()
  const onDay = (day: string, x: { what: string; path: string; about: string }) => days.set(day, [...(days.get(day) ?? []), x])
  /** Times already reminded about, per note */
  const times = new Set<string>()

  const open = rows.tasks.flatMap((t) => { const due = cleanDate(t.due); return due && !t.done ? [{ ...t, due }] : [] })
  if (prefs.tasks) for (const t of open) {
    const what = splitTask(t.text).title, about = taskCheckKey(t.id), path = `/tasks?task=${t.id}`
    const who = t.owner === 'other' ? t.person || 'Someone' : ''
    if (!t.due.includes('T')) { onDay(t.due, { what: who ? `${who}: ${what}` : what, path, about }); continue }
    const due = parseISO(t.due).getTime()
    times.add(`${t.memoryId} ${due}`)
    list.push({ key: about, at: early(due, prefs.taskEarly, t.updatedAt), exact: true, title: what, body: `${who ? `${who}’s task` : 'Task'} · ${time(due)}`, path, about: [about] })
  }

  if (prefs.events) for (const e of rows.events) {
    const about = eventCheckKey(e.id), r = rows.checkins.find((x) => x.id === about)
    // Answered (went, missed, cancelled), or moved to a day not known yet
    if (r && !(r.outcome === 'moved' && r.moveTo)) continue
    const first = cleanDate(e.date)
    if (!first) continue
    const date = r?.moveTo ? movedDate(first, r.moveTo) : first
    // The same thing is already a task that day, open or done (like the Events page and the check-in)
    if (rows.tasks.some((t) => cleanDate(t.due)?.slice(0, 10) === first.slice(0, 10) && taskIsEvent(t.text, e.what))) continue
    const path = `/events?note=${e.memoryId}`
    if (!date.includes('T')) { onDay(date, { what: e.what, path, about }); continue }
    const due = parseISO(date).getTime()
    times.add(`${e.memoryId} ${due}`)
    list.push({ key: about, at: early(due, prefs.eventEarly, Math.max(e.updatedAt, r?.answeredAt ?? 0)), exact: true, title: e.what, body: `Event · ${time(due)}`, path, about: [about] })
  }

  if (prefs.debts) for (const d of rows.debts) {
    const day = cleanDate(d.dueDate)?.slice(0, 10)
    if (d.settled || !day) continue
    const what = d.direction === 'iOwe'
      ? (d.kind === 'money' ? `Pay ${d.personName}` : `Return ${d.itemName || 'what you borrowed'} to ${d.personName}`)
      : (d.kind === 'money' ? `${d.personName}’s payment to you` : `Get ${d.itemName || 'your things'} back from ${d.personName}`)
    onDay(day, { what, path: `/debts?open=${d.id}`, about: `debt:${d.id}` })
  }

  for (const [day, things] of days) {
    const at = parseISO(day).setHours(prefs.hour, 0, 0, 0)
    const one = things.length === 1
    list.push({
      key: `day:${day}`, at, exact: false,
      title: one ? things[0].what : `${things.length} things today`,
      body: one ? 'Today' : things.map((x) => x.what).join(', '),
      // Several: the first one's page, without pointing at one of them
      path: one ? things[0].path : things[0].path.split('?')[0], about: things.map((x) => x.about),
    })
  }

  if (prefs.parking) for (const p of rows.parking) {
    if (!p.active || !p.timerEnd) continue
    list.push({
      key: `parking:${p.id}`, at: early(p.timerEnd, PARKING_EARLY, p.createdAt), exact: true,
      title: `Parking time ends at ${time(p.timerEnd)}`, body: p.note || 'Tap to see where you parked.', path: '/parking', about: [`parking:${p.id}`],
    })
  }

  for (const m of rows.notes) {
    // The AI found a task or event at that same time in it: one reminder is enough
    if (!m.remindAt || times.has(`${m.id} ${m.remindAt}`)) continue
    const words = (m.ai?.title || m.text || m.transcript || '').trim().replace(/\s+/g, ' ')
    list.push({ key: `note:${m.id}`, at: m.remindAt, exact: true, title: words.slice(0, 80) || (m.audio ? 'Voice note' : 'Your note'), body: `Note · ${time(m.remindAt)}`, path: `/memory/${m.id}`, about: [`note:${m.id}`] })
  }

  const asks = { ...DEFAULT_CHECKIN, ...rows.checkinPrefs }
  if (prefs.checkin && asks.on) for (let i = -1; i < CHECKIN_DAYS; i++) {
    const at = addDays(now, i).setHours(asks.hour, 0, 0, 0)
    // Yesterday's or today's, already shown: what is still waiting now decides if it stays
    const n = checkinAt({ prefs: asks, tasks: rows.tasks, events: rows.events, checkins: rows.checkins }, at).pending.length
    if (n) list.push({ key: `checkin:${dayKey(at)}`, at, exact: false, title: 'Daily check-in', body: n === 1 ? '1 thing to check. How did it go?' : `${n} things to check. How did they go?`, path: CHECKIN, about: [] })
  }

  list.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
  return [...list.filter((r) => r.at <= now && r.at > now - DAY), ...list.filter((r) => r.at > now).slice(0, MOST)]
}

/** The phone wants a number per reminder. Always the same one for the same key. */
export function idOf(key: string) {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return ((h >>> 0) % 2147480000) + 1000 // under 1000 was for the old App test page
}

/** A reminder the phone has: waiting, or shown and not tapped or swiped away yet */
export interface OnPhone { id: number; print?: string }
/** Everything that would make the phone's copy an old one */
export const printOf = (r: Reminder) => JSON.stringify([r.at, r.exact, r.title, r.body, r.path])

/** What to change on the phone. `all` = set every one again, also those that are there (after a new start, or a new permission). */
export function changes(plan: Reminder[], there: OnPhone[], now: number, all = false) {
  const had = new Map(there.map((x) => [x.id, x.print]))
  const wanted = new Set(plan.map((r) => idOf(r.key)))
  return {
    set: plan.filter((r) => r.at > now && (all || had.get(idOf(r.key)) !== printOf(r))),
    // Done, deleted, moved away or turned off: neither waiting nor still in your notifications
    remove: there.filter((x) => x.print !== undefined && !wanted.has(x.id)).map((x) => x.id),
  }
}
