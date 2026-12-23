/** What the phone's Back button does: close what's open on top, then the page before. On a main page, twice leaves the app. */
import { useEffect, useRef } from 'react'

/** Open panels, photos, menus and questions. The last one opened is on top. */
const open: Array<() => void> = []

/** Until the returned function is called, Back calls `close` instead of leaving the page */
export function onBack(close: () => void): () => void {
  const mine = () => close()
  open.push(mine)
  return () => {
    const i = open.indexOf(mine)
    if (i >= 0) open.splice(i, 1)
  }
}

/** Closes only what's on top. False when nothing is open. */
export function closeTop(): boolean {
  const top = open.at(-1)
  top?.()
  return !!top
}

/** The pages in the bottom bar */
const MAIN = ['/', '/timeline', '/people']

/** Where Back goes when nothing is open. `steps` = pages opened before this one. */
export function backTo(path: string, steps: number): 'leave' | 'back' | 'home' {
  if (MAIN.includes(path.replace(/(.)\/+$/, '$1'))) return 'leave'
  // Opened straight on this page: there's nothing before it
  return steps > 0 ? 'back' : 'home'
}

/** How long "Press Back again" counts (ms) */
export const AGAIN = 2000
let asked = -Infinity

/** The phone's Back button was pressed. `ask` says to press it again, so one press by accident doesn't close the app. */
export function pressBack(path: string, steps: number, then: { back(): void; home(): void; ask(): void; leave(): void }, now = performance.now()) {
  const again = now - asked < AGAIN
  asked = -Infinity // anything else in between: ask again
  if (closeTop()) return
  const to = backTo(path, steps)
  if (to !== 'leave') return then[to]()
  if (again) return then.leave()
  asked = now
  then.ask()
}

/** While `active`, Back and Escape call `close` */
export function useBack(active: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => { latest.current = close })
  useEffect(() => (active ? onBack(() => latest.current()) : undefined), [active])
}

if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
  // Not while a word is still being typed with a keyboard that suggests words
  if (e.key === 'Escape' && !e.isComposing && closeTop()) e.preventDefault()
})
