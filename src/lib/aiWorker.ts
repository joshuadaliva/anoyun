/**
 * Background AI queue. Runs whenever the app is open, online, and has a key:
 * 1. transcribe voice notes recorded offline
 * 2. read text from photos
 * 3. extract people, tasks, dates, tags
 * 4. keep the semantic search index up to date
 */
import { dismissed, isDismissed, leftToSuggest } from './photoSuggest'
import { plansOf, saveFound } from './planStore'
import { sameBlobs, sameWords } from './noteEdit'
import { liveQuery } from 'dexie'
import { db } from '../db'
import type { Memory } from '../types'
import { AiError, getKey, getPrefs } from './ai'
import { extract, readPhoto, transcribe } from './aiTasks'
import { syncIndex } from './rag'
import { autoFile } from './autoFile'
import { toast, useApp } from '../store'

const MAX_TRIES = 3
let running = false
let rerun = false
let timer: number | undefined
let pausedUntil = 0
let warnedKey = false

const activity = (a: string | null) => useApp.getState().setAiActivity(a)

export function kickAi(delay = 1500) {
  clearTimeout(timer)
  timer = window.setTimeout(run, delay)
}

async function nextJob(): Promise<{ label: string; run: () => Promise<void> } | null> {
  const prefs = await getPrefs()
  const retryable = (m: Memory) => (m.aiTries ?? 0) < MAX_TRIES

  if (prefs.transcribe) {
    const m = await db.memories.where('transcription').equals('pending').filter((m) => !!m.audio && retryable(m)).first()
    if (m) return { label: 'Transcribing voice note…', run: () => doTranscribe(m) }
  }
  if (prefs.photoText) {
    const m = await db.memories.where('photoStatus').equals('pending').filter(retryable).first()
    if (m) return { label: 'Reading photo…', run: () => doPhotos(m) }
  }
  if (prefs.extract) {
    const m = await db.memories.where('aiStatus').equals('pending')
      .filter((m) => retryable(m) && !(m.audio && m.transcription === 'pending' && prefs.transcribe) && !(m.photoStatus === 'pending' && prefs.photoText))
      .first()
    if (m) return { label: 'Organizing memory…', run: () => doExtract(m.id) }
  }
  return null
}

export async function doTranscribe(m: Memory) {
  useApp.setState({ transcribingId: m.id })
  try {
    const transcript = await transcribe(m.audio!)
    const now = await db.memories.get(m.id)
    // Replaced, removed or deleted meanwhile: these words belong to the old recording
    if (!now?.audio || !(await sameBlobs([m.audio!], [now.audio]))) return
    await db.memories.update(m.id, { transcript, transcription: 'done', transcriptionError: undefined, aiTries: 0, aiStatus: transcript ? 'pending' : now.aiStatus })
  } catch (e) {
    await failed(m, e, { transcriptionError: (e as Error).message })
  } finally {
    if (useApp.getState().transcribingId === m.id) useApp.setState({ transcribingId: null })
  }
}

export async function doPhotos(m: Memory) {
  try {
    const parts: string[] = []
    for (const p of m.photos) {
      const r = await readPhoto(p)
      parts.push([r.description, r.text].filter(Boolean).join('\n'))
    }
    const photoText = parts.filter(Boolean).join('\n---\n')
    const now = await db.memories.get(m.id)
    if (!now || !(await sameBlobs(m.photos, now.photos))) return // photos changed meanwhile: they are read again
    await db.memories.update(m.id, { photoText, photoStatus: 'done', aiTries: 0, aiStatus: photoText ? 'pending' : now.aiStatus })
  } catch (e) {
    await failed(m, e, {})
  }
}

