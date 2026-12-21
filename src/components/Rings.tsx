import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { AudioLines, CalendarDays, FileText, Image as ImageIcon, MapPin, SquareCheck } from 'lucide-react'

/**
 * Empty state, "rings" design: a big orange tile in the middle of soft circles, six small
 * white tiles orbiting it, then a bold title, one line of help, and one solid orange button.
 * Positions are measured from the design and kept as % so it scales on small phones.
 */

// The drawing is a SQUARE with the middle tile at its exact center, so every ring is a whole circle
// (nothing cut off at the top) and the drawing sits evenly above the title.
// [left %, top %, size px] for the six orbit tiles, same spots as the design, measured from the center.
const SPOTS: Array<[number, number, number]> = [
  [17.2, 34.4, 40], // top-left
  [34.1, 25.6, 36], // top
  [70, 31.3, 40], // top-right
  [85.4, 47.4, 34], // right
  [79.7, 62.8, 36], // bottom-right
  [12.6, 56.7, 32], // left
]
const RINGS = [27.7, 50.3, 72.8, 95.4] // diameters, % of the square
const CENTER_TOP = 50
const INSETS = 'env(safe-area-inset-top) - env(safe-area-inset-bottom)'

/** A zero-size point at (left, top); whatever is inside is centered on that point. Uses flexbox, not CSS
 *  translate, so it lines up on every phone browser. */
function At({ left, top, children }: { left: string; top: string; children: ReactNode }) {
  return <span className="absolute flex h-0 w-0 items-center justify-center" style={{ left, top }}>{children}</span>
}

export const DEFAULT_ORBIT: LucideIcon[] = [FileText, CalendarDays, SquareCheck, AudioLines, ImageIcon, MapPin]

export function RingsEmpty({ icon: Center, orbit = DEFAULT_ORBIT, title, hint, action, fit }: {
  icon: LucideIcon; orbit?: LucideIcon[]; title: string; hint?: ReactNode; action?: ReactNode
  /** Timeline: shrink the drawing on shorter screens so the button stays above the bottom bar */
  fit?: boolean
}) {
  return (
    // Compact: a modest drawing, then the text right under it (user found the full-height version too tall)
    <div className="relative -mx-4 flex flex-col justify-center overflow-hidden px-4 pb-6 pt-14 text-center"
      style={fit ? { paddingTop: `clamp(0.5rem, calc(100dvh - 850px - ${INSETS}), 3.5rem)` } : undefined}>
      <div aria-hidden className={`relative mx-auto aspect-square w-full max-w-[230px] ${fit ? '@container [@media(max-height:689px)]:hidden' : ''}`}
        style={fit ? { width: `clamp(4rem, calc(100dvh - 620px - ${INSETS}), 230px)` } : undefined}>
        {RINGS.map((d, i) => (
          // Rings: sized by width; centered on the middle point with negative margins (no translate)
          <motion.span key={d} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: i * 0.06 }}
            className={`absolute aspect-square rounded-full border ${i < 2 ? 'border-stone-300/70 dark:border-stone-700' : 'border-stone-200/70 dark:border-stone-800'}`}
            style={{ width: `${d}%`, left: `${50 - d / 2}%`, top: `${CENTER_TOP}%`, marginTop: `-${d / 2}%` /* % margins are of the width, like the size */ }} />
        ))}
        {orbit.slice(0, 6).map((I, i) => {
          const [x, y, s] = SPOTS[i]
          return (
            <At key={i} left={`${x}%`} top={`${y}%`}>
              <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1, y: [0, -4, 0] }}
                transition={{ opacity: { delay: 0.15 + i * 0.05 }, scale: { delay: 0.15 + i * 0.05 }, y: { duration: 3.4 + i * 0.3, repeat: Infinity, ease: 'easeInOut', delay: i * 0.2 } }}
                className="flex shrink-0 items-center justify-center rounded-xl border @max-[170px]:hidden border-stone-200/80 bg-white text-stone-500 shadow-[0_2px_8px_-2px_rgb(28_25_23/0.12)] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400"
                style={{ width: s, height: s }}>
                <I style={{ width: s * 0.48, height: s * 0.48 }} strokeWidth={1.75} />
              </motion.span>
            </At>
          )
        })}
        <At left="50%" top={`${CENTER_TOP}%`}>
          <motion.span initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-orange-600 text-white shadow-[0_10px_24px_-6px_rgb(234_88_12/0.45)]">
            <Center className="h-8 w-8" strokeWidth={2} />
          </motion.span>
        </At>
      </div>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="relative mx-auto mt-6 max-w-sm">
        <h3 className="text-xl font-bold tracking-tight">{title}</h3>
        {hint && <p className="mt-1 text-[14px] leading-relaxed text-stone-500 dark:text-stone-400">{hint}</p>}
        {action && <div className="mt-4">{action}</div>}
      </motion.div>
    </div>
  )
}

/** The one solid orange button under an empty state */
export function RingsAction({ to, onClick, icon: I, children }: { to?: string; onClick?: () => void; icon?: LucideIcon; children: ReactNode }) {
  const cls = 'inline-flex items-center gap-2.5 rounded-2xl bg-orange-600 px-6 py-3.5 text-[16px] font-bold text-white shadow-[0_10px_24px_-8px_rgb(234_88_12/0.5)] transition hover:bg-orange-700 active:scale-[.97]'
  const body = <>{I && <I className="h-5 w-5" />} {children}</>
  return to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>
}
