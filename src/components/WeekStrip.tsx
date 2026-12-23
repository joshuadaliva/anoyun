import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AnimatePresence, motion } from 'motion/react'
import { addDays, addWeeks, differenceInCalendarWeeks, format, isSameMonth, isToday, parseISO, startOfWeek } from 'date-fns'
import { AudioLines, CalendarDays, Car, ChevronLeft, ChevronRight, CircleCheck, HandCoins, NotebookPen, PackageSearch, type LucideIcon } from 'lucide-react'
import { db } from '../db'
import { dayKey } from '../lib/format'
import { filedIds } from '../lib/autoFile'
import type { Upcoming } from '../lib/upcoming'

type Kind = 'voice' | 'note' | 'check' | 'where' | 'parking' | 'debt'
const ICONS: Record<Kind, LucideIcon> = { voice: AudioLines, note: NotebookPen, check: CircleCheck, where: PackageSearch, parking: Car, debt: HandCoins }

/** Weeks loaded on each side of the one shown, so their icons are ready before they slide in */
const PRELOAD = 2

/** The old week leaves as the new one follows it in. dir: 1 = going forward, -1 = going back */
const slide = {
  enter: (dir: number) => ({ x: dir > 0 ? '102%' : '-102%', opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir > 0 ? '-102%' : '102%', opacity: 0 }),
}

/**
 * "This week": one pill per day (Mon–Sun). Each shows an icon for what you recorded most
 * that day and how many things. Tap a day to jump to it in the Timeline.
 * Days ahead show a calendar icon when they have events; tapping one opens those events.
 * Change weeks with the arrows or by swiping the pills.
 */
