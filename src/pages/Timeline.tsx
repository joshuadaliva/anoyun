import { memo, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Link, useNavigationType } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { format, isThisYear, isToday, isYesterday, parseISO, differenceInCalendarDays, subDays } from 'date-fns'
import { ArrowUp, CalendarDays, Car, ChevronRight, ListTodo, NotebookPen, HandCoins, HardDriveDownload, PackageSearch, Star } from 'lucide-react'
import { db } from '../db'
import type { CheckLog, CheckType, Debt, Memory, Parking } from '../types'
import { BACKUP_EVERY, QUICK_ACTIONS } from '../lib/constants'
import { ago, dayKey, peso, time } from '../lib/format'
import { exportBackup } from '../lib/backup'
import { isApp } from '../lib/platform'
import { MemoryCard } from '../components/MemoryCard'
import { LongList, Slot } from '../components/LongList'
import { ScrollReveal } from '../components/ui'
import { EmptyAll } from '../components/EmptyPreview'
import { toast } from '../store'
import { checkIcon } from '../lib/checkIcons'
import { WeekStrip } from '../components/WeekStrip'
import { allEvents, allTasks } from '../lib/plans'
import { filedIds } from '../lib/autoFile'
import { smoothScroll } from '../lib/scroll'
import { useGradual } from '../lib/useGradual'
import { totalOpen, withBalances } from '../lib/debts'

/** Everything you record, in one stream: notes plus what the tools logged. */
type Entry =
  | { kind: 'note'; id: string; ts: number; day: string; m: Memory }
  | { kind: 'where'; id: string; ts: number; day: string; item: string; location: string }
  | { kind: 'check'; id: string; ts: number; day: string; log: CheckLog; type?: CheckType }
  | { kind: 'parking'; id: string; ts: number; day: string; p: Parking }
  | { kind: 'debt'; id: string; ts: number; day: string; d: Debt }

const PAGE_DAYS = 30
/** How far back "Show earlier" had loaded, so going back can return to an old day */
let lastSpan = PAGE_DAYS

