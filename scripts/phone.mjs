/**
 * Live reload: shows the app in AnoYun Dev on a phone connected by USB. Changes appear without a push or an install.
 *
 *   npm run phone                        start
 *   npm run phone -- AnoYun-Dev-5.apk    install that APK first, then start
 *
 * Needs Google's Platform Tools (adb), and USB debugging turned on in the phone's Developer options.
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'

const APP = 'com.anoyun.app.dev', PORT = 5200
const exe = process.platform === 'win32' ? 'adb.exe' : 'adb'
const adbPath = [
  process.env.ADB,
  join(homedir(), 'platform-tools', exe),
  join(homedir(), 'Downloads', 'platform-tools-latest-windows', 'platform-tools', exe),
  join(homedir(), 'Downloads', 'platform-tools', exe),
].find((p) => p && existsSync(p)) ?? 'adb'

/** Never throws: gives what adb said, and whether it worked */
const adb = (...args) => new Promise((done) => {
  execFile(adbPath, args, { timeout: args[0] === 'install' ? 180_000 : 20_000 }, (e, out, err) => done({ ok: !e, out: `${out}${err}`.trim(), missing: e?.code === 'ENOENT' }))
})

const HELP = {
  none: 'No phone found. Connect the USB cable and turn on USB debugging. Some cables only charge: try another one.',
  unauthorized: 'Your phone is asking to allow this computer. Unlock it and tap Allow.',
  offline: 'Your phone is not answering. Unplug the cable and connect it again.',
  many: 'More than one phone is connected. Leave only one.',
  app: 'AnoYun Dev is not on the phone yet. Install its APK from GitHub Actions first.',
}
let said = ''
const say = (text) => { if (text !== said) console.log(`\n  ${said = text}`) }

async function phone() {
  const { out, missing } = await adb('devices')
  if (missing) { console.error('\n  Platform Tools (adb) not found. Put its folder in Downloads, or set ADB to the full path of adb.'); process.exit(1) }
  const states = [...out.matchAll(/^\S+\t(\w+)/gm)].map((m) => m[1])
  if (states.length > 1) return 'many'
  return states[0] === 'device' ? 'ready' : states[0] === undefined ? 'none' : states[0] === 'unauthorized' ? 'unauthorized' : 'offline'
}

let apk = process.argv[2], opened = false

async function connect() {
  const state = await phone()
  if (state !== 'ready') return say(HELP[state])
  if (apk) {
    say(`Installing ${apk}. If the phone asks, allow it.`)
    const r = await adb('install', '-r', resolve(apk))
    if (!r.ok) { console.error(`\n  Could not install it.\n  ${r.out}`); process.exit(1) }
    apk = undefined
  }
  // Sends "localhost:5200" on the phone through the cable to this computer. Lost when the cable is unplugged.
  if (!(await adb('reverse', '--list')).out.includes(`tcp:${PORT}`)) await adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`)
  if (!(await adb('shell', 'pm', 'path', APP)).ok) return say(HELP.app)
  if (!opened) {
    opened = true
    await adb('shell', 'am', 'start', '-S', '-n', `${APP}/com.anoyun.app.MainActivity`)
  }
  say('AnoYun Dev is open on your phone. Changes show up there by themselves. Press Ctrl+C to stop.')
}

// Only this computer (and the phone, through the cable) can reach it
const server = await createServer({ mode: 'app', server: { host: '127.0.0.1', port: PORT, strictPort: true } })
await server.listen()

const check = () => connect().catch((e) => console.error(e)).finally(() => setTimeout(check, 4000))
void check()