export async function doExtract(id: string) {
  let m = await db.memories.get(id)
  if (!m) return
  if (!(m.text || m.transcript || m.photoText)) return void db.memories.update(id, { aiStatus: 'done' })
  try {
    const found = await extract(m)
    const now = await db.memories.get(id)
    if (!now) return // deleted while the AI was reading it: save nothing from it
    // You changed the words meanwhile: this answer is about the old ones, so the note is read again
    if (!sameWords(m, now)) return void db.memories.update(id, { aiStatus: 'pending' })
    m = now // other changes you made meanwhile (tags, people, title) are the ones to build on
    const ai = found.ai
    ai.handled = m.ai?.handled ?? []
    ai.auto = m.ai?.auto
    ai.linked = m.ai?.linked
    // A title you wrote on the Edit screen stays
    if (m.ai?.titleMine) { ai.title = m.ai.title; ai.titleMine = true }
    // Tasks / events go to their own tables. Rows that are yours (checked, moved, answered, added) are never changed.
    // Photos-only notes put photo finds straight in: still honor an × given before on a suggestion.
    // A task / event made by hand on the New screen already IS the item: nothing more from it (no duplicates)
    if (m.kind) {
      ai.photoTasks = []
      ai.photoDates = []
    } else {
      const photoOnly = !(m.text?.trim() || m.transcript?.trim())
      const tNo = photoOnly ? dismissed(ai.handled, 'task') : [], eNo = photoOnly ? dismissed(ai.handled, 'event') : []
      await saveFound(m.id, {
        tasks: found.tasks.filter((t) => !isDismissed(tNo, t.text)),
        dates: found.dates.filter((d) => !isDismissed(eNo, d.what)),
      })
      // Photo suggestions: not the dismissed ones, not ones already saved
      const { tasks, events } = await plansOf(m.id)
      Object.assign(ai, leftToSuggest(ai, tasks, events))
    }
    // Auto-apply the safe parts: link people that already exist, add tags
    const people = await db.people.toArray()
    const peopleIds = new Set(m.peopleIds)
    for (const n of ai.people) {
      const lower = n.toLowerCase()
      const match = people.filter((p) => p.name.toLowerCase() === lower)
      const first = people.filter((p) => p.name.toLowerCase().split(/\s+/)[0] === lower.split(/\s+/)[0])
      const hit = match.length === 1 ? match[0] : first.length === 1 ? first[0] : null
      if (hit) peopleIds.add(hit.id)
    }
    // File places, checks, and parking straight into their tools (each note once, with Undo)
    if (!m.kind && (await getPrefs()).autoFile) ai.auto = await autoFile(m, ai)
    const tags = [...new Set([...m.tags, ...ai.tags])]
    await db.memories.update(id, { ai, aiStatus: 'done', aiTries: 0, peopleIds: [...peopleIds], tags })
  } catch (e) {
    await failed(m, e, {})
  }
}

async function failed(m: Memory, e: unknown, extra: Partial<Memory>) {
  if (e instanceof AiError && (e.kind === 'offline' || e.kind === 'nokey')) throw e
  // Busy or rate-limited: not this note's fault, so don't count it as a failed try. Pause, then resume.
  if (e instanceof AiError && (e.kind === 'quota' || e.kind === 'busy')) {
    pausedUntil = Date.now() + (e.kind === 'busy' ? 90_000 : 60_000)
    throw e
  }
  if (e instanceof AiError && e.kind === 'key') {
    if (!warnedKey) toast(e.message, undefined, 8000)
    warnedKey = true
    throw e
  }
  const tries = (m.aiTries ?? 0) + 1
  const giveUp = tries >= MAX_TRIES
  await db.memories.update(m.id, {
    ...extra,
    aiTries: tries,
    ...(giveUp && m.photoStatus === 'pending' ? { photoStatus: 'error' as const } : {}),
    ...(giveUp && m.aiStatus === 'pending' && m.transcription !== 'pending' && m.photoStatus !== 'pending' ? { aiStatus: 'error' as const } : {}),
  })
  console.warn('AI job failed', e)
}

async function run() {
  if (running) { rerun = true; return }
  // Claim the lock before any await, so two kicks can never run jobs twice
  running = true
  try {
    if (!navigator.onLine || Date.now() < pausedUntil || !(await getKey())) return
    for (let i = 0; i < 50; i++) {
      const job = await nextJob()
      if (!job) break
      activity(job.label)
      await job.run()
    }
    activity('Updating search index…')
    await syncIndex((done, total) => activity(`Indexing ${done}/${total}…`))
    warnedKey = false
  } catch (e) {
    if (e instanceof AiError && (e.kind === 'quota' || e.kind === 'busy')) kickAi(Math.max(pausedUntil - Date.now(), 0) + 1000)
    else if (!(e instanceof AiError)) console.warn('AI worker error', e)
  } finally {
    running = false
    activity(null)
    if (rerun) { rerun = false; kickAi(500) }
  }
}

/** Start watching the database and connectivity. Call once at app start. */
export function startAiWorker() {
  window.addEventListener('online', () => kickAi(2000))
  // Any data change may need processing or re-indexing (debounced)
  let first = true
  liveQuery(() => Promise.all([db.memories.count(), db.people.count(), db.placements.count(), db.debts.count(), db.payments.count(), db.facts.count(),
    db.memories.where('transcription').equals('pending').count(), db.memories.where('aiStatus').equals('pending').count(),
    db.settings.get('geminiApiKey'), db.settings.get('aiPrefs')]))
    .subscribe(() => { kickAi(first ? 3000 : 4000); first = false })
  // Edits that don't change counts (e.g. editing a note) are caught by a slow periodic sweep
  setInterval(() => kickAi(0), 5 * 60_000)
}