export default function Timeline() {
  const how = useNavigationType()
  const [span, setSpan] = useState(how === 'POP' ? lastSpan : PAGE_DAYS)
  useEffect(() => { lastSpan = span }, [span])
  // Day picked in the week strip: scroll to it once it's on screen
  const [picked, setPicked] = useState<string | null>(null)
  const stripRef = useRef<HTMLDivElement>(null)

  function pickDay(day: string, count: number) {
    if (!count) return toast(`Nothing saved on ${format(parseISO(day), 'EEEE, MMM d')}.`)
    drawAll()
    setPicked(day)
    // Load far enough back to include it
    const back = differenceInCalendarDays(new Date(), parseISO(day)) + 1
    if (back > span) setSpan(Math.ceil(back / PAGE_DAYS) * PAGE_DAYS)
  }

  const tasks = useLiveQuery(allTasks)
  const events = useLiveQuery(allEvents)
  const data = useLiveQuery(async () => {
    const fromDay = dayKey(subDays(new Date(), span))
    const fromTs = parseISO(fromDay).getTime()
    const [memories, placements, logs, parking, debts, types] = await Promise.all([
      db.memories.where('date').aboveOrEqual(fromDay).toArray(),
      db.placements.where('createdAt').aboveOrEqual(fromTs).toArray(),
      db.checkLogs.where('at').aboveOrEqual(fromTs).toArray(),
      db.parking.where('createdAt').aboveOrEqual(fromTs).toArray(),
      db.debts.where('date').aboveOrEqual(fromDay).toArray(),
      db.checkTypes.toArray(),
    ])
    const items = new Map((await db.items.bulkGet([...new Set(placements.map((p) => p.itemId))])).filter(Boolean).map((i) => [i!.id, i!.name]))

    const entries: Entry[] = [
      ...memories.map((m) => ({ kind: 'note' as const, id: m.id, ts: m.createdAt, day: m.date, m })),
      ...placements.map((p) => ({ kind: 'where' as const, id: p.id, ts: p.createdAt, day: dayKey(p.createdAt), item: items.get(p.itemId) ?? 'Something', location: p.location })),
      ...logs.map((l) => ({ kind: 'check' as const, id: l.id, ts: l.at, day: l.date, log: l, type: types.find((t) => t.id === l.typeId) })),
      ...parking.map((p) => ({ kind: 'parking' as const, id: p.id, ts: p.createdAt, day: dayKey(p.createdAt), p })),
      ...debts.map((d) => ({ kind: 'debt' as const, id: d.id, ts: d.createdAt, day: d.date, d })),
    ]
    // A note the AI filed into a tool ("Nasa sala ang laptop" -> Where is it) shows once, as the note.
    // The note card says where it was saved; the tool's own page still lists it.
    const filed = filedIds(memories)
    for (let i = entries.length - 1; i >= 0; i--) if (entries[i].kind !== 'note' && filed.has(entries[i].id)) entries.splice(i, 1)
    entries.sort((a, b) => (a.day === b.day ? b.ts - a.ts : a.day < b.day ? 1 : -1))

    // Is there anything older than the window?
    const older = (await Promise.all([
      db.memories.where('date').below(fromDay).count(),
      db.placements.where('createdAt').below(fromTs).count(),
      db.checkLogs.where('at').below(fromTs).count(),
      db.parking.where('createdAt').below(fromTs).count(),
      db.debts.where('date').below(fromDay).count(),
    ])).some((n) => n > 0)
    return { entries, older }
  }, [span])

  const days = useMemo(() => {
    const out = new Map<string, Entry[]>()
    for (const e of data?.entries ?? []) {
      if (!out.has(e.day)) out.set(e.day, [])
      out.get(e.day)!.push(e)
    }
    return out
  }, [data])
  // Whole days only, so a day's count is always right
  const { slot, drawAll } = useGradual(useMemo(() => [...days].map(([id, list]) => ({ id, size: list.length })), [days]))

  useEffect(() => {
    if (!picked) return
    const el = document.getElementById(`day-${picked}`)
    if (!el) return
    smoothScroll(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    const t = setTimeout(() => setPicked(null), 2500)
    return () => clearTimeout(t)
  }, [picked, data])

  return (
    <div>
      <h1 className="pt-4 text-[28px] font-bold leading-tight tracking-tight">Timeline</h1>

      <div ref={stripRef}><WeekStrip selected={picked} onPick={pickDay} upcoming={events && [...events.groups.values()].flat()} /></div>
      <BackToWeek target={stripRef} />

      <BackupNudge />
      <Shortcuts tasks={tasks} events={events} />

      {data && days.size === 0 && !data.older && <EmptyAll />}

      <LongList>
        {[...days].map(([day, list], i) => (
          // First day sits closer to the cards above; later days keep a bigger gap so each day stands apart
          <Slot key={day} id={day} show={slot(i)} className={i ? 'mt-6' : 'mt-2'}>
            <DaySection day={day} list={list} flash={picked === day} />
          </Slot>
        ))}
      </LongList>

      {data && days.size === 0 && data.older && <p className="muted py-10 text-center">Nothing in the last {span} days.</p>}
      {data?.older && (!days.size || slot(days.size - 1) !== null) && <button onClick={() => setSpan(span + PAGE_DAYS)} className="btn-ghost mt-6 w-full">Show earlier</button>}
    </div>
  )
}

/**
 * Floating "This week" pill: shows once the week strip has scrolled out of sight (e.g. after
 * tapping a day), and brings you back up to it. Portaled: the page sits in a transformed motion.div.
 */
function BackToWeek({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const [away, setAway] = useState(false)
  useEffect(() => {
    const el = target.current
    if (!el) return
    // Gone = scrolled up under the sticky header (3.5rem + a little), not just below the fold
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting && e.boundingClientRect.top < 64), { rootMargin: '-64px 0px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [target])

  return createPortal(
    // propagate: it also leaves when the whole page does
    <AnimatePresence propagate>
      {away && (
        <div style={{ bottom: 'calc(5.25rem + env(safe-area-inset-bottom))' }} className="pointer-events-none fixed inset-x-0 z-[45] flex justify-center">
          <motion.button key="top" initial={{ opacity: 0, y: 16, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.9, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 500, damping: 32 }} whileTap={{ scale: 0.92 }}
            onClick={() => { navigator.vibrate?.(10); smoothScroll(() => window.scrollTo({ top: 0, behavior: 'smooth' })) }}
            className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-stone-900/15 dark:bg-stone-100 dark:text-stone-900">
            <ArrowUp className="h-4 w-4" strokeWidth={2.4} /> This week
          </motion.button>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/* ---------- Day sections, Photos-style ---------- */

function dayTitle(key: string) {
  const d = parseISO(key)
  if (isToday(d)) return { title: 'Today', sub: format(d, 'EEEE, MMMM d') }
  if (isYesterday(d)) return { title: 'Yesterday', sub: format(d, 'EEEE, MMMM d') }
  const diff = differenceInCalendarDays(new Date(), d)
  if (diff > 0 && diff < 7) return { title: format(d, 'EEEE'), sub: format(d, 'MMMM d') }
  if (diff < 0) return { title: format(d, isThisYear(d) ? 'MMMM d' : 'MMMM d, yyyy'), sub: 'Upcoming' }
  return { title: format(d, isThisYear(d) ? 'MMMM d' : 'MMMM d, yyyy'), sub: format(d, 'EEEE') }
}

const DaySection = memo(function DaySection({ day, list, flash }: { day: string; list: Entry[]; flash?: boolean }) {
  const { title, sub } = dayTitle(day)
  return (
    <section id={`day-${day}`} className="scroll-mt-28">
      <header className={`sticky top-14 z-10 -mx-4 flex items-baseline gap-2 px-4 py-2 transition-colors duration-500 ${flash ? 'bg-orange-100 dark:bg-orange-500/15' : 'bg-paper dark:bg-[#12100e]'}`}>
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        <span className="text-xs font-medium text-stone-600 dark:text-stone-400">{sub} · {list.length}</span>
      </header>
      <ol className="mt-1 space-y-2">
        {list.map((e, i) => (
          <ScrollReveal as="li" key={e.id} i={i} className="flex gap-3">
            <time className={`w-[3.6rem] shrink-0 whitespace-nowrap text-right text-[11px] font-medium tabular-nums leading-tight text-stone-600 dark:text-stone-400 pt-4`}>
              {time(e.ts)}
            </time>
            <div className="min-w-0 flex-1">{e.kind === 'note' ? <MemoryCard m={e.m} showTime={false} /> : <EventRow e={e} />}</div>
          </ScrollReveal>
        ))}
      </ol>
    </section>
  )
})

/** Small things the tools logged: one quiet line, not a card */
/** Something saved into a tool (Where is it, checks, parking, debts): looks like a note card, with the same small tool tag at the bottom */
function EventRow({ e }: { e: Exclude<Entry, { kind: 'note' }> }) {
  let to = '/'
  let Ico: typeof PackageSearch = PackageSearch
  let tool = ''
  let title: ReactNode
  let sub: ReactNode = null
  let done = false
  if (e.kind === 'where') {
    to = '/where'; Ico = PackageSearch; tool = 'Where is it'
    title = e.item
    sub = <>Put in · <span className="text-stone-700 dark:text-stone-300">{e.location}</span></>
  } else if (e.kind === 'check') {
    Ico = checkIcon(e.type); to = `/checks?log=${e.log.id}`; tool = 'Did I do it'
    title = e.type?.label ?? 'Check'
    sub = 'Done'
  } else if (e.kind === 'parking') {
    to = '/parking'; Ico = Car; tool = 'Parking'
    title = <>Parked{e.p.active && <span className="ml-1.5 rounded bg-orange-100 px-1.5 py-0.5 align-middle text-[10px] font-bold text-orange-700 dark:bg-orange-500/15 dark:text-orange-400">NOW</span>}</>
    sub = e.p.note || null
  } else {
    to = '/debts'; Ico = HandCoins; tool = 'Debts'
    const what = e.d.kind === 'money' ? peso(e.d.amount ?? 0) : e.d.itemName ?? 'something'
    title = e.d.direction === 'owedToMe' ? <>{e.d.personName} borrowed {what}</> : <>You borrowed {what} from {e.d.personName}</>
    sub = e.d.settled ? 'Settled' : e.d.purpose || null
    done = !!e.d.settled
  }
  return (
    <Link to={to}
      className="block rounded-2xl border border-stone-200 bg-white p-3.5 transition hover:border-stone-300 active:scale-[.99] dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-700">
      <p className={`line-clamp-2 font-semibold leading-snug ${done ? 'text-stone-400 line-through decoration-stone-300' : ''}`}>{title}</p>
      {sub && <p className="mt-0.5 line-clamp-2 text-[15px] leading-relaxed text-stone-600 dark:text-stone-400">{sub}</p>}
      <div className="mt-2.5 flex text-xs">
        <span className="flex items-center gap-1 rounded-md bg-stone-100 px-1.5 py-1 font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
          <Ico className="h-3.5 w-3.5" /> {tool} <ChevronRight className="-ml-0.5 h-3 w-3 opacity-60" />
        </span>
      </div>
    </Link>
  )
}

/* ---------- The tools, as a shortcut strip ---------- */

const SHORT: Record<string, string> = { '/where': 'Where is it', '/checks': 'Did I do it', '/parking': 'Parking', '/debts': 'Debts', '/facts': 'Facts' }

function Shortcuts({ tasks, events }: { tasks?: Awaited<ReturnType<typeof allTasks>>; events?: Awaited<ReturnType<typeof allEvents>> }) {
  const stats = useLiveQuery(async () => {
    const [items, lastCheck, types, parking, debts, payments, facts] = await Promise.all([
      db.items.count(), db.checkLogs.orderBy('at').last(), db.checkTypes.toArray(),
      db.parking.orderBy('createdAt').reverse().filter((p) => p.active).first(),
      db.debts.filter((d) => !d.settled).toArray(), db.payments.toArray(), db.facts.count(),
    ])
    const starred = await db.memories.filter((m) => !!m.important).count()
    const notes = await db.memories.count()
    const notesToday = await db.memories.where('date').equals(dayKey()).count()
    const owed = totalOpen(withBalances(debts, payments), 'owedToMe')
    const check = lastCheck && types.find((t) => t.id === lastCheck.typeId)
    return {
      '/where': items ? `${items} saved` : 'Nothing yet',
      '/checks': check ? `${check.label}, ${lastCheck!.date === dayKey() ? time(lastCheck!.at) : ago(lastCheck!.at)}` : 'Tap to log',
      '/parking': parking ? ago(parking.createdAt) : 'Not parked',
      '/debts': debts.length ? (owed > 0 ? `${peso(owed)} to you` : `${debts.length} open`) : 'All clear',
      '/facts': facts ? `${facts} saved` : 'IDs, sizes',
      starred: starred ? `${starred} saved` : 'Star a note',
      notes: notesToday ? `${notesToday} today` : notes ? `${notes} saved` : 'Record one',
    } as Record<string, string>
  })
  const tasksHint = !tasks ? '' : tasks.overdue ? `${tasks.overdue} overdue` : tasks.next ? tasks.next.t.text : 'Nothing to do'
  const ev = events?.next
  const eventsHint = !events ? '' : ev ? `${format(parseISO(ev.date), 'MMM d')} · ${ev.what}` : 'Nothing coming up'
  const card = 'flex w-[7.5rem] shrink-0 flex-col gap-2.5 rounded-2xl border border-stone-200 bg-white p-3 text-left transition hover:border-stone-300 active:scale-[.97] dark:border-stone-800 dark:bg-stone-900'
  return (
    <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-0.5">
      <Link to="/tasks" className={card}>
        <ListTodo className="h-5 w-5 text-orange-500" strokeWidth={2} />
        <span>
          <span className="block text-sm font-semibold leading-tight">Tasks</span>
          <span className={`mt-0.5 block truncate text-[11px] ${tasks?.overdue ? 'font-semibold text-red-600' : 'text-stone-500'}`}>{tasksHint}</span>
        </span>
      </Link>
      <Link to="/events" className={card}>
        <CalendarDays className="h-5 w-5 text-orange-500" strokeWidth={2} />
        <span>
          <span className="block text-sm font-semibold leading-tight">Events</span>
          <span className="mt-0.5 block truncate text-[11px] text-stone-500">{eventsHint}</span>
        </span>
      </Link>
      <Link to="/notes" className={card}>
        <NotebookPen className="h-5 w-5 text-orange-500" strokeWidth={2} />
        <span>
          <span className="block text-sm font-semibold leading-tight">Notes</span>
          <span className="mt-0.5 block truncate text-[11px] text-stone-500">{stats?.notes ?? ''}</span>
        </span>
      </Link>
      {QUICK_ACTIONS.map((a) => (
        <Link key={a.to} to={a.to} className={card}>
          <a.icon className="h-5 w-5 text-orange-500" strokeWidth={2} />
          <span>
            <span className="block text-sm font-semibold leading-tight">{SHORT[a.to] ?? a.label}</span>
            <span className="mt-0.5 block truncate text-[11px] text-stone-500">{stats?.[a.to] ?? a.hint}</span>
          </span>
        </Link>
      ))}
      <Link to="/starred" className={card}>
        <Star className="h-5 w-5 text-orange-500" strokeWidth={2} />
        <span>
          <span className="block text-sm font-semibold leading-tight">Starred</span>
          <span className="mt-0.5 block truncate text-[11px] text-stone-500">{stats?.starred ?? ''}</span>
        </span>
      </Link>
    </div>
  )
}

function BackupNudge() {
  const b = useLiveQuery(async () => ({ count: await db.memories.count(), last: (await db.settings.get('lastBackupAt'))?.value as number | undefined }))
  if (isApp || !b || b.count < 3 || (b.last && Date.now() - b.last < BACKUP_EVERY)) return null
  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl bg-stone-900 p-3 pl-4 text-white dark:bg-stone-800">
      <HardDriveDownload className="h-5 w-5 shrink-0 text-orange-400" />
      <p className="flex-1 text-sm"><b>Back up your memories.</b> <span className="text-white/60">{b.last ? `Last one ${ago(b.last)}.` : 'They only live on this phone.'}</span></p>
      <button onClick={async () => { await exportBackup(); toast('Backup saved to your downloads.') }} className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold">Back up</button>
    </div>
  )
}
