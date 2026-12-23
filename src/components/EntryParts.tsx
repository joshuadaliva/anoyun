import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AnimatePresence, motion } from 'motion/react'
import { addDays, format, isToday, isTomorrow, parseISO } from 'date-fns'
import { CalendarCheck, ChevronDown, Hash, PencilLine, Star, Users, X } from 'lucide-react'
import { db } from '../db'
import { dayKey } from '../lib/format'
import { getCheckinPrefs, readyAt } from '../lib/checkin'
import { PersonPicker } from './PersonPicker'
import { spring } from './ui'

/** Pieces shared by the New screen and the Edit screen (same rows, pills and pickers on both). */

/** A small choice pill. `on` = chosen (soft orange: solid orange is kept for Save, the type switch and on/off switches). */
export const pill = (on: boolean, extra = '') =>
  `relative inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition active:scale-95 ${
    on ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300' : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700'
  } ${extra}`

/** One details row: icon + label, a control on the right, and/or a control under it */
export function Row({ icon: I, label, right, children }: { icon: typeof Star; label: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <div className="px-4 py-3.5">
      <div className="flex min-h-9 items-center gap-3">
        <I className="h-[18px] w-[18px] shrink-0 text-stone-400" />
        <span className="flex-1 text-[15px] font-semibold">{label}</span>
        {right}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  )
}

