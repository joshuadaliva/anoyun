import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AnimatePresence, animate, motion, useDragControls, useMotionValue } from 'motion/react'
import { AlertCircle, ArrowRight, ArrowUp, AudioLines, Camera, Check, ChevronLeft, ChevronRight, ImagePlus, Keyboard, Mic, MessageCircleQuestion, MessagesSquare, RotateCw, SlidersHorizontal, Sparkles, Square, Undo2, X } from 'lucide-react'
import { db } from '../db'
import { deleteMemory } from '../lib/planStore'
import type { Memory } from '../types'
import { ago, dayKey, duration, time, uid } from '../lib/format'
import { FiledChips } from '../components/MemoryCard'
import { AudioPlayer } from '../components/AudioPlayer'
import { toBlob } from '../lib/media'
import { useBlobUrl } from '../lib/useBlobUrl'
import { useBack } from '../lib/back'
import { useOnline } from '../lib/useOnline'
import { AiError, aiAvailable, getPrefs } from '../lib/ai'
import { useRecorder } from '../lib/useRecorder'
import { doTranscribe, kickAi } from '../lib/aiWorker'
import { usePhotos } from '../lib/usePhotos'
import { MicOrb, Waveform } from '../components/MicOrb'
import { DictateButton, type DictateHandle } from '../components/DictateButton'
import { SmoothHeight } from '../components/SmoothHeight'
import { spring } from '../components/ui'
import { PhotoStrip } from '../components/PhotoStrip'
import { toast, useApp } from '../store'
import { ASK_SUGGESTIONS, useAsk } from '../lib/useAsk'
import { NoKeyNotice, ReadAloudButton, RichText, Sources } from '../components/AskParts'
import { RecentConversations } from './Conversations'
import { NoteReminderLine, NoteReminderSheet, ReminderNotice } from '../components/Reminders'

