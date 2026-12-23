import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { useSyncExternalStore } from 'react'

/**
 * Light / dark / follow-the-phone. Stored in localStorage (not the database) so index.html
 * can apply it before the first paint, with no white flash in dark mode.
 */
export type Theme = 'system' | 'light' | 'dark'
const KEY = 'theme'
const media = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

export const getTheme = (): Theme => {
  const t = localStorage.getItem(KEY)
  return t === 'light' || t === 'dark' ? t : 'system'
}
export const isDark = (t: Theme = getTheme()) => t === 'dark' || (t === 'system' && media.matches)

export function applyTheme() {
  const dark = isDark()
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#12100e' : '#f97316')
  styleBars()
  listeners.forEach((l) => l())
}

/** The phone's clock, battery and navigation buttons: light ones on a dark screen, dark ones on a light screen */
export function styleBars(dark = isDark()) {
  if (!Capacitor.isNativePlatform()) return
  SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch((e: unknown) => console.warn('Could not style the status bar', e))
}

export function setTheme(t: Theme) {
  if (t === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, t)
  applyTheme()
}

/** Call once at startup: keeps "system" in step when the phone switches modes */
export function watchTheme() {
  applyTheme()
  media.addEventListener('change', applyTheme)
  window.addEventListener('storage', (e) => { if (e.key === KEY) applyTheme() })
}

export function useTheme() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, getTheme)
}
