import { useEffect, useRef, type ReactNode } from 'react'
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react'

/**
 * A box that glides to its content's new height, so what's below moves along instead of jumping.
 * To swap what's inside, use <AnimatePresence mode="popLayout"> in it: the old one fades while the box already moves.
 */
export function SmoothHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null)
  const height = useMotionValue('auto')
  const still = useReducedMotion()
  useEffect(() => {
    let width = -1
    let run: { stop: () => void } | undefined
    const ro = new ResizeObserver(([e]) => {
      const box = e.contentRect
      run?.stop()
      // Just opened, or the screen changed size: no movement
      if (box.width !== width || still) height.set(`${box.height}px`)
      else run = animate(height, `${box.height}px`, { duration: 0.32, ease: [0.4, 0, 0.2, 1] })
      width = box.width
    })
    ro.observe(inner.current!)
    return () => { ro.disconnect(); run?.stop() }
  }, [height, still])
  return (
    <motion.div style={{ height }} className="w-full overflow-y-clip">
      <div ref={inner} className="relative">{children}</div>
    </motion.div>
  )
}
