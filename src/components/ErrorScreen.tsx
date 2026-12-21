import { useRouteError } from 'react-router'
import { RotateCw, TriangleAlert } from 'lucide-react'

/** Shown instead of a blank or raw crash page. Your data is safe: it lives in the database, not the page. */
export function ErrorScreen() {
  const err = useRouteError() as Error | undefined
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400"><TriangleAlert className="h-7 w-7" /></span>
      <h1 className="mt-4 text-2xl font-bold">Something went wrong</h1>
      <p className="muted mt-1">Your memories are safe. Try going back to Home.</p>
      <div className="mt-6 flex gap-2">
        <a href="/" className="btn-primary">Go to Home</a>
        <button onClick={() => location.reload()} className="btn-ghost"><RotateCw className="h-4 w-4" /> Reload</button>
      </div>
      {err?.message && <p className="mt-6 font-mono text-xs text-stone-400">{err.message}</p>}
    </div>
  )
}
