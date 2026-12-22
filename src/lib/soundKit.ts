/**
 * The button sounds themselves. Each one is a few "hits" on a pretend material (wood, glass, metal, paper…),
 * worked out here as numbers, so there are no sound files. sounds.ts decides when they play.
 */
interface Hit {
  /** When it starts (seconds) */
  at?: number
  /** Pitch in Hz, and where it slides to */
  f?: number
  to?: number
  /** How long it rings: seconds until it has mostly faded */
  ring: number
  /** Extra tones on top of the main one: [times the pitch, loudness, ring compared to the main tone] */
  over?: Array<[number, number, number]>
  /** Noise mixed in (0–1), how long it lasts, and its color: low = dull, high = crisp */
  noise?: number
  noiseRing?: number
  color?: number
  /** Fade-in in seconds. Short = struck, long = brushed */
  soft?: number
  gain?: number
}

const WOOD: Hit['over'] = [[2.7, 0.4, 0.5], [4.9, 0.2, 0.3]]
const GLASS: Hit['over'] = [[2.76, 0.3, 0.6], [5.4, 0.12, 0.3]]
const METAL: Hit['over'] = [[1.51, 0.6, 0.9], [2.33, 0.5, 0.7], [3.71, 0.3, 0.5]]

const SOUNDS = {
  /** Plain button */
  tap: { vol: 0.28, hits: [{ f: 1900, to: 900, ring: 0.005, noise: 0.25, noiseRing: 0.001 }] },
  /** Home, places, boxes */
  wood: { vol: 0.27, hits: [{ f: 520, to: 470, ring: 0.018, over: WOOD, noise: 0.3, noiseRing: 0.002, color: 0.4 }] },
  /** Star, search, light and dark */
  glass: { vol: 0.17, hits: [{ f: 1760, ring: 0.075, over: GLASS, noise: 0.1, noiseRing: 0.001 }] },
  /** Keys, locks, settings */
  metal: { vol: 0.24, hits: [{ f: 1150, ring: 0.022, over: METAL, noise: 0.3, noiseRing: 0.002 }, { at: 0.05, f: 1420, ring: 0.03, over: METAL, noise: 0.2, noiseRing: 0.002, gain: 0.8 }] },
  /** Notes and lists */
  paper: { vol: 0.2, hits: [{ ring: 0.014, noise: 1, noiseRing: 0.014, color: 0.55, soft: 0.006 }, { at: 0.045, ring: 0.02, noise: 1, noiseRing: 0.02, color: 0.75, soft: 0.01, gain: 0.7 }] },
  /** Add something new */
  pop: { vol: 0.24, hits: [{ f: 380, to: 980, ring: 0.022, noise: 0.08, noiseRing: 0.001 }] },
  /** People and talking */
  bubble: { vol: 0.21, hits: [{ f: 480, to: 860, ring: 0.024 }, { at: 0.06, f: 640, to: 1180, ring: 0.022, gain: 0.7 }] },
  /** Money */
  coin: { vol: 0.2, hits: [{ f: 1975, ring: 0.03, over: METAL }, { at: 0.06, f: 2637, ring: 0.08, over: GLASS }] },
  /** Camera and photos */
  shutter: { vol: 0.28, hits: [{ f: 900, to: 500, ring: 0.006, noise: 0.9, noiseRing: 0.005, color: 0.6 }, { at: 0.065, f: 650, to: 380, ring: 0.009, noise: 0.8, noiseRing: 0.008, color: 0.4 }] },
  /** Time: tick, tock */
  tick: { vol: 0.3, hits: [{ f: 2900, ring: 0.005, over: WOOD, noise: 0.3, noiseRing: 0.001 }, { at: 0.075, f: 2150, ring: 0.006, over: WOOD, noise: 0.3, noiseRing: 0.001, gain: 0.8 }] },
  /** Back, close, next */
  swish: { vol: 0.17, hits: [{ ring: 0.03, noise: 1, noiseRing: 0.03, color: 0.3, soft: 0.03 }] },
  /** Delete */
  thud: { vol: 0.32, hits: [{ f: 330, to: 130, ring: 0.035, noise: 0.5, noiseRing: 0.006, color: 0.15 }] },
  /** AI */
  spark: { vol: 0.13, hits: [{ f: 1568, ring: 0.035, over: GLASS }, { at: 0.045, f: 2093, ring: 0.035, over: GLASS }, { at: 0.09, f: 2637, ring: 0.06, over: GLASS }] },
  /** Switches: up = on, down = off */
  on: { vol: 0.18, hits: [{ f: 620, ring: 0.014, noise: 0.2, noiseRing: 0.001 }, { at: 0.055, f: 930, ring: 0.024 }] },
  off: { vol: 0.18, hits: [{ f: 930, ring: 0.014, noise: 0.2, noiseRing: 0.001 }, { at: 0.055, f: 620, ring: 0.024 }] },
  /** Saved, finished */
  done: { vol: 0.19, hits: [{ f: 1047, ring: 0.05, over: GLASS }, { at: 0.085, f: 1568, ring: 0.1, over: GLASS }] },
} satisfies Record<string, { vol: number; hits: Hit[] }>

