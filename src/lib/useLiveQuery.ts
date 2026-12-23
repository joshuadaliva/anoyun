import { useEffect, useReducer, useRef } from 'react'
import { liveQuery } from './localDb'

/**
 * Reads from the database, and again each time what it read changes. Until the first answer: `first`.
 * When deps change, the old answer stays until the new one is ready.
 */
export function useLiveQuery<T>(query: () => T | Promise<T>, deps?: unknown[]): T | undefined
export function useLiveQuery<T, F>(query: () => T | Promise<T>, deps: unknown[], first: F): T | F
export function useLiveQuery<T>(query: () => T | Promise<T>, deps: unknown[] = [], first?: T): T | undefined {
  const now = useRef<{ value: T | undefined; error: unknown }>({ value: first, error: null })
  const [, show] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (value) => {
        if (now.current.error === null && now.current.value === value) return
        now.current = { value, error: null }
        show()
      },
      error: (error) => { now.current.error = error; show() },
    })
    return () => sub.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  if (now.current.error !== null) throw now.current.error
  return now.current.value
}
