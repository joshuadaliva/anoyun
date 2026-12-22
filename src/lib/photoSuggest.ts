/**
 * Task / event suggestions (ai.photoTasks / ai.photoDates): found ONLY in a note's photos, or new when a note
 * that didn't change was read again (planStore.ts saveFound decides which).
 * They stay out of Tasks, Events and the check-in until the user taps Add, which saves them as rows.
 * A dismiss (×) is remembered in ai.handled, so Re-analyze doesn't suggest it again.
 */
import { db } from '../db'
import type { Extraction } from '../types'
import { dismissKey } from './planKeys'
import { addEvent, addTask } from './planStore'

/** How many task / event suggestions a note is waiting on */
export const photoSuggestionCount = (ai?: Extraction) => (ai?.photoTasks?.length ?? 0) + (ai?.photoDates?.length ?? 0)

/** Add (yes = true) or dismiss a photo suggestion */
export async function answerPhotoSuggestion(memoryId: string, kind: 'task' | 'event', i: number, yes: boolean) {
  await db.transaction('rw', db.memories, db.tasks, db.events, async () => {
    const ai = (await db.memories.get(memoryId))?.ai
    if (!ai) return
    if (kind === 'task') {
      const t = ai.photoTasks?.[i]
      if (!t) return
      if (yes) await addTask(memoryId, t)
      await db.memories.update(memoryId, { ai: {
        ...ai, photoTasks: ai.photoTasks!.filter((_, k) => k !== i), handled: yes ? ai.handled : [...ai.handled, dismissKey('task', t.text)],
      } })
    } else {
      const d = ai.photoDates?.[i]
      if (!d) return
      if (yes) await addEvent(memoryId, d)
      await db.memories.update(memoryId, { ai: {
        ...ai, photoDates: ai.photoDates!.filter((_, k) => k !== i), handled: yes ? ai.handled : [...ai.handled, dismissKey('event', d.what)],
      } })
    }
  })
}
