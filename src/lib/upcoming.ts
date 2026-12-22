import { subDays } from 'date-fns'
import { db } from '../db'
import type { CheckinOutcome, CheckinRecord, Memory } from '../types'
import { cleanDate, dayKey } from './format'
import { eventCheckKey } from './planKeys'

export interface Upcoming {
  /** CalEvent id */
  id: string
  /** Empty when the saved date isn't a real day: it waits under "Needs a date" */
  date: string
  what: string
  m: Memory
  /** Answer from the daily check-in (Went / Missed / Cancelled / Moved) */
  status?: CheckinOutcome
  /** The original date, when the check-in moved it ("Na-reschedule") */
  movedFrom?: string
}

/** An event's date after a move; keeps the original time of day */
export const movedDate = (orig: string, moveTo: string) => (orig.includes('T') ? `${moveTo}T${orig.slice(11, 16)}` : moveTo)

/** Every event, with check-in answers applied (moves change the date) */
async function allDated() {
  const [events, recs] = await Promise.all([db.events.toArray(), db.checkins.where('id').startsWith('event:').toArray()])
  const notes = await db.memories.bulkGet([...new Set(events.map((e) => e.memoryId))])
  const byId = new Map(notes.filter((m): m is Memory => !!m).map((m) => [m.id, m]))
  const rec = new Map<string, CheckinRecord>(recs.map((r) => [r.id, r]))
  const seen: Array<[string, Upcoming]> = []
  for (const e of events) {
    const m = byId.get(e.memoryId)
    if (m) seen.push([eventCheckKey(e.id), { id: e.id, date: cleanDate(e.date) ?? '', what: e.what, m }])
  }
  const list: Upcoming[] = []
  const needsDate: Upcoming[] = []
  for (const [key, u] of seen) {
    const r = rec.get(key)
    if (!r) { (u.date ? list : needsDate).push(u); continue }
    u.status = r.outcome
    // A move stays in force when a later answer replaces it ("Went" after "Moved to Friday")
    const move = r.outcome === 'moved' ? r : r.prev?.outcome === 'moved' ? r.prev : undefined
    if (move) {
      u.movedFrom = u.date || undefined
      if (!move.moveTo) {
        if (r.outcome === 'moved') { needsDate.push(u); continue }
      } else u.date = movedDate(u.date, move.moveTo)
    }
    if (u.date) list.push(u)
  }
  return { list, needsDate }
}

/** Every future date or event the AI found in any note, soonest first (same event in two notes shows once). */
export async function allUpcoming(): Promise<Upcoming[]> {
  const today = dayKey()
  const { list } = await allDated()
  return list.filter((u) => u.date.slice(0, 10) >= today).sort((a, b) => a.date.localeCompare(b.date))
}

/** Events page extras: moved with no new date yet, and the last 30 days (newest first) */
export async function eventExtras() {
  const today = dayKey()
  const from = dayKey(subDays(new Date(), 30))
  const { list, needsDate } = await allDated()
  const past = list.filter((u) => u.date.slice(0, 10) < today && u.date.slice(0, 10) >= from).sort((a, b) => b.date.localeCompare(a.date))
  return { needsDate, past }
}
