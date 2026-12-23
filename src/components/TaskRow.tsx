import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AnimatePresence, motion } from 'motion/react'
import { addDays, format, isThisYear, parseISO } from 'date-fns'
import { BellPlus, CalendarDays, Check, Clock, Eye, StickyNote, Trash2, User } from 'lucide-react'
import { db } from '../db'
import type { Task } from '../types'
import { cleanDate, dayKey, splitTask, taskDetailRows } from '../lib/format'
import { downloadIcs } from '../lib/ics'
import { patchTask, setTaskDone } from '../lib/planStore'
import { toast } from '../store'
import { collapse, markToggled } from './Collapse'
import { removePlan } from './DeletePlan'
import { DayChoice, Row, TimeChoice, pill } from './EntryParts'
import { Icon } from './Icon'
import { MoreMenu, type MenuItem } from './MoreMenu'
import { Field, Sheet } from './ui'

/** One white card holding tasks as rows, with a thin line between them */
export function TaskGroup({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
      {/* Each row has its line at the bottom; -1px hides the last one under the card's own border */}
      <ul className="-mb-px"><AnimatePresence initial={false}>{children}</AnimatePresence></ul>
    </div>
  )
}

/** "Today 5:00 PM", "Tomorrow", "Dec 1" */
function dueText(due: string) {
  const d = parseISO(due), day = due.slice(0, 10)
  const word = day === dayKey() ? 'Today' : day === dayKey(addDays(new Date(), 1)) ? 'Tomorrow' : format(d, isThisYear(d) ? 'MMM d' : 'MMM d, yyyy')
  return due.includes('T') ? `${word} ${format(d, 'h:mm a')}` : word
}

const iconBtn = 'flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 active:scale-90 dark:text-stone-400 dark:hover:bg-stone-800'

/**
 * A task on ONE line, the same everywhere: checkbox, what to do (cut with … when long), then the two most used buttons.
 * The rest is in the ⋯ menu.
 * On its note's page (onNote): remind and edit. Tap it to go to that task on the Tasks page.
 * On the Tasks page: view and edit. Tap it, or View, for the panel with everything about it.
 * byHand = you made it on the New screen: it IS its note, so Edit opens the note's Edit screen, and on the note's page
 * it has no delete of its own (it goes with the note, the ⋯ menu).
 */
