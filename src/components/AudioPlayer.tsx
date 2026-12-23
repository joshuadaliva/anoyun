import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Pause, Play } from 'lucide-react'
import { duration as fmt } from '../lib/format'
import type { Media } from '../lib/media'

const BARS = 32

/**
 * Voice-note player: big orange play button, a waveform of the recording (the played part turns orange),
 * and the length. Tap or drag the waveform to jump.
 * The phone's built-in <audio> often shows "0:00" for recorded WebM files, so we show the length we saved.
 */
export function AudioPlayer({ src, knownDuration, blob }: { src: string; knownDuration?: number; blob?: Media }) {
  const el = useRef<HTMLAudioElement>(null)
  const wave = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [len, setLen] = useState(knownDuration ?? 0)
  const peaks = usePeaks(blob, src)

  useEffect(() => {
    const a = el.current
    if (!a) return
    const meta = () => { if (Number.isFinite(a.duration) && a.duration > 0) setLen(a.duration) }
    const tick = () => setPos(a.currentTime)
    const end = () => { setPlaying(false); setPos(0) }
    const pause = () => setPlaying(false)
    const play = () => setPlaying(true)
    a.addEventListener('loadedmetadata', meta); a.addEventListener('durationchange', meta); a.addEventListener('timeupdate', tick)
    a.addEventListener('ended', end); a.addEventListener('pause', pause); a.addEventListener('play', play)
    return () => {
      a.removeEventListener('loadedmetadata', meta); a.removeEventListener('durationchange', meta); a.removeEventListener('timeupdate', tick)
      a.removeEventListener('ended', end); a.removeEventListener('pause', pause); a.removeEventListener('play', play)
    }
  }, [src])

  const toggle = () => { const a = el.current; if (!a) return; if (a.paused) a.play().catch(() => setPlaying(false)); else a.pause() }
  function seekTo(e: PointerEvent<HTMLDivElement>) {
    const a = el.current, box = wave.current
    if (!a || !box || !len) return
    const r = box.getBoundingClientRect()
    const v = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * len
    a.currentTime = v
    setPos(v)
  }

  const done = len ? pos / len : 0
  return (
    <div className="flex items-center gap-3">
      <audio ref={el} src={src} preload="metadata" />
      <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play voice note'}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-orange-600 text-white transition active:scale-90">
        {playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
      </button>
      <div ref={wave} role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(len)} aria-valuenow={Math.round(pos)} tabIndex={0}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekTo(e) }}
        onPointerMove={(e) => { if (e.buttons) seekTo(e) }}
        onKeyDown={(e) => { const a = el.current; if (!a) return; if (e.key === 'ArrowRight') a.currentTime = Math.min(a.currentTime + 5, len); if (e.key === 'ArrowLeft') a.currentTime = Math.max(a.currentTime - 5, 0) }}
        className="flex h-10 min-w-0 flex-1 cursor-pointer touch-none items-center justify-between gap-[2px] overflow-hidden">
        {peaks.map((p, i) => (
          <span key={i} style={{ height: `${Math.max(p, 0.12) * 100}%` }}
            className={`min-w-px max-w-[3px] flex-1 rounded-full transition-colors ${(i + 0.5) / peaks.length <= done ? 'bg-orange-500' : 'bg-stone-300 dark:bg-stone-600'}`} />
        ))}
      </div>
      <span className="shrink-0 text-sm tabular-nums text-stone-500 dark:text-stone-400">{fmt(playing || pos > 0 ? pos : len)}</span>
    </div>
  )
}

/** Loudness of the recording in BARS slices (0–1), read once from the audio. Falls back to a fixed pattern. */
function usePeaks(blob: Media | undefined, key: string) {
  const [peaks, setPeaks] = useState<number[]>(() => fallback(key))
  useEffect(() => {
    if (!blob) return
    let off = false
    ;(async () => {
      try {
        const ctx = new AudioContext()
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer())
        ctx.close()
        const data = buf.getChannelData(0)
        const step = Math.floor(data.length / BARS) || 1
        const out: number[] = []
        for (let b = 0; b < BARS; b++) {
          let sum = 0
          for (let i = b * step; i < (b + 1) * step && i < data.length; i++) sum += data[i] * data[i]
          out.push(Math.sqrt(sum / step))
        }
        const max = Math.max(...out) || 1
        if (!off) setPeaks(out.map((v) => v / max))
      } catch { /* keep the fallback */ }
    })()
    return () => { off = true }
  }, [blob])
  return peaks
}

function fallback(seed: string) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  return Array.from({ length: BARS }, () => { h = (h * 1103515245 + 12345) | 0; return 0.3 + ((h >>> 16) % 70) / 100 })
}
