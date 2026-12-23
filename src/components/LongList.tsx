import { useContext, useRef, type ReactNode } from 'react'
import { PresenceContext } from 'motion/react'
import { UNSAFE_LocationContext as LocationContext } from 'react-router'

/**
 * Put a long list of cards in this. Every link and every fading card redraws when the address changes, so leaving a
 * page with 100+ cards froze for a moment right at the tap. In here they keep the address of their own page and aren't
 * told that it's leaving: the page fades out as a whole anyway. Cards off the screen are skipped by the browser
 * meanwhile (`.leaving` in index.css).
 */
export function LongList({ children }: { children: ReactNode }) {
  const now = useContext(LocationContext)
  const own = useRef(now)
  const leaving = now.location.pathname !== own.current.location.pathname
  if (!leaving) own.current = now
  return (
    <LocationContext.Provider value={own.current}>
      <PresenceContext.Provider value={null}>
        <div className={leaving ? 'leaving' : undefined}>{children}</div>
      </PresenceContext.Provider>
    </LocationContext.Provider>
  )
}

/** Marks the parts on the screen or within half a screen of it */
const near = new IntersectionObserver((seen) => {
  for (const e of seen) e.target.toggleAttribute('data-near', e.isIntersecting)
}, { rootMargin: '50% 0px' })
const watch = (el: HTMLDivElement) => { near.observe(el); return () => near.unobserve(el) }

/** One part of a long list: drawn, or a blank space as tall as it was (see useGradual) */
export function Slot({ id, show, className, children }: { id: string; show: true | number | null; className?: string; children: ReactNode }) {
  if (show === null) return null
  return <div ref={watch} data-slot={id} className={className} style={show === true ? undefined : { height: show }}>{show === true && children}</div>
}
