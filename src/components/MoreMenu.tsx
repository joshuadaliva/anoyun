import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, MoreHorizontal, type LucideIcon } from 'lucide-react'
import { useBack } from '../lib/back'

/** `on` = a setting you switch on and off: shows a check while it is on */
export type MenuItem = { icon: LucideIcon; label: string; run: () => void; danger?: boolean; on?: boolean }

/**
 * The ⋯ button with a small menu: note page, Ask chat, task rows. A round white button unless told otherwise.
 * Drawn over the page, so a card can't cut it off at its edges.
 */
export function MoreMenu({ label = 'More', items, className = 'head-btn', openClass = 'head-btn-on', gap = 0 }: {
  label?: string; items: MenuItem[]; className?: string; openClass?: string; gap?: number
}) {
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ right: number; top?: number; bottom?: number } | null>(null)
  const open = !!at

  function toggle() {
    if (at) return setAt(null)
    const r = btn.current!.getBoundingClientRect()
    const right = document.documentElement.clientWidth - r.right
    // Near the bottom bar it opens upward (44px per line, 90px for the bar)
    setAt(r.bottom + items.length * 44 + 12 > innerHeight - 90 ? { right, bottom: innerHeight - r.top + gap } : { right, top: r.bottom + gap })
  }
  useBack(open, () => { setAt(null); btn.current?.focus({ preventScroll: true }) })
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector('button')?.focus({ preventScroll: true })
    const close = () => setAt(null)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Tab') { e.preventDefault(); close(); btn.current?.focus({ preventScroll: true }) } }
    // Tapping ⋯ while typing hides the phone keyboard, which also resizes the screen: that must not close a menu hanging from the top
    const width = innerWidth
    const onResize = () => { if (innerWidth !== width || at?.bottom !== undefined) close() }
    // It is pinned to the screen, so it must not stay behind when the list moves
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <>
      <button ref={btn} onClick={toggle} aria-label={label} aria-haspopup="menu" aria-expanded={open} title="More"
        className={`${className} ${open ? openClass : ''}`}><MoreHorizontal className="h-[18px] w-[18px]" /></button>
      {at && createPortal(
        <>
          <div className="fixed inset-0 z-50" onClick={() => setAt(null)} />
          <div ref={menu} role="menu" style={at} className="fixed z-50 w-max min-w-44 overflow-hidden rounded-2xl border border-stone-200 bg-white py-1 shadow-lg dark:border-stone-700 dark:bg-stone-800">
            {items.map((x) => (
              <button key={x.label} role={x.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={x.on} onClick={() => { setAt(null); x.run() }}
                className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[15px] font-medium outline-none ${x.danger
                  ? 'text-red-600 hover:bg-red-50 focus-visible:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 dark:focus-visible:bg-red-950/40'
                  : 'hover:bg-stone-50 focus-visible:bg-stone-50 dark:hover:bg-stone-700 dark:focus-visible:bg-stone-700'}`}>
                <x.icon className="h-4 w-4" /> {x.label}
                {x.on && <Check className="ml-auto h-4 w-4 text-orange-600 dark:text-orange-400" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </>, document.body)}
    </>
  )
}
