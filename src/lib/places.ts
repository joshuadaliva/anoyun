import { db } from '../db'
import { uid } from './format'
import type { Media } from './media'

/** Record where an item was put. Creates the item the first time. `at` lets notes keep their own time. */
export async function placeItem(name: string, location: string, photo?: Media, at = Date.now()) {
  const existing = await db.items.filter((i) => i.name.toLowerCase() === name.trim().toLowerCase()).first()
  const itemId = existing?.id ?? uid()
  const placementId = uid()
  await db.transaction('rw', db.items, db.placements, async () => {
    if (existing) await db.items.update(itemId, { lastPlacedAt: Math.max(existing.lastPlacedAt, at) })
    else await db.items.add({ id: itemId, name: name.trim(), createdAt: at, lastPlacedAt: at })
    await db.placements.add({ id: placementId, itemId, location: location.trim(), photo, createdAt: at })
  })
  return { itemId, placementId, created: !existing, previousLastPlacedAt: existing?.lastPlacedAt }
}
