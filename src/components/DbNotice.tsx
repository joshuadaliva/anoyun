/** Full screen, instead of a blank page, when the database can't be opened. Never touches the notes. */
import { useEffect, useState } from 'react'
import { DatabaseZap, RotateCw } from 'lucide-react'
import { db } from '../db'

export function DbNotice() {
  const [problem, setProblem] = useState('')
  useEffect(() => { db.ready().catch((e: unknown) => setProblem(e instanceof Error ? e.message : String(e))) }, [])
  if (!problem) return null
  return (
    <div role="alertdialog" aria-label="AnoYun can't open your notes" className="fixed inset-0 z-[70] flex items-center justify-center bg-paper p-6 dark:bg-[#12100e]">
      <div className="w-full max-w-sm text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-500 text-white"><DatabaseZap className="h-7 w-7" /></span>
        <h2 className="font-display mt-4 text-2xl font-bold">AnoYun can’t open your notes</h2>
        <p className="mt-2 text-[15px] text-stone-500 dark:text-stone-400">
          They were not deleted. Try again, or restart your phone. Don’t uninstall the app: that would delete them.
        </p>
        <p className="mt-4 break-words rounded-2xl bg-stone-100 p-3 text-left text-xs text-stone-600 dark:bg-stone-900 dark:text-stone-400">{problem}</p>
        <button onClick={() => location.reload()} className="btn-primary mt-6 w-full justify-center"><RotateCw className="h-4 w-4" /> Try again</button>
      </div>
    </div>
  )
}
