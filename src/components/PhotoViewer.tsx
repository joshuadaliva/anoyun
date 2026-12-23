import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react'
import { ChevronLeft, ChevronRight, Download, Share2, X } from 'lucide-react'
import { useBack } from '../lib/back'
import { fileNameFor, openUrl, toBlob, type Media } from '../lib/media'
import { canShareFiles, shareFile } from '../lib/share'
import { playSwipe } from '../lib/sounds'
import { styleBars } from '../lib/theme'
import { toast } from '../store'

/**
 * Full-screen photo viewer: black background, the photo as big as the screen allows.
 * Pinch or double-tap to zoom, drag to move around when zoomed, swipe sideways for the next photo,
 * swipe down (or tap X) to close.
 */
export function PhotoViewer({ photos, index, onClose }: { photos: Media[]; index: number | null; onClose: () => void }) {
  return createPortal(
    <AnimatePresence>
      {index !== null && photos.length > 0 && <Viewer photos={photos} start={index} onClose={onClose} />}
    </AnimatePresence>,
    document.body,
  )
}

const MAX = 4
/** Over this many photos: a thumbnail strip at the bottom instead of dots */
const STRIP_FROM = 7
const SLIDE = { type: 'tween', duration: 0.24, ease: [0.25, 0.8, 0.3, 1] } as const

/** One address per photo for as long as the viewer is open (no reloading while swiping) */
function useBlobUrls(photos: Media[]) {
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const list = photos.map(openUrl)
    setUrls(list.map((x) => x.url))
    return () => list.forEach((x) => x.close())
  }, [photos])
  return urls
}

