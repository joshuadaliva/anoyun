import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ArrowRight, Keyboard, Lock, Mic, PackageSearch, HandCoins, MessageSquareQuote } from 'lucide-react'
import { setSetting } from '../db'
import { IconTile } from '../components/Icon'
import { useBack } from '../lib/back'

interface Slide { title: string; accent: string; body: string; art: () => React.ReactElement }

const pop = (delay: number) => ({ initial: { opacity: 0, y: 24, rotate: 0 }, transition: { delay, type: 'spring' as const, stiffness: 260, damping: 22 } })

/** A small note card, like the ones in the timeline */
function Note({ icon, label, text, rotate, delay, className }: { icon: typeof Mic; label: string; text: string; rotate: number; delay: number; className: string }) {
  return (
    <motion.div {...pop(delay)} animate={{ opacity: 1, y: 0, rotate }}
      className={`card absolute w-60 p-3.5 shadow-sm ${className}`}>
      <div className="flex items-center gap-2 text-xs font-semibold text-stone-500"><IconTile icon={icon} size="h-6 w-6" iconSize="h-3.5 w-3.5" className="rounded-md" /> {label}</div>
      <p className="mt-2 text-[15px] font-medium leading-snug">{text}</p>
    </motion.div>
  )
}

const SLIDES: Slide[] = [
  {
    title: 'For the little things', accent: 'you always forget.',
    body: 'Who said what, what you promised, where you left your keys. Save it in seconds, find it in one.',
    art: () => (
      <div className="relative h-full w-full">
        <Note icon={MessageSquareQuote} label="Mark · Tuesday" text="Deadline moved to Jan 15." rotate={-4} delay={0.05} className="left-[6%] top-[12%]" />
        <Note icon={PackageSearch} label="Where I put it" text="Passport → blue bag, closet" rotate={3} delay={0.2} className="right-[4%] top-[40%]" />
        <Note icon={HandCoins} label="Debts" text="Ana owes me ₱300" rotate={-2} delay={0.35} className="bottom-[8%] left-[10%]" />
      </div>
    ),
  },
  {
    title: 'Just tap', accent: 'and talk.',
    body: 'The big microphone is the first thing you see. Not in the mood to talk? Swipe to type instead. Works offline too.',
    art: () => (
      <div className="relative flex h-full w-full flex-col items-center justify-center gap-8">
        <div className="relative flex items-center justify-center">
          {[0, 1.4].map((d) => <span key={d} className="orb-ring absolute h-36 w-36 rounded-full border-2 border-orange-300" style={{ animationDelay: `${d}s` }} />)}
          <motion.div initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            className="flex h-36 w-36 items-center justify-center rounded-full bg-orange-500 text-white">
            <Mic className="h-14 w-14" strokeWidth={1.75} />
          </motion.div>
        </div>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}
          className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-stone-600 dark:border-stone-700 dark:bg-stone-900">
          <Keyboard className="h-4 w-4" /> Swipe to type <ArrowRight className="nudge h-4 w-4" />
        </motion.div>
      </div>
    ),
  },
  {
    title: 'Ask, and it', accent: 'remembers for you.',
    body: '“Saan ko nilagay ang passport?” “What did Mark say last week?” Ask in Filipino, English, or Taglish. It answers from your own notes.',
    art: () => (
      <div className="relative flex h-full w-full flex-col justify-center gap-3 px-2">
        <motion.div {...pop(0.15)} animate={{ opacity: 1, y: 0 }}
          className="self-end rounded-2xl rounded-br-md bg-orange-500 px-4 py-2.5 text-[15px] font-medium text-white">
          Saan ko nilagay ang passport?
        </motion.div>
        <motion.div {...pop(0.55)} animate={{ opacity: 1, y: 0 }}
          className="card self-start rounded-bl-md px-4 py-3 text-[15px]">
          Nasa <b>asul na bag</b>, sa closet. Sinave mo noong Dec 3. <span className="ml-0.5 rounded bg-orange-100 px-1 text-xs font-bold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">1</span>
        </motion.div>
      </div>
    ),
  },
  {
    title: 'Private,', accent: 'by design.',
    body: 'Your notes are saved on this phone. Sensitive facts are locked with your PIN. AI is optional: if you add a Gemini key, what you save is sent to Google so the AI can read it.',
    art: () => (
      <div className="relative flex h-full w-full items-center justify-center">
        <motion.div initial={{ scale: 0.5, rotate: -10, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }}
          className="flex h-36 w-36 items-center justify-center rounded-[2.5rem] bg-stone-900 text-orange-400 dark:bg-stone-800">
          <Lock className="h-14 w-14" strokeWidth={1.75} />
        </motion.div>
      </div>
    ),
  },
]

