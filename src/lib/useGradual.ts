import { startTransition, useEffect, useMemo, useState } from 'react'
import { openingPlace } from './scroll'

/** About two screens of cards: what you can see while the page fades in */
const FIRST = 10
const STEP = 8
/** Until the page and its first cards have finished fading in */
const SETTLE = 400

/**
 * Long lists: draw only the cards you can see while the page fades in, then the rest in small groups. Drawing 100+
 * cards at once made the fade stutter.
 * - Opened normally, that's the first cards. After going back, it's the ones around the spot you left; the others are
 *   blank spaces of the exact height they had, so that spot is right from the start.
 * - `parts` are the pieces of the list (`size` = how many cards are in it). Draw each in a `Slot` with what `slot`
 *   returns: true = draw it, a number = leave that much space, null = not yet.
 */
export function useGradual(parts: Array<{ id: string; size: number }>) {
  const [place] = useState(openingPlace)
  const [n, setN] = useState(0)
  const { starts, total, from, to } = useMemo(() => {
    const starts: number[] = []
    let total = 0
    for (const p of parts) { starts.push(total); total += p.size }
    if (!place) return { starts, total, from: 0, to: FIRST }
    const near = parts.flatMap((p, i) => (place.near.has(p.id) ? [i] : []))
    // Nothing from that spot is left (deleted since): draw everything
    if (!near.length) return { starts, total, from: 0, to: total }
    const last = near[near.length - 1]
    return { starts, total, from: starts[near[0]], to: starts[last] + parts[last].size }
  }, [parts, place])

  const more = from - n > 0 || to + n < total
  useEffect(() => {
    if (!more) return
    // After going back it grows both up and down, so half as much each way
    const t = setTimeout(() => startTransition(() => setN((c) => c + (place ? STEP / 2 : STEP))), n ? 30 : SETTLE)
    return () => clearTimeout(t)
  }, [n, more, place])

  const slot = (i: number): true | number | null => {
    const start = starts[i]
    if (start < to + n && start + parts[i].size > from - n) return true
    return place?.heights.get(parts[i].id) ?? (start < from ? true : null)
  }
  return { slot, drawAll: () => setN(Infinity) }
}
