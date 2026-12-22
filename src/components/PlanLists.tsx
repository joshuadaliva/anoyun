import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'motion/react'
import { format, isThisYear, isToday, parseISO } from 'date-fns'
import { Ban, BellPlus, CalendarClock, Check, ChevronDown, ChevronRight, Mic, RotateCcw, StickyNote, Trash2, UserCheck, UserX, type LucideIcon } from 'lucide-react'
import { allEvents, allTasks } from '../lib/plans'
import type { Upcoming } from '../lib/upcoming'
import { eventCheckKey } from '../lib/planKeys'
import { answer, undoAnswer } from '../lib/checkin'
import { db } from '../db'
import { dayKey, splitTask } from '../lib/format'
import { toast } from '../store'
import { Sheet } from './ui'
import type { CheckinOutcome } from '../types'
import { downloadIcs } from '../lib/ics'
import { DeletePlanButton, removePlan } from './DeletePlan'
import { TodoRow } from './TodoList'
import { EmptyEvents, EmptyTasks } from './EmptyPreview'
import type { Todo } from '../lib/todos'
import { setTaskDone } from '../lib/planStore'
import { useFocusParam, useScrollToFocus } from '../lib/focus'

function Heading({ title, n }: { title: string; n: number }) {
  return <h2 className={`text-xl font-bold tracking-tight ${title === 'Overdue' ? 'text-red-600' : ''}`}>{title} <span className="text-xs font-medium text-stone-600 dark:text-stone-400">· {n}</span></h2>
}

/** Tasks: things to do and check off. `compact` = inside the Timeline filter (smaller progress card). */
export function TasksList({ compact = false }: { compact?: boolean }) {
  const data = useLiveQuery(allTasks)
  const focus = useFocusParam()
  const [showToday, setShowToday] = useState(true)
  const [showEarlier, setShowEarlier] = useState<boolean | null>(null)
  useScrollToFocus(data, focus)
  if (!data) return null
  if (data.open === 0 && data.done.length === 0) return <EmptyTasks />

  const doneToday = data.done.filter((x) => isToday(x.t.done!))
  const earlier = data.done.filter((x) => !isToday(x.t.done!))
  // Opened from a note's "Task" tag: open "Done earlier" when that's where its tasks are
  const earlierOpen = showEarlier ?? (!!focus && earlier.some((x) => x.m.id === focus))
  const showProgress = data.open === 0 || doneToday.length > 0

  return (
    <div>
      {showProgress && <Progress done={doneToday.length} open={data.open} compact={compact} />}

      {[...data.groups].map(([title, items]) => (
        <section key={title} className="mt-6">
          <Heading title={title} n={items.length} />
          <ul className="mt-2 space-y-2">
            <AnimatePresence initial={false}>
              {items.map((x) => <TodoRow key={x.t.id} x={x} focus={x.m.id === focus} />)}
            </AnimatePresence>
          </ul>
        </section>
      ))}

      {data.open === 0 && (
        <section className="mt-7">
          <Label>To do · 0</Label>
          <div className="mt-2.5 flex items-center gap-3.5 rounded-2xl border border-dashed border-stone-300 p-4 dark:border-stone-700">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"><Mic className="h-5 w-5" /></span>
            <p className="text-[15px] leading-snug text-stone-500 dark:text-stone-400">Walang bagong task. Record a note like <b className="text-stone-900 dark:text-stone-100">“remind me to…”</b> and it’ll show up here.</p>
          </div>
        </section>
      )}

      {doneToday.length > 0 && (
        <DoneSection label={`Done today · ${doneToday.length}`} open={showToday} onToggle={() => setShowToday(!showToday)}>
          {doneToday.map((x) => <DoneCard key={x.t.id} x={x} focus={x.m.id === focus} when={format(x.t.done!, 'h:mm a')} />)}
        </DoneSection>
      )}
      {earlier.length > 0 && (
        <DoneSection label={`Done earlier · ${earlier.length}`} open={earlierOpen} onToggle={() => setShowEarlier(!earlierOpen)}>
          {earlier.slice(0, 50).map((x) => <DoneCard key={x.t.id} x={x} focus={x.m.id === focus} when={format(x.t.done!, isThisYear(x.t.done!) ? 'MMM d · h:mm a' : 'MMM d, yyyy')} />)}
        </DoneSection>
      )}
    </div>
  )
}

const Label = ({ children }: { children: ReactNode }) => <h2 className="text-sm font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">{children}</h2>

