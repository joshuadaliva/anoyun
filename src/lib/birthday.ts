import { differenceInCalendarDays, parseISO, setYear } from 'date-fns'

/** The next time a birthday comes around, and how many days away it is (0 = today). Takes yyyy-MM-dd or --MM-dd. */
export function nextBirthday(b: string) {
  const d = parseISO(b.startsWith('--') ? `2000-${b.slice(2)}` : b)
  const now = new Date()
  let next = setYear(d, now.getFullYear())
  if (differenceInCalendarDays(next, now) < 0) next = setYear(d, now.getFullYear() + 1)
  return { date: next, days: differenceInCalendarDays(next, now) }
}

/** The People list mentions a birthday from this many days before */
export const BIRTHDAY_SOON = 30

/** "Birthday today" / "tomorrow" / "in 6 days", or null when it's not close (or there is none) */
export function birthdaySoon(b?: string) {
  if (!b) return null
  const { days } = nextBirthday(b)
  if (!(days <= BIRTHDAY_SOON)) return null
  return days === 0 ? 'Birthday today' : days === 1 ? 'Birthday tomorrow' : `Birthday in ${days} days`
}
