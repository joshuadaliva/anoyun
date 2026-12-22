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
