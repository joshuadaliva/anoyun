/**
 * Keeps two copies of AnoYun (a Chrome tab + the installed app) from locking each other out.
 *
 * They share one database. When a newer copy needs to change the database's layout, every other
 * copy has to let go of it first. A copy Android has put to sleep never answers, so the change
 * waits forever, and every read and delete waits behind it (blank Timeline, deletes that don't happen).
 *
 * 1. Let go while asleep: close the database when the page is frozen / put away. It reopens by itself.
 * 2. Get out of the way: when another copy is changing the database, this (older) copy reloads onto
 *    the new version: right away if it's in the background, or with a "Reload" banner if you're using it.
 * 3. Say so: if this copy is the one waiting, show "Close AnoYun in your other tabs" instead of a blank page.
 */
import { useSyncExternalStore } from 'react'
import { db } from '../db'

/** blocked = waiting for another copy to let go; updated = another copy updated the database */
export type DbProblem = null | 'blocked' | 'updated'

let problem: DbProblem = null
const subs = new Set<() => void>()
function set(p: DbProblem) {
  if (problem === p) return
  problem = p
  subs.forEach((f) => f())
}
export function useDbProblem() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => problem)
}

/** Pages where a reload could lose something you're typing or recording */
const BUSY = /^\/(capture|ask|memory\/[^/]+\/edit)/

/** Reload onto the newest app version (takes the waiting service worker if there is one) */
export async function reloadToLatest() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) {
      await reg.update().catch(() => {})
      // A new version may still be downloading: give it a few seconds to be ready
      const sw = reg.installing
      if (sw) await new Promise<void>((res) => { sw.addEventListener('statechange', () => sw.state !== 'installing' && res()); setTimeout(res, 8000) })
      if (reg.waiting) {
        await new Promise<void>((res) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => res(), { once: true })
          reg.waiting!.postMessage({ type: 'SKIP_WAITING' })
          setTimeout(res, 3000)
        })
      }
    }
  } catch { /* reload anyway */ }
  location.reload()
}

export function startDbGuard() {
  // 1. Asleep: let go of the database (Dexie opens it again on the next read or write)
  const letGo = () => { if (db.isOpen()) db.close({ disableAutoOpen: false }) }
  document.addEventListener('freeze', letGo)
  window.addEventListener('pagehide', (e) => { if (e.persisted) letGo() })

  // 2. Another copy is changing the database (Dexie closes ours for it already)
  db.on('versionchange', () => {
    if (document.hidden && !BUSY.test(location.pathname)) void reloadToLatest()
    else set('updated')
  })

  // 3. This copy is the one waiting
  db.on('blocked', () => set('blocked'))
  db.on('ready', () => { if (problem === 'blocked') set(null) }, true)
  // Opening normally takes a moment. Still not open after 6s = something is holding it.
  const slow = setTimeout(() => { if (!db.isOpen()) set('blocked') }, 6000)
  db.open().then(() => { clearTimeout(slow); if (problem === 'blocked') set(null) }).catch(() => clearTimeout(slow))
}
