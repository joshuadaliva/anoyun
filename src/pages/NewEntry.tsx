import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBlocker, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AnimatePresence, motion } from 'motion/react'
import {
  AudioLines, CalendarDays, Camera, Check, Clock, ImagePlus, ListTodo, MapPin, NotebookPen, Sparkles, Square, Star, Trash2, User,
} from 'lucide-react'
import { db } from '../db'
import type { Memory } from '../types'
import { dayKey, duration, uid } from '../lib/format'
import { useRecorder } from '../lib/useRecorder'
import { useBlobUrl } from '../lib/useBlobUrl'
import { compressImage } from '../lib/image'
import { kickAi } from '../lib/aiWorker'
import { DictateButton } from '../components/DictateButton'
import { CheckinHint, DayChoice, LeaveDialog, PeopleRow, Row, Switch, TimeChoice, pill } from '../components/EntryParts'
import { MAX_PHOTOS, PhotoStrip } from '../components/PhotoStrip'
import { AudioPlayer } from '../components/AudioPlayer'
import { PageHeader, barFade, spring } from '../components/ui'
import { toast } from '../store'

/**
 * New screen (the sliders button on Home's Type box, Person "Add").
 * Pick what it is at the top; the form follows:
 *   Note  = words / voice / photos, the AI sorts it into tasks and events later
 *   Task  = goes straight into Tasks (due date, time, who does it), works without AI
 *   Event = goes straight into Events (date, time, who, where), works without AI
 * A task / event still saves a small note behind it (memory.kind), so it shows on the Timeline and in Search.
 * Switching type keeps what you typed.
 *
 * Layout: type switch → one writing card (like Home's Type box: words, photos, voice, toolbar)
 * → one details card of rows (icon, label, control) → Save bar fixed at the bottom.
 */
type Kind = 'note' | 'task' | 'event'
const KINDS: { id: Kind; label: string; icon: typeof ListTodo; hint: string }[] = [
  { id: 'note', label: 'Note', icon: NotebookPen, hint: 'Anything to remember. The AI finds tasks and events in it.' },
  { id: 'task', label: 'Task', icon: ListTodo, hint: 'Something to do. It goes straight to your Tasks.' },
  { id: 'event', label: 'Event', icon: CalendarDays, hint: 'Something on a day. It goes straight to your Events.' },
]
/** Examples for the empty box. One is picked each time the screen opens (it never changes while you're on it). */
const EXAMPLES: Record<Kind, string[]> = {
  note: [
    'Mark said the project deadline moved to Jan 15.',
    'Nilagay ko yung passport sa blue folder.',
    'Si Ate Joy ang nag-recommend ng dentist sa Cubao.',
    'Pinahiram ko kay Paolo yung charger ko.',
  ],
  task: ['Pay the Meralco bill', 'Bili ng load', 'Return Mark’s charger', 'I-renew ang lisensya', 'Ipa-photocopy ang ID'],
  event: ['Ana’s birthday party', 'Dentist appointment', 'Team lunch sa Friday', 'PTA meeting ni Bea'],
}

