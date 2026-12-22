import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { motion } from 'motion/react'
import { addDays, format, isThisYear, isToday, parseISO } from 'date-fns'
import { Bell, CalendarDays, Check, ChevronDown, Clock, User } from 'lucide-react'
import { db } from '../db'
import type { Task } from '../types'
import { cleanDate, dayKey, splitTask, taskDetailRows } from '../lib/format'
import { downloadIcs } from '../lib/ics'
import { patchTask, setTaskDone } from '../lib/planStore'
import { toast } from '../store'
import { removePlan } from './DeletePlan'
import { DayChoice, Row, TimeChoice, pill } from './EntryParts'
import { Field, Sheet } from './ui'

/** One white card holding tasks as rows, with a thin line between them */
export function TaskGroup({ children }: { children: ReactNode }) {
  return <ul className="overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">{children}</ul>
}

/** "Today 5:00 PM", "Tomorrow", "Dec 1" */
function dueText(due: string) {
  const d = parseISO(due), day = due.slice(0, 10)
  const word = day === dayKey() ? 'Today' : day === dayKey(addDays(new Date(), 1)) ? 'Tomorrow' : format(d, isThisYear(d) ? 'MMM d' : 'MMM d, yyyy')
  return due.includes('T') ? `${word} ${format(d, 'h:mm a')}` : word
}

/**
 * A task, the same everywhere: checkbox, what to do, one quiet line (when · how much · for whom), and a bell.
 * Tap the words (or See more) for the details, Edit and Delete.
 * byHand = you made it on the New screen: it IS its note, so Edit opens the note's Edit screen.
 * onNote = shown on its own note's page: no "Open note", and one made by hand is deleted with the note (the ⋯ menu).
 */
export function TaskRow({ t, byHand = false, onNote = false, focus = false }: { t: Task; byHand?: boolean; onNote?: boolean; focus?: boolean }) {
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  // 'date' = opened from the bell of a task that has no day to remind you on
  const [editing, setEditing] = useState<'all' | 'date' | null>(null)
  const { title, details } = splitTask(t.text)
  const rows = taskDetailRows(details)
  const due = cleanDate(t.due)
  const late = !t.done && !!due && due.slice(0, 10) < dayKey()
  const amount = rows.find((r) => r.value.startsWith('₱'))?.value.replace(/\.00$/, '')

  const meta: Array<{ key: string; text: string; look?: string }> = [
    ...(t.done ? [{ key: 'done', text: `Done ${isToday(t.done) ? format(t.done, 'h:mm a') : format(t.done, isThisYear(t.done) ? 'MMM d' : 'MMM d, yyyy')}` }]
      : due ? [{ key: 'due', text: dueText(due), look: late ? 'font-medium text-red-700 dark:text-red-400' : '' }] : []),
    ...(amount ? [{ key: 'amount', text: amount, look: t.done ? '' : 'font-semibold text-stone-900 dark:text-stone-100' }] : []),
    ...(t.owner !== 'me' ? [{ key: 'who', text: `For ${t.person ?? 'someone else'}` }] : []),
  ]

  function edit(what: 'all' | 'date') {
    if (byHand) nav(`/memory/${t.memoryId}/edit`)
    else setEditing(what)
  }
  function remind() {
    if (!due || due.slice(0, 10) < dayKey()) return edit('date')
    downloadIcs({ title: t.text, start: parseISO(due), allDay: !due.includes('T'), alarmMinutesBefore: 30 })
  }

  return (
    <motion.li layout="position" exit={{ opacity: 0, height: 0 }} data-focus={focus ? 'true' : undefined}
      className={`group flex gap-3.5 pl-3.5 ${focus ? 'focus-flash' : ''}`}>
      <button onClick={() => { navigator.vibrate?.(15); setTaskDone(t.id, !t.done) }} data-sound={t.done ? 'off' : 'done'} aria-label={`${t.done ? 'Mark not done' : 'Mark done'}: ${title}`} aria-pressed={!!t.done}
        className={`tap-area mt-3.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border-2 transition active:scale-90 ${t.done ? 'border-orange-500 bg-orange-500 text-white' : 'border-stone-300 hover:border-orange-400 dark:border-stone-600'}`}>
        {t.done && <Check className="h-4 w-4" strokeWidth={3} />}
      </button>
      {/* The line above starts at the words, not at the card's edge */}
      <div className="min-w-0 flex-1 border-t border-stone-200 group-first:border-t-0 dark:border-stone-800">
        <div className="relative">
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="block w-full py-3.5 pr-3.5 text-left">
            {/* Only the words make room for the bell: the line under them can use the full width */}
            <span className={`block text-base font-medium leading-6 [overflow-wrap:anywhere] ${t.done ? 'text-stone-400 line-through decoration-stone-300 dark:text-stone-500 dark:decoration-stone-600' : 'pr-9'}`}>{title}</span>
            <span className="flex items-end gap-2 text-[14.5px] leading-6 text-stone-500 dark:text-stone-400">
              {/* No room: the next part goes to a second line whole. A price cut short would read as another price. */}
              <span className="min-w-0 flex-1">
                {meta.map((x, i) => <span key={x.key} className="inline-block max-w-full align-top [overflow-wrap:anywhere]"><span className={x.look}>{x.text}</span>{i < meta.length - 1 && <span className="mx-1.5">·</span>}</span>)}
              </span>
              {/* Shows that the row opens */}
              <span className="flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-orange-700 dark:text-orange-400">
                {open ? 'See less' : 'See more'} <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
              </span>
            </span>
          </button>
          {!t.done && (
            <button onClick={remind} aria-label={`Remind me: ${title}`} title="Add a reminder to your phone's calendar"
              className="absolute right-1.5 top-1 flex h-11 w-11 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 active:scale-90 dark:text-stone-400 dark:hover:bg-stone-800">
              <Bell className="h-5 w-5" strokeWidth={1.75} />
            </button>
          )}
        </div>
        {open && (
          <div className="-mt-1.5 pb-2 pr-3.5">
            {rows.length > 0 && (
              <dl className="mb-1.5 grid grid-cols-[auto_1fr] gap-x-4 text-[14.5px] leading-6">
                {rows.map((r, i) => r.label
                  ? <div key={i} className="contents"><dt className="text-stone-500 dark:text-stone-400">{r.label}</dt><dd className="[overflow-wrap:anywhere]">{r.value}</dd></div>
                  : <dd key={i} className="col-span-2 text-stone-600 dark:text-stone-300">{r.value}</dd>)}
              </dl>
            )}
            <div className="-ml-2 flex flex-wrap items-center gap-x-2 text-[15px] font-semibold">
              <button onClick={() => edit('all')} className="rounded-lg px-2 py-2.5 active:scale-95">Edit</button>
              {!onNote && <Link to={`/memory/${t.memoryId}`} className="rounded-lg px-2 py-2.5 active:scale-95">Open note</Link>}
              {!(onNote && byHand) && <button onClick={() => removePlan('task', t.id)} className="rounded-lg px-2 py-2.5 text-red-700 active:scale-95 dark:text-red-400">Delete</button>}
            </div>
          </div>
        )}
      </div>
      <EditTaskSheet t={t} mode={editing} onClose={() => setEditing(null)} />
    </motion.li>
  )
}

