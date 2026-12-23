/** Everything on screen about reminders: the "turn them on" card, the Settings section, and "Remind me" for a note. */
import { useState } from 'react'
import { addDays, format, set } from 'date-fns'
import { BellPlus, BellRing, CalendarDays, Clock, X } from 'lucide-react'
import { db, setSetting } from '../db'
import { dayKey } from '../lib/format'
import { DEFAULT_REMINDERS, whenText, type ReminderPrefs } from '../lib/reminderPlan'
import { allowReminders, tellReminder, useReminders } from '../lib/reminders'
import { useLiveQuery } from '../lib/useLiveQuery'
import type { Memory } from '../types'
import { toast } from '../store'
import { DayChoice, Row, TimeChoice, pill } from './EntryParts'
import { Field, Sheet } from './ui'

const things = (n: number) => `${n} reminder${n === 1 ? '' : 's'}`

/** Asks only once there is something to remind you about. "Not now" is for good: Settings still has it. */
export function ReminderNotice({ className = '' }: { className?: string }) {
  const { onPhone, allowed, exact, count } = useReminders()
  const hidden = useLiveQuery(async () => (await db.settings.get('reminderAskHidden'))?.value === true, [], true)
  if (!onPhone || hidden || !count || (allowed && exact)) return null
  return (
    <div className={`card flex items-start gap-3 p-4 text-left ${className}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"><BellRing className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold leading-snug">{allowed ? 'Get reminders on time' : `${things(count)} waiting for you to allow them`}</p>
        <p className="muted mt-0.5 text-[13px]">{allowed
          ? 'They can come some minutes late until you allow alarms for AnoYun. Turn it on in the next screen, then come back.'
          : 'They work without internet, and with the app closed.'}</p>
        <button onClick={() => void allowReminders()} className="btn-primary mt-3 px-4 py-2 text-sm">{allowed ? 'Allow alarms' : 'Allow reminders'}</button>
      </div>
      <button onClick={() => void setSetting('reminderAskHidden', true)} className="icon-btn -mr-2 -mt-2 h-9 w-9 shrink-0" aria-label="Not now"><X className="h-4 w-4" /></button>
    </div>
  )
}

const EARLY = [[0, 'At the time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before']] as const
const MORNING = [5, 6, 7, 8, 9, 10]
const TYPES: Array<{ key: 'tasks' | 'events' | 'debts' | 'parking' | 'checkin'; label: string; hint?: string }> = [
  { key: 'tasks', label: 'Tasks' },
  { key: 'events', label: 'Events' },
  { key: 'debts', label: 'Debts with a due date' },
  { key: 'parking', label: 'Parking', hint: '10 minutes before the time ends' },
  { key: 'checkin', label: 'Daily check-in', hint: 'Only when there is something to check' },
]

export function ReminderSetting() {
  const { onPhone, allowed, exact, next } = useReminders()
  const saved = useLiveQuery(() => db.settings.get('reminders'))?.value as Partial<ReminderPrefs> | undefined
  const prefs = { ...DEFAULT_REMINDERS, ...saved }
  const save = (p: Partial<ReminderPrefs>) => setSetting('reminders', { ...prefs, ...p })
  const early = (key: 'taskEarly' | 'eventEarly', label: string) => (
    <Field label={label}>
      <select className="input" value={prefs[key]} onChange={(e) => save({ [key]: Number(e.target.value) })}>
        {EARLY.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
      </select>
    </Field>
  )
  return (
    <section className="card space-y-3">
      <h2 className="font-bold">Reminders</h2>
      <p className="muted">Notifications from your phone. They work without internet, and with the app closed.</p>
      {!onPhone ? <p className="text-sm">Only on a phone.</p> : <>
        {!allowed && <button onClick={() => void allowReminders()} className="btn-primary w-full">Allow reminders</button>}
        {allowed && !exact && (
          <div className="rounded-xl bg-orange-50 p-3 text-sm dark:bg-orange-950/50">
            <p>They can come some minutes late until you allow alarms for AnoYun.</p>
            <button onClick={() => void allowReminders()} className="btn-ghost mt-2 w-full">Allow alarms</button>
          </div>
        )}
        {allowed && <p className="text-sm [overflow-wrap:anywhere]">Next: <b>{next ? `${next.title}, ${whenText(next.at)}` : 'nothing yet'}</b></p>}
      </>}
      <div className="space-y-3 pt-1">
        {TYPES.map((t) => (
          <label key={t.key} className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-orange-600" checked={prefs[t.key]} onChange={(e) => save({ [t.key]: e.target.checked })} />
            <span className="text-sm"><b>{t.label}</b>{t.hint && <span className="muted block text-xs">{t.hint}</span>}</span>
          </label>
        ))}
      </div>
      {prefs.tasks && early('taskEarly', 'Tasks with a time')}
      {prefs.events && early('eventEarly', 'Events with a time')}
      {(prefs.tasks || prefs.events || prefs.debts) && (
        <Field label="Things with only a day">
          <select className="input" value={prefs.hour} onChange={(e) => save({ hour: Number(e.target.value) })}>
            {MORNING.map((h) => <option key={h} value={h}>{h}:00 AM, together</option>)}
          </select>
        </Field>
      )}
    </section>
  )
}

/** Under a recording that isn't text yet. The AI can't find a time in it, so a "remind me at 5" said out loud does nothing. */
export function NoteReminderLine({ m, onOpen, className = '' }: { m: Memory; onOpen: () => void; className?: string }) {
  const at = m.remindAt && m.remindAt > Date.now() ? m.remindAt : null
  return (
    <div className={`flex items-center gap-2.5 rounded-xl bg-stone-50 px-3 py-2 text-[13px] dark:bg-stone-800/50 ${className}`}>
      <BellPlus className="h-3.5 w-3.5 shrink-0 text-stone-400" />
      <span className="flex-1 text-stone-600 dark:text-stone-300">{at ? `You’ll be reminded ${whenText(at)}.` : 'No reminder set yet.'}</span>
      <button onClick={onOpen} className="shrink-0 text-xs font-bold text-orange-600 dark:text-orange-400">{at ? 'Change' : 'Add a time'}</button>
    </div>
  )
}

/** "Remind me" for a whole note: also works for a recording that isn't text yet */
export function NoteReminderSheet({ m, open, onClose }: { m: Memory; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="When should it remind you?">{open && <NoteReminderForm m={m} onClose={onClose} />}</Sheet>
}

function NoteReminderForm({ m, onClose }: { m: Memory; onClose: () => void }) {
  const now = new Date()
  const had = m.remindAt && m.remindAt > Date.now() ? m.remindAt : null
  const [day, setDay] = useState(had ? dayKey(had) : dayKey())
  const [time, setTime] = useState(had ? format(had, 'HH:mm') : '')
  const at = time ? new Date(`${day}T${time}`).getTime() : 0
  const late = !!at && at <= Date.now()
  const quick = [
    { label: 'In 1 hour', at: set(Date.now() + 3_600_000, { seconds: 0, milliseconds: 0 }) },
    ...(now.getHours() < 19 ? [{ label: 'Tonight', at: set(now, { hours: 20, minutes: 0 }) }] : []),
    { label: 'Tomorrow morning', at: set(addDays(now, 1), { hours: 8, minutes: 0 }) },
  ]
  async function save() {
    if (!at || late) return
    await db.memories.update(m.id, { remindAt: at })
    onClose()
    await tellReminder(`note:${m.id}`)
  }
  async function remove() {
    await db.memories.update(m.id, { remindAt: undefined })
    onClose()
    toast('Reminder removed.')
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {quick.map((q) => {
          const on = day === dayKey(q.at) && time === format(q.at, 'HH:mm')
          return <button key={q.label} type="button" aria-pressed={on} onClick={() => { setDay(dayKey(q.at)); setTime(format(q.at, 'HH:mm')) }} className={pill(on)}>{q.label}</button>
        })}
      </div>
      <div className="-mx-1 divide-y divide-stone-100 rounded-2xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
        <Row icon={CalendarDays} label="Day"><DayChoice day={day} setDay={setDay} /></Row>
        <Row icon={Clock} label="Time" right={<TimeChoice time={time} setTime={setTime} />} />
      </div>
      {late && <p className="text-sm font-medium text-red-600 dark:text-red-400">That time has passed. Pick a later one.</p>}
      <button onClick={save} disabled={!at || late} className="btn-primary w-full py-3.5 text-base">Save and remind me</button>
      {had && <button onClick={remove} className="btn-ghost w-full">Remove the reminder</button>}
    </div>
  )
}
