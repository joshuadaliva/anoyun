import { useEffect } from 'react'
import { useSearchParams } from 'react-router'

/**
 * Links like /tasks?note=<memoryId> point at the exact entries a note made.
 * Returns the id; rows that match add `focus-flash` and `data-focus`; the first one scrolls into view.
 */
export function useFocusParam(name = 'note') {
  const [sp] = useSearchParams()
  return sp.get(name)
}

export function useScrollToFocus(ready: unknown, key: string | null) {
  useEffect(() => {
    if (!ready || !key) return
    const t = setTimeout(() => document.querySelector('[data-focus="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350)
    return () => clearTimeout(t)
  }, [!!ready, key])
}

export const focusProps = (on: boolean) => (on ? { 'data-focus': 'true', className: 'focus-flash' } : {})
