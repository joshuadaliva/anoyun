/**
 * Tasks / events found ONLY in a note's photos are suggestions (ai.photoTasks / ai.photoDates).
 * They stay out of Tasks, Events and the check-in until the user taps Add, which saves them as rows.
 * A dismiss (×) is remembered in ai.handled, so Re-analyze doesn't suggest it again.
 */
import { db } from '../db'
import type { CalEvent, ExtractedTask, Extraction, FoundDate, Task } from '../types'
import { sameItem as same } from './plans'
import { addEvent, addTask } from './planStore'

const norm = (s: string) => s.trim().toLowerCase()
const noKey = (kind: 'task' | 'event', text: string) => `photo-:${kind}:${norm(text)}`

/** How many photo suggestions a note is waiting on */
export const photoSuggestionCount = (ai?: Extraction) => (ai?.photoTasks?.length ?? 0) + (ai?.photoDates?.length ?? 0)

/** Texts the user dismissed, for one kind */
export function dismissed(handled: string[], kind: 'task' | 'event') {
  const pre = `photo-:${kind}:`
  return handled.filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length))
}
export const isDismissed = (list: string[], text: string) => list.some((x) => same(x, text))

/** Photo suggestions left to show: not dismissed, and not already saved in this note's Tasks / Events */
export function leftToSuggest(ai: Extraction, tasks: Task[], events: CalEvent[]) {
  const tNo = dismissed(ai.handled, 'task'), eNo = dismissed(ai.handled, 'event')
  const photoTasks: ExtractedTask[] = (ai.photoTasks ?? []).filter((t) => !isDismissed(tNo, t.text) && !tasks.some((x) => same(x.text, t.text)))
  const photoDates: FoundDate[] = (ai.photoDates ?? []).filter((d) => !isDismissed(eNo, d.what)
    && !events.some((x) => same(x.what, d.what)) && !tasks.some((x) => same(x.text, d.what)))
  return { photoTasks, photoDates }
}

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
        ...ai, photoTasks: ai.photoTasks!.filter((_, k) => k !== i), handled: yes ? ai.handled : [...ai.handled, noKey('task', t.text)],
      } })
    } else {
      const d = ai.photoDates?.[i]
      if (!d) return
      if (yes) await addEvent(memoryId, d)
      await db.memories.update(memoryId, { ai: {
        ...ai, photoDates: ai.photoDates!.filter((_, k) => k !== i), handled: yes ? ai.handled : [...ai.handled, noKey('event', d.what)],
      } })
    }
  })
}
