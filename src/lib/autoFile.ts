/**
 * Files what the AI found in a note into the matching tool, without asking:
 *   - "Nilagay ko ang remote sa drawer"  -> Where is it
 *   - "Uminom na ako ng gamot"           -> Did I do it (only the user's existing buttons)
 *   - "Nag-park ako sa B2, pillar 14"    -> Parking (only for fresh notes)
 * Debts are NOT filed automatically: they stay a suggestion the user confirms.
 * Each note is filed once (recorded in ai.auto), and every action shows a toast with Undo.
 */
import { db } from '../db'
import type { Extraction, Memory } from '../types'
import { dayKey, uid } from './format'
import { placeItem } from './places'
import { toast } from '../store'

const FRESH = 12 * 60 * 60_000 // parking from a note older than this is history, not "where my car is now"
export const isFresh = (m: Memory) => Date.now() - m.createdAt < FRESH
const SAME_CHECK_WINDOW = 30 * 60_000 // a check already logged this close in time counts as the same one

/** You tapped Save on one the AI offered (ai.offer): file just that one */
export async function fileOffer(id: string, key: 'checks' | 'parking') {
  const m = await db.memories.get(id)
  if (!m?.ai?.offer?.includes(key)) return
  const auto = await autoFile(m, { ...m.ai, placement: undefined, checks: key === 'checks' ? m.ai.checks : [], parking: key === 'parking' ? m.ai.parking : undefined })
  const now = (await db.memories.get(id))?.ai
  if (now) await db.memories.update(id, { ai: { ...now, auto, offer: now.offer?.filter((k) => k !== key) } })
}

export async function autoFile(m: Memory, ai: Extraction): Promise<Extraction['auto']> {
  const auto = { ...(ai.auto ?? {}) }
  if (auto.undone) return auto
  const done: string[] = []
  const undo: Array<() => Promise<unknown>> = []

  // Where is it
  if (ai.placement && !auto.placementId && !ai.handled.includes('placement')) {
    const r = await placeItem(ai.placement.item, ai.placement.location, undefined, m.createdAt)
    auto.placementId = r.placementId
    ai.handled = [...ai.handled, 'placement']
    done.push(`${ai.placement.item} → ${ai.placement.location}`)
    undo.push(async () => {
      await db.placements.delete(r.placementId)
      if (r.created) await db.items.delete(r.itemId)
      else if (r.previousLastPlacedAt) await db.items.update(r.itemId, { lastPlacedAt: r.previousLastPlacedAt })
    })
  }

  // Did I do it
  if (ai.checks?.length && !auto.checkLogIds) {
    const ids: string[] = []
    for (const typeId of ai.checks) {
      const type = await db.checkTypes.get(typeId)
      if (!type) continue
      const near = await db.checkLogs.where('typeId').equals(typeId).filter((l) => Math.abs(l.at - m.createdAt) < SAME_CHECK_WINDOW).count()
      if (near) continue // already tapped by hand around that time
      const id = uid()
      await db.checkLogs.add({ id, typeId, at: m.createdAt, date: dayKey(m.createdAt) })
      ids.push(id)
      done.push(`${type.label} ✓`)
    }
    auto.checkLogIds = ids
    if (ids.length) undo.push(() => db.checkLogs.bulkDelete(ids))
  }

  // Parking
  if (ai.parking && !auto.parkingId && isFresh(m)) {
    const id = uid()
    const spot = ai.parking.spot
    // One car, one spot: the newest parking is where it is now
    const before = await db.transaction('rw', db.parking, async () => {
      const newer = await db.parking.where('createdAt').above(m.createdAt).count()
      const parked = newer ? [] : await db.parking.filter((p) => p.active).toArray()
      await db.parking.bulkUpdate(parked.map((p) => ({ key: p.id, changes: { active: false } })))
      await db.parking.add({ id, createdAt: m.createdAt, note: spot, active: !newer })
      return parked.map((p) => p.id)
    })
    auto.parkingId = id
    done.push(`Parked: ${spot}`)
    undo.push(async () => {
      await db.parking.delete(id)
      await db.parking.bulkUpdate(before.map((key) => ({ key, changes: { active: true } })))
    })
  }

  if (done.length) {
    toast(`Saved: ${done.join(' · ')}`, { label: 'Undo', run: () => undoAll(m.id, undo) }, 8000)
  }
  return auto
}

