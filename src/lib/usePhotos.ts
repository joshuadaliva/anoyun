import { useCallback, useRef, useState, type ChangeEvent } from 'react'
import { toast } from '../store'
import { compressImage } from './image'
import type { Media } from './media'

export const MAX_PHOTOS = 10

/** The photos of a note being written: add from the camera or gallery, remove, and wait for them before saving */
export function usePhotos(start: Media[] = []) {
  const [photos, show] = useState(start)
  /** How many are still being made smaller */
  const [adding, setAdding] = useState(0)
  const now = useRef(photos)
  const work = useRef<Promise<void>>(Promise.resolve())
  const waiting = useRef(false)
  const setPhotos = useCallback((list: Media[]) => { now.current = list; show(list) }, [])

  function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    const room = MAX_PHOTOS - now.current.length - adding
    if (room <= 0) return void toast(`Up to ${MAX_PHOTOS} photos per note.`)
    if (files.length > room) toast(`Only ${room} more fit (up to ${MAX_PHOTOS} per note).`)
    const some = files.slice(0, room)
    setAdding((n) => n + some.length)
    // One at a time: shrinking many big camera photos at once makes the phone stutter
    work.current = work.current.then(async () => {
      for (const f of some) {
        const small = await compressImage(f)
        setPhotos([...now.current, small])
        setAdding((n) => n - 1)
      }
    })
  }

  /** For Save: the photos once all of them are ready, so a quick tap never leaves one out. Null = a tap before this one is already waiting. */
  async function ready(): Promise<Media[] | null> {
    if (waiting.current) return null
    waiting.current = true
    await work.current
    waiting.current = false
    return now.current
  }

  return { photos, setPhotos, addFiles, adding, ready }
}