export type Sound = keyof typeof SOUNDS
export const SOUND_NAMES = Object.keys(SOUNDS) as Sound[]
export const isSound = (s: string | undefined): s is Sound => !!s && Object.hasOwn(SOUNDS, s)

/** Work out one sound, scaled so its loudest point is `vol` */
export function render(ctx: BaseAudioContext, name: Sound) {
  const { vol, hits } = SOUNDS[name] as { vol: number; hits: Hit[] }
  const rate = ctx.sampleRate
  const length = Math.max(...hits.map((h) => (h.at ?? 0) + (h.soft ?? 0) + 6 * Math.max(h.ring, h.noiseRing ?? 0)))
  const buf = ctx.createBuffer(1, Math.ceil(length * rate), rate)
  const out = buf.getChannelData(0)
  for (const h of hits) {
    const tones: Array<[number, number, number]> = h.f ? [[1, 1, 1], ...(h.over ?? [])] : []
    const soft = h.soft ?? 0.0005
    const from = Math.round((h.at ?? 0) * rate)
    let turns = 0
    let dull = 0
    for (let i = from; i < out.length; i++) {
      const t = (i - from) / rate
      const f = h.f ? (h.to ?? h.f) + (h.f - (h.to ?? h.f)) * Math.exp((-2 * t) / h.ring) : 0
      turns += f / rate
      let v = 0
      for (const [times, loud, ring] of tones) v += Math.sin(2 * Math.PI * turns * times) * loud * Math.exp(-t / (h.ring * ring))
      if (h.noise) {
        dull += (h.color ?? 1) * (Math.random() * 2 - 1 - dull)
        v += dull * h.noise * Math.exp(-Math.max(0, t - soft) / (h.noiseRing ?? h.ring))
      }
      out[i] += v * (h.gain ?? 1) * Math.min(1, t / soft)
    }
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  const tail = Math.round(0.004 * rate) // ends in silence, never with a tiny snap
  for (let i = 0; i < out.length; i++) out[i] *= (vol / peak) * Math.min(1, (out.length - 1 - i) / tail)
  return buf
}

/** Which icon (Lucide's own names) sounds like what */
const ICONS: Array<[Sound, string]> = [
  ['wood', 'house package package-search box map map-pin navigation car car-front square-parking door-closed dumbbell footprints utensils-crossed'],
  ['glass', 'star search sun moon monitor eye lightbulb app-window droplets coffee'],
  ['metal', 'key-round lock settings sliders-horizontal shield-check plug bell-plus alarm-clock'],
  ['paper', 'notebook-pen file-text sticky-note receipt list list-todo list-checks pencil pencil-line copy text-cursor-input id-card layout-grid keyboard shirt'],
  ['pop', 'plus user-plus arrow-up pin cake pill sprout baby'],
  ['bubble', 'users users-round user user-check mic audio-lines message-circle message-circle-question message-square-quote messages-square volume-2 phone smile laugh meh frown dog cat'],
  ['coin', 'hand-coins circle-dollar-sign banknote handshake'],
  ['shutter', 'camera image images image-plus maximize-2'],
  ['tick', 'history clock calendar-days calendar-clock calendar-check rotate-cw rotate-ccw refresh-cw'],
  ['swish', 'arrow-left arrow-right chevron-left chevron-right x undo-2 play pause square download upload hard-drive-download rectangle-horizontal-play'],
  ['thud', 'trash-2 ban user-x calendar-x-2'],
  ['spark', 'sparkles brain'],
  ['done', 'check circle-check circle-check-big square-check'],
]
const BY_CLASS = new Map<string, Sound>(ICONS.flatMap(([sound, names]) => names.split(' ').map((n) => [`lucide-${n}`, sound] as const)))

/** The sound that fits a button. `data-sound="…"` on the button wins over everything. */
export function soundFor(el: Element): Sound {
  const own = (el as HTMLElement).dataset?.sound
  if (isSound(own)) return own
  // A checkbox has already changed when its click arrives; a switch has not
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.checked ? 'on' : 'off'
  if (el.getAttribute('role') === 'switch') return el.getAttribute('aria-checked') === 'true' ? 'off' : 'on'
  const link = el.matches('a[href]')
  for (const svg of el.querySelectorAll('svg')) {
    for (const c of svg.classList) {
      const s = BY_CLASS.get(c)
      // Opening a page with a check icon hasn't finished anything yet
      if (s) return s === 'done' && link ? 'tap' : s
    }
  }
  if (el instanceof HTMLButtonElement && el.type === 'submit' && el.form) return 'done'
  return link ? 'paper' : 'tap'
}
