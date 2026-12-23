/**
 * The old website kept a copy of itself in the browser and showed that copy first, so people who used it would never see
 * this page. Their browser asks for this file to update that copy. This one deletes the copy, turns itself off and opens
 * the new page. Notes are kept somewhere else (IndexedDB) and are not touched.
 * Don't delete this file: a browser that hasn't been back yet still needs it.
 */
self.addEventListener('install', () => { self.skipWaiting() })
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) await caches.delete(name)
    await self.registration.unregister()
    for (const page of await self.clients.matchAll({ type: 'window' })) await page.navigate(page.url).catch(() => {})
  })())
})