/** People: the chosen names on the right; tap to open the picker under it */
export function PeopleRow({ label, value, onChange }: { label: string; value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(value.length > 0)
  const people = useLiveQuery(() => (value.length ? db.people.bulkGet(value) : []), [value.join()]) ?? []
  const names = people.filter(Boolean).map((p) => p!.name.split(' ')[0])
  return (
    <Row icon={Users} label={label} right={
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex min-w-0 items-center gap-1 text-[15px] text-stone-500 dark:text-stone-400">
        <span className={`truncate ${names.length ? 'font-semibold text-orange-600 dark:text-orange-400' : ''}`}>{names.length ? names.join(', ') : 'Add'}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>
    }>
      {open && <PersonPicker value={value} onChange={onChange} />}
    </Row>
  )
}

/** On/off switch (knob moves with flex, not CSS translate) */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${on ? 'justify-end bg-orange-500' : 'justify-start bg-stone-300 dark:bg-stone-700'}`}>
      <motion.span layout transition={spring} className="h-6 w-6 rounded-full bg-white" />
    </button>
  )
}

/** When the daily check-in will ask about this task / event (nothing if the check-in is off) */
export function CheckinHint({ kind, due }: { kind: 'task' | 'event'; due: string }) {
  const prefs = useLiveQuery(() => getCheckinPrefs())
  if (!prefs?.on) return null
  const at = readyAt(due, prefs.hour)
  const d = new Date(at)
  const dayWord = isToday(d) ? 'today' : isTomorrow(d) ? 'tomorrow' : format(d, 'EEE, MMM d')
  const clock = format(d, d.getMinutes() ? 'h:mm a' : 'h a')
  const ask = kind === 'task' ? 'if you’ve done it' : 'if you went'
  return (
    <p className="mt-4 flex items-start gap-2 px-1 text-[13px] text-stone-500 dark:text-stone-400">
      <CalendarCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {at <= Date.now()
        ? `The daily check-in will ask ${ask} next time you open the app.`
        : `From ${dayWord} at ${clock}, the daily check-in will ask ${ask}.`}
    </p>
  )
}

/** Today / Tomorrow / a picked day (native date picker) / No date (tasks only), in one even row */
export function DayChoice({ day, setDay, noDate = false, past = false }: { day: string; setDay: (d: string) => void; noDate?: boolean; past?: boolean }) {
  const today = dayKey()
  const tomorrow = dayKey(addDays(new Date(), 1))
  const picked = !!day && day !== today && day !== tomorrow
  const cell = (on: boolean) => pill(on, 'w-full px-1')
  return (
    <div className={`grid gap-1.5 ${noDate ? 'grid-cols-4' : 'grid-cols-3'}`}>
      <button type="button" onClick={() => setDay(today)} className={cell(day === today)}>Today</button>
      <button type="button" onClick={() => setDay(tomorrow)} className={cell(day === tomorrow)}>Tomorrow</button>
      <label className={`${cell(picked)} cursor-pointer`}>
        {picked ? format(parseISO(day), 'MMM d') : 'Pick day'}
        <input type="date" value={picked ? day : ''} min={past ? undefined : today} aria-label="Pick a day"
          onClick={(e) => { try { e.currentTarget.showPicker?.() } catch { /* opened by the tap */ } }}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      {noDate && <button type="button" onClick={() => setDay('')} className={cell(!day)}>No date</button>}
    </div>
  )
}

/** "Add" (native time picker), then the time with an × to clear it */
export function TimeChoice({ time, setTime }: { time: string; setTime: (t: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      {time && <button type="button" onClick={() => setTime('')} className="icon-btn h-9 w-9" aria-label="Remove time"><X className="h-4 w-4" /></button>}
      <label className={`${pill(!!time)} cursor-pointer`}>
        {time ? format(parseISO(`2000-01-01T${time}`), 'h:mm a') : 'Add time'}
        <input type="time" value={time} aria-label="Time"
          onClick={(e) => { try { e.currentTarget.showPicker?.() } catch { /* opened by the tap */ } }}
          onChange={(e) => setTime(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  )
}

/** Tags as chips you can remove (×), and a box to add more (Enter, comma or leaving the box adds it) */
export function TagsRow({ tags, onChange, draft, setDraft }: { tags: string[]; onChange: (t: string[]) => void; draft: string; setDraft: (d: string) => void }) {
  const add = (from = draft) => {
    const more = splitTags(from)
    if (more.length) onChange([...new Set([...tags, ...more])])
    setDraft('')
  }
  return (
    <Row icon={Hash} label="Tags">
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span key={t} className="inline-flex h-8 items-center gap-0.5 rounded-full bg-stone-100 pl-3 pr-1 text-[13px] font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-200">
            #{t}
            <button type="button" onClick={() => onChange(tags.filter((x) => x !== t))} aria-label={`Remove tag ${t}`}
              className="flex h-6 w-6 items-center justify-center rounded-full text-stone-400 hover:bg-stone-200 hover:text-stone-600 dark:hover:bg-stone-700">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <input value={draft} onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} onBlur={() => add()}
          placeholder={tags.length ? 'Add tag' : 'Add a tag, e.g. work'} aria-label="Add tag" enterKeyHint="done"
          className="h-8 min-w-24 flex-1 bg-transparent px-1 text-[15px] placeholder:text-stone-400 focus:outline-none" />
      </div>
    </Row>
  )
}

/** "work, #promise" → ['work', 'promise'] */
export const splitTags = (s: string) => s.split(/[,#]/).map((t) => t.trim().toLowerCase()).filter(Boolean)

/** "You have unsaved changes": Save / Discard / Keep editing */
export function LeaveDialog({ open, title = 'Save your changes?', body = 'You changed this but haven’t saved it yet.', saveLabel = 'Save changes', discardLabel = 'Discard changes', onSave, onDiscard, onStay }: {
  open: boolean; title?: string; body?: string; saveLabel?: string; discardLabel?: string; onSave: () => void; onDiscard: () => void; onStay: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onStay()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onStay])
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-6" role="alertdialog" aria-modal aria-labelledby="leave-title">
          <motion.div className="absolute inset-0 bg-stone-950/50" onClick={onStay}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
          <motion.div initial={{ opacity: 0, scale: 0.92, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 500, damping: 32 }}
            className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl dark:bg-stone-900">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
              <PencilLine className="h-6 w-6" />
            </span>
            <h2 id="leave-title" className="mt-3 text-lg font-bold tracking-tight">{title}</h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-stone-500 dark:text-stone-400">{body}</p>
            <div className="mt-5 flex flex-col gap-2">
              <button autoFocus onClick={onSave}
                className="rounded-2xl bg-orange-500 py-3 font-bold text-white transition hover:bg-orange-600 active:scale-[.97]">{saveLabel}</button>
              <button onClick={onDiscard}
                className="rounded-2xl bg-stone-100 py-3 font-semibold text-red-600 transition active:scale-[.97] dark:bg-stone-800 dark:text-red-400">{discardLabel}</button>
              <button onClick={onStay}
                className="py-2 text-sm font-semibold text-stone-500 transition active:scale-[.97] dark:text-stone-400">Keep editing</button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
