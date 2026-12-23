import { useEffect, useState } from 'react'
import { LocalNotifications } from '@capacitor/local-notifications'
import { PageHeader } from '../components/ui'
import { requestPersistence, storageInfo } from '../lib/backup'
import { time } from '../lib/format'
import { toast } from '../store'

/** Temporary (phase 1 of docs/mobile-app-plan.md): checks what only a real phone can answer. Only in the mobile app. */
const TEST_ID = 1
const BUILD = (import.meta.env.VITE_BUILD as string | undefined) ?? 'on this computer'

const Row = ({ label, value }: { label: string; value: string }) => (
  <p className="flex justify-between gap-4 text-sm"><span className="muted">{label}</span><b className="text-right">{value}</b></p>
)

export default function AppTest() {
  const [kept, setKept] = useState<boolean | null>(null)
  const [allowed, setAllowed] = useState('…')
  const [exact, setExact] = useState('…')
  const [next, setNext] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh() {
    setKept((await storageInfo()).persisted)
    try {
      setAllowed((await LocalNotifications.checkPermissions()).display === 'granted' ? 'Yes' : 'Not yet')
      const { notifications } = await LocalNotifications.getPending()
      const at = notifications.find((n) => n.id === TEST_ID)?.schedule?.at
      setNext(at ? new Date(at).getTime() : null)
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

  async function remind(minutes: number) {
    setBusy(true)
    try {
      if ((await LocalNotifications.requestPermissions()).display !== 'granted') return toast('Notifications are off. Turn them on for AnoYun in your phone’s settings.')
      const at = new Date(Date.now() + minutes * 60_000)
      const { warning } = await LocalNotifications.schedule({
        notifications: [{ id: TEST_ID, title: 'It works!', body: `This test reminder was set for ${time(at.getTime())}.`, schedule: { at, allowWhileIdle: true } }],
      })
      toast(warning ? `Set for ${time(at.getTime())}, but it may come late: “Alarms & reminders” is off.` : `Set for ${time(at.getTime())}. Close the app now.`, undefined, 6000)
    } catch (e) {
      toast(`Could not set the reminder: ${(e as Error).message}`, undefined, 8000)
    } finally {
      setBusy(false)
      void refresh()
    }
  }

  async function protect() {
    toast(await requestPersistence() ? 'Your notes are protected.' : 'Android said no.')
    void refresh()
  }

  return (
    <div className="space-y-6">
      <PageHeader title="App test" subtitle="Temporary page for checking the app on your phone" />

      <section className="card space-y-3">
        <h2 className="font-bold">Reminder</h2>
        <p className="muted text-sm">Set one, turn on airplane mode, close the app, then wait.</p>
        <Row label="Notifications allowed" value={allowed} />
        <Row label="On-time alarms allowed" value={exact} />
        <Row label="Waiting to show" value={next ? time(next) : 'None'} />
        <div className="grid grid-cols-2 gap-2">
          <button disabled={busy} onClick={() => remind(2)} className="btn-primary">In 2 minutes</button>
          <button disabled={busy} onClick={() => remind(15)} className="btn-ghost">In 15 minutes</button>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-bold">Your notes</h2>
        <Row label="Protected from auto-delete" value={kept === null ? '…' : kept ? 'Yes' : 'No'} />
        {kept === false && <button onClick={protect} className="btn-ghost w-full">Ask Android again</button>}
      </section>

      <section className="card space-y-3">
        <h2 className="font-bold">This version</h2>
        <Row label="Build" value={BUILD} />
        <Row label="Browser engine" value={navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? 'Unknown'} />
      </section>
    </div>
  )
}
