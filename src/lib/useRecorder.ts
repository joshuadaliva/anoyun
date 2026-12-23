import { useEffect, useRef, useState } from 'react'
import { holdSounds } from './sounds'

/**
 * Records audio with MediaRecorder. Works fully offline.
 * `meter`: also measure the loudness, for a mic or bars that follow the voice (`analyser`). Only ask for it where it's
 * shown: starting it blocks the app for a moment, which made the screen stutter right as the recording began.
 */
export function useRecorder({ meter = false } = {}) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const mr = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<number | undefined>(undefined)
  const started = useRef(0)
  const resolver = useRef<((r: { blob: Blob; duration: number } | null) => void) | null>(null)
  /** Live audio analyser for visualizations (null when not recording, or without `meter`) */
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)
  const audioCtx = useRef<AudioContext | null>(null)

  useEffect(() => () => {
    clearInterval(timer.current)
    mr.current?.stream.getTracks().forEach((t) => t.stop())
    audioCtx.current?.close()
  }, [])

  async function start() {
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('The microphone only works on https:// or localhost. Typing still works.')
      return
    }
    // No button clicks in the recording
    const release = holdSounds()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t))
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      chunks.current = []
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
      rec.onstop = () => {
        release()
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' })
        resolver.current?.({ blob, duration: (Date.now() - started.current) / 1000 })
        resolver.current = null
      }
      if (meter) try {
        const ctx = new AudioContext()
        const node = ctx.createAnalyser()
        node.fftSize = 256
        node.smoothingTimeConstant = 0.75
        ctx.createMediaStreamSource(stream).connect(node)
        audioCtx.current = ctx
        setAnalyser(node)
      } catch {
        // visualization is optional
      }
      rec.start(1000)
      mr.current = rec
      started.current = Date.now()
      setSeconds(0)
      setRecording(true)
      timer.current = window.setInterval(() => setSeconds((Date.now() - started.current) / 1000), 250)
    } catch {
      release()
      setError('Could not use the microphone. Check the permission.')
    }
  }

  function stop(): Promise<{ blob: Blob; duration: number } | null> {
    clearInterval(timer.current)
    setRecording(false)
    setAnalyser(null)
    audioCtx.current?.close()
    audioCtx.current = null
    const rec = mr.current
    if (!rec || rec.state === 'inactive') return Promise.resolve(null)
    return new Promise((r) => {
      resolver.current = r
      rec.stop()
    })
  }

  /** Stop and throw the recording away (nothing is returned or saved) */
  function cancel() {
    void stop()
    resolver.current = null
  }

  return { recording, seconds, error, start, stop, cancel, analyser }
}
