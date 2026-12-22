import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Trash2 } from 'lucide-react'
import { useApp } from '../store'

/** "Are you sure?" box for deletes. Opened with confirmDelete() from the store. */
export function ConfirmDialog() {
  const ask = useApp((s) => s.confirm)
  const close = useApp((s) => s.closeConfirm)
  useEffect(() => {
    if (!ask) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ask, close])

  return createPortal(
    <AnimatePresence>
      {ask && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-6" role="alertdialog" aria-modal aria-labelledby="confirm-title">
          <motion.div className="absolute inset-0 bg-stone-950/50" onClick={() => close(false)}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
          <motion.div initial={{ opacity: 0, scale: 0.92, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 500, damping: 32 }}
            className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl dark:bg-stone-900">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400">
              <Trash2 className="h-6 w-6" />
            </span>
            <h2 id="confirm-title" className="mt-3 text-lg font-bold tracking-tight">{ask.title}</h2>
            {ask.body && <p className="mt-1.5 text-[14px] leading-relaxed text-stone-500 dark:text-stone-400">{ask.body}</p>}
            <div className="mt-5 flex gap-2.5">
              <button autoFocus onClick={() => close(false)}
                className="flex-1 rounded-2xl bg-stone-100 py-3 font-semibold text-stone-800 transition active:scale-[.97] dark:bg-stone-800 dark:text-stone-100">Cancel</button>
              <button data-sound="thud" onClick={() => close(true)}
                className="flex-1 rounded-2xl bg-red-600 py-3 font-bold text-white transition hover:bg-red-700 active:scale-[.97]">{ask.confirmLabel ?? 'Delete'}</button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