export default function NewEntry() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const from = (useLocation().state ?? {}) as { text?: string; photos?: Blob[] }
  const asked = params.get('type')
  const [kind, setKind] = useState<Kind>(asked === 'task' || asked === 'event' ? asked : 'note')
  const [text, setText] = useState(from.text ?? '')
  const [photos, setPhotos] = useState<Blob[]>(from.photos ?? [])
  const [peopleIds, setPeopleIds] = useState<string[]>(params.get('person') ? [params.get('person')!] : [])
  const [important, setImportant] = useState(false)
  const [day, setDay] = useState('')
  const [time, setTime] = useState('')
  const [owner, setOwner] = useState<'me' | 'other'>('me')
  const [person, setPerson] = useState('')
  const [place, setPlace] = useState('')
  const [error, setError] = useState<{ field: 'text' | 'day'; msg: string } | null>(null)
  const [audio, setAudio] = useState<{ blob: Blob; duration: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const rec = useRecorder()
  const audioUrl = useBlobUrl(audio?.blob)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [pick] = useState(() => Math.floor(Math.random() * 1000))
  const example = (k: Kind) => EXAMPLES[k][pick % EXAMPLES[k].length]
  const file = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)

  useEffect(() => { textRef.current?.focus() }, [])
  useEffect(() => setError(null), [kind, text, day])

  // Leaving with something entered (Back, a link, the phone's back): ask first, or it's lost.
  // Text brought from Home's Type box counts too (Home doesn't keep it). Only switching Note / Task / Event doesn't.
  const startPerson = params.get('person')
  const dirty = !!text.trim() || photos.length > 0 || !!audio || rec.recording || important || !!day || !!place.trim() || !!person.trim() || owner === 'other'
    || peopleIds.join() !== (startPerson ? [startPerson] : []).join()
  const leaving = useRef(false)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const blocker = useBlocker(() => dirtyRef.current && !leaving.current)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function addFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const f = Array.from(e.target.files ?? [])
    e.target.value = ''
    const room = MAX_PHOTOS - photos.length
    if (room <= 0) return toast(`Up to ${MAX_PHOTOS} photos.`)
    if (f.length > room) toast(`Only ${room} more fit (up to ${MAX_PHOTOS}).`)
    for (const x of f.slice(0, room)) {
      const small = await compressImage(x)
      setPhotos((p) => (p.length < MAX_PHOTOS ? [...p, small] : p))
    }
  }

  async function toggleRecord() {
    if (!rec.recording) return rec.start()
    const r = await rec.stop()
    if (r && r.duration > 0.5) setAudio(r)
  }

  /** Saves; then goes back, or runs `then` (the leave box's Save goes where you were heading). False if something is missing. */
  async function save(then?: () => void): Promise<boolean> {
    if (saving) return false
    let voice = audio
    if (rec.recording) {
      const r = await rec.stop()
      if (r && r.duration > 0.5) voice = r
    }
    const words = text.trim()
    const fail = (field: 'text' | 'day', msg: string) => { setError({ field, msg }); return false }
    if (kind === 'task' && !words) return fail('text', 'Write what you need to do.')
    if (kind === 'event' && !words) return fail('text', 'Write what the event is.')
    if (kind === 'event' && !day) return fail('day', 'Pick the day of the event.')
    if (kind === 'note' && !words && !voice && !photos.length) return fail('text', 'Write something, record your voice, or add a photo first.')

    setSaving(true)
    const now = Date.now()
    const when = day ? (time ? `${day}T${time}` : day) : undefined
    const m: Memory = {
      id: uid(), createdAt: now, updatedAt: now, date: dayKey(),
      text: words,
      audio: voice?.blob, audioDuration: voice?.duration, transcription: voice ? 'pending' : undefined,
      photos, photoStatus: photos.length ? 'pending' : undefined,
      tags: [], peopleIds: kind === 'task' ? [] : peopleIds,
      place: kind === 'event' ? place.trim() || undefined : undefined,
      important,
      kind: kind === 'note' ? undefined : kind,
      aiStatus: 'pending', aiTries: 0,
    }
    await db.transaction('rw', db.memories, db.tasks, db.events, async () => {
      await db.memories.add(m)
      if (kind === 'task') {
        await db.tasks.add({ id: uid(), memoryId: m.id, text: words, owner, person: owner === 'other' ? person.trim() || undefined : undefined, due: when, added: true, createdAt: now, updatedAt: now })
      } else if (kind === 'event') {
        await db.events.add({ id: uid(), memoryId: m.id, date: when!, what: words, added: true, createdAt: now, updatedAt: now })
      }
    })
    kickAi(500)
    if (kind === 'note') toast('Memory saved.')
    else toast(kind === 'task' ? 'Task saved.' : 'Event saved.', { label: 'View', run: () => nav(`/${kind}s?note=${m.id}`) }, 5000)
    leaving.current = true
    if (then) then()
    else if ((window.history.state?.idx ?? 0) > 0) nav(-1)
    else nav('/', { replace: true })
    return true
  }

  const textError = error?.field === 'text' ? error.msg : null
  const info = KINDS.find((k) => k.id === kind)!

  return (
    <div className="pb-32" onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save() }}>
      <PageHeader title={`New ${kind}`} />

      {/* What is it? */}
      <div className="glass grid grid-cols-3 rounded-full p-1 text-sm font-semibold" role="tablist" aria-label="What is it">
        {KINDS.map((k) => (
          <button key={k.id} role="tab" aria-selected={kind === k.id} onClick={() => setKind(k.id)}
            className={`relative flex items-center justify-center gap-1.5 rounded-full py-2.5 transition-colors ${kind === k.id ? 'text-white' : 'text-stone-500 dark:text-stone-400'}`}>
            {kind === k.id && <motion.span layoutId="new-kind" className="absolute inset-0 rounded-full bg-orange-500" transition={spring} />}
            <k.icon className="relative h-4 w-4" /> <span className="relative">{k.label}</span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={kind} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}
          className="mt-3 text-center text-[13px] text-stone-500 dark:text-stone-400">
          {info.hint}
        </motion.p>
      </AnimatePresence>

      {/* Writing card: the words (kept when you switch type), photos, voice, and the tools under them */}
      <div className={`mt-4 overflow-hidden rounded-2xl border bg-white transition-colors dark:bg-stone-900 ${
        textError ? 'border-red-400 dark:border-red-500/60' : 'border-stone-200 focus-within:border-orange-400 dark:border-stone-800 dark:focus-within:border-orange-500/60'}`}>
        <textarea ref={textRef} value={text} onChange={(e) => setText(e.target.value)} rows={kind === 'note' ? 6 : 3}
          placeholder={example(kind)} aria-label={kind === 'task' ? 'What do you need to do?' : kind === 'event' ? 'What’s happening?' : 'What do you want to remember?'}
          aria-invalid={!!textError}
          className="block w-full resize-none bg-transparent px-5 pb-2 pt-5 text-[17px] leading-relaxed placeholder:text-stone-400 focus:outline-none" />

        <PhotoStrip photos={photos} onChange={setPhotos} />

        {rec.recording && (
          <div className="mx-4 mb-3 flex items-center gap-2.5 rounded-xl bg-orange-50 px-3 py-2.5 text-sm font-semibold text-orange-700 dark:bg-orange-500/10 dark:text-orange-300">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-orange-500" /> Recording · {duration(rec.seconds)}
            <button onClick={toggleRecord} className="ml-auto flex items-center gap-1.5 rounded-full bg-orange-500 px-3 py-1.5 text-xs text-white active:scale-95">
              <Square className="h-3 w-3 fill-current" /> Stop
            </button>
          </div>
        )}
        {audio && !rec.recording && audioUrl && (
          <div className="mx-4 mb-3 flex items-center gap-2 rounded-xl bg-stone-50 p-2 dark:bg-stone-800/60">
            <div className="min-w-0 flex-1"><AudioPlayer src={audioUrl} knownDuration={audio.duration} blob={audio.blob} /></div>
            <button onClick={() => setAudio(null)} className="icon-btn shrink-0" aria-label="Remove recording"><Trash2 className="h-4 w-4" /></button>
          </div>
        )}
        {rec.error && <p className="mx-5 mb-3 text-sm text-red-600 dark:text-red-400">{rec.error}</p>}

        <div className="flex items-center gap-1 border-t border-stone-100 p-2 dark:border-stone-800">
          <button type="button" onClick={() => cam.current?.click()} className="icon-btn" aria-label="Take photo" title="Take photo"><Camera className="h-5 w-5" /></button>
          <button type="button" onClick={() => file.current?.click()} className="icon-btn" aria-label="Choose photo" title="Choose from gallery"><ImagePlus className="h-5 w-5" /></button>
          {kind === 'note' && (
            <button type="button" onClick={toggleRecord} className={`icon-btn ${rec.recording ? 'text-orange-500' : ''}`}
              aria-label={rec.recording ? 'Stop recording' : audio ? 'Record again' : 'Record voice'} title={audio ? 'Record again' : 'Record voice'}>
              <AudioLines className="h-5 w-5" />
            </button>
          )}
          <DictateButton onText={(t) => setText((p) => (p ? `${p} ${t}` : t))} className="ml-auto px-3 py-2" />
        </div>
        <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={addFiles} />
        <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={addFiles} />
      </div>
      {textError && <p className="mt-2 px-1 text-sm text-red-600 dark:text-red-400">{textError}</p>}

      {/* Details: rows that fit the type */}
      <div className="mt-4 divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
        {kind === 'task' && (
          <>
            <Row icon={CalendarDays} label="Due">
              <DayChoice day={day} setDay={setDay} noDate />
            </Row>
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
        )}

        {kind === 'event' && (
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

        {kind === 'note' && (
          <>
            <PeopleRow label="People" value={peopleIds} onChange={setPeopleIds} />
            <Row icon={Star} label="Star it" right={<Switch on={important} onChange={setImportant} label="Star it" />} />
          </>
        )}
      </div>

      {kind === 'note' && <NoteAiHint />}
      {kind !== 'note' && day && <CheckinHint kind={kind} due={time ? `${day}T${time}` : day} />}

      {/* Save, always in reach (portaled: the page sits in a transformed motion.div) */}
      {createPortal(
        <motion.div {...barFade} className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t border-stone-200 bg-paper/95 px-4 pt-3 dark:border-stone-800 dark:bg-[#12100e]/95"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
          <motion.button onClick={() => save()} whileTap={{ scale: 0.97 }} disabled={saving}
            className="btn-primary w-full py-3.5 text-base">
            <Check className="h-5 w-5" strokeWidth={2.5} /> Save {kind}
          </motion.button>
        </motion.div>,
        document.body,
      )}

      <LeaveDialog open={blocker.state === 'blocked'} title={`Save this ${kind}?`} body="You haven’t saved it yet. If you leave now, it’s lost."
        saveLabel={`Save ${kind}`} discardLabel="Discard"
        onSave={async () => {
          const b = blocker
          if (b.state !== 'blocked') return
          if (!(await save(() => b.proceed()))) b.reset()
        }}
        onDiscard={() => { if (blocker.state === 'blocked') { leaving.current = true; blocker.proceed() } }}
        onStay={() => blocker.state === 'blocked' && blocker.reset()} />
    </div>
  )
}

function NoteAiHint() {
  const hasKey = !!(useLiveQuery(() => db.settings.get('geminiApiKey'))?.value as string | undefined)
  if (hasKey) return null
  return (
    <p className="mt-4 flex items-start gap-2 px-1 text-[13px] text-stone-500 dark:text-stone-400">
      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      Without AI this stays a note. Pick Task or Event above to put it in your lists yourself.
    </p>
  )
}
