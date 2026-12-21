/**
 * "Related entries" for one note: other notes about the same thing.
 * Runs on the phone with no AI call: it compares the note's stored search vector (made by syncIndex)
 * with the other notes' vectors, and gives a boost for shared tags and people.
 *
 * Raw similarity can't be used as-is: every stored note starts with the same "Memory (date · tags…)"
 * header, so even unrelated notes score ~0.75–0.8. What works is how far a match stands out from this
 * note's AVERAGE similarity to everything else (measured on real data: true matches +0.07, noise ≤ +0.045).
 * Shows nothing rather than weak matches: unrelated "related" notes make people stop trusting it.
 */
import { db } from '../db'
import type { Memory } from '../types'
import { cosine } from './ai'

const MAX = 3
/** Stand-out above the average needed on meaning alone */
const ALONE = 0.06
/** Smaller stand-out is enough when the notes also share a tag or a person */
const WITH_LINK = 0.025
/** Below this many other indexed notes the average means little, so only tags/people count */
const MIN_FOR_AVERAGE = 4

export interface Related { m: Memory; score: number }

export async function relatedMemories(m: Memory): Promise<Related[]> {
  const [others, rows] = await Promise.all([
    db.memories.filter((o) => o.id !== m.id).toArray(),
    db.embeddings.where('id').startsWith('m:').toArray(),
  ])
  const mine = rows.find((r) => r.id === `m:${m.id}`)
  const sims = new Map<string, number>()
  if (mine) for (const r of rows) if (r !== mine && r.model === mine.model) sims.set(r.id.slice(2), cosine(mine.vector, r.vector))
  const useMeaning = sims.size >= MIN_FOR_AVERAGE
  const mean = useMeaning ? [...sims.values()].reduce((a, b) => a + b, 0) / sims.size : 0

  const tags = new Set(m.tags.map((t) => t.toLowerCase()))
  const people = new Set(m.peopleIds)
  const out: Related[] = []
  for (const o of others) {
    const links = Math.min(o.tags.filter((t) => tags.has(t.toLowerCase())).length, 3) + Math.min(o.peopleIds.filter((p) => people.has(p)).length, 2)
    const sim = sims.get(o.id)
    const lift = useMeaning && sim !== undefined ? sim - mean : null

    const ok = lift !== null
      ? lift >= ALONE || (links > 0 && lift >= WITH_LINK)
      : links >= 2 // not indexed yet: need two shared tags/people to be sure
    if (ok) out.push({ m: o, score: (lift ?? 0) + 0.03 * links })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, MAX)
}
