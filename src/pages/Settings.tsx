import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, setSetting } from '../db'
import { exportBackup, importBackup, requestPersistence, storageInfo } from '../lib/backup'
import { testGeminiKey } from '../lib/gemini'
import { ago } from '../lib/format'
import { Icon } from '../components/Icon'
import { Field, PageHeader, Sheet } from '../components/ui'
import { toast, useApp } from '../store'
import { AiSettings } from '../components/AiSettings'
import { ChevronRight, CircleQuestionMark, FileText, FlaskConical, KeyRound, Monitor, RectangleHorizontalPlay, Moon, ShieldCheck, Sun, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { setButtonSounds } from '../lib/sounds'
import { setTheme, useTheme, type Theme } from '../lib/theme'
import { clearAiCache } from '../lib/ai'
import { kickAi } from '../lib/aiWorker'
import { ReadAloudSetting } from '../components/ReadAloudSetting'
import { useCheckinPrefs } from '../components/CheckIn'
import { isApp } from '../lib/platform'

interface InstallPrompt extends Event { prompt: () => Promise<void> }
let deferredInstall: InstallPrompt | null = null
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e as InstallPrompt })

const LANGS = [['fil-PH', 'Filipino'], ['en-PH', 'English (Philippines)'], ['en-US', 'English (US)']]

/** Full-width soft gray button used inside settings cards */
const softBtn = 'mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-stone-100 py-3.5 text-[15px] font-semibold transition hover:bg-stone-200 active:scale-[.98] dark:bg-stone-800 dark:hover:bg-stone-700'

/** Saving a file needs the phone's own way of doing it (phase 2 of docs/mobile-app-plan.md) */
const NO_BACKUP_YET = 'Backups don’t work in the app yet. Don’t keep real notes here for now.'