export function WeekStrip({ selected, onPick, upcoming = [] }: { selected?: string | null; onPick: (day: string, count: number) => void; upcoming?: Upcoming[] }) {
  const nav = useNavigate()
  // offset: 0 = this week, -1 = last week, 1 = next week…
  const [{ offset, dir }, setWeek] = useState({ offset: 0, dir: 1 })
  const swiped = useRef(false)
  const coming = upcoming.filter((u) => u.status !== 'cancelled')
  // You can go forward as far as the last event
  const lastWeek = Math.max(0, ...coming.map((u) => differenceInCalendarWeeks(parseISO(u.date), new Date(), { weekStartsOn: 1 })))
  const start = addWeeks(startOfWeek(new Date(), { weekStartsOn: 1 }), offset)
  const days = Array.from({ length: 7 }, (_, i) => dayKey(addDays(start, i)))
  const from = days[0]
  const to = days[6]
  const loadFrom = dayKey(addWeeks(start, -PRELOAD))
  const loadTo = dayKey(addDays(start, 6 + PRELOAD * 7))

  const go = (step: 1 | -1) => setWeek((w) => (step > 0 && w.offset >= lastWeek ? w : { offset: w.offset + step, dir: step }))

  const stats = useLiveQuery(async () => {
    const fromTs = parseISO(loadFrom).getTime()
    const toTs = addDays(parseISO(loadTo), 1).getTime()
    const [memories, placements, logs, parking, debts] = await Promise.all([
      db.memories.where('date').between(loadFrom, loadTo, true, true).toArray(),
      db.placements.where('createdAt').between(fromTs, toTs, true, false).toArray(),
      db.checkLogs.where('date').between(loadFrom, loadTo, true, true).toArray(),
      db.parking.where('createdAt').between(fromTs, toTs, true, false).toArray(),
      db.debts.where('date').between(loadFrom, loadTo, true, true).toArray(),
    ])
    const out: Record<string, Partial<Record<Kind, number>>> = {}
    const add = (day: string, k: Kind) => { (out[day] ??= {})[k] = (out[day][k] ?? 0) + 1 }
    // Count like the Timeline's "All": something the AI filed from a note counts once, as the note
    const filed = filedIds(memories)
    memories.forEach((m) => add(m.date, m.audio && !m.text ? 'voice' : 'note'))
    placements.forEach((p) => !filed.has(p.id) && add(dayKey(p.createdAt), 'where'))
    logs.forEach((l) => !filed.has(l.id) && add(l.date, 'check'))
    parking.forEach((p) => !filed.has(p.id) && add(dayKey(p.createdAt), 'parking'))
    debts.forEach((d) => !filed.has(d.id) && add(d.date, 'debt'))
    return out
  }, [loadFrom, loadTo])

  const range = isSameMonth(parseISO(from), parseISO(to))
    ? `${format(parseISO(from), 'MMM d')}–${format(parseISO(to), 'd')}`
    : `${format(parseISO(from), 'MMM d')} – ${format(parseISO(to), 'MMM d')}`
  const title = offset === 0 ? 'This week' : offset === -1 ? 'Last week' : offset === 1 ? 'Next week' : offset > 1 ? `In ${offset} weeks` : `${-offset} weeks ago`

  return (
    <section className="mt-4" aria-label={title}>
      <div className="mb-2 flex items-center gap-1">
        <h2 className="flex-1 text-base font-bold tracking-tight"><Crossfade text={title} /></h2>
        <span className="mr-1 text-xs font-semibold tabular-nums text-stone-600 dark:text-stone-400"><Crossfade text={range} className="justify-items-end" /></span>
        <button onClick={() => go(-1)} className="icon-btn h-8 w-8" aria-label="Previous week"><ChevronLeft className="h-4 w-4" /></button>
        <button onClick={() => go(1)} disabled={offset >= lastWeek} className="icon-btn h-8 w-8 disabled:opacity-30" aria-label="Next week"><ChevronRight className="h-4 w-4" /></button>
      </div>
      {/* Both weeks share one grid cell while they slide; clipped at the screen edges, not above (count badges stick out) */}
      <div className="-mx-4 grid overflow-x-clip px-4">
        <AnimatePresence initial={false} custom={dir}>
          <motion.div key={from} custom={dir} variants={slide} initial="enter" animate="center" exit="exit"
            transition={{ x: { type: 'spring', stiffness: 320, damping: 36 }, opacity: { duration: 0.2 } }}
            drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: offset < lastWeek ? 0.6 : 0.12, right: 0.6 }}
            onPointerDownCapture={() => { swiped.current = false }}
            onDragStart={() => { swiped.current = true }}
            onDragEnd={(_, { offset: moved, velocity }) => {
              // A long drag, or a quick flick (24px or more, so a shaky tap doesn't change the week)
              if (moved.x < -60 || (moved.x < -24 && velocity.x < -400)) go(1)
              else if (moved.x > 60 || (moved.x > 24 && velocity.x > 400)) go(-1)
            }}
            // Letting go of a swipe over a pill is not a tap on that day (detail 0 = keyboard, always let through)
            onClickCapture={(e) => { if (swiped.current && e.detail) { e.preventDefault(); e.stopPropagation(); swiped.current = false } }}
            className="grid min-w-0 grid-cols-7 gap-1.5 [grid-area:1/1]">
            {days.map((day) => {
              const d = parseISO(day)
              const counts = stats?.[day] ?? {}
              const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0)
              const top = (Object.entries(counts) as Array<[Kind, number]>).sort((a, b) => b[1] - a[1])[0]?.[0]
              const today = isToday(d)
              const future = day > dayKey()
              // Events count only where nothing is recorded yet: days ahead, or a today that's still empty
              const events = (future || today) && !total ? coming.filter((u) => u.date.slice(0, 10) === day) : []
              const Icon = top ? ICONS[top] : events.length ? CalendarDays : null
              const n = total || events.length
              const what = events.length ? `${events.length === 1 ? '1 event' : `${events.length} events`}, ${events.map((u) => u.what).join(', ')}` : total ? `${total} saved` : 'nothing saved'
              const on = selected === day
              return (
                <button key={day} onClick={() => (events.length ? nav(`/events?day=${day}`) : onPick(day, total))} disabled={future && !n}
                  aria-label={`${format(d, 'EEEE, MMMM d')}: ${what}`} aria-pressed={on}
                  className={`relative flex h-[84px] flex-col items-center justify-between rounded-2xl border py-2 transition active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${on
                    ? 'border-orange-500 bg-orange-500 text-white'
                    : today ? 'border-orange-500 bg-white text-stone-900 dark:bg-stone-900 dark:text-stone-100'
                      : 'border-stone-200 bg-white text-stone-700 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'}`}>
                  <span className={`text-[11px] font-bold ${on ? 'text-white' : today ? 'text-orange-600 dark:text-orange-400' : 'text-stone-500 dark:text-stone-400'}`}>{format(d, 'EEEEEE')}</span>
                  {Icon ? <Icon className={`h-[18px] w-[18px] ${on ? 'text-white' : 'text-orange-500'}`} strokeWidth={2} />
                    : <span className={`h-1 w-1 rounded-full ${on ? 'bg-white/70' : 'bg-stone-300 dark:bg-stone-700'}`} />}
                  <span className={`text-[13px] font-bold tabular-nums leading-none ${on ? 'text-white' : n ? '' : 'text-stone-500'}`}>{format(d, 'd')}</span>
                  {n > 1 && (
                    <span className={`absolute -right-1 -top-1.5 min-w-[18px] rounded-full px-1 text-[10px] font-bold leading-[18px] tabular-nums ${on
                      ? 'bg-white text-orange-600 ring-2 ring-orange-500' : 'bg-orange-500 text-white ring-2 ring-paper dark:ring-[#12100e]'}`}>{n > 99 ? '99+' : n}</span>
                  )}
                </button>
              )
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  )
}

/** Text that fades into its next value in place */
function Crossfade({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`grid ${className}`}>
      <AnimatePresence initial={false}>
        <motion.span key={text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
          className="whitespace-nowrap [grid-area:1/1]">{text}</motion.span>
      </AnimatePresence>
    </span>
  )
}
