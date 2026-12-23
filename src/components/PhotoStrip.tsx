import { useState } from 'react'
import { X } from 'lucide-react'
import { Photo } from './ui'
import { PhotoViewer } from './PhotoViewer'
import type { Media } from '../lib/media'
import { MAX_PHOTOS } from '../lib/usePhotos'

// Stable keys per photo, so removing one doesn't reload the others' previews
const ids = new WeakMap<Media, number>()
let next = 0
const keyOf = (b: Media) => { if (!ids.has(b)) ids.set(b, next++); return ids.get(b)! }

/**
 * Photos picked for a note before saving: square thumbnails in a row that scrolls sideways on its own
 * (data-nodrag: swiping here never switches the Home screens). Tap = full screen, × = remove.
 * `adding`: how many are still being prepared.
 */
export function PhotoStrip({ photos, onChange, adding = 0, className = '' }: { photos: Media[]; onChange: (p: Media[]) => void; adding?: number; className?: string }) {
  const [view, setView] = useState<number | null>(null)
  const count = photos.length + adding
  if (!count) return null
  return (
    <div className={className} data-nodrag>
      <p className="mb-1.5 px-5 text-xs font-semibold text-stone-500 dark:text-stone-400">
        {count} photo{count > 1 ? 's' : ''}{count >= MAX_PHOTOS && ` · max ${MAX_PHOTOS}`}
      </p>
      <div className="no-scrollbar flex touch-pan-x snap-x gap-2 overflow-x-auto overscroll-x-contain scroll-px-5 px-5 pb-2 pt-1">
        {photos.map((p, i) => (
          <div key={keyOf(p)} className="relative h-16 w-16 shrink-0 snap-start">
            <button type="button" onClick={() => setView(i)} className="block h-full w-full overflow-hidden rounded-xl bg-stone-100 dark:bg-stone-800" aria-label={`View photo ${i + 1}`}>
              <Photo blob={p} className="h-full w-full" />
            </button>
            <button type="button" onClick={() => onChange(photos.filter((_, j) => j !== i))} aria-label={`Remove photo ${i + 1}`}
              className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-stone-900/85 text-white ring-2 ring-white active:scale-90 dark:ring-stone-900">
              <X className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          </div>
        ))}
        {Array.from({ length: adding }, (_, i) => <div key={`adding-${i}`} aria-label="Adding photo" className="h-16 w-16 shrink-0 animate-pulse rounded-xl bg-stone-200 dark:bg-stone-800" />)}
      </div>
      <PhotoViewer photos={photos} index={view} onClose={() => setView(null)} />
    </div>
  )
}
