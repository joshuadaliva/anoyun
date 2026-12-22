/**
 * You and the AI can change the same note at the same time. The rule: what you did always wins,
 * and the AI only adds to it.
 *   - You save while the AI is reading: aiWorker.ts checks with sameWords / sameBlobs before saving its answer.
 *   - The AI finishes while the Edit screen is open: Save uses mergeEdit, so its results aren't erased.
 */
import type { Memory } from '../types'

const said = (m: Memory) => (m.transcript ?? '').trim()

/** Is this still the note the AI read? (The date counts too: "bukas" depends on it.) */
export const sameWords = (a: Memory, b: Memory) =>
  a.text === b.text && said(a) === said(b) && (a.photoText ?? '') === (b.photoText ?? '') && a.date === b.date

/** A short code for the words the AI reads. Same code = the note didn't change. */
export function wordsKey(m: Memory) {
  const s = [m.text, said(m), m.photoText ?? '', m.date].join('\u0000')
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36) + s.length
}

/** Did the AI already read exactly these words? (Notes read before `readOf` was saved: an edit always marks them pending.) */
export const alreadyRead = (m: Memory) => !!m.ai && (m.ai.readOf ? m.ai.readOf === wordsKey(m) : m.aiStatus === 'done')

/** What you took out of a list stays out until you add it back */
export const takenOut = (was: string[] | undefined, before: string[], after: string[]) =>
  [...new Set([...(was ?? []), ...before.filter((x) => !after.includes(x))])].filter((x) => !after.includes(x))

/** Same photos / same recording? Two reads of one photo are different Blob objects, so this compares what's inside. */
export async function sameBlobs(a: Blob[], b: Blob[]) {
  if (a.length !== b.length || a.some((x, i) => x.size !== b[i].size || x.type !== b[i].type)) return false
  for (let i = 0; i < a.length; i++) {
    const [x, y] = (await Promise.all([a[i].arrayBuffer(), b[i].arrayBuffer()])).map((buf) => new Uint8Array(buf))
    if (x.some((v, k) => v !== y[k])) return false
  }
  return true
}

/** The items someone else added to a list since you opened it */
const addedSince = (before: string[], now: string[]) => now.filter((x) => !before.includes(x))

/**
 * What to save from the Edit screen.
 * original = the note when the screen opened, edited = with your changes, now = the note as it is in the database.
 */
export function mergeEdit(original: Memory, edited: Memory, now: Memory | undefined): Memory {
  if (!now) return edited
  const sameAudio = edited.audio === original.audio && said(edited) === said(original)
  const samePhotos = edited.photos.length === original.photos.length && edited.photos.every((p, i) => p === original.photos[i])
  const m: Memory = {
    ...edited,
    tags: [...new Set([...edited.tags, ...addedSince(original.tags, now.tags)])],
    peopleIds: [...new Set([...edited.peopleIds, ...addedSince(original.peopleIds, now.peopleIds)])],
  }
  // Tasks / events deleted meanwhile stay deleted
  if (now.removedPlans) m.removedPlans = now.removedPlans
  if (sameAudio) Object.assign(m, { transcript: now.transcript, transcription: now.transcription, transcriptionError: now.transcriptionError })
  if (samePhotos) Object.assign(m, { photoText: now.photoText, photoStatus: now.photoStatus })
  if (sameAudio && samePhotos && edited.text === original.text) Object.assign(m, { aiStatus: now.aiStatus, aiTries: now.aiTries })
  // The AI's part of the note (with what it already filed, so nothing is filed twice). A title you changed is yours.
  const titleChanged = edited.ai?.title !== original.ai?.title || edited.ai?.titleMine !== original.ai?.titleMine
  if (now.ai) m.ai = titleChanged ? { ...now.ai, title: edited.ai?.title, titleMine: edited.ai?.titleMine } : now.ai
  return m
}
