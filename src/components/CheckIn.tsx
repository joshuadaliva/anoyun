/**
 * Daily check-in (spec: docs/Daily Check-in Feature.docx)
 * - CheckInButton: calendar-check icon in the top bar, orange number = cards waiting now
 * - CheckInSheet: the swipe cards (right = Done / Pumunta, left = Skip / Hindi pumunta, middle = Tomorrow / Iba pa),
 *   or, with nothing waiting: "All done today" (change an answer), "Later today", "Nothing today"
 * - useCheckinAutoOpen: opens the sheet by itself once a day, the first time the app is opened with cards waiting
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link, useLocation } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AnimatePresence, animate, motion, useMotionValue, useTransform, type MotionValue } from 'motion/react'
import { format, parseISO } from 'date-fns'
import { ArrowLeft, CalendarCheck, CalendarClock, CalendarDays, CalendarX2, Check, ChevronRight, Clock, ListChecks, MoreHorizontal, RotateCw, Undo2, X } from 'lucide-react'
import { db, getSetting, setSetting } from '../db'
import { useApp } from '../store'
import { answer, computeCheckin, describe, DEFAULT_CHECKIN, getCheckinPrefs, undoAnswer, type CheckItem, type CheckinPrefs } from '../lib/checkin'
import { dayKey } from '../lib/format'
import { playSwipe } from '../lib/sounds'
import type { CheckinOutcome, CheckinRecord } from '../types'
import { Sheet } from './ui'

/** Re-check every minute and when the app comes back to the screen (cards become due with time, not only with data) */
function useMinute() {
  const [t, setT] = useState(() => Date.now())
  useEffect(() => {
    const bump = () => setT(Date.now())
    const id = setInterval(bump, 60_000)
    const vis = () => !document.hidden && bump()
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis) }
  }, [])
  return t
}

export function useCheckinPrefs(): CheckinPrefs {
  const v = useLiveQuery(() => db.settings.get('checkin'))?.value as Partial<CheckinPrefs> | undefined
  return { ...DEFAULT_CHECKIN, ...v }
}

function useCheckin() {
  const t = useMinute()
  return useLiveQuery(() => computeCheckin(), [t])
}