/** Change a task the AI found. From then on it is yours: reading the note again never changes it. */
function EditTaskSheet({ t, mode, onClose }: { t: Task; mode: 'all' | 'date' | null; onClose: () => void }) {
  return (
    <Sheet open={!!mode} onClose={onClose} title={mode === 'date' ? 'When should it remind you?' : 'Edit task'}>
      {/* Mounted when it opens, so it always starts from the saved task */}
      {mode && <EditTaskForm t={t} dateOnly={mode === 'date'} onClose={onClose} />}
    </Sheet>
  )
}

function EditTaskForm({ t, dateOnly, onClose }: { t: Task; dateOnly: boolean; onClose: () => void }) {
  const was = splitTask(t.text)
  const [oldDay = '', oldTime = ''] = (cleanDate(t.due) ?? '').split('T')
  const [title, setTitle] = useState(was.title)
  const [details, setDetails] = useState(was.details.join(', '))
  const [day, setDay] = useState(oldDay)
  const [time, setTime] = useState(oldTime)
  const [owner, setOwner] = useState(t.owner)
  const [person, setPerson] = useState(t.person ?? '')
  const canRemind = !!day && day >= dayKey()
  const ready = dateOnly ? canRemind : !!title.trim()

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    if (!(await db.tasks.get(t.id))) { onClose(); return toast('This task was already deleted.') }
    const due = day ? (time ? `${day}T${time}` : day) : undefined
    const more = details.replace(/[()]/g, ' ').trim()
    const text = `${title.trim()}${more ? ` (${more})` : ''}`
    await patchTask(t.id, (now) => ({
      ...(!dateOnly && { text, owner, person: owner === 'other' ? person.trim() || undefined : undefined }),
      // The note still says the first day: remembered, so reading it again doesn't add the task a second time
      ...(due !== now.due && { due, movedFrom: now.movedFrom ?? now.due }),
      added: true,
    }))
    if (dateOnly) downloadIcs({ title: t.text, start: parseISO(due!), allDay: !time, alarmMinutesBefore: 30 })
    onClose()
    if (!dateOnly) toast('Task saved.')
  }

  return (
    <form onSubmit={save} className="space-y-3">
      {dateOnly ? <p className="-mt-3 text-sm text-stone-500 dark:text-stone-400">{oldDay ? 'Its day has passed. Pick a new one.' : 'This task has no day yet. Pick one.'}</p> : (
        <>
          <Field label="What to do"><textarea className="input resize-none" rows={2} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          {was.details.length > 0 && <Field label="Details, separated by commas"><textarea className="input resize-none" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} /></Field>}
        </>
      )}
      <div className="-mx-1 divide-y divide-stone-100 rounded-2xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
        <Row icon={CalendarDays} label="Due"><DayChoice day={day} setDay={setDay} noDate={!dateOnly} past={!dateOnly} /></Row>
        {day && <Row icon={Clock} label="Time" right={<TimeChoice time={time} setTime={setTime} />} />}
        {!dateOnly && (
          <Row icon={User} label="Who" right={
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setOwner('me')} className={pill(owner === 'me')}>Me</button>
              <button type="button" onClick={() => setOwner('other')} className={pill(owner === 'other')}>Someone else</button>
            </div>
          }>
            {owner === 'other' && <input className="input" value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Who? e.g. Mark" aria-label="Who" />}
          </Row>
        )}
      </div>
      <button disabled={!ready} className="btn-primary w-full py-3.5 text-base">{dateOnly ? 'Save and remind me' : 'Save'}</button>
    </form>
  )
}
