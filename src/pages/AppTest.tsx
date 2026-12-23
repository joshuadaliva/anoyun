import { useEffect, useState } from 'react'
import { registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { PageHeader } from '../components/ui'
import { storageInfo } from '../lib/backup'
import { clearTestNotes, countTestNotes, runSqliteTest, TEST_NOTES, type SqliteResult } from '../lib/sqliteTest'
import { toast } from '../store'

/** Temporary (phase 1 of docs/mobile-app-plan.md): checks what only a real phone can answer. Only in the mobile app. */
const TEST_ID = 1
/** Our own Android code (AlarmClockPlugin.java): moves a scheduled reminder to the timer that phones don't hold back */
const AlarmClock = registerPlugin<{ use(o: { id: number; at: number }): Promise<{ used: boolean }> }>('AlarmClock')
/** With seconds, to see exactly how late one is */
const exactTime = (ts: number) => new Date(ts).toLocaleTimeString('en-US')
/** The plugin's own channel only adds to the notification list. This one also pops up on the screen (importance 4). */
const CHANNEL = 'reminders'
const makeChannel = () => LocalNotifications.createChannel({ id: CHANNEL, name: 'Reminders', description: 'Tasks, events and other reminders', importance: 4, visibility: 0, vibration: true })
const PHONE = navigator.userAgent.match(/Android ([\d.]+)(?:; ([^;)]+?))?(?: Build|;|\))/)
const BUILD = (import.meta.env.VITE_BUILD as string | undefined) ?? 'on this computer'

const Row = ({ label, value }: { label: string; value: string }) => (
  <p className="flex justify-between gap-4 text-sm"><span className="muted">{label}</span><b className="text-right">{value}</b></p>
)

export default function AppTest() {
  const [kept, setKept] = useState<boolean | null>(null)
  const [allowed, setAllowed] = useState('…')
  const [exact, setExact] = useState('…')
  const [last, setLast] = useState('None')
  const [busy, setBusy] = useState(false)

  async function refresh() {
    setKept((await storageInfo()).persisted)
    try {
      setAllowed((await LocalNotifications.checkPermissions()).display === 'granted' ? 'Yes' : 'Not yet')
      const { notifications } = await LocalNotifications.getPending()
      const due = new Date(notifications.find((n) => n.id === TEST_ID)?.schedule?.at ?? NaN).getTime()
      const shown = (await LocalNotifications.getDeliveredNotifications()).notifications.some((n) => n.id === TEST_ID)
      setLast(shown ? 'Arrived, it’s in your notifications' : Number.isNaN(due) ? 'None' : due > Date.now() ? `Waiting for ${exactTime(due)}` : `Was due ${exactTime(due)}, not in your notifications`)
      setExact((await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted' ? 'Yes' : 'Not yet')
    } catch {
      setExact('Only on a phone')
    }
  }
  useEffect(() => {
    void refresh()
    // Back from the phone's settings: show what changed there
    const back = () => { if (!document.hidden) void refresh() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  /** minutes = 0: show it right away, without an alarm */
  async function remind(minutes: number) {
    setBusy(true)
    try {
      if ((await LocalNotifications.requestPermissions()).display !== 'granted') return toast('Notifications are off. Turn them on for AnoYun in your phone’s settings.')
      // Before choosing the time, so minutes spent in the phone's settings don't count
      if (minutes && (await LocalNotifications.checkExactNotificationSetting()).exact_alarm !== 'granted') await LocalNotifications.changeExactNotificationSetting()
      await makeChannel()
      const at = new Date(Date.now() + minutes * 60_000)
      const at12 = exactTime(at.getTime())
      await LocalNotifications.schedule({
        notifications: [{
          id: TEST_ID, channelId: CHANNEL, title: 'It works!',
          body: minutes ? `This test reminder was set for ${at12}.` : 'Your phone can show AnoYun’s notifications.',
          ...(minutes && { schedule: { at, allowWhileIdle: true } }),
        }],
      })
      if (!minutes) return
      const { used } = await AlarmClock.use({ id: TEST_ID, at: at.getTime() })
      toast(used ? `Set for ${at12} with the alarm clock timer.` : `Set for ${at12}, but it may come late: the alarm clock timer was not used.`, undefined, 6000)
    } catch (e) {
      toast(`Could not set the reminder: ${(e as Error).message}`, undefined, 8000)
    } finally {
      setBusy(false)
      void refresh()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="App test" subtitle="Temporary page for checking the app on your phone" />

      <section className="card space-y-3">
        <h2 className="font-bold">Reminder</h2>
        <p className="muted text-sm">Try these from top to bottom. You should see “It works!” each time.</p>
        <Row label="Notifications allowed" value={allowed} />
        <Row label="On-time alarms allowed" value={exact} />
        <Row label="Last test" value={last} />
        <button disabled={busy} onClick={() => remind(0)} className="btn-ghost w-full">1. Show one now</button>
        <button disabled={busy} onClick={() => remind(1)} className="btn-ghost w-full">2. In 1 minute, leave the app open</button>
        <button disabled={busy} onClick={() => remind(2)} className="btn-primary w-full">3. In 2 minutes, then close the app</button>
      </section>

      <SqliteCard />

      <section className="card space-y-3">
        <h2 className="font-bold">Your notes</h2>
        <Row label="Protected from auto-delete" value={kept === null ? '…' : kept ? 'Yes' : 'No'} />
      </section>

      <section className="card space-y-3">
        <h2 className="font-bold">This version</h2>
        <Row label="Build" value={BUILD} />
        <Row label="Phone" value={PHONE ? `${PHONE[2] ?? 'Unknown'}, Android ${PHONE[1]}` : 'Not Android'} />
        <Row label="Browser engine" value={navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? 'Unknown'} />
      </section>
    </div>
  )
}

const ms = (n: number) => (n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} seconds`)

/** Phase 2A: the new database, before any screen uses it */
function SqliteCard() {
  const [count, setCount] = useState<number | null>(null)
  const [result, setResult] = useState<SqliteResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function run(work: () => Promise<unknown>) {
    setBusy(true)
    setProblem('')
    try {
      await work()
      setCount(await countTestNotes())
    } catch (e) {
      setProblem((e as Error).message || String(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { void run(async () => {}) }, [])

  return (
    <section className="card space-y-3">
      <h2 className="font-bold">New database (SQLite)</h2>
      <p className="muted text-sm">Saves {TEST_NOTES.toLocaleString('en-US')} made-up notes in a separate place. Your own notes are not touched.</p>
      <Row label="Test notes saved" value={count === null ? '…' : count.toLocaleString('en-US')} />
      {result && <>
        <Row label="Save them all" value={ms(result.save)} />
        <Row label="Read them all" value={ms(result.read)} />
        <Row label="Find one week" value={ms(result.search)} />
        <Row label="Came back the same" value={result.same ? 'Yes' : 'No'} />
        <Row label="Failed save undone" value={result.undone ? 'Yes' : 'No'} />
      </>}
      {problem && <p className="text-sm font-medium text-red-600 dark:text-red-400">{problem}</p>}
      <button disabled={busy} onClick={() => run(async () => { setResult(null); setResult(await runSqliteTest()) })} className="btn-primary w-full">{busy ? 'Working…' : 'Test the new database'}</button>
      <button disabled={busy || !count} onClick={() => run(async () => { await clearTestNotes(); setResult(null) })} className="btn-ghost w-full">Delete the test notes</button>
    </section>
  )
}