function Viewer({ photos, start, onClose }: { photos: Media[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(Math.min(start, photos.length - 1))
  const [zoomed, setZoomed] = useState(false)
  const [chrome, setChrome] = useState(true) // top bar visible; a single tap hides/shows it
  const urls = useBlobUrls(photos)
  const sliding = useRef(false)

  const scale = useMotionValue(1)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const swipeX = useMotionValue(0)
  const dismissY = useMotionValue(0)
  const bg = useTransform(dismissY, [0, 300], [1, 0.3])

  const box = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const g = useRef({ startDist: 0, startScale: 1, sx: 0, sy: 0, lastX: 0, lastY: 0, moved: false, lastTap: 0, tapTimer: 0 })

  const many = photos.length > 1
  // Photos sit side by side; going to the next one slides the row one screen over, then re-centers
  // on the new photo in the same frame (useLayoutEffect below), so nothing jumps or flashes.
  const go = (d: number) => {
    if (sliding.current) return
    const n = i + d
    if (n < 0 || n >= photos.length) return animate(swipeX, 0, { type: 'spring', stiffness: 400, damping: 36 })
    reset(false)
    sliding.current = true
    const w = box.current?.clientWidth ?? window.innerWidth
    animate(swipeX, -d * w, SLIDE).then(() => setI(n))
  }
  const jump = (n: number) => { if (n !== i && !sliding.current) { reset(false); swipeX.set(0); setI(n) } }
  useLayoutEffect(() => { swipeX.set(0); sliding.current = false }, [i, swipeX])

  // Decode the photos next to this one ahead of time, so they're ready before the swipe gets there
  useEffect(() => {
    for (const j of [i + 1, i - 1, i + 2]) {
      if (j < 0 || j >= urls.length) continue
      const img = new Image()
      img.src = urls[j]
      img.decode?.().catch(() => {})
    }
  }, [i, urls])

  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Keep the current thumbnail in view (scrollTo on the strip only, never the page behind)
    const el = strip.current, t = el?.querySelector<HTMLElement>(`[data-i="${i}"]`)
    if (el && t) el.scrollTo({ left: t.offsetLeft - el.clientWidth / 2 + t.clientWidth / 2, behavior: 'smooth' })
  }, [i])

  function reset(anim = true) {
    const opt = { type: 'spring', stiffness: 400, damping: 36 } as const
    if (anim) { animate(scale, 1, opt); animate(x, 0, opt); animate(y, 0, opt) } else { scale.set(1); x.set(0); y.set(0) }
    setZoomed(false)
  }

  /** Keep the zoomed photo from being dragged off screen */
  function clampPan() {
    const el = box.current
    if (!el) return
    const s = scale.get()
    const mx = (el.clientWidth * (s - 1)) / 2
    const my = (el.clientHeight * (s - 1)) / 2
    const opt = { type: 'spring', stiffness: 400, damping: 36 } as const
    animate(x, Math.max(-mx, Math.min(mx, x.get())), opt)
    animate(y, Math.max(-my, Math.min(my, y.get())), opt)
  }

  useBack(true, onClose)
  // White clock and battery over the black background
  useEffect(() => { styleBars(true); return () => styleBars() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  })

  const dist = () => {
    const [a, b] = [...pointers.current.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  function down(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest('button') || sliding.current) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const s = g.current
    if (pointers.current.size === 2) {
      s.startDist = dist()
      s.startScale = scale.get()
      s.moved = true
    } else {
      s.sx = s.lastX = e.clientX
      s.sy = s.lastY = e.clientY
      s.moved = false
    }
  }

  function move(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const s = g.current
    if (pointers.current.size === 2) {
      const next = Math.max(1, Math.min(MAX, (s.startScale * dist()) / s.startDist))
      scale.set(next)
      setZoomed(next > 1.02)
      return
    }
    const dx = e.clientX - s.lastX
    const dy = e.clientY - s.lastY
    s.lastX = e.clientX
    s.lastY = e.clientY
    if (Math.abs(e.clientX - s.sx) > 6 || Math.abs(e.clientY - s.sy) > 6) s.moved = true
    if (scale.get() > 1.02) {
      x.set(x.get() + dx)
      y.set(y.get() + dy)
    } else {
      // Not zoomed: sideways = next photo, down = close
      const tx = e.clientX - s.sx
      const ty = e.clientY - s.sy
      // Past the first / last photo it only gives a little (nothing there)
      const edge = (i === 0 && tx > 0) || (i === photos.length - 1 && tx < 0)
      if (Math.abs(tx) > Math.abs(ty)) { swipeX.set(edge ? tx * 0.25 : tx); dismissY.set(0) } else { dismissY.set(Math.max(0, ty)); swipeX.set(0) }
    }
  }

  function up(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.delete(e.pointerId)
    const s = g.current
    if (pointers.current.size === 1) {
      // One finger left after a pinch: continue as a pan from here
      const [p] = [...pointers.current.values()]
      s.lastX = s.sx = p.x
      s.lastY = s.sy = p.y
      return
    }
    if (pointers.current.size > 0) return

    if (scale.get() <= 1.02) {
      if (scale.get() !== 1) reset()
      const w = window.innerWidth
      const d = swipeX.get() < -w / 5 ? 1 : swipeX.get() > w / 5 ? -1 : 0
      if (d) {
        if (photos[i + d]) playSwipe('swish', d > 0 ? 0.2 : 0.8)
        go(d)
      } else animate(swipeX, 0, { type: 'spring', stiffness: 400, damping: 36 })
      if (dismissY.get() > 120) { playSwipe('swish'); return onClose() }
      animate(dismissY, 0, { type: 'spring', stiffness: 400, damping: 36 })
    } else clampPan()

    if (s.moved) return
    // Tap handling: double tap zooms in/out at the tapped spot, single tap shows/hides the top bar
    const now = Date.now()
    if (now - s.lastTap < 280) {
      clearTimeout(s.tapTimer)
      s.lastTap = 0
      if (scale.get() > 1.02) reset()
      else {
        const el = box.current!
        const r = el.getBoundingClientRect()
        const z = 2.5
        const opt = { type: 'spring', stiffness: 400, damping: 36 } as const
        animate(scale, z, opt)
        animate(x, (r.left + r.width / 2 - e.clientX) * (z - 1), opt)
        animate(y, (r.top + r.height / 2 - e.clientY) * (z - 1), opt)
        setZoomed(true)
        setTimeout(clampPan, 320)
      }
    } else {
      s.lastTap = now
      s.tapTimer = window.setTimeout(() => setChrome((c) => !c), 280)
    }
  }

  async function save() {
    const blob = await toBlob(photos[i])
    if (canShareFiles) {
      try { await shareFile(fileNameFor(`AnoYun-photo-${i + 1}`, blob.type || 'image/jpeg'), blob) } catch (e) { console.error('Could not share the photo', e); toast('Could not share the photo. Try again.') }
      return
    }
    const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg')
    const file = new File([blob], `photo-${i + 1}.${ext}`, { type: blob.type || 'image/jpeg' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <motion.div className="fixed inset-0 z-[60] select-none" role="dialog" aria-modal aria-label="Photo"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.div className="absolute inset-0 bg-black" style={{ opacity: bg }} />

      <div ref={box} className="absolute inset-0 flex items-center justify-center overflow-hidden" style={{ touchAction: 'none' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {/* The row: previous · current · next, moved together by swipeX. Only the current one zooms. */}
        <motion.div className="pointer-events-none absolute inset-0" style={{ x: swipeX, y: dismissY }}>
          {[i - 1, i, i + 1].filter((j) => j >= 0 && j < urls.length).map((j) => (
            <div key={j} className="absolute inset-y-0 flex w-full items-center justify-center" style={{ left: `${(j - i) * 100}%` }}>
              <motion.img src={urls[j]} alt="" draggable={false} decoding="async" style={j === i ? { scale, x, y } : undefined}
                className="max-h-full max-w-full object-contain" />
            </div>
          ))}
        </motion.div>
      </div>

      <AnimatePresence>
        {chrome && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
            className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-3 pb-8 text-white"
            style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
            <button onClick={onClose} aria-label="Close" className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10 active:bg-white/20"><X className="h-6 w-6" /></button>
            {many && <span className="text-sm font-semibold tabular-nums">{i + 1} / {photos.length}</span>}
            <button onClick={save} aria-label="Save or share photo" className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10 active:bg-white/20">{canShareFiles ? <Share2 className="h-5 w-5" /> : <Download className="h-5 w-5" />}</button>
          </motion.div>
        )}
      </AnimatePresence>

      {many && chrome && !zoomed && (
        <>
          {i > 0 && <button onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-2 top-1/2 -mt-6 hidden h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white sm:flex"><ChevronLeft className="h-6 w-6" /></button>}
          {i < photos.length - 1 && <button onClick={() => go(1)} aria-label="Next photo" className="absolute right-2 top-1/2 -mt-6 hidden h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white sm:flex"><ChevronRight className="h-6 w-6" /></button>}
          {photos.length >= STRIP_FROM ? (
            // Many photos: thumbnails to jump straight to one
            <div ref={strip} className="no-scrollbar absolute inset-x-0 flex gap-1.5 overflow-x-auto px-4 py-1" style={{ bottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
              <div className="mx-auto flex gap-1.5">
                {urls.map((u, j) => (
                  <button key={j} data-i={j} onClick={() => jump(j)} aria-label={`Photo ${j + 1}`} aria-current={j === i}
                    className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg transition ${j === i ? 'ring-2 ring-white' : 'opacity-50'}`}>
                    <img src={u} alt="" decoding="async" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="absolute inset-x-0 flex justify-center gap-1.5" style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
              {photos.map((_, j) => <span key={j} className={`h-1.5 rounded-full transition-all ${j === i ? 'w-5 bg-white' : 'w-1.5 bg-white/40'}`} />)}
            </div>
          )}
        </>
      )}
    </motion.div>
  )
}
