import { Trash2 } from 'lucide-react'
import { db } from '../db'
import { deleteMemory, deletePlan } from '../lib/planStore'
import { confirmDelete, toast } from '../store'

/**
 * Delete one task / event, with Undo. One the AI found leaves its note alone.
 * One made by hand IS its note, so the note goes with it: asks first. Resolves true when deleted.
 */
export async function removePlan(kind: 'task' | 'event', id: string) {
  const row = kind === 'task' ? await db.tasks.get(id) : await db.events.get(id)
  if (!row) return false
  const note = await db.memories.get(row.memoryId)
  const byHand = note?.kind === kind
  if (byHand && !await confirmDelete({ title: `Delete this ${kind}?`, body: `You made this ${kind} yourself, so its note is deleted too.` })) return false
  const undo = byHand ? await deleteMemory(note.id) : await deletePlan(kind, id)
  toast(kind === 'task' ? 'Task deleted.' : 'Event deleted.', { label: 'Undo', run: undo }, 6000)
  return true
}

/** The quiet trash button on a task / event card */
export function DeletePlanButton({ kind, id, what }: { kind: 'task' | 'event'; id: string; what: string }) {
  return (
    <button onClick={() => removePlan(kind, id)} aria-label={`Delete ${what}`} title={`Delete ${kind}`}
      className="tap-area -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-red-600 active:scale-90 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-red-400">
      <Trash2 className="h-4 w-4" />
    </button>
  )
}