/** Dark card with a ring: how much of today's work is done */
function Progress({ done, open, compact }: { done: number; open: number; compact?: boolean }) {
  const total = done + open
  const pct = total ? done / total : 1
  const R = 30, C = 2 * Math.PI * R
  const caughtUp = open === 0
  if (compact) {
    // One slim row: small ring, title, short line
    const r = 15, c = 2 * Math.PI * r
    return (
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-stone-900 px-3.5 py-2.5 text-white dark:bg-stone-800">
        <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0 -rotate-90">
          <circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" className="stroke-stone-700" />
          <motion.circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-orange-500"
            strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }} transition={{ duration: 0.8, ease: 'easeOut' }} />
        </svg>
        <p className="min-w-0 flex-1 truncate text-[15px]">
          <b className="font-bold">{caughtUp ? 'All caught up' : `${open} left`}</b>
          <span className="text-white/60"> · {total ? `${done}/${total} done today` : 'nothing left'}</span>
        </p>
      </div>
    )
  }
  return (
    <div className="mt-2 flex items-center gap-5 rounded-3xl bg-stone-900 p-5 text-white dark:bg-stone-800">
      <div className="relative h-[76px] w-[76px] shrink-0">
        <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
          <circle cx="38" cy="38" r={R} fill="none" strokeWidth="8" className="stroke-stone-700" />
          <motion.circle cx="38" cy="38" r={R} fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-orange-500"
            strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - pct) }} transition={{ duration: 0.8, ease: 'easeOut' }} />
        </svg>
        <span className="font-display absolute inset-0 flex items-center justify-center text-lg font-bold">
          {total ? `${done}/${total}` : <Check className="h-7 w-7" strokeWidth={3} />}
        </span>
      </div>
      <div className="min-w-0">
        <p className="font-display text-2xl font-bold leading-tight">{caughtUp ? 'All caught up' : `${open} left`}</p>
        <p className="mt-1 text-[15px] leading-snug text-white/70">
          {caughtUp ? (done ? 'You finished every task for today. Nice one.' : 'Nothing left to do.') : `You finished ${done} today. Keep going.`}
        </p>
      </div>
    </div>
  )
}

function DoneSection({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="mt-8">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center text-left">
        <Label>{label}</Label>
        <ChevronDown className={`ml-auto h-5 w-5 text-stone-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <ul className="mt-3 space-y-2">{children}</ul>}
    </section>
  )
}

/** A finished task: white card, filled check (tap to undo), when it was done */
function DoneCard({ x, when, focus }: { x: Todo; when: string; focus?: boolean }) {
  return (
    <li data-focus={focus ? 'true' : undefined} className={`flex items-start gap-3.5 rounded-2xl bg-white p-4 dark:bg-stone-900 ${focus ? 'focus-flash' : ''}`}>
      <button onClick={() => setTaskDone(x.t.id, false)} data-sound="off" aria-label="Mark not done" aria-pressed
        className="tap-area mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-orange-600 text-white transition active:scale-90">
        <Check className="h-4 w-4" strokeWidth={3} />
      </button>
      <Link to={`/memory/${x.m.id}`} className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[15px] leading-snug text-stone-500 line-through decoration-stone-400 dark:text-stone-400">{splitTask(x.t.text).title}</p>
        <p className="mt-0.5 text-sm text-stone-500">{when}{x.t.owner === 'other' && ` · ${x.t.person ?? 'Someone'}`}</p>
      </Link>
      <DeletePlanButton kind="task" id={x.t.id} what={splitTask(x.t.text).title} />
    </li>
  )
}

/** Events: things that happen on a date. */
export function EventsList() {
  const data = useLiveQuery(allEvents)
  const focus = useFocusParam()
  // From a day in the Timeline's week strip: that day's events glow
  const focusDay = useFocusParam('day')
  const [showPast, setShowPast] = useState<boolean | null>(null)
  const [open, setOpen] = useState<Upcoming | null>(null)
  useScrollToFocus(data, focus ?? focusDay)
  if (!data) return null
  const pastOpen = showPast ?? (!!focus && data.past.some((u) => u.m.id === focus))
  const row = (u: Upcoming, o: { noDate?: boolean; past?: boolean } = {}) =>
    <EventRow key={u.id} u={u} {...o} focus={u.m.id === focus || (!o.noDate && u.date.slice(0, 10) === focusDay)} onOpen={() => setOpen(u)} />
  const sheet = <EventSheet u={open} onClose={() => setOpen(null)} />
  if (!data.count && !data.needsDate.length) {
    return (
      <>
        <EmptyEvents />
        {data.past.length > 0 && <PastEvents items={data.past} open={pastOpen} onToggle={() => setShowPast(!pastOpen)} row={row} />}
        {sheet}
      </>
    )
  }
  return (
    <div>
      {data.needsDate.length > 0 && (
        <section className="mt-6">
          <Heading title="Needs a date" n={data.needsDate.length} />
          <ul className="mt-2 space-y-2">{data.needsDate.map((u) => row(u, { noDate: true }))}</ul>
        </section>
      )}
      {[...data.groups].map(([title, items]) => (
        <section key={title} className="mt-6">
          <Heading title={title} n={items.length} />
          <ul className="mt-2 space-y-2">{items.map((u) => row(u))}</ul>
        </section>
      ))}
      {data.past.length > 0 && <PastEvents items={data.past} open={pastOpen} onToggle={() => setShowPast(!pastOpen)} row={row} />}
      {sheet}
    </div>
  )
}

/** Last 30 days of events, with what the check-in recorded */
function PastEvents({ items, open, onToggle, row }: { items: Upcoming[]; open: boolean; onToggle: () => void; row: (u: Upcoming, o: { past?: boolean }) => ReactNode }) {
  return (
    <DoneSection label={`Earlier · ${items.length}`} open={open} onToggle={onToggle}>
      {items.map((u) => row(u, { past: true }))}
    </DoneSection>
  )
}

/** Small label from the daily check-in: Went / Missed / Cancelled / Moved */
function StatusChip({ u, past }: { u: Upcoming; past?: boolean }) {
  const s = u.status
  const text = s === 'went' ? 'Went' : s === 'missed' ? 'Missed' : s === 'cancelled' ? 'Cancelled'
    : s === 'moved' ? (u.movedFrom ? `Moved · was ${format(parseISO(u.movedFrom), 'MMM d')}` : 'Moved') : past ? 'No answer' : null
  if (!text) return null
  const strong = s === 'went'
  return (
    <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${strong
      ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
      : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'}`}>{text}</span>
  )
}

