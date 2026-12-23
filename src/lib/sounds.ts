import { liveQuery } from './localDb'
import { db, setSetting } from '../db'
import { render, soundFor, SOUND_NAMES, type Sound } from './soundKit'

/**
 * Button sounds: a short sound when you tap a button (Settings → Sounds, off by default).
 * Which sound depends on the button: soundKit.ts makes them (no files, works offline) and picks one by its icon.
 * One listener on the page covers every button, also the ones in sheets and dialogs.
 */
const KEY = 'buttonSounds'
let on = false

/** What counts as a button. input.opacity-0 = the invisible date/time inputs that sit on top of "Pick day" pills. */
const BUTTONS = 'button, a[href], summary, [role=button], [role=link], input[type=checkbox], input[type=radio], input.opacity-0'
/** Moved further than this (px) between press and release = a swipe, not a tap */
const SWIPE = 10
/** A sound this long (ms) after the tap is worse than none */
const LATE = 400

let ctx: AudioContext | null = null
const made = new Map<Sound, AudioBuffer>()
const playing = new Set<AudioBufferSourceNode>()
let waiting = 0 // the tap that is waiting for the audio to wake up (0 = none)
let taps = 0
let last = 0
let loud = 1
let holds = 0

function sound(c: AudioContext, name: Sound) {
  let buf = made.get(name)
  if (!buf) made.set(name, (buf = render(c, name)))
  return buf
}
/** Make every sound ahead of time, one by one between other work, so none is late the first time it's needed */
function makeAll(c: AudioContext) {
  const next = SOUND_NAMES.find((n) => !made.has(n))
  if (next) setTimeout(() => { sound(c, next); makeAll(c) }, 30)
}

/** `x` = where on the screen the button is (0 left – 1 right): the sound comes from that side */
function start(c: AudioContext, name: Sound, x: number) {
  const src = c.createBufferSource()
  src.buffer = sound(c, name)
  // A slightly different pitch each time, like a real thing being tapped
  src.playbackRate.value = 0.97 + Math.random() * 0.06
  // Quick taps in a row get softer, so a burst is never loud
  const now = performance.now()
  loud = now - last > 250 ? 1 : Math.max(0.45, loud * 0.85)
  last = now
  const vol = c.createGain()
  vol.gain.value = loud
  const side = c.createStereoPanner()
  side.pan.value = Math.max(-1, Math.min(1, x * 2 - 1)) * 0.5
  src.connect(vol).connect(side).connect(c.destination)
  src.start()
  playing.add(src)
  src.onended = () => playing.delete(src)
}

/** Starting the audio takes a moment (about a quarter second on a laptop), so it happens before the first click needs it */
function wake() {
  if (!ctx) makeAll((ctx = new AudioContext({ latencyHint: 'interactive' })))
  return ctx.state === 'running' ? null : ctx.resume()
}
function warmUp() {
  // Browsers don't allow sound before the first tap
  if (!ctx && !navigator.userActivation?.hasBeenActive) return
  try { wake()?.catch(() => {}) } catch { /* no audio on this device */ }
}

function play(name: Sound, x = 0.5, late = LATE) {
  if (holds) return
  try {
    const waking = wake()
    const c = ctx!
    if (!waking) return start(c, name, x)
    const tap = (waiting = ++taps)
    const at = performance.now()
    waking.then(() => { if (waiting === tap && performance.now() - at < late) start(c, name, x) }).catch(() => {})
  } catch { /* no audio on this device: the button still works */ }
}

/** For swipes, which are not a tap on a button. `x` = the side it comes from (0 left – 1 right) */
export function playSwipe(name: Sound, x = 0.5) {
  if (on) play(name, x)
}

/** Stop everything that is playing or about to play */
function cut() {
  waiting = 0
  playing.forEach((src) => src.stop())
}

/**
 * Keep quiet while the microphone is listening, so button sounds don't end up in the recording.
 * Also cuts the sound of the very tap that started it. Call the returned function when the mic is off.
 */
export function holdSounds() {
  holds++
  cut()
  let held = true
  return () => { if (held) { held = false; holds-- } }
}

export function setButtonSounds(v: boolean) {
  on = v
  if (v) play('on', 0.5, Infinity) // a sample of what it sounds like, even if the audio is slow to start
  else cut()
  return setSetting(KEY, v)
}

/** Call once at startup */
export function startButtonSounds() {
  // Follows the saved setting, also after restoring a backup or changing it in another tab
  liveQuery(() => db.settings.get(KEY)).subscribe({ next: (row) => { on = row?.value === true }, error: () => {} })

  let from = { x: 0, y: 0 }
  let swiped = false
  // Capture phase: heard first, and also when a button stops its own click from going further
  document.addEventListener('pointerdown', (e) => {
    if (!on || !e.isPrimary) return
    from = { x: e.clientX, y: e.clientY }
    swiped = false
    warmUp()
  }, true)
  document.addEventListener('pointermove', (e) => {
    if (on && !swiped && e.isPrimary && e.buttons && Math.hypot(e.clientX - from.x, e.clientY - from.y) > SWIPE) swiped = true
  }, { capture: true, passive: true })
  document.addEventListener('click', (e) => {
    // detail 0 = keyboard, never a swipe
    if (!on || (swiped && e.detail)) return
    const el = e.target instanceof Element ? e.target.closest(BUTTONS) : null
    if (!el || el.matches(':disabled, [aria-disabled=true]')) return
    const box = el.getBoundingClientRect()
    play(soundFor(el), (box.x + box.width / 2) / innerWidth)
  }, true)
  // Let the audio rest while the app is in the background
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx?.suspend().catch(() => {})
    else if (on && ctx) warmUp()
  })
}
