import { db } from '../db'
import type { Memory, Task } from '../types'
import { cleanDate, dayKey } from './format'

/** A task with the note it came from */
export interface Todo { t: Task; m: Memory }

/** Every task, sorted into groups. */
export async function allTodos() {
  const tasks = await db.tasks.toArray()
  const notes = await db.memories.bulkGet([...new Set(tasks.map((t) => t.memoryId))])
  const byId = new Map(notes.filter((m): m is Memory => !!m).map((m) => [m.id, m]))
  const list: Todo[] = tasks.flatMap((t) => { const m = byId.get(t.memoryId); return m ? [{ t: { ...t, due: cleanDate(t.due) }, m }] : [] })
  const today = dayKey()
  const day = (t: Task) => t.due?.slice(0, 10)
  const byDue = (a: Todo, b: Todo) => (a.t.due ?? '').localeCompare(b.t.due ?? '') || a.t.createdAt - b.t.createdAt
  const open = list.filter((x) => !x.t.done)
  return {
    overdue: open.filter((x) => day(x.t) && day(x.t)! < today).sort(byDue),
    today: open.filter((x) => day(x.t) === today).sort(byDue),
    upcoming: open.filter((x) => day(x.t) && day(x.t)! > today).sort(byDue),
    someday: open.filter((x) => !x.t.due).sort((a, b) => b.m.createdAt - a.m.createdAt || a.t.createdAt - b.t.createdAt),
    done: list.filter((x) => x.t.done).sort((a, b) => b.t.done! - a.t.done!),
  }
}
