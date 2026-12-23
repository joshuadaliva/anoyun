import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigationType, useOutlet } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AnimatePresence, MotionConfig, animate, motion, useMotionValue, useTransform } from 'motion/react'
import { History, House, Search, Settings, Users, WifiOff } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { db } from '../db'
import { useApp } from '../store'
import { useOnline } from '../lib/useOnline'
import { BACKUP_EVERY } from '../lib/constants'
import { BACKUP_READY } from '../lib/backup'
import { openAt, placeOf, savePlace, willOpenAt } from '../lib/scroll'
import Welcome from '../pages/Welcome'
import { ConfirmDialog } from './ConfirmDialog'
import { CheckInButton, CheckInSheet, useCheckinAutoOpen } from './CheckIn'
import { spring } from './ui'

const tabs = [
  { to: '/', icon: House, label: 'Home' },
  { to: '/timeline', icon: History, label: 'Timeline', also: ['/tasks', '/events', '/notes', '/starred', '/where', '/checks', '/parking', '/debts', '/facts', '/search'] },
  { to: '/people', icon: Users, label: 'People' },
]

/**
 * Keeps the old page on screen while it animates out. The next page starts at its top; going back returns to where you
 * were on that page.
 */
function AnimatedOutlet({ hideNav }: { hideNav: boolean }) {
  const { pathname, key } = useLocation()
  const outlet = useOutlet()
  const how = useNavigationType()
  const at = useRef({ pathname, key })
  const shown = useRef(pathname) // the page on screen: while it fades out, the address is already the next one's
  const startAt = useRef(0)
  useLayoutEffect(() => {
    const was = at.current
    if (was.key === key) return
    at.current = { pathname, key }
    // Quick taps can skip a page before it ever showed: the scroll isn't its own then
    if (was.pathname === shown.current) savePlace(was.key)
    if (was.pathname !== pathname) {
      const place = how === 'POP' ? placeOf(key) : undefined
      startAt.current = place?.y ?? 0
      willOpenAt(place)
    }
  }, [pathname, key, how])
  return (
    <AnimatePresence mode="wait" initial={false} onExitComplete={() => { shown.current = at.current.pathname; openAt(startAt.current) }}>
      {/* The room for the bottom bar is the page's own: on <main> it shrank as you left, which moved a page scrolled to its end */}
      <motion.div key={pathname} className={hideNav ? 'pb-10' : 'pb-32'} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }}
        exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}>
        {outlet}
      </motion.div>
    </AnimatePresence>
  )
}

