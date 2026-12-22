import { format, formatDistanceToNowStrict, isThisYear, isToday, isValid, isYesterday, parseISO } from 'date-fns'

export const dayKey = (d: Date | number = new Date()) => format(d, 'yyyy-MM-dd')

/**
 * A real day (yyyy-MM-dd), or day and time (yyyy-MM-ddTHH:mm), or undefined when it isn't one ("bukas", Feb 30).
 * The AI's dates go through here before they are saved, and saved ones again before a page shows them:
 * date-fns throws on a bad date, and that takes the whole page down.
 */
export function cleanDate(s: unknown): string | undefined {
  const m = typeof s === 'string' && s.trim().match(/^(\d{4}-\d{2}-\d{2})(?!\d)(?:[T\s]+(\d{1,2}):(\d{2})(?::[\d.]+)?\s*([ap]m)?)?/i)
  if (!m || !isValid(parseISO(m[1]))) return undefined
  const half = m[4]?.toLowerCase()
  const hour = half ? (Number(m[2]) % 12) + (half === 'pm' ? 12 : 0) : Number(m[2])
  return m[2] && hour < 24 && Number(m[3]) < 60 ? `${m[1]}T${String(hour).padStart(2, '0')}:${m[3]}` : m[1]
}

/** Random id. crypto.randomUUID only exists on https/localhost, so fall back for phones testing over the LAN. */
export const uid = (): string => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function ago(ts: number) {
  if (Date.now() - ts < 45_000) return 'just now'
  return `${formatDistanceToNowStrict(ts)} ago`
}

export function prettyDay(key: string) {
  const d = parseISO(key)
  if (isToday(d)) return 'Today'
  if (isYesterday(d)) return 'Yesterday'
  return format(d, 'EEE, MMM d, yyyy')
}

export const time = (ts: number) => format(ts, 'h:mm a')

export const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 }).format(n)

export function duration(sec: number) {
  const s = Math.round(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * A task's words split for display: the AI puts extra details in parentheses at the end
 * ("Pay electricity bill (Amount: 396.00, Disconnection Date: 11/04/2026)") -> title + one detail per part.
 */
export function splitTask(text: string): { title: string; details: string[] } {
  const m = text.trim().match(/^(.+?)\s*\(([^()]+)\)\s*$/)
  if (!m) return { title: text.trim(), details: [] }
  return { title: m[1], details: m[2].split(/[,;]\s+/).map((s) => s.trim()).filter(Boolean) }
}

/** "11/04/2026", "2026-11-04" or "Nov 4, 2026" inside a task detail -> "Nov 4" (year only if not this year) */
function shortDates(s: string) {
  const say = (d: Date) => (isValid(d) ? format(d, isThisYear(d) ? 'MMM d' : 'MMM d, yyyy') : null)
  return s
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m, mo, d, y) => say(new Date(+y, +mo - 1, +d)) ?? m)
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => say(new Date(+y, +mo - 1, +d)) ?? m)
    .replace(/\b([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})\b/g, (m, mon, d, y) => say(new Date(`${mon} ${d}, ${y}`)) ?? m)
}

/**
 * A task's details as label / value rows for display:
 * "Amount: 396.00" -> Amount · ₱396.00, "Disconnection Date: 11/04/2026" -> Disconnection Date · Nov 4.
 * A detail without "label: value" comes back with an empty label.
 */
export function taskDetailRows(details: string[]): Array<{ label: string; value: string }> {
  return details.map((d) => {
    const i = d.indexOf(':')
    if (i < 1) return { label: '', value: shortDates(d) }
    const label = shortDates(d.slice(0, i).trim()).replace(/^amt\b/i, 'Amount')
    let value = shortDates(d.slice(i + 1).trim())
    // Money: a bare number under an amount-like label
    if (/amount|amt|total|balance|bill|price|halaga|bayad|fee/i.test(label) && /^\d[\d,]*(\.\d+)?$/.test(value)) value = peso(Number(value.replace(/,/g, '')))
    return { label, value }
  })
}
