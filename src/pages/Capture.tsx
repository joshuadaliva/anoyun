import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBlocker, useNavigate, useParams } from 'react-router'
import { motion } from 'motion/react'
import { format, isToday, isYesterday, parseISO } from 'date-fns'
import { AudioLines, CalendarDays, Camera, Check, Clock, ImagePlus, MapPin, RefreshCw, Square, Star, TextCursorInput, Trash2, User } from 'lucide-react'
import { db } from '../db'
import type { CalEvent, Memory, Task } from '../types'
import { dayKey, duration } from '../lib/format'
import { useRecorder } from '../lib/useRecorder'
import { useBlobUrl } from '../lib/useBlobUrl'
import { compressImage } from '../lib/image'
import { kickAi } from '../lib/aiWorker'
import { mergeEdit, takenOut } from '../lib/noteEdit'
import { DictateButton } from '../components/DictateButton'
import { MAX_PHOTOS, PhotoStrip } from '../components/PhotoStrip'
import { AudioPlayer } from '../components/AudioPlayer'
import { CheckinHint, DayChoice, LeaveDialog, PeopleRow, Row, Switch, TagsRow, TimeChoice, pill, splitTags } from '../components/EntryParts'
import { PageHeader, Sheet, barFade } from '../components/ui'
import { dictationSupported } from '../lib/speech'
import { toast } from '../store'

/**
 * Edit screen (pencil on a memory). Same look as the New screen:
 *   title (yours or the AI's; one you write is never replaced by the AI)
 *   → writing card: the words, the recording, photos, tools
 *       a voice note's words are what you said (the transcript), so they are what you edit;
 *       a note with typed words AND a recording shows both, the recording's words under "What you said"
 *   → details card of rows that fit what it is (note / task / event), with tags on all of them
 *   → Save changes, fixed at the bottom.
 * Mood, location, and a note's place are kept as they are (no rows for them, to keep it short like New).
 */
type Kind = 'note' | 'task' | 'event'

