import { useRef, type SyntheticEvent } from 'react'

/** For saves: a second tap right after the first does nothing, or the same thing is stored twice. */
export function useOnce(save: () => Promise<unknown>) {
  const busy = useRef(false)
  return async (e?: SyntheticEvent) => {
    e?.preventDefault() // a form that is sent must not reload the page
    if (busy.current) return
    busy.current = true
    // A moment longer than the saving itself: the panel only starts closing after it
    try { await save() } finally { setTimeout(() => { busy.current = false }, 300) }
  }
}

/** For panels: while one is sliding or fading away its buttons are still on screen. Taps on them no longer count. */
export function useClosing(open: boolean) {
  const isOpen = useRef(open)
  isOpen.current = open
  const stop = (e: SyntheticEvent) => {
    if (isOpen.current) return
    e.preventDefault()
    e.stopPropagation()
  }
  return { onClickCapture: stop, onSubmitCapture: stop }
}