/** An event as a card: date tile on the left, what and when, Remind on the right. Tap = what happened (sheet). */
function EventRow({ u, noDate, past, focus, onOpen }: { u: Upcoming; noDate?: boolean; past?: boolean; focus?: boolean; onOpen: () => void }) {
  const d = parseISO(u.date)
  const timed = u.date.includes('T')
  const over = u.status === 'cancelled' || u.status === 'missed'
  return (
    <li data-focus={focus ? 'true' : undefined} className={`card flex items-center gap-3 p-3 ${focus ? 'focus-flash' : ''}`}>
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className="w-12 shrink-0 text-center leading-tight">
          {noDate
            ? <p className="font-display text-xl font-bold text-stone-400">?</p>
            : <>
              <p className={`text-[11px] font-bold uppercase ${past || over ? 'text-stone-400' : 'text-orange-600 dark:text-orange-400'}`}>{format(d, 'EEE')}</p>
              <p className={`font-display text-xl font-bold ${past || over ? 'text-stone-400' : ''}`}>{format(d, 'd')}</p>
            </>}
        </div>
        <div className="min-w-0 flex-1">
          <p className={`text-[15px] font-semibold leading-snug ${u.status === 'cancelled' ? 'text-stone-500 line-through decoration-stone-400' : ''}`}>{u.what}</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
            {noDate ? 'New date not set yet' : <>{format(d, isThisYear(d) ? 'MMM d' : 'MMM d, yyyy')}{timed && ` · ${format(d, 'h:mm a')}`}</>} · from a note <ChevronRight className="h-3 w-3" />
          </p>
          <StatusChip u={u} past={past} />
        </div>
      </button>
      {!noDate && !past && (!u.status || u.status === 'moved') && <RemindBtn u={u} />}
    </li>
  )
}

function RemindBtn({ u, wide }: { u: Upcoming; wide?: boolean }) {
  const timed = u.date.includes('T')
  return (
    <button onClick={() => downloadIcs({ title: u.what, start: parseISO(u.date), allDay: !timed, alarmMinutesBefore: timed ? 60 : 9 * 60 })}
      className={wide ? 'btn-ghost flex-1 justify-center gap-1.5 text-sm' : 'flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'}
      title="Add to your phone's calendar with a reminder">
      <BellPlus className="h-4 w-4" /> Remind
    </button>
  )
}

