import { useEffect, useRef } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import { Mic, Square } from 'lucide-react'

/** Reads a 0..1 loudness level from an analyser every frame */
function useLevel(analyser: AnalyserNode | null) {
  const level = useMotionValue(0)
  useEffect(() => {
    if (!analyser) { level.set(0); return }
    const data = new Uint8Array(analyser.fftSize)
    let raf = 0
    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const v of data) sum += ((v - 128) / 128) ** 2
      level.set(Math.min(1, Math.sqrt(sum / data.length) * 4))
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [analyser, level])
  return level
}

/** The big microphone: a flat orange disc that breathes when idle and follows your voice while recording */
export function MicOrb({ recording, analyser, onPress, disabled }: { recording: boolean; analyser: AnalyserNode | null; onPress: () => void; disabled?: boolean }) {
  const level = useLevel(analyser)
  const smooth = useSpring(level, { stiffness: 300, damping: 20 })
  const scale = useTransform(smooth, [0, 1], [1, 1.12])
  const halo = useTransform(smooth, [0, 1], [1, 1.45])

  return (
    <div className="relative flex h-60 w-60 items-center justify-center">
      {!recording && [0, 1.4].map((d) => (
        <span key={d} className="orb-ring absolute h-44 w-44 rounded-full border-2 border-orange-300 dark:border-orange-500/50" style={{ animationDelay: `${d}s` }} />
      ))}
      {/* Voice-reactive halo while recording */}
      {recording && <motion.span style={{ scale: halo }} className="absolute h-44 w-44 rounded-full bg-orange-500/15" />}
      <motion.button
        type="button" onClick={onPress} disabled={disabled} aria-label={recording ? 'Stop recording and save' : 'Start recording'}
        style={{ scale }} whileTap={{ scale: 0.92 }}
        className={`relative flex h-44 w-44 items-center justify-center rounded-full outline-none transition-colors duration-300 focus-visible:ring-4 focus-visible:ring-orange-300
          ${recording ? 'bg-stone-900 dark:bg-stone-800' : 'bg-orange-500 hover:bg-orange-600'}`}>
        <motion.span key={recording ? 'stop' : 'mic'} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 24 }}
          className={recording ? 'text-orange-500' : 'text-white'}>
          {recording ? <Square className="h-11 w-11 rounded-md" fill="currentColor" strokeWidth={0} /> : <Mic className="h-16 w-16" strokeWidth={1.75} />}
        </motion.span>
      </motion.button>
    </div>
  )
}

/** Live bars that follow the voice */
export function Waveform({ analyser, bars = 28 }: { analyser: AnalyserNode | null; bars?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!analyser || !ref.current) return
    const data = new Uint8Array(analyser.frequencyBinCount)
    const els = Array.from(ref.current.children) as HTMLElement[]
    let raf = 0
    const tick = () => {
      analyser.getByteFrequencyData(data)
      els.forEach((el, i) => {
        const mirror = i < bars / 2 ? bars / 2 - i : i - bars / 2 + 1
        const v = data[Math.min(data.length - 1, Math.floor(mirror * 2.2))] / 255
        el.style.transform = `scaleY(${0.12 + v * 0.95})`
      })
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [analyser, bars])
  return (
    <div ref={ref} className="flex h-10 items-center gap-[3px]" aria-hidden>
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} className="h-full w-[3px] origin-center scale-y-[.12] rounded-full bg-orange-500 transition-transform duration-75" />
      ))}
    </div>
  )
}