export function TaskRow({ t, byHand = false, onNote = false, focus = false }: { t: Task; byHand?: boolean; onNote?: boolean; focus?: boolean }) {
  const nav = useNavigate()
  const [viewing, setViewing] = useState(false)
  // 'date' = opened from the bell of a task that has no day to remind you on
  const [editing, setEditing] = useState<'all' | 'date' | null>(null)
  // Shown right away on tap; the row then leaves its list still checked
  const [ticked, setTicked] = useState<boolean | null>(null)
  useEffect(() => setTicked(null), [t.done])
  // Quick taps can end where they started, so t.done never changes: after a moment what is saved always wins
  useEffect(() => {
    if (ticked === null) return
    const id = setTimeout(() => setTicked(null), 1000)
    return () => clearTimeout(id)
  }, [ticked])
  const done = ticked ?? !!t.done
  const { title } = splitTask(t.text)
  const due = cleanDate(t.due)

  function toggle() {
    navigator.vibrate?.(15)
    markToggled()
    setTicked(!done)
    setTaskDone(t.id, !done).catch(() => { setTicked(null); toast('Could not save. Try again.') })
  }
  function edit(what: 'all' | 'date' = 'all') {
    setViewing(false)
    if (byHand) nav(`/memory/${t.memoryId}/edit`)
    else setEditing(what)
  }
  function remind() {
    if (!due || due.slice(0, 10) < dayKey()) return edit('date')
    downloadIcs({ title: t.text, start: parseISO(due), allDay: !due.includes('T'), alarmMinutesBefore: 30 })
  }
  const remove = () => { setViewing(false); void removePlan('task', t.id) }

  const more: MenuItem[] = [
    ...(t.done || onNote ? [] : [{ icon: BellPlus, label: 'Remind me', run: remind }]),
    ...(onNote && byHand ? [] : [{ icon: Trash2, label: 'Delete task', run: remove, danger: true }]),
  ]

  const words = `min-w-0 flex-1 truncate py-3 text-left text-[15px] font-semibold leading-6 transition-colors duration-200 ${done ? 'text-stone-400 line-through decoration-stone-300 dark:text-stone-500 dark:decoration-stone-600' : ''}`
  return (
    <motion.li {...collapse} data-focus={focus ? 'true' : undefined}>
      <div className={`flex gap-3 border-b border-stone-100 pl-3.5 dark:border-stone-800 ${focus ? 'focus-row' : ''}`}>
        <button onClick={toggle} data-sound={done ? 'off' : 'done'} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${title}`} aria-pressed={done}
          className={`tap-area mt-3 flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border-2 transition active:scale-90 ${done ? 'border-orange-500 bg-orange-500 text-white' : 'border-stone-300 hover:border-orange-400 dark:border-stone-600'}`}>
          {done && <Check className="h-4 w-4" strokeWidth={3} />}
        </button>
        <div className="flex min-w-0 flex-1 items-center pr-1.5">
          {onNote
            ? <Link to={`/tasks?task=${t.id}`} title={title} className={words}>{title}</Link>
            : <button onClick={() => setViewing(true)} title={title} className={words}>{title}</button>}
          <div className="ml-1.5 flex shrink-0 items-center">
            {!onNote && <button onClick={() => setViewing(true)} aria-label={`View: ${title}`} title="View" className={iconBtn}><Eye className="h-[18px] w-[18px]" /></button>}
            {onNote && !t.done && <button onClick={remind} aria-label={`Remind me: ${title}`} title="Remind me" className={iconBtn}><BellPlus className="h-[18px] w-[18px]" /></button>}
            <button onClick={() => edit()} aria-label={`Edit: ${title}`} title="Edit" className={iconBtn}><Icon name="edit" className="h-[17px] w-[17px]" /></button>
            {more.length > 0 && <MoreMenu label={`More: ${title}`} items={more} className={iconBtn} openClass="bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300" />}
          </div>
        </div>
      </div>
      <Sheet open={viewing} onClose={() => setViewing(false)} title="Task">
        {viewing && <TaskInfo t={t} onToggle={toggle} onRemind={() => { setViewing(false); remind() }} onEdit={() => edit()} onDelete={remove} onClose={() => setViewing(false)} />}
      </Sheet>
      <EditTaskSheet t={t} mode={editing} onClose={() => setEditing(null)} />
    </motion.li>
  )
}

/** Everything about one task, in the bottom panel */
function TaskInfo({ t, onToggle, onRemind, onEdit, onDelete, onClose }: { t: Task; onToggle: () => void; onRemind: () => void; onEdit: () => void; onDelete: () => void; onClose: () => void }) {
  const note = useLiveQuery(() => db.memories.get(t.memoryId), [t.memoryId])
  const { title, details } = splitTask(t.text)
  const due = cleanDate(t.due)
  const late = !t.done && !!due && due.slice(0, 10) < dayKey()
  const full = (at: number) => format(at, isThisYear(at) ? 'EEE, MMM d · h:mm a' : 'MMM d, yyyy · h:mm a')
  const rows: Array<{ label: string; value: string; look?: string }> = [
    { label: 'When', value: due ? `${dueText(due)}${late ? ' · Overdue' : ''}` : 'No date', look: late ? 'text-red-700 dark:text-red-400' : '' },
    ...(t.done ? [{ label: 'Done', value: full(t.done) }] : []),
    { label: 'For', value: t.owner === 'me' ? 'Me' : t.person ?? 'Someone else' },
    ...taskDetailRows(details).map((r) => ({ label: r.label || 'Detail', value: r.value })),
    ...(note ? [{ label: 'From note', value: note.ai?.title || (note.text || note.transcript || 'Untitled note').slice(0, 80) }] : []),
    { label: 'Added', value: full(t.createdAt) },
  ]
  const action = 'btn-ghost justify-center gap-1.5 whitespace-nowrap py-3 text-sm'
  return (
    <>
      <p className={`text-xl font-bold leading-snug [overflow-wrap:anywhere] ${t.done ? 'text-stone-500 line-through decoration-stone-400' : ''}`}>{title}</p>
      <dl className="mt-4 divide-y divide-stone-100 rounded-2xl border border-stone-200 px-4 text-[15px] dark:divide-stone-800 dark:border-stone-800">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-4 py-3">
            <dt className="w-24 shrink-0 text-stone-500 dark:text-stone-400">{r.label}</dt>
            <dd className={`min-w-0 flex-1 font-medium [overflow-wrap:anywhere] ${r.look ?? ''}`}>{r.value}</dd>
          </div>
        ))}
      </dl>
      <button onClick={() => { onClose(); onToggle() }} data-sound={t.done ? 'off' : 'done'} className="btn-primary mt-4 w-full py-3.5 text-base">
        {t.done ? 'Mark not done' : <><Check className="h-5 w-5" strokeWidth={2.5} /> Mark done</>}
      </button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {!t.done && <button onClick={onRemind} className={action}><BellPlus className="h-4 w-4" /> Remind me</button>}
        <button onClick={onEdit} className={action}><Icon name="edit" className="h-4 w-4" /> Edit</button>
        <Link to={`/memory/${t.memoryId}`} className={action}><StickyNote className="h-4 w-4" /> Open note</Link>
        <button onClick={onDelete} className={`${action} text-red-600 dark:text-red-400`}><Trash2 className="h-4 w-4" /> Delete</button>
      </div>
    </>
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
