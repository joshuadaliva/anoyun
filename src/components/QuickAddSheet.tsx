/**
 * "Add task" / "Add event" on the Tasks and Events pages: a bottom sheet on the same page
 * (like Where is it and Debts), not a separate screen. Same fields as the New screen's Task / Event.
 * Closing without saving keeps what you typed until you open it again (or leave the page).
 * Like the New screen, it saves a small note behind the task / event (memory.kind) for the Timeline and Search.
 */
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { motion } from 'motion/react'
import { CalendarDays, Check, Clock, MapPin, User } from 'lucide-react'
import { db } from '../db'
import type { Memory } from '../types'
import { dayKey, uid } from '../lib/format'
import { kickAi } from '../lib/aiWorker'
import { toast } from '../store'
import { Sheet } from './ui'
import { DictateButton } from './DictateButton'
import { CheckinHint, DayChoice, PeopleRow, Row, TimeChoice, pill } from './EntryParts'

const COPY = {
  task: { title: 'New task', label: 'What do you need to do?', example: 'Pay the Meralco bill', save: 'Save task', saved: 'Task saved.' },
  event: { title: 'New event', label: 'What’s happening?', example: 'Dentist appointment', save: 'Save event', saved: 'Event saved.' },
}

export function QuickAddSheet({ kind, open, onClose }: { kind: 'task' | 'event'; open: boolean; onClose: () => void }) {
  const [, setParams] = useSearchParams()
  const [text, setText] = useState('')
  const [day, setDay] = useState('')
  const [time, setTime] = useState('')
  const [owner, setOwner] = useState<'me' | 'other'>('me')
  const [person, setPerson] = useState('')
  const [peopleIds, setPeopleIds] = useState<string[]>([])
  const [place, setPlace] = useState('')
  const [error, setError] = useState<{ field: 'text' | 'day'; msg: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const c = COPY[kind]

  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 250) }, [open])
  useEffect(() => setError(null), [text, day])

  function clear() {
    setText(''); setDay(''); setTime(''); setOwner('me'); setPerson(''); setPeopleIds([]); setPlace(''); setError(null)
  }

  async function save() {
    if (saving) return
    const words = text.trim()
    if (!words) return setError({ field: 'text', msg: kind === 'task' ? 'Write what you need to do.' : 'Write what the event is.' })
    if (kind === 'event' && !day) return setError({ field: 'day', msg: 'Pick the day of the event.' })
    setSaving(true)
    try {
      const now = Date.now()
      const when = day ? (time ? `${day}T${time}` : day) : undefined
      const m: Memory = {
        id: uid(), createdAt: now, updatedAt: now, date: dayKey(), text: words,
        photos: [], tags: [], peopleIds: kind === 'task' ? [] : peopleIds,
        place: kind === 'event' ? place.trim() || undefined : undefined,
        kind, aiStatus: 'pending', aiTries: 0,
      }
      await db.transaction('rw', db.memories, db.tasks, db.events, async () => {
        await db.memories.add(m)
        if (kind === 'task') await db.tasks.add({ id: uid(), memoryId: m.id, text: words, owner, person: owner === 'other' ? person.trim() || undefined : undefined, due: when, added: true, createdAt: now, updatedAt: now })
        else await db.events.add({ id: uid(), memoryId: m.id, date: when!, what: words, added: true, createdAt: now, updatedAt: now })
      })
      kickAi(500)
      navigator.vibrate?.(15)
      toast(c.saved)
      clear()
      onClose()
      // Point at the new one in the list (it glows and scrolls into view)
      setParams((p) => { p.set('note', m.id); return p }, { replace: true })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={c.title}>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className={`flex items-center gap-1 rounded-2xl border bg-white pr-1 transition-colors dark:bg-stone-900 ${error?.field === 'text'
          ? 'border-red-400 dark:border-red-500/60' : 'border-stone-200 focus-within:border-orange-400 dark:border-stone-700 dark:focus-within:border-orange-500/60'}`}>
          <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={c.example} aria-label={c.label} aria-invalid={error?.field === 'text'}
            className="min-w-0 flex-1 bg-transparent px-4 py-3.5 text-[17px] placeholder:text-stone-400 focus:outline-none" />
          <DictateButton onText={(t) => setText((p) => (p ? `${p} ${t}` : t))} className="px-3 py-2" />
        </div>
        {error?.field === 'text' && <p className="mt-2 px-1 text-sm text-red-600 dark:text-red-400">{error.msg}</p>}

        <div className="mt-3 divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
          {kind === 'task' ? (
            <>
              <Row icon={CalendarDays} label="Due"><DayChoice day={day} setDay={setDay} noDate /></Row>
              {day && <Row icon={Clock} label="Time" right={<TimeChoice time={time} setTime={setTime} />} />}
              <Row icon={User} label="Who" right={
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setOwner('me')} className={pill(owner === 'me')}>Me</button>
                  <button type="button" onClick={() => setOwner('other')} className={pill(owner === 'other')}>Someone else</button>
                </div>
              }>
                {owner === 'other' && <input className="input" value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Who? e.g. Mark" />}
              </Row>
            </>
          ) : (
            <>
              <Row icon={CalendarDays} label="When">
                <DayChoice day={day} setDay={setDay} />
                {error?.field === 'day' && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error.msg}</p>}
              </Row>
              {day && <Row icon={Clock} label="Time" right={<TimeChoice time={time} setTime={setTime} />} />}
              <PeopleRow label="With" value={peopleIds} onChange={setPeopleIds} />
              <Row icon={MapPin} label="Where" right={
                <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Add place" aria-label="Where"
                  className="w-40 bg-transparent text-right text-[15px] placeholder:text-stone-400 focus:outline-none" />
              } />
            </>
          )}
        </div>
        {day && <CheckinHint kind={kind} due={time ? `${day}T${time}` : day} />}

        <motion.button type="submit" whileTap={{ scale: 0.97 }} disabled={saving} className="btn-primary mt-4 w-full justify-center py-3.5 text-base">
          <Check className="h-5 w-5" strokeWidth={2.5} /> {c.save}
        </motion.button>
      </form>
    </Sheet>
  )
}