function greeting() {
  const h = new Date().getHours()
  return h < 5 ? 'Still up?' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const newMemory = (patch: Partial<Memory>): Memory => {
  const now = Date.now()
  return { id: uid(), createdAt: now, updatedAt: now, date: dayKey(), text: '', photos: [], tags: [], peopleIds: [], aiStatus: 'pending', aiTries: 0, ...patch }
}

type Mode = 0 | 1 | 2 // Ask · Voice · Type
const MODES = { ask: 0, voice: 1, type: 2 } as const

export default function Home() {
  const [params, setParams] = useSearchParams()
  const [mode, setMode] = useState<Mode>(MODES[params.get('mode') as keyof typeof MODES] ?? 1)
  // Keep the screen (Ask / Voice / Type) in the address, so Back from a chat or Conversations returns to it.
  // Voice is the default and has no ?mode. Replaces the entry: switching screens doesn't add Back steps.
  // Only while Home is the page: during its fade-out the address is already the next page's.
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname !== '/' || params.has('start')) return
    const want = mode === 1 ? null : mode === 0 ? 'ask' : 'type'
    if (params.get('mode') === want) return
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (want) n.set('mode', want)
      else n.delete('mode')
      return n
    }, { replace: true })
  }, [mode, params, setParams, pathname])
  const [width, setWidth] = useState(0)
  const wrap = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const drag = useDragControls()
  const swipeAxis = useRef<'x' | 'y' | null>(null)
  const rec = useRecorder({ meter: true })
  const asker = useAsk()
  const recording = rec.recording || asker.rec.recording
  const [savedId, setSavedId] = useState<string | null>(null)
  // While a swipe is moving all three panes are drawn; once it stops, the hidden ones fold to zero
  // height so a long Ask answer doesn't make the Voice screen tall (it pushed "Today" far down)
  const [settled, setSettled] = useState(true)
  const fold = (i: Mode) => (settled && mode !== i ? { height: 0, overflow: 'hidden' as const } : {})

  // A shortcut on the app's icon: Voice note starts recording, Ask opens the Ask screen. Once per tap.
  const { key } = useLocation()
  const startedAt = useRef('')
  useEffect(() => {
    const start = params.get('start')
    if (pathname !== '/' || !start || startedAt.current === key) return
    startedAt.current = key
    setParams((p) => { const n = new URLSearchParams(p); n.delete('start'); return n }, { replace: true })
    if (recording) return
    setMode(start === 'ask' ? 0 : 1)
    if (start === 'voice') void toggleRecord()
  }, [params, key]) // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the app would keep recording silence: Android turns the microphone off in the background
  useBack(rec.recording, () => toast('Still recording. Tap the mic to save it.'))

  // Measure the pane width so swiping snaps exactly one pane
  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Opening Home (or the width changing) puts the screen in place at once, before paint. Only switching screens
  // slides: before, every open slid in from Ask (x starts at 0) because the width was measured after paint.
  const shownMode = useRef(mode)
  useLayoutEffect(() => {
    if (!width || shownMode.current !== mode) return
    x.set(-mode * width)
    setSettled(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width])
  useEffect(() => {
    if (!width || shownMode.current === mode) return
    shownMode.current = mode
    setSettled(false)
    const c = animate(x, -mode * width, spring)
    c.then(() => setSettled(true))
    return () => c.stop()
  }, [mode, width, x])

  async function toggleRecord() {
    if (!rec.recording) {
      setSavedId(null)
      navigator.vibrate?.(15)
      return rec.start()
    }
    const r = await rec.stop()
    navigator.vibrate?.([10, 40, 10])
    if (!r || r.duration < 0.8) return toast('Too short. Tap, talk, then tap again to save.')
    const m = newMemory({ audio: r.blob, audioDuration: r.duration, transcription: 'pending' })
    await db.memories.add(m)
    setSavedId(m.id)
    kickAi(300)
  }

  return (
    <div className="flex min-h-[calc(100svh-9.5rem)] flex-col">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="mt-1 text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-400">{greeting()}</p>
        <h1 className="mx-auto mt-2 max-w-xs text-[30px] font-bold leading-[1.08] tracking-tight">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={mode === 0 ? 'ask' : 'save'} className="block" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
              {mode === 0 ? 'What are you trying to ' : 'What do you want to '}<span className="text-gradient">remember?</span>
            </motion.span>
          </AnimatePresence>
        </h1>
      </motion.div>

      <ReminderNotice className="mt-4" />

      <ModeSwitch mode={mode} onChange={(m) => !recording && setMode(m)} />

      <div ref={wrap} className="-mx-4 overflow-hidden">
        <motion.div className="flex items-start" style={{ x, width: width * 3 || '300%', touchAction: 'pan-y' }}
          drag={recording ? false : 'x'} dragControls={drag} dragListener={false}
          dragConstraints={{ left: -width * 2, right: 0 }} dragElastic={0.14} dragMomentum={false} dragDirectionLock
          onPointerDown={(e) => {
            // Ignore taps in portaled sheets / the photo viewer (React bubbles their events up here too)
            if (!e.currentTarget.contains(e.target as Node)) return
            if (!(e.target as HTMLElement).closest('textarea,input,select,[data-nodrag]')) drag.start(e)
          }}
          // Only a sideways swipe unfolds the other panes. Scrolling up/down must not, or the page height jumps (the scroll "glitch").
          onDirectionLock={(axis) => { swipeAxis.current = axis; if (axis === 'x') setSettled(false) }}
          onDragEnd={(_, i) => {
            const sideways = swipeAxis.current === 'x'
            swipeAxis.current = null
            if (!sideways) return
            const step = i.offset.x < -width / 5 || i.velocity.x < -350 ? 1 : i.offset.x > width / 5 || i.velocity.x > 350 ? -1 : 0
            const next = Math.min(2, Math.max(0, mode + step)) as Mode
            if (next === mode) animate(x, -mode * width, spring).then(() => setSettled(true))
            else setMode(next)
          }}>
          <section className="px-4 pt-4" style={{ width: width || '33.333%', ...fold(0) }} inert={mode !== 0}>
            <AskPane a={asker} active={mode === 0} />
          </section>

          {/* Fixed space above the mic: it must not depend on the other panes' height, or it jumps after a swipe */}
          <section className="flex flex-col items-center px-4 pb-4 pt-6" style={{ width: width || '33.333%', ...fold(1) }} inert={mode !== 1}>
            <MicOrb recording={rec.recording} analyser={rec.analyser} onPress={toggleRecord} />
            <div className="flex min-h-24 w-full flex-col items-center">
              <AnimatePresence mode="wait">
                {rec.recording ? (
                  <motion.div key="rec" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="flex flex-col items-center gap-2">
                    <span className="flex items-center gap-2 font-mono text-lg font-bold tabular-nums text-stone-900 dark:text-stone-100">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-orange-500" /> {duration(rec.seconds)}
                    </span>
                    <Waveform analyser={rec.analyser} />
                    <span className="flex items-center gap-3">
                      <span className="muted text-xs">Tap the mic to save</span>
                      <CancelPill onClick={rec.cancel} label="Discard" />
                    </span>
                  </motion.div>
                ) : savedId ? (
                  <SavedNote key={savedId} id={savedId} onUndo={() => { setSavedId(null); toast('Voice note removed.') }} />
                ) : (
                  <motion.div key="idle" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="text-center">
                    <p className="font-bold">Tap to talk</p>
                    <p className="muted mx-auto max-w-[17rem] text-[13px]">Say what someone said, a promise, or where you left something. Works offline.</p>
                  </motion.div>
                )}
              </AnimatePresence>
              {rec.error && <p className="mt-1 text-sm text-rose-600">{rec.error}</p>}
            </div>
            {!rec.recording && (
              <div className="mt-1 flex w-full max-w-xs justify-between text-xs font-semibold text-stone-600 dark:text-stone-400">
                <button data-nodrag onClick={() => setMode(0)} className="flex items-center gap-0.5 hover:text-stone-600 dark:hover:text-stone-300"><ChevronLeft className="h-4 w-4" /> Ask</button>
                <button data-nodrag onClick={() => setMode(2)} className="flex items-center gap-0.5 hover:text-stone-600 dark:hover:text-stone-300">Type <ChevronRight className="nudge h-4 w-4" /></button>
              </div>
            )}
            <TodayPeek />
          </section>

          <section className="px-4 pt-6" style={{ width: width || '33.333%', ...fold(2) }} inert={mode !== 2}>
            <TypePane active={mode === 2} onBack={() => setMode(1)} />
          </section>
        </motion.div>
      </div>

    </div>
  )
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tabs = [{ label: 'Ask', icon: MessageCircleQuestion }, { label: 'Voice', icon: Mic }, { label: 'Type', icon: Keyboard }]
  return (
    <div className="glass mx-auto mt-5 grid w-72 grid-cols-3 rounded-full p-1 text-sm font-semibold" role="tablist">
      {tabs.map((t, i) => (
        <button key={t.label} role="tab" aria-selected={mode === i} onClick={() => onChange(i as Mode)}
          className={`relative flex items-center justify-center gap-1.5 rounded-full py-2 transition-colors ${mode === i ? 'text-white' : 'text-stone-500'}`}>
          {mode === i && <motion.span layoutId="home-mode" className="absolute inset-0 rounded-full bg-orange-500" transition={spring} />}
          <t.icon className="relative h-4 w-4" /> <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * The note you just saved (Voice or Type). It always says "Saved" (it's on the phone, AI or not), then fills in
 * as the AI works: your words, then the AI title and chips for what it made (Tasks, Events, …).
 * A recording with no AI (no key, offline, voice-to-text off, or it failed): a "Voice note" title, a player to listen to it, and why
 * there is no text yet, with the fix (Add key / Try again / Settings). Tap the card to open the note; Undo removes it
 * (onUndo gets the note, and a function that puts it back).
 */
function SavedNote({ id, onUndo }: { id: string; onUndo: (m: Memory, putBack: () => Promise<unknown>) => void }) {
  const m = useLiveQuery(() => db.memories.get(id), [id])
  const hasKey = !!(useLiveQuery(() => db.settings.get('geminiApiKey'))?.value as string | undefined)
  const prefs = useLiveQuery(() => getPrefs())
  const online = useOnline()
  const working = useApp((s) => s.transcribingId === id)
  const audioUrl = useBlobUrl(m?.audio)
  const nav = useNavigate()
  const [retrying, setRetrying] = useState(false)
  const [reminding, setReminding] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t) }, [])

  // Buttons inside the card's link must not open the note
  const stop = (e: { preventDefault(): void; stopPropagation(): void }) => { e.preventDefault(); e.stopPropagation() }
  async function undo(e: { preventDefault(): void; stopPropagation(): void }) {
    stop(e)
    onUndo(m!, await deleteMemory(id))
  }
  async function retry(e: { preventDefault(): void; stopPropagation(): void }) {
    stop(e)
    if (!(await aiAvailable())) return toast('Needs internet and a Gemini key (Settings).')
    setRetrying(true)
    try {
      await db.memories.update(id, { aiTries: 0 })
      await doTranscribe((await db.memories.get(id))!)
      kickAi(500)
    } catch (err) {
      toast(err instanceof AiError ? err.message : 'AI request failed.')
    }
    setRetrying(false)
  }

  if (!m || !prefs) return null
  const typed = !m.audio
  const words = m.transcript || m.text
  const pending = !words && m.transcription === 'pending'
  // The AI is (or is about to be) turning it into text: placeholder lines
  const processing = pending && (working || retrying || (hasKey && online && prefs.transcribe && !m.transcriptionError))
  // Otherwise, with no words: why, and what to do about it
  const why: { text: string; action?: { label: string; run: (e: { preventDefault(): void; stopPropagation(): void }) => void } } | null =
    words || processing || typed ? null
    : !pending ? { text: 'No words were heard. You can still play it.' }
    : !hasKey ? { text: 'Add a Gemini key to turn it into text.', action: { label: 'Add key', run: (e) => { stop(e); nav('/settings') } } }
    : !prefs.transcribe ? { text: 'Voice to text is off.', action: { label: 'Settings', run: (e) => { stop(e); nav('/settings') } } }
    : !online ? { text: 'It will turn into text when you’re online.' }
    : { text: 'Couldn’t turn it into text yet.', action: { label: 'Try again', run: retry } }
  const needsTitle = !m.ai?.title && !!words && m.aiStatus === 'pending' && hasKey && online && prefs.extract
  // Typed: say that the AI is reading it (a recording says "Turning your voice into text")
  const sorting = typed && hasKey && online && ((m.photoStatus === 'pending' && prefs.photoText) || (m.aiStatus === 'pending' && prefs.extract && !!(words || m.photoText)))
  const bar = 'h-3 animate-pulse rounded-full bg-stone-200 dark:bg-stone-700'

  return (
    <motion.div key={id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={spring} className="w-full pb-2" data-nodrag>
      {!typed && <p className="muted mb-3 text-center text-xs">Recording always works, even offline</p>}
      <Link to={`/memory/${id}`}
        className="block rounded-2xl border border-stone-200 bg-white p-4 text-left transition hover:border-stone-300 active:scale-[.99] dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-700">
        {/* Always: Saved (it's on the phone, whatever the AI does) · length · when · #tags */}
        <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
          <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...spring, delay: 0.1 }}
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white">
            <Check className="h-2.5 w-2.5" strokeWidth={4} />
          </motion.span>
          <span className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-orange-600 dark:text-orange-400">Saved</span>
            {' · '}{typed ? 'Note' : `Voice note · ${duration(m.audioDuration ?? 0)}`}{typed && m.photos.length > 0 && ` · ${m.photos.length} photo${m.photos.length > 1 ? 's' : ''}`} · {ago(m.createdAt)}
            {m.tags.length > 0 && <>{' · '}{m.tags.map((t) => `#${t}`).join('\u00a0\u00a0')}</>}
          </span>
          <button onClick={undo} className="-my-1 -mr-1 flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 font-semibold text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800">
            <Undo2 className="h-3 w-3" /> Undo
          </button>
        </div>

        {m.ai?.title ? (
          <h2 className="mt-2 text-lg font-bold leading-snug [overflow-wrap:anywhere]">{m.ai.title}</h2>
        ) : why ? (
          <h2 className="mt-2 text-lg font-bold leading-snug">Voice note</h2>
        ) : needsTitle ? (
          <div className={`${bar} mt-3 h-4 w-1/2`} />
        ) : !words && typed ? (
          <h2 className="mt-2 text-lg font-bold leading-snug">Photo note</h2>
        ) : null}

        {words ? (
          <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-[15px] leading-relaxed text-stone-700 [overflow-wrap:anywhere] dark:text-stone-300">{words}</p>
        ) : processing ? (
          <div className="mt-3 space-y-2">
            <div className={`${bar} w-full`} />
            <div className={`${bar} w-4/5`} />
            <p className="flex items-center gap-1.5 pt-1 text-xs font-medium text-orange-600 dark:text-orange-400"><Sparkles className="h-3.5 w-3.5 animate-pulse" /> Turning your voice into text…</p>
          </div>
        ) : why && (
          // No text: play it right here, and say why there's no text
          <div onClick={stop} className="cursor-default">
            {audioUrl && <div className="mt-2"><AudioPlayer src={audioUrl} knownDuration={m.audioDuration} blob={m.audio} /></div>}
            <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-stone-50 px-3 py-2 text-[13px] dark:bg-stone-800/50">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-stone-400" />
              <span className="flex-1 text-stone-600 dark:text-stone-300">{why.text}</span>
              {why.action && (
                <button onClick={why.action.run} className="shrink-0 text-xs font-bold text-orange-600 dark:text-orange-400">{why.action.label}</button>
              )}
            </div>
            <NoteReminderLine m={m} onOpen={() => setReminding(true)} className="mt-1.5" />
          </div>
        )}

        {sorting && <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-orange-600 dark:text-orange-400"><Sparkles className="h-3.5 w-3.5 animate-pulse" /> Sorting your note…</p>}

        <FiledChips m={m} className="mt-3" />
      </Link>
      <NoteReminderSheet m={m} open={reminding} onClose={() => setReminding(false)} />
    </motion.div>
  )
}

function TypePane({ active, onBack }: { active: boolean; onBack: () => void }) {
  const nav = useNavigate()
  const [text, setText] = useState('')
  const { photos, setPhotos, addFiles, adding, ready } = usePhotos()
  const [done, setDone] = useState(false)
  const [saving, setSaving] = useState(false)
  const busy = useRef(false) // a second quick tap must not save it twice
  const [savedId, setSavedId] = useState<string | null>(null)
  const sorts = useLiveQuery(async () => !!(await db.settings.get('geminiApiKey'))?.value && (await getPrefs()).extract)
  const dictate = useRef<DictateHandle>(null)
  // What's in the box right now: Save waits for your last dictated words, which come after the tap
  const now = useRef({ text, photos })
  now.current.photos = photos
  const write = (t: string) => { now.current.text = t; setText(t) }
  const ref = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!active) return void dictate.current?.stop() // the mic never stays on behind another screen
    const t = setTimeout(() => ref.current?.focus({ preventScroll: true }), 380)
    return () => clearTimeout(t)
  }, [active])

  async function save() {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    try {
      await dictate.current?.stop()
      const photos = await ready()
      if (!photos) return
      const { text } = now.current
      if (!text.trim() && !photos.length) return ref.current?.focus()
      const m = newMemory({ text: text.trim(), photos, photoStatus: photos.length ? 'pending' : undefined })
      await db.memories.add(m)
      kickAi(500)
      write('')
      setPhotos([])
      setSavedId(m.id)
      setDone(true)
      setTimeout(() => setDone(false), 1600)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  /** Undo: back in the box as it was. Already writing the next one? Then that stays, and the toast can put the note back. */
  function undone(m: Memory, putBack: () => Promise<unknown>) {
    setSavedId(null)
    if (now.current.text.trim() || now.current.photos.length) return toast('Note removed.', { label: 'Put back', run: putBack }, 6000)
    write(m.text)
    setPhotos(m.photos)
    toast('Not saved. Your note is back in the box.')
  }
  async function more() {
    await dictate.current?.stop()
    // The next screen gets a copy of what's here, and a saved file (after Undo) can't be copied
    nav('/capture', { state: { ...now.current, photos: await Promise.all(((await ready()) ?? now.current.photos).map(toBlob)) } })
  }

  return (
    <>
      <div className="card relative overflow-hidden p-0">
        <textarea ref={ref} value={text} onChange={(e) => write(e.target.value)} rows={savedId && !text ? 3 : 5} readOnly={saving} tabIndex={active ? 0 : -1}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save() }}
          placeholder={'e.g. “Mark said the deadline moved to Jan 15. I promised to send the slides Monday.”'}
          className="block w-full resize-none bg-transparent px-5 pt-5 pb-2 text-[17px] leading-relaxed placeholder:text-stone-400 focus:outline-none" />
        <PhotoStrip photos={photos} onChange={setPhotos} adding={adding} />
        <div className="flex items-center gap-1.5 border-t border-stone-900/5 p-2.5 dark:border-white/5">
          <button onClick={() => cam.current?.click()} className="icon-btn" aria-label="Take photo" title="Take photo" tabIndex={active ? 0 : -1}><Camera className="h-5 w-5" /></button>
          <button onClick={() => file.current?.click()} className="icon-btn" aria-label="Choose photo" title="Choose from gallery" tabIndex={active ? 0 : -1}><ImagePlus className="h-5 w-5" /></button>
          <DictateButton ref={dictate} onText={(t) => write(now.current.text ? `${now.current.text} ${t}` : t)} className="px-3 py-2" />
          <button onClick={more} className="icon-btn" aria-label="More: task, event, people" title="Make it a task or event, add people…" tabIndex={active ? 0 : -1}>
            <SlidersHorizontal className="h-5 w-5" />
          </button>
          <motion.button data-sound="done" onClick={save} whileTap={{ scale: 0.94 }} className="btn-primary ml-auto px-4" tabIndex={active ? 0 : -1}>
            <AnimatePresence mode="wait" initial={false}>
              {done ? (
                <motion.span key="ok" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5"><Check className="h-4 w-4" strokeWidth={3} /> Saved</motion.span>
              ) : (
                <motion.span key="save" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">Save <ArrowRight className="h-4 w-4" /></motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>
        <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={addFiles} />
        <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={addFiles} />
        <button onClick={onBack} className="sr-only">Back to voice</button>
      </div>
      <div className="mt-4 pb-4">
        {savedId
          ? <SavedNote key={savedId} id={savedId} onUndo={undone} />
          : <p className="muted mx-auto max-w-[18rem] text-center text-[13px]">Just write it down.{sorts ? ' Tasks, events and where you put things get sorted for you.' : ' It stays on your phone, even offline.'}</p>}
        <TodayPeek />
      </div>
    </>
  )
}

function TodayPeek() {
  const today = dayKey()
  const list = useLiveQuery(() => db.memories.where('date').equals(today).reverse().sortBy('createdAt'), [today])
  if (!list?.length) return null
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="mt-5 w-full" data-nodrag>
      <Link to="/timeline" className="card flex items-center gap-3 py-3">
        <div className="flex -space-x-1.5">
          {list.slice(0, 3).map((m) => (
            <span key={m.id} className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-100 text-orange-600 ring-2 ring-white dark:bg-orange-500/15 dark:text-orange-400 dark:ring-stone-900">
              {m.audio ? <AudioLines className="h-4 w-4" /> : <Keyboard className="h-4 w-4" />}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">Today · {list.length} {list.length === 1 ? 'memory' : 'memories'}</p>
          <p className="muted truncate text-xs">{time(list[0].createdAt)} · {list[0].ai?.title || list[0].text || list[0].transcript || 'Voice note'}</p>
        </div>
        <ArrowRight className="h-4 w-4 text-stone-400" />
      </Link>
    </motion.div>
  )
}

/* ---------- Ask pane: ask your memory without leaving Home ---------- */

/** Gone before the space under it closes */
const cardOut = { opacity: 0, transition: { duration: 0.15 } }

function AskPane({ a, active }: { a: ReturnType<typeof useAsk>; active: boolean }) {
  const [input, setInput] = useState('')
  // The card shows ONE question with its answer. While a new question waits for its answer, the card shows that
  // question (never the previous answer). The card's key is the question, so the answer fills the same card in place.
  const last = a.msgs[a.msgs.length - 1]
  const pending = last?.role === 'user' ? last : null
  const lastAnswerAt = a.msgs.map((m) => m.role).lastIndexOf('model')
  const answer = !pending && lastAnswerAt >= 0 ? a.msgs[lastAnswerAt] : null
  const askedAt = pending ? a.msgs.length - 1 : lastAnswerAt - 1
  const question = pending ?? (askedAt >= 0 && a.msgs[askedAt].role === 'user' ? a.msgs[askedAt] : null)
  const cardKey = question ? `q${askedAt}` : `a${lastAnswerAt}`
  // Asking again (recording, or turning the voice into text): the old answer steps aside right away
  const asking = a.rec.recording || (!!a.busy && !pending)
  const ask = (q: string) => { if (q.trim()) { setInput(''); a.send(q) } }

  return (
    <div className="flex flex-col items-center">
      {/* Dark mic with an orange ring: clearly not the save mic. Nothing said here is saved. */}
      <div className="relative flex h-40 w-40 items-center justify-center">
        <motion.button type="button" onClick={a.toggleVoice} disabled={!!a.busy} whileTap={{ scale: 0.92 }} tabIndex={active ? 0 : -1} data-nodrag
          aria-label={a.rec.recording ? 'Stop and ask' : 'Ask by voice'}
          className={`flex h-32 w-32 items-center justify-center rounded-full border-4 transition-colors duration-300 disabled:opacity-60 ${a.rec.recording
            ? 'recording-pulse border-orange-500 bg-orange-500 text-white' : 'border-orange-500 bg-stone-900 text-orange-400 dark:bg-stone-800'}`}>
          {a.rec.recording ? <Square className="h-9 w-9 rounded" fill="currentColor" strokeWidth={0} /> : <Mic className="h-12 w-12" strokeWidth={1.75} />}
        </motion.button>
      </div>

      {/* As tall as its tallest state (recording), so switching between them moves nothing */}
      <div className="mb-3 min-h-[4.625rem] text-center">
        {a.rec.recording ? (
          <>
            <p className="font-mono font-bold tabular-nums">{duration(a.rec.seconds)}</p>
            <p className="muted text-xs">Tap again to ask</p>
            <CancelPill onClick={a.cancelVoice} label="Cancel" />
          </>
        ) : a.busy ? (
          <p className="flex items-center gap-2 pt-2 text-sm font-medium text-stone-500">
            {[0, 0.15, 0.3].map((d) => <span key={d} className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-orange-500" style={{ animationDelay: `${d}s` }} />)} {a.busy}
            <CancelPill onClick={a.cancel} label="Stop" stop />
          </p>
        ) : (
          <><p className="font-bold">Tap to ask</p><p className="muted text-[13px]">Ask about anything you saved. Your chats are kept in Conversations.</p></>
        )}
        {a.rec.error && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{a.rec.error}</p>}
      </div>

      <SmoothHeight>
        <AnimatePresence mode="popLayout" initial={false}>
          {asking ? null : pending ? (
            <motion.div key={cardKey} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={cardOut} transition={spring}
              className="card relative w-full text-left" data-nodrag aria-busy>
              <p className="mb-2.5 text-xs font-medium text-stone-500 dark:text-stone-400">You asked: <span className="text-stone-600 dark:text-stone-300">{pending.text}</span></p>
              {/* Placeholder lines while the answer is on its way */}
              <div className="space-y-2" aria-label="Thinking">
                {['w-11/12', 'w-4/5', 'w-2/3'].map((w, i) => <div key={w} className={`h-3 animate-pulse rounded-full bg-stone-100 dark:bg-stone-800 ${w}`} style={{ animationDelay: `${i * 0.15}s` }} />)}
              </div>
            </motion.div>
          ) : answer ? (
            <motion.div key={cardKey} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={cardOut} transition={spring}
              className={`card relative w-full text-left ${answer.error ? '!border-red-200 !bg-red-50 dark:!border-red-900 dark:!bg-red-950/40' : ''}`} data-nodrag>
              <button onClick={a.reset} aria-label="Clear answer" title="Clear"
                className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200">
                <X className="h-4 w-4" />
              </button>
              {question && <p className="mb-1.5 pr-7 text-xs font-medium text-stone-500 dark:text-stone-400">You asked: <span className="text-stone-600 dark:text-stone-300">{question.text}</span></p>}
              {answer.error ? (
                <p className="flex items-start gap-2 text-[15px] leading-relaxed text-red-800 dark:text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{answer.text}</span>
                </p>
              ) : <RichText text={answer.text} sources={answer.sources} className="text-[15px]" />}
              <Sources m={answer} />
              {/* One line, same-size pills: action on the left, "Open chat" on the right */}
              <div className={`mt-3 flex items-center gap-2 whitespace-nowrap border-t pt-3 text-xs font-semibold text-stone-500 dark:text-stone-400 ${answer.error ? 'border-red-200/70 dark:border-red-900' : 'border-stone-100 dark:border-stone-800'}`}>
                {answer.error && answer.retry && (
                  <button onClick={a.retry} disabled={!!a.busy} className="flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-stone-800 ring-1 ring-red-200 hover:bg-red-50 dark:bg-stone-900 dark:text-stone-100 dark:ring-red-900"><RotateCw className="h-3.5 w-3.5" /> Try again</button>
                )}
                {!answer.error && !answer.offline && <ReadAloudButton text={answer.text} pill />}
                <Link to="/ask" className="ml-auto flex h-8 items-center gap-1 rounded-full px-3 text-orange-600 transition hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-500/10">Open chat <ArrowRight className="h-3.5 w-3.5" /></Link>
              </div>
            </motion.div>
          ) : a.msgs.length ? null : (
            <motion.div key="suggest" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={cardOut} className="flex flex-wrap justify-center gap-2" data-nodrag>
              {ASK_SUGGESTIONS.slice(0, 3).map((q) => <button key={q} onClick={() => ask(q)} tabIndex={active ? 0 : -1} className="chip px-3 py-1.5 text-sm">{q}</button>)}
            </motion.div>
          )}
        </AnimatePresence>
      </SmoothHeight>

      <form onSubmit={(e) => { e.preventDefault(); ask(input) }} data-nodrag
        className="mt-4 flex w-full items-center gap-1 rounded-full border border-stone-200 bg-white p-1 pl-4 focus-within:border-orange-500 dark:border-stone-700 dark:bg-stone-900">
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Or type a question…" tabIndex={active ? 0 : -1}
          className="min-w-0 flex-1 bg-transparent py-2 placeholder:text-stone-400 focus:outline-none" />
        <button disabled={!input.trim() || !!a.busy} tabIndex={active ? 0 : -1} aria-label="Ask"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white transition active:scale-90 disabled:opacity-40">
          <ArrowUp className="h-4 w-4" />
        </button>
      </form>

      <Link to="/conversations" data-nodrag tabIndex={active ? 0 : -1}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-stone-200 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 active:scale-[.98] dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800">
        <MessagesSquare className="h-4 w-4 text-orange-500" /> View all conversations
      </Link>

      {active && <RecentConversations exclude={a.convId} />}

      {!a.hasKey && <div className="mt-4 w-full"><NoKeyNotice /></div>}
    </div>
  )
}

/** Small gray pill to back out: Cancel / Discard a recording, Stop waiting for an answer */
function CancelPill({ onClick, label, stop }: { onClick: () => void; label: string; stop?: boolean }) {
  return (
    <button type="button" onClick={onClick} data-nodrag
      className="mx-auto mt-1.5 inline-flex items-center gap-1 rounded-full bg-stone-200/80 px-3 py-1 text-xs font-semibold text-stone-700 transition hover:bg-stone-300 active:scale-95 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700">
      {stop ? <Square className="h-3 w-3" fill="currentColor" strokeWidth={0} /> : <X className="h-3.5 w-3.5" />} {label}
    </button>
  )
}
