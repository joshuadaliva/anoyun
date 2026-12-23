import { useRef } from 'react'
import { compressImage } from '../lib/image'
import { ImagePlus } from 'lucide-react'
import { Icon } from './Icon'
import { Photo } from './ui'
import type { Media } from '../lib/media'

export function PhotoPicker({ photos, onChange, max = 6 }: { photos: Media[]; onChange: (p: Media[]) => void; max?: number; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!files.length) return
    const next = await Promise.all(files.slice(0, max - photos.length).map((f) => compressImage(f)))
    onChange([...photos, ...next])
  }
  const tile = 'flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-stone-300 text-center text-xs leading-tight text-stone-500 dark:border-stone-700'
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((p, i) => (
        <div key={i} className="relative">
          <Photo blob={p} className="h-20 w-20 rounded-xl" />
          <button type="button" onClick={() => onChange(photos.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-stone-900 p-1 text-white" aria-label="Remove photo">
            <Icon name="x" className="h-3 w-3" />
          </button>
        </div>
      ))}
      {photos.length < max && (
        <>
          <button type="button" onClick={() => cam.current?.click()} className={tile}>
            <Icon name="camera" /> Take photo
          </button>
          <button type="button" onClick={() => input.current?.click()} className={tile}>
            <ImagePlus className="h-5 w-5" /> Gallery
          </button>
        </>
      )}
      <input ref={input} type="file" accept="image/*" multiple={max > 1} className="hidden" onChange={pick} />
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
    </div>
  )
}
