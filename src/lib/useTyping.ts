import { useEffect, useState } from 'react'

/** The keyboard is up: you're in a text box, and the app got a good part shorter than it was at this width */
export function useTyping() {
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    let width = innerWidth, tall = innerHeight
    const check = () => {
      if (innerWidth !== width) { width = innerWidth; tall = innerHeight } // turned sideways
      tall = Math.max(tall, innerHeight)
      setTyping(tall - innerHeight > 150 && !!document.activeElement?.matches('input,textarea,[contenteditable]'))
    }
    // Only when the size changes: moving from one box to the next must not bring the bar back for a moment
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  return typing
}