export default function Settings() {
  const savedKey = useLiveQuery(() => db.settings.get('geminiApiKey'))?.value as string | undefined
  const lang = (useLiveQuery(() => db.settings.get('dictationLang'))?.value as string | undefined) ?? 'fil-PH'
  const lastBackup = useLiveQuery(() => db.settings.get('lastBackupAt'))?.value as number | undefined
  const setVaultKey = useApp((s) => s.setVaultKey)
  const vaultKey = useApp((s) => s.vaultKey)

  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [storage, setStorage] = useState<{ persisted: boolean; usage: number; quota: number } | null>(null)
  const [pendingImport, setPendingImport] = useState<File | null>(null)
  const [wipe, setWipe] = useState(false)
  const [wipeText, setWipeText] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const standalone = matchMedia('(display-mode: standalone)').matches

  const loaded = useRef(false)
  useEffect(() => { if (savedKey !== undefined && !loaded.current) { loaded.current = true; setKey(savedKey) } }, [savedKey])

  // Save as soon as you paste or type it: no separate Save step to forget
  useEffect(() => {
    if (!loaded.current && savedKey === undefined && key === '') return
    if (key.trim() === (savedKey ?? '').trim()) return
    const t = setTimeout(() => { saveKey(key) }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => { storageInfo().then(setStorage) }, [lastBackup])

  async function saveKey(value: string) {
    await setSetting('geminiApiKey', value.trim())
    await clearAiCache()
    kickAi(500)
  }
  async function test() {
    if (!key.trim()) return setResult({ ok: false, message: 'Paste your key first.' })
    if (key.trim() !== (savedKey ?? '').trim()) await saveKey(key)
    setTesting(true)
    setResult(await testGeminiKey(key))
    setTesting(false)
  }
  async function doImport() {
    if (!pendingImport) return
    try {
      await importBackup(pendingImport)
      setVaultKey(null)
      toast('Backup restored.')
    } catch (e) {
      toast(`Could not import: ${(e as Error).message}`)
    }
    setPendingImport(null)
  }
  async function doWipe() {
    await db.delete()
    // Also what is kept outside the database: the open Ask chat, recent searches, the theme
    sessionStorage.clear()
    localStorage.clear()
    location.href = '/'
  }
  async function persist() {
    const ok = await requestPersistence()
    toast(ok ? 'Storage is now protected.' : 'The browser declined. Installing the app usually helps.')
    setStorage(await storageInfo())
  }

  const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />

      <AppearanceSetting />

      <SoundSetting />

      <section className="card space-y-3">
        <h2 className="font-bold">Gemini AI</h2>
        <p className="muted">Your key is stored only on this device and sent straight to Google. It powers voice transcription, "Ask your memory", photo reading, and auto-organizing. Everything else works without it, even offline.</p>
        <Field label="API key">
          <div className="flex gap-2">
            <input className="input font-mono text-sm" type={show ? 'text' : 'password'} value={key} onChange={(e) => { setKey(e.target.value); setResult(null) }} placeholder="AIza…" autoComplete="off" spellCheck={false} />
            <button onClick={() => setShow(!show)} className="btn-ghost shrink-0 px-3" aria-label="Show key"><Icon name="eye" className="h-4 w-4" /></button>
          </div>
        </Field>
        <div className="flex items-center gap-3">
          <button onClick={test} disabled={testing || !key.trim()} className="btn-ghost px-4">{testing ? 'Testing…' : 'Test key'}</button>
          <span className="text-xs font-medium text-stone-500">
            {!key.trim() ? (savedKey ? 'Key removed' : 'No key yet') : key.trim() === (savedKey ?? '').trim() ? 'Saved on this device' : 'Saving…'}
          </span>
        </div>
        {result && <p className={`text-sm font-medium ${result.ok ? 'text-stone-700 dark:text-stone-300' : 'text-red-600'}`}>{result.message}</p>}
        <p className="muted text-xs">The AI sends what you save to Google. On the free plan, Google may use it to improve its products. <Link to="/privacy" className="font-semibold underline">See what is sent</Link></p>
        <AiSettings hasKey={!!savedKey?.trim()} />
        <p className="muted text-xs">Tip: create a separate key just for this app in <a className="underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a>, so it's easy to replace.</p>
      </section>

      <section className="card space-y-3">
        <h2 className="font-bold">Voice</h2>
        <Field label="Dictation language">
          <select className="input" value={lang} onChange={(e) => setSetting('dictationLang', e.target.value)}>
            {LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <p className="muted text-xs">Live dictation needs internet. "Record voice" always works offline.</p>
        <ReadAloudSetting />
      </section>

      <CheckinSetting />

      <section className="card space-y-3">
        <h2 className="font-bold">Backup</h2>
        <p className="muted">Everything lives only on this device. Export a backup regularly and keep it somewhere safe (Google Drive, email to yourself…). Your API key is never included.</p>
        <p className="text-sm">Last backup: <b>{lastBackup ? ago(lastBackup) : 'never'}</b></p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={async () => { if (isApp) return toast(NO_BACKUP_YET); await exportBackup(); toast('Backup downloaded.') }} className="btn-primary"><Icon name="download" className="h-4 w-4" /> Export</button>
          <button onClick={() => fileRef.current?.click()} className="btn-ghost"><Icon name="upload" className="h-4 w-4" /> Import</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { setPendingImport(e.target.files?.[0] ?? null); e.target.value = '' }} />
        {storage && (
          <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-800/50">
            <p>Using <b>{mb(storage.usage)}</b>{storage.quota ? ` of ${mb(storage.quota)}` : ''}</p>
            <p>Protected from auto-delete: <b>{storage.persisted ? 'Yes' : 'No'}</b>
              {!storage.persisted && <button onClick={persist} className="ml-2 font-semibold text-orange-600 underline dark:text-orange-400">Request</button>}
            </p>
          </div>
        )}
      </section>

      {isApp ? (
        <section className="card">
          <h2 className="text-lg font-bold">App test</h2>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Check reminders and storage on this phone.</p>
          <Link to="/app-test" className={softBtn}><FlaskConical className="h-4 w-4" /> Open test page</Link>
        </section>
      ) : <section className="card space-y-3">
        <h2 className="font-bold">Install</h2>
        {standalone ? <p className="muted">You're using the installed app.</p> : (
          <>
            <p className="muted">Install it so it opens like an app, works offline, and is protected from browser cleanup.</p>
            <button onClick={async () => { if (deferredInstall) { await deferredInstall.prompt(); deferredInstall = null } else toast('Use your browser menu: "Install app" or "Add to Home Screen".') }} className="btn-primary w-full">Install app</button>
            <p className="muted text-xs">iPhone: open in Safari, tap Share, then "Add to Home Screen".</p>
          </>
        )}
      </section>}

      <section className="card pb-1">
        <h2 className="font-bold">Help and privacy</h2>
        <div className="mt-1 divide-y divide-stone-100 dark:divide-stone-800">
          {INFO.map((x) => (
            <Link key={x.to} to={x.to} className="flex items-center gap-3 py-3.5 text-[15px] font-semibold">
              <x.icon className="h-5 w-5 shrink-0 text-stone-500 dark:text-stone-400" />
              <span className="min-w-0 flex-1">{x.label}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
            </Link>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="text-lg font-bold">Welcome tour</h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">See the quick intro to the app again.</p>
        <button onClick={() => setSetting('onboarded', false)} className={softBtn}><RectangleHorizontalPlay className="h-4 w-4" /> Show welcome slides</button>
      </section>

      <section className="card">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Vault</h2>
          {vaultKey ? (
            <span className="flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-700 dark:bg-orange-500/15 dark:text-orange-400"><span className="h-1.5 w-1.5 rounded-full bg-orange-500" /> Unlocked</span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-600 dark:bg-stone-800 dark:text-stone-300"><span className="h-1.5 w-1.5 rounded-full bg-stone-400" /> Locked</span>
          )}
        </div>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {vaultKey ? 'Lock it to hide your vault items until you unlock again.' : 'Your vault items are hidden. Open Facts and enter your PIN to see them.'}
        </p>
        {vaultKey
          ? <button onClick={() => { setVaultKey(null); toast('Vault locked.') }} className={softBtn}><Icon name="lock" className="h-4 w-4" /> Lock vault now</button>
          : <Link to="/facts" className={softBtn}><KeyRound className="h-4 w-4" /> Open vault</Link>}
      </section>

      <section className="card !border-red-200 dark:!border-red-900">
        <h2 className="text-lg font-bold text-red-700 dark:text-red-400">Danger zone</h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Deletes all your notes, recordings, tasks and saved things on this device. <b className="text-stone-900 dark:text-stone-100">This can’t be undone.</b></p>
        <button onClick={() => setWipe(true)}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 py-3.5 text-[15px] font-semibold text-red-700 transition hover:bg-red-100 active:scale-[.98] dark:border-red-900 dark:bg-red-950/40 dark:text-red-400">
          <Trash2 className="h-4 w-4" /> Delete all data on this device
        </button>
      </section>

      <p className="muted pb-4 text-center text-xs">AnoYun · v0.3</p>

      <Sheet open={!!pendingImport} onClose={() => setPendingImport(null)} title="Restore backup?">
        <p className="mb-4">This <b>replaces all current data</b> on this device with the contents of <b>{pendingImport?.name}</b>. Export a backup first if you're unsure.</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setPendingImport(null)} className="btn-ghost">Cancel</button>
          <button data-sound="thud" onClick={doImport} className="btn bg-rose-600 text-white">Replace & restore</button>
        </div>
      </Sheet>
      <Sheet open={wipe} onClose={() => setWipe(false)} title="Delete everything?">
        <p className="mb-3">All memories, people, facts, and settings on this device will be erased. This cannot be undone.</p>
        <input className="input mb-3" value={wipeText} onChange={(e) => setWipeText(e.target.value)} placeholder='Type "DELETE" to confirm' />
        <button data-sound="thud" onClick={doWipe} disabled={wipeText !== 'DELETE'} className="btn w-full bg-rose-600 text-white">Delete everything</button>
      </Sheet>
    </div>
  )
}

const INFO = [
  { to: '/help', icon: CircleQuestionMark, label: 'Help' },
  { to: '/privacy', icon: ShieldCheck, label: 'Privacy Policy' },
  { to: '/terms', icon: FileText, label: 'Terms of Use' },
]

const THEMES: Array<{ value: Theme; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

function AppearanceSetting() {
  const theme = useTheme()
  return (
    <section className="card space-y-3">
      <h2 className="font-bold">Appearance</h2>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => {
          const on = theme === t.value
          return (
            <button key={t.value} role="radio" aria-checked={on} onClick={() => setTheme(t.value)}
              className={`flex flex-col items-center gap-1.5 rounded-xl border py-3 text-sm font-semibold transition ${on
                ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300'
                : 'border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'}`}>
              <t.icon className="h-5 w-5" /> {t.label}
            </button>
          )
        })}
      </div>
      <p className="muted text-xs">System follows your phone's light or dark setting.</p>
    </section>
  )
}

/** Off until you turn it on; turning it on plays a sample */
function SoundSetting() {
  const on = useLiveQuery(() => db.settings.get('buttonSounds'))?.value === true
  return (
    <section className="card space-y-3">
      <h2 className="font-bold">Sounds</h2>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-orange-600" checked={on} onChange={(e) => setButtonSounds(e.target.checked)} />
        <span className="text-sm"><b>Button sounds</b><span className="muted block text-xs">A short sound when you tap a button, different for each kind. Stays quiet while the microphone is on.</span></span>
      </label>
    </section>
  )
}

const HOURS = [16, 17, 18, 19, 20, 21, 22]
const hourLabel = (h: number) => `${h > 12 ? h - 12 : h}:00 ${h >= 12 ? 'PM' : 'AM'}`

/** Daily check-in: on/off and the hour cards without a time show up */
function CheckinSetting() {
  const prefs = useCheckinPrefs()
  const save = (p: Partial<typeof prefs>) => setSetting('checkin', { ...prefs, ...p })
  return (
    <section className="card space-y-3">
      <h2 className="font-bold">Daily check-in</h2>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-orange-600" checked={prefs.on} onChange={(e) => save({ on: e.target.checked })} />
        <span className="text-sm"><b>Swipe cards for today's tasks and events</b><span className="muted block text-xs">Pops up once a day when something is due. Open it anytime from the cards icon at the top.</span></span>
      </label>
      {prefs.on && (
        <Field label="Check-in time">
          <select className="input" value={prefs.hour} onChange={(e) => save({ hour: Number(e.target.value) })}>
            {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
          </select>
        </Field>
      )}
      <p className="muted text-xs">For things with only a day, like "mamaya" or "bukas". Things with a time show 1 hour after that time.</p>
    </section>
  )
}