/** "What happened?" for one event: the same answers as the daily check-in, set by hand */
function EventSheet({ u, onClose }: { u: Upcoming | null; onClose: () => void }) {
  const [picking, setPicking] = useState(false)
  const [day, setDay] = useState('')
  const [shown, setShown] = useState<Upcoming | null>(null)
  if (u && u !== shown) { setShown(u); setPicking(false); setDay(u.date.slice(0, 10) > dayKey() ? u.date.slice(0, 10) : '') }
  const x = u ?? shown
  const close = () => { setPicking(false); onClose() }
  if (!x) return <Sheet open={false} onClose={close} title="">{null}</Sheet>

  const key = eventCheckKey(x.id)
  const started = x.date.slice(0, 10) <= dayKey()
  // Moved with "Don't know yet": the date shown is still the old one
  const noDate = !x.date || (x.status === 'moved' && x.movedFrom === x.date)

  async function set(outcome: CheckinOutcome, moveTo?: string | null) {
    const r = await answer({ key, kind: 'event', text: x!.what, memoryId: x!.m.id, due: x!.date, ready: Date.now(), overdue: false, movedFrom: x!.movedFrom }, outcome, moveTo)
    close()
    const label = outcome === 'went' ? 'Marked as went' : outcome === 'missed' ? "Marked as didn't go" : outcome === 'cancelled' ? 'Marked as cancelled'
      : moveTo ? `Moved to ${format(parseISO(moveTo), 'MMM d')}` : 'Moved · no date yet'
    toast(label, { label: 'Undo', run: () => undoAnswer(r) }, 6000)
  }
  async function clear() {
    const prev = await db.checkins.get(key)
    if (!prev) return close()
    await db.checkins.delete(key)
    close()
    toast('Answer cleared', { label: 'Undo', run: () => db.checkins.put(prev) }, 6000)
  }

  const opts: Array<{ o: CheckinOutcome; label: string; icon: LucideIcon; show: boolean }> = [
    { o: 'went', label: 'Went', icon: UserCheck, show: started },
    { o: 'missed', label: "Didn't go", icon: UserX, show: started },
    { o: 'moved', label: 'Rescheduled', icon: CalendarClock, show: true },
    { o: 'cancelled', label: 'Cancelled', icon: Ban, show: true },
  ]
  return (
    <Sheet open={!!u} onClose={close} title={x.what}>
      <p className="-mt-3 mb-4 text-sm text-stone-500 dark:text-stone-400">
        {noDate ? 'New date not set yet' : format(parseISO(x.date), x.date.includes('T') ? 'EEEE, MMM d · h:mm a' : 'EEEE, MMM d')}
        {x.movedFrom && ` · was ${format(parseISO(x.movedFrom), 'MMM d')}`}
      </p>
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">What happened?</h3>
      <div className="grid grid-cols-2 gap-2">
        {opts.filter((p) => p.show).map((p) => {
          const on = x.status === p.o
          return (
            <button key={p.o} onClick={() => (p.o === 'moved' ? setPicking(!picking) : set(p.o))} aria-pressed={on}
              className={`flex items-center gap-2 rounded-2xl border p-3 text-left text-[15px] font-semibold transition active:scale-95 ${on || (p.o === 'moved' && picking)
                ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300'
                : 'border-stone-200 hover:border-stone-300 dark:border-stone-700'}`}>
              <p.icon className="h-5 w-5 shrink-0" strokeWidth={1.75} /> {p.label}
            </button>
          )
        })}
      </div>
      {picking && (
        <div className="mt-3 space-y-2 rounded-2xl bg-stone-50 p-3 dark:bg-stone-800/60">
          <input type="date" className="input" min={dayKey()} value={day} onChange={(e) => setDay(e.target.value)} aria-label="New date" />
          <div className="flex gap-2">
            <button onClick={() => set('moved', null)} className="btn-ghost flex-1 text-sm">Don't know yet</button>
            <button onClick={() => day && set('moved', day)} disabled={!day} className="btn-primary flex-1 text-sm disabled:opacity-50">Set new date</button>
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2 [&>*]:min-w-[8.5rem] [&>*]:whitespace-nowrap">
        <Link to={`/memory/${x.m.id}`} onClick={close} className="btn-ghost flex-1 justify-center gap-1.5 text-sm"><StickyNote className="h-4 w-4" /> Open note</Link>
        {x.status && <button onClick={clear} className="btn-ghost flex-1 justify-center gap-1.5 text-sm"><RotateCcw className="h-4 w-4" /> Clear answer</button>}
        {(!x.status || (x.status === 'moved' && !noDate)) && x.date.slice(0, 10) >= dayKey() && <RemindBtn u={x} wide />}
        <button onClick={() => { close(); removePlan('event', x.id) }} className="btn-ghost flex-1 justify-center gap-1.5 text-sm text-red-600 dark:text-red-400"><Trash2 className="h-4 w-4" /> Delete event</button>
      </div>
    </Sheet>
  )
}
