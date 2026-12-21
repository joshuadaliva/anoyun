import { uid } from './format'
/** "Add to Calendar": your phone's calendar app will reliably notify you, even without a server. */
const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')

export function downloadIcs(opts: { title: string; start: Date; allDay?: boolean; minutes?: number; description?: string; alarmMinutesBefore?: number }) {
  const { title, start, allDay, minutes = 15, description = '', alarmMinutesBefore = 0 } = opts
  const ymd = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  const end = allDay ? new Date(start.getTime() + 86_400_000) : new Date(start.getTime() + minutes * 60_000)
  const lines = [
'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AnoYun//EN', 'BEGIN:VEVENT',
`UID:${uid()}@anoyun`,
`DTSTAMP:${stamp(new Date())}`,
    allDay ? `DTSTART;VALUE=DATE:${ymd(start)}` : `DTSTART:${stamp(start)}`,
    allDay ? `DTEND;VALUE=DATE:${ymd(end)}` : `DTEND:${stamp(end)}`,
`SUMMARY:${esc(title)}`,
`DESCRIPTION:${esc(description)}`,
'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`,
    allDay ? 'TRIGGER:PT9H' : `TRIGGER:-PT${alarmMinutesBefore}M`,
'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${title.replace(/[^\w\s-]/g, '').trim().slice(0, 40) || 'reminder'}.ics`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
