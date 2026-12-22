import type { ReactNode } from 'react'
import { motion } from 'motion/react'

/** When a task was last checked or unchecked: the row waits a moment first, so you see the check before it leaves */
let toggledAt = 0
export const markToggled = () => { toggledAt = Date.now() }

const move = () => ({ duration: 0.32, ease: [0.4, 0, 0.2, 1] as const, delay: Date.now() - toggledAt < 700 ? 0.22 : 0 })

/**
 * Open and close by height. Everything in the task lists uses this one movement: a row closing in "Today" while the same
 * row opens in "Done today" takes the same time, so what is below stays still instead of jumping.
 */
export const collapse = {
  variants: {
    shut: () => ({ height: 0, opacity: 0, transition: move() }),
    open: () => ({ height: 'auto', opacity: 1, transition: move() }),
  },
  initial: 'shut', animate: 'open', exit: 'shut',
  style: { overflow: 'hidden' },
}

/** A section that opens and closes smoothly. Put it (with a key) inside <AnimatePresence initial={false}>. */
export const Collapse = ({ children }: { children: ReactNode }) => <motion.div {...collapse}>{children}</motion.div>