async function undoAll(memoryId: string, undo: Array<() => Promise<unknown>>) {
  for (const u of undo) await u()
  // Keep the record so it isn't filed again on the next analysis; the note page shows it as undone
  const m = await db.memories.get(memoryId)
  if (m?.ai) await db.memories.update(memoryId, { ai: { ...m.ai, auto: { ...m.ai.auto, undone: true } } })
}

/**
 * Notes saved before notes remembered what their Save button created: find the debt / placement
 * each one made (same person and amount, or same item and place, saved soon after the note) and link it.
 * Runs once per app start; cheap, and only touches notes that need it.
 */
export async function linkOldSaves() {
  const mems = await db.memories.filter((m) => !!m.ai && (
    (!!m.ai.debt && m.ai.handled.includes('debt') && !m.ai.linked?.debtId) ||
    (!!m.ai.placement && m.ai.handled.includes('placement') && !m.ai.auto?.placementId && !m.ai.linked?.placementId))).toArray()
  if (!mems.length) return
  const DAY = 24 * 3600_000
  const taken = new Set((await db.memories.filter((m) => !!m.ai?.linked).toArray()).flatMap((m) => [m.ai!.linked!.debtId, m.ai!.linked!.placementId]).filter(Boolean))
  for (const m of mems) {
    const ai = m.ai!
    const linked = { ...ai.linked }
    if (ai.debt && ai.handled.includes('debt') && !linked.debtId) {
      const d = ai.debt
      const hit = (await db.debts.filter((x) => !taken.has(x.id) && x.personName.toLowerCase() === d.person.toLowerCase() && x.direction === d.direction
        && (d.amount ? x.amount === d.amount : (x.itemName ?? '').toLowerCase() === (d.item ?? '').toLowerCase())
        && x.createdAt >= m.createdAt - 60_000 && x.createdAt - m.createdAt < 7 * DAY).toArray()).sort((a, b) => a.createdAt - b.createdAt)[0]
      if (hit) { linked.debtId = hit.id; taken.add(hit.id) }
    }
    if (ai.placement && ai.handled.includes('placement') && !ai.auto?.placementId && !linked.placementId) {
      const p = ai.placement
      const item = await db.items.filter((i) => i.name.toLowerCase() === p.item.trim().toLowerCase()).first()
      const hit = item && (await db.placements.where('itemId').equals(item.id).filter((x) => !taken.has(x.id) && x.location.toLowerCase() === p.location.trim().toLowerCase()
        && x.createdAt >= m.createdAt - 60_000 && x.createdAt - m.createdAt < 7 * DAY).toArray()).sort((a, b) => a.createdAt - b.createdAt)[0]
      if (hit) { linked.placementId = hit.id; taken.add(hit.id) }
    }
    if (linked.debtId !== ai.linked?.debtId || linked.placementId !== ai.linked?.placementId) {
      await db.memories.update(m.id, { ai: { ...ai, linked } })
    }
  }
}

/**
 * Ids of the tool entries (placements, check logs, parking) that were filed from these notes.
 * The Timeline and week strip show those once, as the note, so they skip these ids.
 */
export function filedIds(memories: Memory[]) {
  const ids = new Set<string>()
  for (const m of memories) {
    // Saved by the user from the note's suggestions
    if (m.ai?.linked?.placementId) ids.add(m.ai.linked.placementId)
    if (m.ai?.linked?.debtId) ids.add(m.ai.linked.debtId)
    // Filed by the AI on its own
    const a = m.ai?.auto
    if (!a || a.undone) continue
    if (a.placementId) ids.add(a.placementId)
    if (a.parkingId) ids.add(a.parkingId)
    a.checkLogIds?.forEach((id) => ids.add(id))
  }
  return ids
}
