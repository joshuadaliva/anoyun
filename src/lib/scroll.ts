let forget: (() => void) | null = null

/**
 * A smooth scroll the app starts by itself, that stops when you touch the screen (or press and hold), like a page
 * you flicked with your finger. The touch that stops it does nothing else: it never opens the note under it.
 */
export function smoothScroll(start: () => void) {
  forget?.()
  let moved = performance.now()
  const onScroll = () => { moved = performance.now() }
  const stop = () => {
    end()
    if (performance.now() - moved > 150) return // already there: a normal tap
    window.scrollTo({ top: window.scrollY, behavior: 'instant' })
    const eat = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation() }
    const done = () => {
      window.removeEventListener('click', eat, true)
      window.removeEventListener('contextmenu', eat, true)
      window.removeEventListener('pointerup', lifted, true)
      window.removeEventListener('pointercancel', done, true)
    }
    const lifted = () => setTimeout(done, 50) // the click comes right after the finger lifts
    window.addEventListener('click', eat, true)
    window.addEventListener('contextmenu', eat, true)
    window.addEventListener('pointerup', lifted, true)
    window.addEventListener('pointercancel', done, true) // it turned into a normal scroll
  }
  const end = () => {
    clearTimeout(timer)
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('pointerdown', stop, true)
    window.removeEventListener('wheel', end)
    forget = null
  }
  const timer = setTimeout(end, 5000)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('pointerdown', stop, true)
  window.addEventListener('wheel', end, { passive: true })
  forget = end
  start()
}

/* ---------- Going back returns to where you were on that page ---------- */

// The app does it itself: the browser would move the OLD page while it is still fading out.
// Only a reload is left to the browser.
history.scrollRestoration = 'manual'
window.addEventListener('pagehide', () => { history.scrollRestoration = 'auto' })
window.addEventListener('pageshow', () => { history.scrollRestoration = 'manual' })

/** Where you were on a page: how far down, and for long lists (`Slot`s) how tall each part was and which were near the screen */
type Place = { y: number; heights: Map<string, number>; near: Set<string> }
/** One for each page in the history, by its history key. Forgotten when the app closes. */
const places = new Map<string, Place>()
export function savePlace(key: string) {
  const place: Place = { y: window.scrollY, heights: new Map(), near: new Set() }
  const around = window.innerHeight / 2
  for (const el of document.querySelectorAll<HTMLElement>('main [data-slot]')) {
    const r = el.getBoundingClientRect()
    place.heights.set(el.dataset.slot!, r.height)
    if (r.bottom > -around && r.top < window.innerHeight + around) place.near.add(el.dataset.slot!)
  }
  places.set(key, place)
}
export const placeOf = (key: string) => places.get(key)

let stopOpening: (() => void) | null = null
let opening: Place | undefined
/** The place the next page will open at. Told as soon as the address changes: the page draws before `openAt` runs. */
export const willOpenAt = (place?: Place) => { opening = place }
/** For the page now being drawn: the place you came back to, if it was scrolled down */
export const openingPlace = () => (opening?.y ? opening : undefined)

/**
 * Put the page that is about to show at `y`. Its list comes from the database a moment later, so until then the page
 * is held tall enough: the content appears in place, instead of showing the top first and jumping down.
 */
export function openAt(y: number) {
  stopOpening?.()
  const main = document.querySelector('main')
  if (!y || !main) return window.scrollTo(0, 0)
  const need = y + window.innerHeight - main.offsetTop
  main.style.minHeight = `${need}px`
  window.scrollTo(0, y)

  let touched = false // you started scrolling: don't pull you back
  let raf = 0
  let height = -1
  let changed = performance.now()
  const touch = () => { touched = true }
  const events = ['pointerdown', 'wheel', 'keydown'] as const
  const stop = () => {
    cancelAnimationFrame(raf)
    main.style.minHeight = ''
    events.forEach((e) => window.removeEventListener(e, touch, true))
    stopOpening = null
  }
  const check = () => {
    const now = (main.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0
    if (now !== height) { height = now; changed = performance.now() }
    // Tall enough, or it stopped growing (the list got shorter since): then as far down as it goes
    if (height + 1 >= need || performance.now() - changed > 700) {
      stop()
      if (!touched) window.scrollTo(0, y)
    } else raf = requestAnimationFrame(check)
  }
  events.forEach((e) => window.addEventListener(e, touch, { capture: true, passive: true }))
  stopOpening = stop
  raf = requestAnimationFrame(check)
}