export default function Capture() {
  const { id } = useParams()
  const nav = useNavigate()
  const rec = useRecorder()
  const [original, setOriginal] = useState<Memory | null>(null)
  const [task, setTask] = useState<Task | null>(null)
  const [event, setEvent] = useState<CalEvent | null>(null)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [said, setSaid] = useState('')
  const [audio, setAudio] = useState<{ blob: Blob; duration: number } | null>(null)
  const [photos, setPhotos] = useState<Blob[]>([])
  const [peopleIds, setPeopleIds] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [tagDraft, setTagDraft] = useState('')
  const [important, setImportant] = useState(false)
  const [date, setDate] = useState(dayKey())
  const [day, setDay] = useState('')
  const [time, setTime] = useState('')
  const [owner, setOwner] = useState<'me' | 'other'>('me')
  const [person, setPerson] = useState('')
  const [place, setPlace] = useState('')
  const [error, setError] = useState<{ field: 'text' | 'day'; msg: string } | null>(null)
  const [saving, setSaving] = useState(false)
  // Tapping record on a note that already has a recording: ask first (replace it, or add words by voice)
  const [recordChoice, setRecordChoice] = useState(false)
  const [dictateSignal, setDictateSignal] = useState(0)
  const audioUrl = useBlobUrl(audio?.blob)
  // What the screen showed when it opened: Save turns on only once something differs from it
  const start = useRef<Record<string, unknown> | null>(null)
  const leaving = useRef(false)
  const file = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!id) return
    ;(async () => {
      const m = await db.memories.get(id)
      if (!m) return nav('/', { replace: true })
      const t = m.kind === 'task' ? (await db.tasks.where('memoryId').equals(id).toArray()).find((x) => x.added) ?? null : null
      const e = m.kind === 'event' ? (await db.events.where('memoryId').equals(id).toArray()).find((x) => x.added) ?? null : null
      const when = (t?.due ?? e?.date ?? '').split('T')
      setOriginal(m)
      setTask(t)
      setEvent(e)
      setTitle(m.ai?.title ?? '')
      setText(m.text)
      setSaid(m.transcript ?? '')
      if (m.audio) setAudio({ blob: m.audio, duration: m.audioDuration ?? 0 })
      setPhotos(m.photos)
      setPeopleIds(m.peopleIds)
      setTags(m.tags)
      setImportant(!!m.important)
      setDate(m.date)
      setDay(when[0] ?? '')
      setTime(when[1] ?? '')
      if (t) { setOwner(t.owner); setPerson(t.person ?? '') }
      setPlace(m.place ?? '')
      start.current = {
        title: m.ai?.title ?? '', text: m.text, said: m.transcript ?? '', audio: m.audio ?? null, photos: m.photos, peopleIds: m.peopleIds, tags: m.tags,
        important: !!m.important, date: m.date, day: when[0] ?? '', time: when[1] ?? '', owner: t?.owner ?? 'me', person: t?.person ?? '', place: m.place ?? '',
      }
    })()
  }, [id, nav])
  useEffect(() => setError(null), [text, said, day])

  const now0 = { title, text, said, audio: audio?.blob ?? null, photos, peopleIds, tags, important, date, day, time, owner, person, place }
  const same = (a: unknown, b: unknown) =>
    Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : typeof a === 'string' && typeof b === 'string' ? a.trim() === b.trim() : a === b
  const dirty = !!start.current && (rec.recording || !!tagDraft.trim() || Object.entries(now0).some(([k, v]) => !same(v, start.current![k])))

  // Leaving with unsaved changes (Back, a tab, the phone's back): ask first. Closing the browser tab too.
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const blocker = useBlocker(() => dirtyRef.current && !leaving.current)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // A task / event whose row is gone (deleted from its list) is edited as a plain note
  const kind: Kind = original?.kind === 'task' && task ? 'task' : original?.kind === 'event' && event ? 'event' : 'note'
  const sameAudio = (original?.audio ?? null) === (audio?.blob ?? null)
  // The recording's words are editable while it's the same recording and they exist
  const hasSaid = !!original?.audio && sameAudio && original.transcription === 'done' && original.transcript !== undefined && (!!original.transcript || !original.text)
  // Voice note with no typed words: the one box IS what you said
  const voiceOnly = hasSaid && !original?.text
  const box = voiceOnly ? said : text
  const setBox = voiceOnly ? setSaid : setText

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
    if (r && r.duration > 0.5) {
      // A new recording replaces the old one and its words. If those words were the whole note, keep them as typed text.
      if (voiceOnly && said.trim()) setText(said.trim())
      setAudio(r)
    }
  }

  /** Saves; then goes back, or runs `then` (the leave dialog's Save goes where you were heading). False if something is missing. */
  async function save(then?: () => void): Promise<boolean> {
    if (!original || saving) return false
    let voice = audio
    if (rec.recording) {
      const r = await rec.stop()
      if (r && r.duration > 0.5) voice = r
    }
    const words = text.trim()
    const saidNow = said.trim()
    if (kind === 'task' && !words) return fail('text', 'Write what you need to do.')
    if (kind === 'event' && !words) return fail('text', 'Write what the event is.')
    if (kind === 'event' && !day) return fail('day', 'Pick the day of the event.')
    const keepAudio = (original.audio ?? null) === (voice?.blob ?? null)
    const keepSaid = keepAudio && hasSaid
    if (kind === 'note' && !words && !voice && !photos.length && !(keepSaid && saidNow)) {
      return fail('text', 'Write something, record your voice, or add a photo first.')
    }

    setSaving(true)
    const now = Date.now()
    const samePhotos = original.photos.length === photos.length && photos.every((p, i) => p === original.photos[i])
    const saidChanged = keepSaid && saidNow !== (original.transcript ?? '').trim()
    // New or changed words / recording / photos: the AI organizes it again (your title stays)
    const changed = original.text !== words || !keepAudio || !samePhotos || saidChanged

    // Title: one you write is yours (the AI keeps it); cleared = the AI may give it one again
    const t = title.trim()
    let ai = original.ai
    if (t !== (original.ai?.title ?? '')) {
      ai = { ...(original.ai ?? { people: [], tags: [], handled: [], at: now }), title: t || undefined, titleMine: !!t }
    }

    const when = day ? (time ? `${day}T${time}` : day) : undefined
    const newTags = [...new Set([...tags, ...splitTags(tagDraft)])]
    const newPeople = kind === 'task' ? original.peopleIds : peopleIds
    const memory: Memory = {
      ...original,
      updatedAt: now,
      date: kind === 'note' ? date : original.date,
      text: words,
      audio: voice?.blob,
      audioDuration: voice?.duration,
      transcription: voice ? (keepAudio ? original.transcription : 'pending') : undefined,
      transcript: keepAudio ? (keepSaid ? saidNow : original.transcript) : undefined,
      transcriptionError: keepAudio ? original.transcriptionError : undefined,
      photos,
      photoText: samePhotos ? original.photoText : undefined,
      photoStatus: photos.length ? (samePhotos && original.photoStatus ? original.photoStatus : 'pending') : undefined,
      aiStatus: changed ? 'pending' : original.aiStatus,
      aiTries: changed ? 0 : original.aiTries,
      ai,
      tags: newTags,
      peopleIds: newPeople,
      // What you take off stays off when the AI reads the note again
      removedTags: takenOut(original.removedTags, original.tags, newTags),
      removedPeople: takenOut(original.removedPeople, original.peopleIds, newPeople),
      place: kind === 'event' ? place.trim() || undefined : original.place,
      important: kind === 'note' ? important : original.important,
    }
    await db.transaction('rw', db.memories, db.tasks, db.events, async () => {
      // The AI may have finished reading the note while this screen was open: keep what it found
      await db.memories.put(mergeEdit(original, memory, await db.memories.get(memory.id)))
      // A task / event made by hand: its row follows the edit
      if (kind === 'task' && task) {
        await db.tasks.update(task.id, {
          text: words, owner, person: owner === 'other' ? person.trim() || undefined : undefined, due: when,
          ...(when !== task.due ? { movedFrom: undefined } : {}), updatedAt: now,
        })
      } else if (kind === 'event' && event) {
        await db.events.update(event.id, { what: words, date: when!, updatedAt: now })
      }
    })
    kickAi(500)
    toast('Changes saved.')
    leaving.current = true
    if (then) then()
    else if ((window.history.state?.idx ?? 0) > 0) nav(-1)
    else nav(`/memory/${memory.id}`, { replace: true })
    return true
  }
  function fail(field: 'text' | 'day', msg: string) {
    setError({ field, msg })
    return false
  }

  if (!original) return <PageHeader title="Edit" />

  const textError = error?.field === 'text' ? error.msg : null
  const waiting = !!audio && sameAudio && original.transcription === 'pending'

  return (
    <div className="pb-32" onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && dirty) save() }}>
      <PageHeader title={`Edit ${kind}`} />

      {/* Title: the AI's until you change it */}
      <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title"
        placeholder={original.ai?.title ? 'Title' : 'Add a title'}
        className="block w-full bg-transparent px-1 text-[24px] font-bold leading-tight tracking-tight placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600" />
      <p className="mt-1 px-1 text-[13px] text-stone-500 dark:text-stone-400">
        {original.ai?.title && !original.ai.titleMine ? 'Title by AI. Change it and the AI keeps yours.' : !original.ai?.title ? 'Optional. The AI gives it one when it can.' : 'Your title.'}
      </p>

      {/* Writing card */}
      <div className={`mt-4 overflow-hidden rounded-2xl border bg-white transition-colors dark:bg-stone-900 ${
        textError ? 'border-red-400 dark:border-red-500/60' : 'border-stone-200 focus-within:border-orange-400 dark:border-stone-800 dark:focus-within:border-orange-500/60'}`}>
        {voiceOnly && <p className="px-5 pt-4 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">What you said</p>}
        <textarea value={box} onChange={(e) => setBox(e.target.value)} rows={kind === 'note' ? 5 : 3}
          placeholder={kind === 'task' ? 'What do you need to do?' : kind === 'event' ? 'What’s happening?' : audio ? 'Add a note (optional)' : 'What do you want to remember?'}
          aria-label={voiceOnly ? 'What you said' : 'Words'} aria-invalid={!!textError}
          className={`block w-full resize-none bg-transparent px-5 pb-2 text-[17px] leading-relaxed placeholder:text-stone-400 focus:outline-none ${voiceOnly ? 'pt-1' : 'pt-5'}`} />

        {/* Typed words AND a recording: the recording's words, editable too */}
        {hasSaid && !voiceOnly && (
          <div className="mx-4 mb-3 rounded-xl bg-stone-50 px-3 pb-1 pt-2.5 dark:bg-stone-800/60">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">What you said</p>
            <textarea value={said} onChange={(e) => setSaid(e.target.value)} rows={3} aria-label="What you said"
              className="block w-full resize-none bg-transparent py-1 text-[15px] leading-relaxed focus:outline-none" />
          </div>
        )}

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
          <div className="mx-4 mb-3">
            <div className="flex items-center gap-2 rounded-xl bg-stone-50 p-2 dark:bg-stone-800/60">
              <div className="min-w-0 flex-1"><AudioPlayer src={audioUrl} knownDuration={audio.duration} blob={audio.blob} /></div>
              <button onClick={() => { if (voiceOnly && said.trim()) setText(said.trim()); setAudio(null) }} className="icon-btn shrink-0" aria-label="Remove recording"><Trash2 className="h-4 w-4" /></button>
            </div>
            {(!sameAudio || waiting) && <p className="mt-1.5 px-1 text-[13px] text-stone-500 dark:text-stone-400">It turns into text when AI is on and you're online.</p>}
          </div>
        )}
        {rec.error && <p className="mx-5 mb-3 text-sm text-red-600 dark:text-red-400">{rec.error}</p>}

        <div className="flex items-center gap-1 border-t border-stone-100 p-2 dark:border-stone-800">
          <button type="button" onClick={() => cam.current?.click()} className="icon-btn" aria-label="Take photo" title="Take photo"><Camera className="h-5 w-5" /></button>
          <button type="button" onClick={() => file.current?.click()} className="icon-btn" aria-label="Choose photo" title="Choose from gallery"><ImagePlus className="h-5 w-5" /></button>
          {kind === 'note' && (
            <button type="button" onClick={() => (audio && !rec.recording ? setRecordChoice(true) : toggleRecord())} className={`icon-btn ${rec.recording ? 'text-orange-500' : ''}`}
              aria-label={rec.recording ? 'Stop recording' : audio ? 'Record again' : 'Record voice'} title={audio ? 'Record again' : 'Record voice'}>
              <AudioLines className="h-5 w-5" />
            </button>
          )}
          <DictateButton onText={(t) => setBox((p) => (p ? `${p} ${t}` : t))} startSignal={dictateSignal} className="ml-auto px-3 py-2" />
        </div>
        <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={addFiles} />
        <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={addFiles} />
      </div>
      <Sheet open={recordChoice} onClose={() => setRecordChoice(false)} title="This note has a recording">
        <p className="-mt-3 mb-4 text-sm text-stone-500 dark:text-stone-400">{audio ? `${duration(audio.duration)} · ` : ''}What do you want to do?</p>
        <div className="space-y-2">
          <button onClick={() => { setRecordChoice(false); void rec.start() }}
            className="flex w-full items-center gap-3 rounded-2xl border border-stone-200 p-3 text-left transition active:scale-[.98] dark:border-stone-700">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white"><RefreshCw className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block text-[15px] font-semibold">Replace it</span>
              <span className="block text-[13px] text-stone-500 dark:text-stone-400">Record a new one; the old one goes when you tap Save</span></span>
          </button>
          {dictationSupported && (
            <button onClick={() => { setRecordChoice(false); setDictateSignal((n) => n + 1) }}
              className="flex w-full items-center gap-3 rounded-2xl border border-stone-200 p-3 text-left transition active:scale-[.98] dark:border-stone-700">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"><TextCursorInput className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block text-[15px] font-semibold">Add more by voice</span>
                <span className="block text-[13px] text-stone-500 dark:text-stone-400">Keeps the recording; adds what you say as text</span></span>
            </button>
          )}
        </div>
        <button onClick={() => setRecordChoice(false)} className="btn-ghost mt-3 w-full justify-center">Cancel</button>
      </Sheet>
      {textError && <p className="mt-2 px-1 text-sm text-red-600 dark:text-red-400">{textError}</p>}

      {/* Details */}
      <div className="mt-4 divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
        {kind === 'task' && (
          <>
            <Row icon={CalendarDays} label="Due"><DayChoice day={day} setDay={setDay} noDate past /></Row>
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
              <DayChoice day={day} setDay={setDay} past />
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
        {kind === 'note' && <PeopleRow label="People" value={peopleIds} onChange={setPeopleIds} />}
        <TagsRow tags={tags} onChange={setTags} draft={tagDraft} setDraft={setTagDraft} />
        {kind === 'note' && (
          <>
            <Row icon={CalendarDays} label="Day" right={
              <label className={`${pill(false)} cursor-pointer`}>
                {isToday(parseISO(date)) ? 'Today' : isYesterday(parseISO(date)) ? 'Yesterday' : format(parseISO(date), 'MMM d, yyyy')}
                <input type="date" value={date} max={dayKey()} aria-label="Day"
                  onClick={(e) => { try { e.currentTarget.showPicker?.() } catch { /* opened by the tap */ } }}
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
            } />
            <Row icon={Star} label="Star it" right={<Switch on={important} onChange={setImportant} label="Star it" />} />
          </>
        )}
      </div>

      {kind !== 'note' && day && <CheckinHint kind={kind} due={time ? `${day}T${time}` : day} />}

      {createPortal(
        <motion.div {...barFade} className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t border-stone-200 bg-paper/95 px-4 pt-3 dark:border-stone-800 dark:bg-[#12100e]/95"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
          <motion.button onClick={() => save()} whileTap={dirty ? { scale: 0.97 } : undefined} disabled={saving || !dirty}
            className={dirty ? 'btn-primary w-full py-3.5 text-base' : 'btn w-full bg-stone-200 py-3.5 text-base text-stone-500 disabled:opacity-100 dark:bg-stone-800 dark:text-stone-500'}>
            <Check className="h-5 w-5" strokeWidth={2.5} /> {dirty ? 'Save changes' : 'No changes yet'}
          </motion.button>
        </motion.div>,
        document.body,
      )}

      <LeaveDialog open={blocker.state === 'blocked'}
        onSave={async () => {
          const b = blocker
          if (b.state !== 'blocked') return
          // Saved: go on to where you were heading. Something missing: stay, and the error shows.
          if (!(await save(() => b.proceed()))) b.reset()
        }}
        onDiscard={() => { if (blocker.state === 'blocked') { leaving.current = true; blocker.proceed() } }}
        onStay={() => blocker.state === 'blocked' && blocker.reset()} />
    </div>
  )
}