export function Layout() {
  const online = useOnline()
  const { pathname } = useLocation()
  const toasts = useApp((s) => s.toasts)
  const dismiss = useApp((s) => s.dismiss)
  const onboarded = useLiveQuery(async () => (await db.settings.get('onboarded'))?.value === true, [], null)
  const backupDue = useLiveQuery(async () => {
    const count = await db.memories.count()
    const last = (await db.settings.get('lastBackupAt'))?.value as number | undefined
    return BACKUP_READY && count >= 3 && (!last || Date.now() - last > BACKUP_EVERY)
  })
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()
  const hideNav = /^\/(capture|memory|ask|conversations)/.test(pathname)
  // Readable before the welcome slides are finished (the last slide links to them)
  const isInfo = /^\/(privacy|terms|help)\/?$/.test(pathname)
  useCheckinAutoOpen(onboarded === true)
  const isActive = (t: (typeof tabs)[number]) => (t.to === '/' ? pathname === '/' : pathname.startsWith(t.to) || !!t.also?.some((p) => pathname.startsWith(p)))

  if (onboarded === null) return null

  return (
    <MotionConfig reducedMotion="user">
      {/* Full screen itself: scaling it on the way out would shrink the fixed slides inside to nothing */}
      <AnimatePresence>{onboarded === false && !isInfo && <motion.div className="fixed inset-0 z-[60]" exit={{ opacity: 0, scale: 1.04 }} transition={{ duration: 0.35 }}><Welcome /></motion.div>}</AnimatePresence>

      <div className="mx-auto min-h-dvh max-w-lg">
        {/* Solid (not see-through) so scrolled content never shows behind it */}
        <header className="pt-safe sticky top-0 z-40 border-b border-transparent bg-paper dark:bg-[#12100e]">
          <div className="flex h-14 items-center gap-2 px-4">
            <Link to="/" className="flex min-w-0 shrink items-center gap-2" aria-label="AnoYun Home">
              <img src="/icon.svg" alt="" className="h-8 w-8 shrink-0" />
              {/* Always shown: AI status lives where the work is (voice note box, Settings), not up here */}
              <span className="truncate whitespace-nowrap font-display text-lg font-bold">AnoYun</span>
            </Link>
            <AnimatePresence>
              {!online && (
                <motion.span key="offline" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
                  className="chip shrink-0 border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-400" title="Offline">
                  <WifiOff className="h-3 w-3" /> <span className="max-[400px]:sr-only">Offline</span>
                </motion.span>
              )}
            </AnimatePresence>
            <div className="ml-auto flex shrink-0 gap-2">
              <CheckInButton />
              <Link to="/search" className={`head-btn ${pathname.startsWith('/search') ? 'head-btn-on' : ''}`} aria-label="Search"
                aria-current={pathname.startsWith('/search') ? 'page' : undefined}><Search className="h-[18px] w-[18px]" /></Link>
              <Link to="/settings" className={`head-btn ${pathname.startsWith('/settings') ? 'head-btn-on' : ''}`} aria-label="Settings"
                aria-current={pathname.startsWith('/settings') ? 'page' : undefined}><Settings className="h-[18px] w-[18px]" /></Link>
            </div>
          </div>
        </header>

        <main className="px-4">
          <AnimatedOutlet hideNav={hideNav} />
        </main>

        <AnimatePresence>
          {!hideNav && <BottomNav active={tabs.findIndex(isActive)} backupDue={!!backupDue} />}
        </AnimatePresence>

        {/* Just above the bottom bar (or near the bottom when there's no bar), so it doesn't cover the page */}
        <div style={{ bottom: hideNav ? 'calc(1.5rem + env(safe-area-inset-bottom))' : 'calc(5rem + env(safe-area-inset-bottom))' }}
          className="pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-4">
          <AnimatePresence>
            {needRefresh && (
              <motion.div key="update" layout initial={{ opacity: 0, y: 20, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-orange-500 px-4 py-3 text-sm font-semibold text-white">
                A new version is ready.
                <button onClick={() => updateServiceWorker(true)} className="rounded-lg bg-white px-2.5 py-1 font-bold text-orange-700">Update</button>
              </motion.div>
            )}
            {toasts.map((t) => (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: 24, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.95 }} transition={spring}
                className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-stone-900 px-4 py-3 text-sm font-medium text-white dark:bg-stone-700">
                <span>{t.text}</span>
                {t.action && (
                  <button onClick={() => { t.action!.run(); dismiss(t.id) }} className="font-bold text-orange-400">{t.action.label}</button>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
      <ConfirmDialog />
      <CheckInSheet />
    </MotionConfig>
  )
}

const ICON_Y = 26 // center of the icon row, measured down from the bar's top edge
const R_CIRCLE = 20
const BAR = '4rem' // bar height without the phone's bottom safe area

/**
 * Flat bottom bar: the active tab's icon sits in an orange circle, in the same row as the other icons.
 * Switching tabs slides the circle to the new tab.
 */
function BottomNav({ active, backupDue }: { active: number; backupDue: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const cx = useMotionValue(-200)
  const circleX = useTransform(cx, (x) => x - R_CIRCLE)
  const first = useRef(true)
  const current = tabs[active]

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!size.w) return
    // No tab active (e.g. Settings): the circle fades out where it is, then fades in on the next tab without sliding
    if (active < 0) { first.current = true; return }
    const target = ((active + 0.5) * size.w) / tabs.length
    if (first.current) { cx.set(target); first.current = false; return }
    const c = animate(cx, target, spring)
    return () => c.stop()
  }, [active, size.w, cx])

  return (
    <motion.nav initial={{ y: 140 }} animate={{ y: 0 }} exit={{ y: 140 }} transition={spring} aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg drop-shadow-[0_-2px_8px_rgb(28_25_23/0.08)] dark:drop-shadow-none">
      <div ref={box} className="pointer-events-none absolute inset-x-0 bottom-0 rounded-t-[22px] border-x border-t border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900"
        style={{ height: `calc(${BAR} + env(safe-area-inset-bottom))` }} />

      {/* The sliding circle */}
      <motion.span className="pointer-events-none absolute left-0 flex items-center justify-center rounded-full bg-orange-500 text-white"
        style={{ x: circleX, width: R_CIRCLE * 2, height: R_CIRCLE * 2, bottom: `calc(${BAR} + env(safe-area-inset-bottom) - ${ICON_Y + R_CIRCLE}px)` }}
        initial={false} animate={{ opacity: active < 0 ? 0 : 1, scale: active < 0 ? 0.5 : 1 }} transition={spring}>
        <AnimatePresence mode="popLayout" initial={false}>
          {current && (
            <motion.span key={current.to} initial={{ scale: 0.4, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.4, opacity: 0 }} transition={spring}>
              <current.icon className="h-5 w-5" strokeWidth={2.2} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.span>

      <div className="pb-safe relative flex">
        {tabs.map((t, i) => {
          const on = i === active
          return (
            <Link key={t.to} to={t.to} aria-label={t.label} aria-current={on ? 'page' : undefined}
              onClick={() => navigator.vibrate?.(8)}
              className="flex h-16 flex-1 flex-col items-center pt-[6px]">
              {/* Icons line up with the circle; the active one hides because the circle shows it */}
              <motion.span className="flex h-10 items-center text-stone-400 dark:text-stone-500" initial={false}
                animate={on ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }} transition={spring}>
                {/* The dot is placed against the icon itself, so it sits on its corner */}
                <span className="relative">
                  <t.icon className="h-[22px] w-[22px]" strokeWidth={1.9} />
                  {t.to === '/timeline' && backupDue && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-orange-500 ring-2 ring-white dark:ring-stone-900" />}
                </span>
              </motion.span>
              <span className={`mt-1 text-[11px] leading-none transition-colors ${on ? 'font-bold text-stone-900 dark:text-white' : 'font-medium text-stone-500 dark:text-stone-400'}`}>{t.label}</span>
            </Link>
          )
        })}
      </div>
    </motion.nav>
  )
}