/** Top bar icon. Hidden when the check-in is turned off in Settings. */
export function CheckInButton() {
  const prefs = useCheckinPrefs()
  const data = useCheckin()
  const setOpen = useApp((s) => s.setCheckinOpen)
  const open = useApp((s) => s.checkinOpen)
  const [flick, setFlick] = useState(false)
  if (!prefs.on) return null
  const n = data?.pending.length ?? 0
  function tap() {
    if (flick) return
    navigator.vibrate?.(10)
    // The front card flicks away like a swipe, then the deck opens
    setFlick(true)
    setTimeout(() => { setOpen(true); setFlick(false) }, 200)
  }
  return (
    <button onClick={tap} className={`head-btn relative ${open ? 'head-btn-on' : ''}`} aria-label={n ? `Check-in: ${n} waiting` : 'Check-in'}>
      <FannedCards active={n > 0} flick={flick} />
      <AnimatePresence>
        {n > 0 && (
          <motion.span key="n" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
            className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-orange-500 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-paper dark:ring-[#12100e]">
            {n > 9 ? '9+' : n}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  )
}

/** Three fanned cards: the swipe deck. Front card is orange while cards are waiting, gray when there's nothing. */
function FannedCards({ active, flick }: { active: boolean; flick: boolean }) {
  const card = { width: 9.5, height: 13.5, rx: 2.2 }
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 overflow-visible" fill="none" strokeWidth={1.8} strokeLinejoin="round" aria-hidden>
      <rect x={2.5} y={6} {...card} transform="rotate(-16 7.25 12.75)" className="fill-white stroke-stone-300 dark:fill-stone-900 dark:stroke-stone-600" />
      <rect x={6.5} y={5} {...card} transform="rotate(-3 11.25 11.75)" className="fill-white stroke-stone-400 dark:fill-stone-900 dark:stroke-stone-500" />
      <motion.rect x={10.5} y={4.5} {...card} initial={false}
        animate={flick ? { rotate: 34, x: 5, y: -1, opacity: 0 } : { rotate: 11, x: 0, y: 0, opacity: 1 }}
        transition={flick ? { duration: 0.2, ease: 'easeIn' } : { type: 'spring', stiffness: 500, damping: 28 }}
        style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
        className={`fill-white dark:fill-stone-900 ${active ? 'stroke-orange-500' : 'stroke-stone-500 dark:stroke-stone-400'}`} />
    </svg>
  )
}

/** Opens the sheet by itself once a day: first time the app is opened (or comes back) with cards waiting */
export function useCheckinAutoOpen(enabled: boolean) {
  const { pathname } = useLocation()
  const path = useRef(pathname)
  path.current = pathname
  useEffect(() => {
    if (!enabled) return
    let busy = false
    const tryOpen = async () => {
      if (busy || document.hidden || useApp.getState().checkinOpen) return
      // Not while writing or recording a note, or in a chat
      if (/^\/(capture|ask|memory\/[^/]+\/edit)/.test(path.current)) return
      busy = true
      try {
        const prefs = await getCheckinPrefs()
        if (!prefs.on) return
        const today = dayKey()
        if ((await getSetting<string | null>('checkinShownDay', null)) === today) return
        if (!(await computeCheckin()).pending.length) return
        await setSetting('checkinShownDay', today)
        useApp.getState().setCheckinOpen(true)
      } finally { busy = false }
    }
    const t = setTimeout(tryOpen, 700) // let the first screen settle
    const vis = () => !document.hidden && tryOpen()
    document.addEventListener('visibilitychange', vis)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', vis) }
  }, [enabled])
}

export function CheckInSheet() {
  const open = useApp((s) => s.checkinOpen)
  const setOpen = useApp((s) => s.setCheckinOpen)
  const data = useCheckin()
  // This sitting's answers: progress dots, end summary, Undo
  const [session, setSession] = useState<CheckinRecord[]>([])
  // "Check in now" on Later today: these cards early (keys), before their time
  const [early, setEarly] = useState<string[] | null>(null)
  useEffect(() => { if (!open) { setSession([]); setEarly(null) } }, [open])
  // Answered ones drop out of "later" by themselves, so the early deck shrinks as you go
  const earlyItems = early && data ? data.later.filter((x) => early.includes(x.key)) : []
  const deck = data?.pending.length ? data.pending : earlyItems

  const title = `Check-in · ${format(new Date(), 'EEE, MMM d')}`
  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={title}>
      {data && (deck.length
        ? <Deck items={deck} session={session} onAnswered={(r) => setSession((s) => [...s, r])}
          onUndo={async () => { const r = session.at(-1); if (r) { await undoAnswer(r); setSession((s) => s.slice(0, -1)) } }} />
        : <Overview data={data} session={session} onClose={() => setOpen(false)} onChange={(r) => { setSession([]); undoAnswer(r) }} onEarly={setEarly} />)}
    </Sheet>
  )
}

// ---------- The card stack ----------

const SWIPE = 100

type Mode = 'main' | 'more' | 'pick'
type Fly = (dir: -1 | 0 | 1) => Promise<void>

function Deck({ items, session, onAnswered, onUndo }: {
  items: CheckItem[]; session: CheckinRecord[]; onAnswered: (r: CheckinRecord) => void; onUndo: () => void
}) {
  // Events: 'more' = "Iba pa" (swipe right = Na-reschedule, left = Hindi natuloy), 'pick' = choosing the new date
  const [mode, setMode] = useState<Mode>('main')
  const busy = useRef(false)
  const flyRef = useRef<Fly | null>(null)
  const top = items[0]
  const total = session.length + items.length
  const last = session.at(-1)
  // How far the top card is dragged (the card reports it): lights up the button on that side
  const mx = useMotionValue(0)
  const right = useTransform(mx, [0, SWIPE], [0, 1], { clamp: true })
  const left = useTransform(mx, [-SWIPE, 0], [1, 0], { clamp: true })
  useEffect(() => setMode('main'), [top?.key])
  // A small buzz when a swipe has gone far enough to count
  useEffect(() => {
    let past = false
    return mx.on('change', (v) => {
      const now = Math.abs(v) >= SWIPE
      if (now && !past) navigator.vibrate?.(8)
      past = now
    })
  }, [mx])

  async function act(outcome: CheckinOutcome, dir: -1 | 0 | 1, moveTo?: string | null) {
    if (busy.current || !top) return
    busy.current = true
    navigator.vibrate?.(10)
    try {
      await flyRef.current?.(dir)
      onAnswered(await answer(top, outcome, moveTo))
    } finally { busy.current = false }
  }
  const isTask = top.kind === 'task'
  /** Returns false when the card should spring back instead of flying away */
  const swipe = (d: 1 | -1): boolean => {
    if (mode === 'main') { act(isTask ? (d > 0 ? 'done' : 'skip') : d > 0 ? 'went' : 'missed', d); return true }
    if (d < 0) { act('cancelled', -1); return true }
    setMode('pick') // Na-reschedule: ask for the new date first
    return false
  }

  /** By finger or arrow key: sounds like the button on that side */
  const swipeAloud = (d: 1 | -1) => {
    if (busy.current) return false
    if (d > 0) playSwipe(mode === 'main' ? 'done' : 'tick', 0.8)
    else playSwipe(mode === 'main' ? 'swish' : 'thud', 0.2)
    return swipe(d)
  }

  // Arrow keys on a computer
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowRight') swipeAloud(1)
      if (e.key === 'ArrowLeft') swipeAloud(-1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  const labels = isTask ? { yes: 'Done', no: 'Skip' } : mode === 'main' ? { yes: 'Pumunta', no: 'Hindi pumunta' } : { yes: 'Na-reschedule', no: 'Hindi natuloy' }
  const hint = mode === 'pick' ? 'Pick the new date, or tap “Hindi ko pa alam”'
    : `Swipe right = ${labels.yes.toLowerCase()} · left = ${labels.no.toLowerCase()}`

  return (
    <div>
      <div className="mb-4 flex gap-1" aria-label={`${session.length} of ${total} answered`}>
        {Array.from({ length: Math.min(total, 12) }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < session.length ? 'bg-orange-500' : 'bg-stone-200 dark:bg-stone-700'}`} />
        ))}
      </div>

      <div className="relative h-[300px]">
        {items.slice(1, 3).reverse().map((x) => {
          const depth = items.indexOf(x)
          return (
            <div key={x.key} aria-hidden className="absolute inset-0 rounded-3xl border border-stone-200 bg-white transition-all dark:border-stone-700 dark:bg-stone-800"
              style={{ transform: `translateY(${depth * 14}px) scale(${1 - depth * 0.05})`, opacity: depth === 1 ? 0.7 : 0.4 }} />
          )
        })}
        <TopCard key={top.key} x={top} drag={mx} flyRef={flyRef} yes={labels.yes} no={labels.no} onSwipe={swipeAloud} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {mode === 'main'
          ? (
            <motion.div key="btns" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.08 } }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} className="mt-8 flex items-start justify-center gap-6">
              <RoundBtn glow={left} label={labels.no} onClick={() => swipe(-1)}><X className="h-7 w-7" strokeWidth={2.4} /></RoundBtn>
              {isTask
                ? <RoundBtn small label="Tomorrow" onClick={() => act('tomorrow', 0)}><RotateCw className="h-5 w-5" /></RoundBtn>
                : <RoundBtn small label="Iba pa" onClick={() => setMode('more')}><MoreHorizontal className="h-6 w-6" /></RoundBtn>}
              <RoundBtn primary glow={right} label={labels.yes} onClick={() => swipe(1)}><Check className="h-7 w-7" strokeWidth={2.6} /></RoundBtn>
            </motion.div>
          )
          : <MorePanel key="more" picking={mode === 'pick'} left={left} right={right}
            onBack={() => setMode(mode === 'pick' ? 'more' : 'main')} onPick={() => setMode('pick')}
            onMove={(d) => act('moved', 0, d)} onCancel={() => act('cancelled', -1)} />}
      </AnimatePresence>

      <p className="mt-4 text-center text-xs text-stone-500 dark:text-stone-400">{hint}</p>
      <div className="mt-2 flex min-h-10 items-center justify-center">
        {last && (
          <button onClick={onUndo} className="flex max-w-full items-center gap-2 rounded-full bg-stone-100 px-4 py-2 text-sm font-semibold text-stone-700 active:scale-95 dark:bg-stone-800 dark:text-stone-200">
            <Undo2 className="h-4 w-4 shrink-0" /> <span className="truncate">Undo · {last.text}: {describe(last)}</span>
          </button>
        )}
      </div>
    </div>
  )
}

function TopCard({ x, drag, flyRef, yes, no, onSwipe }: {
  x: CheckItem; drag: MotionValue<number>; flyRef: RefObject<Fly | null>; yes: string; no: string; onSwipe: (dir: 1 | -1) => boolean
}) {
  // Each card has its own position; the deck only hears how far it's dragged
  const mx = useMotionValue(0)
  useEffect(() => {
    drag.set(0)
    const off = mx.on('change', (v) => drag.set(v))
    return () => { off(); drag.set(0) }
  }, [mx, drag])
  const my = useMotionValue(0)
  const opacity = useMotionValue(1)
  const rotate = useTransform(mx, [-220, 220], [-14, 14])
  const yesOp = useTransform(mx, [20, SWIPE], [0, 1])
  const noOp = useTransform(mx, [-SWIPE, -20], [1, 0])
  // The card takes on the color of the side it's heading to
  const yesTint = useTransform(mx, [0, SWIPE * 1.4], [0, 1])
  const noTint = useTransform(mx, [-SWIPE * 1.4, 0], [1, 0])
  const isTask = x.kind === 'task'

  useEffect(() => {
    flyRef.current = async (dir) => {
      const opts = { duration: 0.24, ease: 'easeIn' as const }
      const away = Promise.all([dir ? animate(mx, dir * 520, opts) : animate(my, -360, opts), animate(opacity, 0, opts)])
      // Touching the card while it leaves stops it, and then it never says it's finished: the answer is saved anyway
      await Promise.race([away, new Promise((r) => setTimeout(r, 400))])
    }
    return () => { flyRef.current = null }
  }, [flyRef, mx, my, opacity])

  const d = parseISO(x.due)
  const timed = x.due.includes('T')
  const when = x.overdue
    ? `${format(d, 'EEE, MMM d')}${timed ? ` · ${format(d, 'h:mm a')}` : ''} · overdue`
    : `${isTask ? 'Due today' : 'Today'}${timed ? ` · ${format(d, 'h:mm a')}` : ''}`
  const back = () => animate(mx, 0, { type: 'spring', stiffness: 500, damping: 32 })

  return (
    <motion.div
      className="absolute inset-0 flex cursor-grab touch-none select-none flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white p-5 shadow-[0_10px_30px_rgb(60_30_10/0.10)] active:cursor-grabbing dark:border-stone-700 dark:bg-stone-800 dark:shadow-none"
      style={{ x: mx, y: my, rotate, opacity }}
      initial={{ scale: 0.95, y: 14 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      drag="x" dragElastic={0.9} dragMomentum={false}
      onDragEnd={(_, i) => {
        // A fast flick counts too, but only if the card is already on that side
        const dir = i.offset.x > SWIPE || (i.offset.x > 40 && i.velocity.x > 700) ? 1 : i.offset.x < -SWIPE || (i.offset.x < -40 && i.velocity.x < -700) ? -1 : 0
        if (!dir || !onSwipe(dir)) back()
      }}>
      <motion.div aria-hidden style={{ opacity: yesTint }} className="pointer-events-none absolute inset-0 bg-orange-100/80 dark:bg-orange-500/20" />
      <motion.div aria-hidden style={{ opacity: noTint }} className="pointer-events-none absolute inset-0 bg-stone-200/80 dark:bg-stone-950/50" />
      <motion.span style={{ opacity: yesOp }} className="pointer-events-none absolute right-5 top-6 z-10 rotate-12 rounded-lg border-[3px] border-orange-500 bg-white/70 px-2.5 py-0.5 text-lg font-extrabold uppercase text-orange-500 dark:bg-stone-900/60">
        {yes}
      </motion.span>
      <motion.span style={{ opacity: noOp }} className="pointer-events-none absolute left-5 top-6 z-10 -rotate-12 rounded-lg border-[3px] border-stone-500 bg-white/70 px-2.5 py-0.5 text-lg font-extrabold uppercase text-stone-600 dark:bg-stone-900/60 dark:text-stone-300">
        {no}
      </motion.span>

      <div className="relative flex gap-1.5">
        <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">{isTask ? 'Task' : 'Event'}</span>
        {x.overdue && <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-600 dark:bg-stone-700 dark:text-stone-200">Overdue</span>}
      </div>
      <h3 className="font-display relative mt-4 line-clamp-4 text-[26px] font-bold leading-[1.15] tracking-tight">{x.text}</h3>
      <p className="relative mt-2 text-[15px] text-stone-500 dark:text-stone-400">
        {when}{x.person && ` · ${x.person}`}{x.movedFrom && ` · moved from ${format(parseISO(x.movedFrom), 'MMM d')}`}
      </p>
      <div className="relative mt-auto flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
          {isTask ? <ListChecks className="h-6 w-6" /> : <CalendarDays className="h-6 w-6" />}
        </span>
        <p className="text-[15px] font-semibold">{isTask ? (x.person ? 'Did they do it?' : 'Did you do it?') : 'Did you go?'}</p>
        <Link to={`/memory/${x.memoryId}`} onClick={() => useApp.getState().setCheckinOpen(false)} onPointerDownCapture={(e) => e.stopPropagation()}
          className="ml-auto flex shrink-0 items-center text-xs font-semibold text-stone-500 dark:text-stone-400">Note <ChevronRight className="h-3.5 w-3.5" /></Link>
      </div>
    </motion.div>
  )
}

/** Round answer button. `glow` 0..1 = how far the card is dragged toward this button: it grows and fills in. */
function RoundBtn({ label, onClick, children, primary, small, glow }: {
  label: string; onClick: () => void; children: ReactNode; primary?: boolean; small?: boolean; glow?: MotionValue<number>
}) {
  const zero = useMotionValue(0)
  const g = glow ?? zero
  const scale = useTransform(g, [0, 1], [1, 1.14])
  const ring = useTransform(g, (v) => `0 0 0 ${v * 9}px rgb(249 115 22 / ${0.28 * v})`)
  const labelOp = useTransform(g, [0, 1], [0.75, 1])
  return (
    <motion.button onClick={() => { navigator.vibrate?.(8); onClick() }} whileTap={{ scale: 0.86 }} transition={{ type: 'spring', stiffness: 600, damping: 22 }}
      className="flex w-[84px] flex-col items-center gap-2.5">
      <motion.span style={glow ? { scale, boxShadow: primary ? ring : undefined } : undefined}
        className={`relative flex items-center justify-center overflow-hidden rounded-full transition-colors ${small ? 'mt-1.5 h-[52px] w-[52px]' : 'h-16 w-16'} ${primary
          ? 'bg-orange-500 text-white'
          : 'border border-stone-200 bg-white text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200'}`}>
        {children}
        {/* Skip side fills dark as you swipe toward it */}
        {glow && !primary && (
          <motion.span aria-hidden style={{ opacity: g }} className="absolute inset-0 flex items-center justify-center bg-stone-800 text-white dark:bg-stone-100 dark:text-stone-900">{children}</motion.span>
        )}
      </motion.span>
      <motion.span style={glow ? { opacity: labelOp } : undefined} className="whitespace-nowrap text-center text-xs font-semibold leading-tight text-stone-700 dark:text-stone-200">{label}</motion.span>
    </motion.button>
  )
}

/** Event "Iba pa": circles like the main row. Hindi natuloy (left, like swiping left) · Back · Na-reschedule (right, asks for the date). */
function MorePanel({ picking, left, right, onBack, onPick, onMove, onCancel }: {
  picking: boolean; left: MotionValue<number>; right: MotionValue<number>
  onBack: () => void; onPick: () => void; onMove: (day: string | null) => void; onCancel: () => void
}) {
  const [day, setDay] = useState('')
  const today = dayKey()
  if (picking) {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-6 space-y-2">
        <div className="space-y-2 rounded-2xl border border-orange-300 bg-orange-50/60 p-3 dark:border-orange-500/40 dark:bg-orange-500/10">
          <p className="text-sm font-semibold">Saan na-move? Pick the new date</p>
          <input type="date" className="input" min={today} value={day} onChange={(e) => setDay(e.target.value)} aria-label="New date" autoFocus />
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => onMove(null)} className="btn-ghost text-sm">Hindi ko pa alam</button>
            <button onClick={() => day && onMove(day)} disabled={!day} className="btn-primary justify-center text-sm disabled:opacity-40">Save date</button>
          </div>
        </div>
        <button onClick={onBack} className="w-full py-2 text-sm font-semibold text-stone-500">Back</button>
      </motion.div>
    )
  }
  return (
    <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.08 } }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      className="mt-8 flex items-start justify-center gap-6">
      <RoundBtn glow={left} label="Hindi natuloy" onClick={onCancel}><CalendarX2 className="h-7 w-7" strokeWidth={2.2} /></RoundBtn>
      <RoundBtn small label="Back" onClick={onBack}><ArrowLeft className="h-5 w-5" /></RoundBtn>
      <RoundBtn primary glow={right} label="Na-reschedule" onClick={onPick}><CalendarClock className="h-7 w-7" strokeWidth={2.2} /></RoundBtn>
    </motion.div>
  )
}

// ---------- Nothing waiting: All done today / Later today / Nothing today ----------

function Overview({ data, session, onClose, onChange, onEarly }: { data: NonNullable<ReturnType<typeof useCheckin>>; session: CheckinRecord[]; onClose: () => void; onChange: (r: CheckinRecord) => void; onEarly: (keys: string[]) => void }) {
  const { answeredToday, later, hour } = data
  const count = (o: CheckinOutcome[]) => session.filter((r) => o.includes(r.outcome)).length
  const stats = ([
    ['done', count(['done', 'went'])], ['skipped', count(['skip', 'missed'])], ['moved', count(['tomorrow', 'moved'])], ['cancelled', count(['cancelled'])],
  ] as const).filter(([, n]) => n > 0)

  if (!answeredToday.length && !later.length) {
    return (
      <div className="py-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800"><CalendarCheck className="h-7 w-7" /></span>
        <h3 className="font-display mt-4 text-2xl font-bold">Nothing today</h3>
        <p className="mx-auto mt-1 max-w-xs text-[15px] text-stone-500 dark:text-stone-400">Tasks and events with a date show up here on their day. Say things like “mamayang 3 PM” or “bukas” in a note.</p>
        <button onClick={onClose} className="btn-ghost mt-6 w-full">Close</button>
      </div>
    )
  }

  return (
    <div>
      {answeredToday.length > 0 && (
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-500 text-white"><Check className="h-7 w-7" strokeWidth={3} /></span>
          <h3 className="font-display mt-3 text-2xl font-bold">All done today</h3>
          {stats.length > 0 && (
            <div className="mt-4 flex justify-center gap-2">
              {stats.map(([l, n]) => (
                <div key={l} className="min-w-[72px] rounded-2xl border border-stone-200 px-3 py-2 dark:border-stone-700">
                  <p className="font-display text-xl font-bold">{n}</p><p className="text-xs text-stone-500">{l}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {answeredToday.length > 0 && (
        <section className="mt-6">
          <h4 className="text-sm font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">Your answers today</h4>
          <ul className="mt-2 space-y-2">
            {answeredToday.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-stone-200 p-3 dark:border-stone-700">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{r.text}</p>
                  <p className={`text-xs font-semibold ${['done', 'went'].includes(r.outcome) ? 'text-orange-600 dark:text-orange-400' : 'text-stone-500'}`}>
                    {describe(r)} · {format(r.answeredAt, 'h:mm a')}
                  </p>
                </div>
                <button onClick={() => onChange(r)} className="shrink-0 rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-bold active:scale-95 dark:bg-stone-800">Change</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {later.length > 0 && (
        <section className="mt-6">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">Later today</h4>
            <motion.button whileTap={{ scale: 0.94 }} onClick={() => { navigator.vibrate?.(15); onEarly(later.map((x) => x.key)) }}
              className="flex items-center gap-1 rounded-full bg-orange-500 px-3 py-1.5 text-xs font-bold text-white">
              Check in now <ChevronRight className="h-3.5 w-3.5" />
            </motion.button>
          </div>
          <ul className="mt-2 space-y-2">
            {later.map((x) => (
              <li key={x.key}>
                {/* Tap one to answer just that card now (already done before its time) */}
                <button onClick={() => { navigator.vibrate?.(15); onEarly([x.key]) }}
                  className="flex w-full items-center gap-3 rounded-2xl bg-stone-50 p-3 text-left transition active:scale-[.98] dark:bg-stone-800/60">
                  <Clock className="h-4 w-4 shrink-0 text-stone-400" />
                  <p className="min-w-0 flex-1 truncate text-[15px]">{x.text}</p>
                  <span className="shrink-0 text-xs font-semibold text-stone-500">from {format(x.ready, 'h:mm a')}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-stone-500">Cards come 1 hour after the time you said, or at {format(new Date().setHours(hour, 0), 'h a')} when there's no time. Done already? Tap it to check in now.</p>
        </section>
      )}

      <button onClick={onClose} className="btn-primary mt-6 w-full justify-center">Sige, close</button>
    </div>
  )
}
