/**
 * What lib/dbGuard.ts found, shown without touching the database (it may be the thing that's stuck):
 * - blocked: full screen "AnoYun is open somewhere else", instead of a blank page
 * - updated: a small "Reload" banner (another window updated the app while you were using this one)
 */
import { AnimatePresence, motion } from 'motion/react'
import { AppWindow, RotateCw } from 'lucide-react'
import { reloadToLatest, useDbProblem } from '../lib/dbGuard'

export function DbNotice() {
  const problem = useDbProblem()
  return (
    <AnimatePresence>
      {problem === 'blocked' && (
        <motion.div key="blocked" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="alertdialog" aria-label="AnoYun is open somewhere else"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-paper p-6 dark:bg-[#12100e]">
          <div className="w-full max-w-sm text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-500 text-white"><AppWindow className="h-7 w-7" /></span>
            <h2 className="font-display mt-4 text-2xl font-bold">AnoYun is open somewhere else</h2>
            <p className="mt-2 text-[15px] text-stone-500 dark:text-stone-400">
              Another AnoYun window is holding your notes, so this one can't open them yet. Your notes are safe.
            </p>
            <ol className="mt-5 space-y-2 text-left text-[15px]">
              <li className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-900"><b className="text-orange-500">1</b> Close AnoYun tabs in Chrome</li>
              <li className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-900"><b className="text-orange-500">2</b> Swipe AnoYun away from your recent apps</li>
              <li className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-900"><b className="text-orange-500">3</b> Come back here. It opens by itself.</li>
            </ol>
            <button onClick={() => location.reload()} className="btn-primary mt-6 w-full justify-center"><RotateCw className="h-4 w-4" /> Try again</button>
          </div>
        </motion.div>
      )}
      {problem === 'updated' && (
        <motion.div key="updated" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
          style={{ top: 'calc(4rem + env(safe-area-inset-top))' }} className="fixed inset-x-0 z-[60] flex justify-center px-4">
          <div className="flex w-full max-w-md items-center gap-3 rounded-2xl bg-stone-900 px-4 py-3 text-sm text-white dark:bg-stone-700">
            <p className="min-w-0 flex-1">AnoYun was updated in another window. Save what you're doing, then reload.</p>
            <button onClick={() => void reloadToLatest()} className="shrink-0 rounded-lg bg-orange-500 px-3 py-1.5 font-bold">Reload</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
