import { countOld, openOld } from './old-db.js'

// ---------- For people who can't install it on this device ----------
const ua = navigator.userAgent
const note = document.getElementById('device-note')
const iPhone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
if (iPhone) note.textContent = 'You’re on an iPhone or iPad. AnoYun is only for Android.'
else if (!/Android/.test(ua) && innerWidth >= 720) note.textContent = 'On a computer? There’s a code to scan with your phone further down.'
note.hidden = !note.textContent

// ---------- For people who used the old website ----------
try {
  const db = await openOld()
  if (db) {
    document.getElementById('old-notes-bar').hidden = !(await countOld(db)).length
    db.close()
  }
} catch (e) { console.warn('Could not look for old notes', e) }

// ---------- The newest version, from GitHub (last, because the answer can take a while) ----------
const size = (bytes) => `${Math.round(bytes / 1048576)} MB`
const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
try {
  const r = await fetch('https://api.github.com/repos/joshuadaliva/anoyun/releases/latest')
  const release = r.ok ? await r.json() : null
  const apk = release?.assets.find((a) => a.name === 'AnoYun.apk')
  if (apk) {
    const show = (id, text) => { const el = document.getElementById(id); el.textContent = text; el.hidden = !text }
    const version = release.name.match(/[\d.]+\d/)?.[0]
    show('v-version', version ? `Version ${version}` : '')
    show('v-size', size(apk.size))
    show('v-date', day(release.published_at))
  } else if (r.status === 404 || release) {
    // Nothing published yet: say so, instead of a button that opens an error page
    for (const el of document.querySelectorAll('[data-download]')) { el.removeAttribute('href'); el.setAttribute('aria-disabled', 'true'); el.textContent = 'Not ready to download yet' }
  }
} catch { /* No answer from GitHub: the button still works, only the version isn't shown */ }
