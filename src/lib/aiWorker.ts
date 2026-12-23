/**
 * Background AI queue. Runs whenever the app is open, online, and has a key:
 * 1. transcribe voice notes recorded offline
 * 2. read text from photos
 * 3. extract people, tasks, dates, tags
 * 4. keep the semantic search index up to date
 */
import { knownItems, saveFound } from './planStore'
import { alreadyRead, namesPerson, sameBlobs, samePerson, sameWords, taggedByAi, wordsKey } from './noteEdit'
import { liveQuery } from './localDb'
import { db } from '../db'
import type { Extraction, Memory } from '../types'
import { AiError, getKey, getPrefs } from './ai'
import { extract, readPhoto, transcribe } from './aiTasks'
import { syncIndex } from './rag'
import { autoFile, isFresh } from './autoFile'
import { toast, useApp } from '../store'

const MAX_TRIES = 3
let running = false
let rerun = false
let timer: number | undefined
let pausedUntil = 0
let warnedKey = false

const activity = (a: string | null) => useApp.getState().setAiActivity(a)

/** Runs a job and shows on its note that the AI is on it. (The same note can be listed twice: each job takes off its own.) */
async function reading<T>(id: string, job: () => Promise<T>) {
  useApp.setState((s) => ({ readingIds: [...s.readingIds, id] }))
  try {
    return await job()
  } finally {
    useApp.setState((s) => ({ readingIds: s.readingIds.filter((_, i) => i !== s.readingIds.indexOf(id)) }))
  }
}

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

export const doPhotos = (m: Memory) => reading(m.id, () => readPhotos(m))

async function readPhotos(m: Memory) {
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

/** A lock older than this belongs to a window the phone put to sleep: don't wait for it any longer */
const LOCK_WAIT = 90_000
const MAX_TAGS = 4

/**
 * Read a note and save what's in it. One at a time per note, also across two open windows:
 * whoever comes second waits, then skips if the note was just read.
 */
export const doExtract = (id: string) => reading(id, () => extractOnce(id))

async function extractOnce(id: string) {
  const asked = Date.now()
  const job = async () => {
    const m = await db.memories.get(id)
    if (m && !(m.aiStatus === 'done' && (m.ai?.at ?? 0) >= asked)) await extractNote(m)
  }
  if (!navigator.locks) return job()
  let started = false
  try {
    await navigator.locks.request(`read-note:${id}`, { signal: AbortSignal.timeout(LOCK_WAIT) }, () => { started = true; return job() })
  } catch (e) {
    if (started) throw e
    await job()
  }
}

async function extractNote(m: Memory) {
  const id = m.id
  if (!(m.text || m.transcript || m.photoText)) return void db.memories.update(id, { aiStatus: 'done' })
  try {
    // Read before, and the words are still the same: nothing is added or removed on its own
    const changed = !alreadyRead(m)
    const found = await extract(m, m.kind ? [] : await knownItems(m))
    const now = await db.memories.get(id)
    if (!now) return // deleted while the AI was reading it: save nothing from it
    // You changed the words meanwhile: this answer is about the old ones, so the note is read again
    if (!sameWords(m, now)) return void db.memories.update(id, { aiStatus: 'pending' })
    m = now // other changes you made meanwhile (tags, people, title) are the ones to build on
    const was = m.ai
    const ai: Extraction = { ...found.ai, handled: was?.handled ?? [], auto: was?.auto, linked: was?.linked, readOf: wordsKey(m) }
    // A title you wrote on the Edit screen stays, and a missing one never erases it
    if (was?.titleMine) { ai.title = was.title; ai.titleMine = true }
    else ai.title ??= was?.title
    // What was already filed keeps its words (the note shows them next to a link to the entry)
    const keep = !changed
    if (keep && !ai.people.length) ai.people = was?.people ?? []
    if (was?.auto?.placementId || was?.linked?.placementId || (keep && !ai.placement)) ai.placement = was?.placement ?? ai.placement
    if (was?.linked?.debtId || (keep && !ai.debt)) ai.debt = was?.debt ?? ai.debt
    if (was?.auto?.checkLogIds?.length || (keep && !ai.checks?.length)) ai.checks = was?.checks ?? ai.checks
    if (was?.auto?.parkingId || (keep && !ai.parking)) ai.parking = was?.parking ?? ai.parking

    // Tasks / events: the rules are in planStore.ts
    // A task / event made by hand on the New screen already IS the item: nothing more from it (no duplicates)
    if (m.kind) {
      ai.photoTasks = []
      ai.photoDates = []
    } else {
      const photoOnly = !(m.text?.trim() || m.transcript?.trim())
      const { photoTasks, photoDates, dropped } = await saveFound(id, found, { changed, photoOnly })
      Object.assign(ai, { photoTasks, photoDates })
      if (dropped) toast(`Removed, no longer in the note: ${dropped.texts.join(' · ')}`, { label: 'Undo', run: dropped.undo }, 8000)
    }
    // People that already exist are linked and tags added on the first read or after an edit, never the ones you removed.
    const people = await db.people.toArray()
    const peopleIds = new Set(m.peopleIds)
    const aiPeople = new Set(taggedByAi({ ...m, ai: was }, people))
    let tags = m.tags
    if (changed) {
      // Tagged only because the note named them, and the edited note doesn't anymore: off. People you picked stay.
      for (const p of people) {
        if (!aiPeople.has(p.id) || namesPerson(m, p.name) || ai.people.some((n) => samePerson(n, p.name))) continue
        aiPeople.delete(p.id)
        peopleIds.delete(p.id)
      }
      for (const n of ai.people) {
        const lower = n.toLowerCase()
        const match = people.filter((p) => p.name.toLowerCase() === lower)
        const first = people.filter((p) => samePerson(p.name, n))
        const hit = match.length === 1 ? match[0] : first.length === 1 ? first[0] : null
        if (!hit || peopleIds.has(hit.id) || m.removedPeople?.includes(hit.id)) continue
        peopleIds.add(hit.id)
        aiPeople.add(hit.id)
      }
    }
    if (changed || !was?.tags.length) {
      const has = new Set([...m.tags, ...(m.removedTags ?? [])].map((t) => t.toLowerCase()))
      tags = [...m.tags, ...ai.tags.filter((t) => !has.has(t)).slice(0, Math.max(0, MAX_TAGS - m.tags.length))]
    } else if (!ai.tags.length) ai.tags = was.tags
    // File places, checks, and parking straight into their tools (each note once, with Undo).
    // Read again without a change: offered on the note instead (a place already shows there as a suggestion)
    if (!m.kind && (await getPrefs()).autoFile) {
      if (changed) ai.auto = await autoFile(m, ai)
      else if (!ai.auto?.undone) {
        ai.offer = [
          ...(ai.checks?.length && !ai.auto?.checkLogIds ? ['checks' as const] : []),
          ...(ai.parking && !ai.auto?.parkingId && isFresh(m) ? ['parking' as const] : []),
        ]
      }
    }
    await db.transaction('rw', db.memories, async () => {
      // An x or Save you tapped while this was running still counts
      const last = (await db.memories.get(id))?.ai
      ai.handled = [...new Set([...ai.handled, ...(last?.handled ?? [])])]
      if (last?.linked) ai.linked = last.linked
      await db.memories.update(id, { ai, aiStatus: 'done', aiTries: 0, peopleIds: [...peopleIds], aiPeople: [...aiPeople], tags })
    })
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