/** The slide you were on, so coming back from the Privacy or Terms page doesn't start over */
let left = 0

export default function Welcome({ onDone }: { onDone?: () => void }) {
  const [[i, dir], setI] = useState<[number, number]>([left, 0])
  const last = i === SLIDES.length - 1
  const go = (n: number) => {
    if (n < 0 || n >= SLIDES.length) return
    left = n
    setI([n, n > i ? 1 : -1])
  }
  const nav = useNavigate()
  const { pathname } = useLocation()
  async function finish() {
    left = 0
    // Replayed from Settings: the tour ends on Home (the slides sit on top of whatever page was open)
    if (pathname !== '/') nav('/')
    await setSetting('onboarded', true)
    onDone?.()
  }
  // Seen again from Settings, there is a page under the slides: Back on the first slide ends the tour instead of moving that page
  useBack(i > 0 || pathname !== '/', () => { if (i > 0) go(i - 1); else void finish() })
  const s = SLIDES[i]

  return (
    <div className="pt-safe pb-safe fixed inset-0 z-[60] flex flex-col bg-paper dark:bg-[#12100e]">
      <div className="mx-auto flex w-full max-w-md items-center justify-between px-6 pt-4">
        <span className="flex items-center gap-2 font-display text-base font-bold"><img src="/icon.svg" alt="" className="h-7 w-7" /> AnoYun</span>
        {!last && <button onClick={finish} className="text-sm font-semibold text-stone-500">Skip</button>}
      </div>

      <div className="relative mx-auto w-full max-w-md flex-1 overflow-hidden">
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div key={i} custom={dir} className="absolute inset-0 flex flex-col px-6"
            variants={{ enter: (d: number) => ({ x: d >= 0 ? '60%' : '-60%', opacity: 0 }), center: { x: 0, opacity: 1 }, exit: (d: number) => ({ x: d >= 0 ? '-60%' : '60%', opacity: 0 }) }}
            initial="enter" animate="center" exit="exit" transition={{ type: 'spring', stiffness: 260, damping: 30 }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.5}
            onDragEnd={(_, info) => { if (info.offset.x < -70 || info.velocity.x < -400) go(i + 1); else if (info.offset.x > 70 || info.velocity.x > 400) go(i - 1) }}>
            <div className="relative min-h-0 flex-1">{s.art()}</div>
            <div className="pb-4">
              <p className="mb-2 text-xs font-semibold tracking-wider text-stone-600 dark:text-stone-400">{String(i + 1).padStart(2, '0')} / 0{SLIDES.length}</p>
              <h1 className="text-[34px] font-bold leading-[1.05] tracking-tight">{s.title}<br /><span className="text-gradient">{s.accent}</span></h1>
              <p className="mt-3 text-[15px] leading-relaxed text-stone-600 dark:text-stone-300">{s.body}</p>
              {last && (
                <p className="mt-3 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                  By starting, you agree to the <Link to="/terms" className="font-semibold underline">Terms of Use</Link> and <Link to="/privacy" className="font-semibold underline">Privacy Policy</Link>.
                </p>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mx-auto flex w-full max-w-md items-center justify-between px-6 pb-8 pt-2">
        <div className="flex gap-1.5">
          {SLIDES.map((_, k) => (
            <motion.button key={k} onClick={() => go(k)} aria-label={`Slide ${k + 1}`} animate={{ width: k === i ? 28 : 8 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className={`h-2 rounded-full ${k === i ? 'bg-orange-500' : 'bg-stone-300 dark:bg-stone-700'}`} />
          ))}
        </div>
        <motion.button whileTap={{ scale: 0.94 }} onClick={() => (last ? finish() : go(i + 1))} layout
          className="btn-primary rounded-full px-6 py-3.5 text-base">
          {last ? 'Get started' : 'Next'} <ArrowRight className="h-5 w-5" />
        </motion.button>
      </div>
    </div>
  )
}
