import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { AnimatePresence, motion, useDragControls } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { Icon } from './Icon'
import { useBlobUrl } from '../lib/useBlobUrl'
import { RingsEmpty } from './Rings'
import type { Media } from '../lib/media'

export const spring = { type: 'spring', stiffness: 420, damping: 34 } as const

/** Bottom sheets: no bounce, or the sheet rises past its place and shows a gap under it */
const sheetSpring = { type: 'spring', stiffness: 500, damping: 46 } as const

/** Bars fixed to the bottom of a page (Save, the Ask box). They are drawn outside the page, so they fade along with it by themselves. */
export const barFade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } } as const

/** Page title like the design: room above, back arrow, big title + one quiet line. No icon tile. */
export function PageHeader({ title, subtitle, back = true, right }: {
  title: string; subtitle?: ReactNode; back?: boolean; right?: ReactNode
}) {
  const nav = useNavigate()
  return (
    <div className="mb-6 flex items-start gap-3 pt-4">
      {back && (
        <button onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} className="head-btn mt-0.5 shrink-0" aria-label="Back">
          <Icon name="back" className="h-[18px] w-[18px]" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="line-clamp-2 text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="text-[15px] text-stone-500 dark:text-stone-400">{subtitle}</p>}
      </div>
      {right && <div className="mt-0.5 shrink-0">{right}</div>}
    </div>
  )
}

/** Bottom sheet: slides up, drag the handle (or swipe down) to close */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const drag = useDragControls()
  const panel = useRef<HTMLDivElement>(null)
  // What was focused before the sheet opened. Read while rendering: an autoFocus field inside takes focus before effects run
  const opener = useRef<Element | null>(null)
  const wasOpen = useRef(false)
  if (open !== wasOpen.current) {
    wasOpen.current = open
    if (open) opener.current = document.activeElement
  }
  // Keyboard and screen readers: move into the sheet when it opens, back to the button when it closes
  useEffect(() => {
    if (!open) return
    const el = panel.current
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      const back = opener.current
      // Not when something else already took focus, and never into a text box (it would pop up the phone keyboard)
      if (now && now !== document.body && !el?.contains(now)) return
      if (back instanceof HTMLElement && !back.matches('input,textarea,select')) back.focus({ preventScroll: true })
    }
  }, [open])
  /** Tab goes around inside the sheet instead of into the page behind it */
  function keepTabInside(e: KeyboardEvent<HTMLDivElement>) {
    const el = panel.current
    if (e.key !== 'Tab' || !el?.contains(e.target as Node)) return
    const all = [...el.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')]
      .filter((x) => x.getClientRects().length > 0)
    const first = all[0]
    const last = all[all.length - 1]
    if (!first) return e.preventDefault()
    if (e.shiftKey ? e.target === first || e.target === el : e.target === last) {
      e.preventDefault()
      ;(e.shiftKey ? last : first).focus()
    }
  }
  useEffect(() => {
    if (!open) return
    // Escape in a full-screen photo opened from the sheet closes only the photo
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[role=dialog][aria-label=Photo]') && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  // Portaled to <body>: page transitions use transforms, which would trap position:fixed
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal aria-label={title}>
          <motion.div className="absolute inset-0 bg-stone-950/40" onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
          <motion.div ref={panel} tabIndex={-1} onKeyDown={keepTabInside}
            // Bottom padding = normal padding + the phone's gesture/nav bar (pb-safe alone dropped it to 0 in a browser tab)
            style={{ paddingBottom: 'calc(1.75rem + env(safe-area-inset-bottom))' }}
            className="relative max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white outline-none p-5 pt-2 sm:rounded-3xl dark:bg-stone-900"
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={sheetSpring}
            drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose() }}>
            <div className="flex cursor-grab touch-none justify-center pb-2 pt-1 active:cursor-grabbing" onPointerDown={(e) => drag.start(e)}>
              <span className="h-1.5 w-10 rounded-full bg-stone-300 dark:bg-stone-600" />
            </div>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">{title}</h2>
              <button onClick={onClose} className="icon-btn h-9 w-9" aria-label="Close"><Icon name="x" className="h-[18px] w-[18px]" /></button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Empty state for any list: the "rings" design (components/Rings.tsx). `children` = the action under it. */
export function Empty({ icon, orbit, title, hint, children }: { icon: LucideIcon; orbit?: LucideIcon[]; title: string; hint?: ReactNode; children?: ReactNode }) {
  return <RingsEmpty icon={icon} orbit={orbit} title={title} hint={hint} action={children} />
}

export function Photo({ blob, className = '', onClick }: { blob: Media; className?: string; onClick?: () => void }) {
  const url = useBlobUrl(blob)
  if (!url) return null
  return <img src={url} alt="" onClick={onClick} className={`object-cover ${className}`} />
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

export function Fab({ onClick, label, icon = 'plus' }: { onClick: () => void; label: string; icon?: string }) {
  return createPortal(
    <motion.button onClick={onClick} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring, delay: 0.15 }} whileTap={{ scale: 0.92 }}
      exit={{ scale: 0.9, opacity: 0, transition: { duration: 0.15 } }} // leaves together with its page
      // Sits just above the nav bar (4rem tall + the phone's safe area), not floating mid-screen
      style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
      className="btn-primary fixed right-5 z-[45] rounded-full px-5 py-3.5 shadow-lg shadow-stone-900/10 sm:right-[calc(50%-15rem)]">
      <Icon name={icon} /> {label}
    </motion.button>,
    document.body,
  )
}


/**
 * Long lists (Timeline, Notes, Starred): each card fades and rises a little the first time it scrolls into view.
 * - Starts 120px BEFORE the card reaches the screen and lasts 0.25s, so fast scrolling never shows blank space
 * - Plays once per card (scrolling back up doesn't replay it)
 * - The first screenful keeps a small stagger, like before; cards further down don't wait
 * - "Reduce motion" on the phone turns the movement off (MotionConfig reducedMotion="user")
 */
export function ScrollReveal({ i = 0, children, className, as = 'div' }: { i?: number; children: ReactNode; className?: string; as?: 'div' | 'li' }) {
  const M = as === 'li' ? motion.li : motion.div
  return (
    <M className={className} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px 120px 0px' }}
      transition={{ duration: 0.25, delay: i < 8 ? i * 0.03 : 0, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </M>
  )
}

/** Fade-and-rise entrance for list items, staggered by index */
export function Reveal({ i = 0, children, className }: { i?: number; children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, delay: Math.min(i, 10) * 0.04, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}
