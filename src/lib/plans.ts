/**
 * Tasks and Events, two lists. The AI decides which list each item goes in:
 *   - task  = an action you check off (send slides, pay the bill)
 *   - event = something that happens on a date (birthday, dentist appointment)
 * When a task on the same day IS the same thing as an event (taskIsEvent), the task wins and the event is hidden.
 * Not sure = show both: seeing something twice is better than missing it.
 */
import { addDays, differenceInCalendarDays, format, isThisYear, parseISO } from 'date-fns'
import { allTodos, type Todo } from './todos'
import { allUpcoming, eventExtras, type Upcoming } from './upcoming'
import { dayKey, splitTask } from './format'

const words = (s: string) => new Set(s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2))

/** Do these two lines talk about the same thing? Loose: only for looks (hiding a repeated title), never for skipping or hiding an item. */
export function same(a: string, b: string) {
  const x = a.toLowerCase().trim(), y = b.toLowerCase().trim()
  if (x.includes(y) || y.includes(x)) return true
  const A = words(a), B = words(b)
  if (!A.size || !B.size) return false
  let hit = 0
  for (const w of A) if (B.has(w)) hit++
  return hit / Math.min(A.size, B.size) >= 0.5
}

/** Words that don't say WHICH thing it is. ("ng", "sa", "ko" are already skipped for being short.) The day is compared apart from the words. */
const FILLER = new Set(['ang', 'yung', 'iyong', 'mga', 'nang', 'din', 'rin', 'kay', 'para', 'the', 'and', 'for', 'bukas', 'mamaya', 'ngayon', 'today', 'tonight', 'tomorrow'])

/** The words that say which thing it is */
const keyWords = (s: string) => [...words(s)].filter((w) => !FILLER.has(w))

/** Two words count as one when they differ by a typo or Tagalog affix slip ("pupunta"/"pumunta", "maglinis"/"maglilinis") */
function wordLike(a: string, b: string) {
  if (a === b) return true
  const n = Math.min(a.length, b.length)
  const max = n >= 7 ? 2 : n >= 4 ? 1 : 0
  if (!max || Math.abs(a.length - b.length) > max) return false
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length] <= max
}

/**
 * Stricter than same(): is this the SAME item, reworded? Almost every word must match (by spelling, typos allowed),
 * so "Bayaran ang Meralco bill" and "Bayaran ang water bill" stay two different things. Used to remember Add / × / checkmarks across Re-analyze.
 */
export function sameItem(a: string, b: string) {
  const x = a.toLowerCase().trim(), y = b.toLowerCase().trim()
  if (x === y) return true
  const [A, B] = [keyWords(a), keyWords(b)]
  if (!A.length || !B.length) return false
  const hit = A.filter((w) => B.some((v) => wordLike(w, v))).length
  const back = B.filter((w) => A.some((v) => wordLike(w, v))).length
  return Math.min(hit, back) / Math.max(A.length, B.length) >= 0.75
}

/** Words of a that b doesn't have */
const missing = (a: string, b: string) => { const B = keyWords(b); return keyWords(a).filter((w) => !B.some((v) => wordLike(w, v))).length }

/** The same item with at most one more detail: "Dentista" / "Appointment sa Dentista". Not "Meralco bill" / "water bill". */
export function sameWithDetail(a: string, b: string) {
  if (sameItem(a, b)) return true
  if (!keyWords(a).length || !keyWords(b).length) return false
  const [x, y] = [missing(a, b), missing(b, a)]
  return Math.min(x, y) === 0 && Math.max(x, y) <= 1
}

/**
 * sameItem, but details in parentheses may be missing: "Pay electricity bill" / "Pay electricity bill (Amount: 396.00, …)".
 * Two different details are two things: "Pay the bill (Meralco)" / "Pay the bill (Maynilad)".
 */
export function sameTitle(a: string, b: string) {
  if (sameItem(a, b)) return true
  const [x, y] = [splitTask(a), splitTask(b)]
  if (!sameItem(x.title, y.title)) return false
  if (!x.details.length || !y.details.length) return true
  const [A, B] = [keyWords(x.details.join(' ')), keyWords(y.details.join(' '))]
  if (!A.length || !B.length) return true
  return A.filter((w) => B.some((v) => wordLike(w, v))).length / Math.min(A.length, B.length) >= 0.5
}

/** Is this task the event itself? Only if it says nothing more than the event: "Bumili ng regalo para sa birthday ni Ana" is not "Birthday ni Ana". */
export const taskIsEvent = (task: string, event: string) => sameItem(task, event) || (keyWords(task).length > 0 && missing(task, event) === 0)

/** Today / Tomorrow / This week / then by month */
function bucket(day: string) {
  const d = parseISO(day)
  if (day === dayKey()) return 'Today'
  if (day === dayKey(addDays(new Date(), 1))) return 'Tomorrow'
  if (differenceInCalendarDays(d, new Date()) < 7) return 'This week'
  return format(d, isThisYear(d) ? 'MMMM' : 'MMMM yyyy')
}

function group<T>(list: T[], key: (x: T) => string) {
  const out = new Map<string, T[]>()
  for (const x of list) {
    const k = key(x)
    if (!out.has(k)) out.set(k, [])
    out.get(k)!.push(x)
  }
  return out
}

export async function allTasks() {
  const t = await allTodos()
  const groups = new Map<string, Todo[]>()
  if (t.overdue.length) groups.set('Overdue', t.overdue)
  for (const [k, v] of group([...t.today, ...t.upcoming], (x) => bucket(x.t.due!.slice(0, 10)))) groups.set(k, v)
  if (t.someday.length) groups.set('No date', t.someday)
  const open = t.overdue.length + t.today.length + t.upcoming.length + t.someday.length
  return { groups, done: t.done, open, overdue: t.overdue.length, next: [...t.overdue, ...t.today, ...t.upcoming, ...t.someday][0] }
}

export async function allEvents() {
  const [t, up] = await Promise.all([allTodos(), allUpcoming()])
  const tasks = [...t.overdue, ...t.today, ...t.upcoming, ...t.done]
  const list = up.filter((u) => !tasks.some((x) => x.t.due?.slice(0, 10) === u.date.slice(0, 10) && taskIsEvent(x.t.text, u.what)))
  const extra = await eventExtras()
  return { groups: group(list, (u) => bucket(u.date.slice(0, 10))), count: list.length, next: list[0] as Upcoming | undefined, ...extra }
}
