/**
 * Keeps the reminders waiting on the phone the same as the list lib/reminderPlan.ts makes from what is saved.
 * Android shows them by itself: no internet, and the app can be closed. The only file that talks to the notification plugin
 * (besides the App test page).
 */
import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { create } from 'zustand'
import { db } from '../db'
import { toast, useApp } from '../store'
import type { CheckinPrefs } from './checkin'
import { liveQuery } from './localDb'
import { changes, CHECKIN, DEFAULT_REMINDERS, idOf, planReminders, printOf, whenText, type Reminder, type ReminderPrefs, type ReminderRows } from './reminderPlan'

/** Our own Android code (AlarmClockPlugin.java) */
const AlarmClock = registerPlugin<{
  /** Moves a reminder to the timer that phones don't hold back */
  use(o: { id: number; at: number }): Promise<{ used: boolean }>
  /** This app's notification settings */
  openSettings(): Promise<void>
}>('AlarmClock')

/** The plugin's own channel only adds to the notification list. This one also pops up on the screen (importance 4). */
const CHANNEL = 'reminders'
const onPhone = Capacitor.isNativePlatform()

interface Status {
  /** False in a browser on the computer: no reminders there */
  onPhone: boolean
  /** Notifications are allowed */
  allowed: boolean
  /** Alarms may come on the minute */
  exact: boolean
  /** The next one, and how many are waiting (or would be, once allowed) */
  next: Reminder | null
  count: number
}
export const useReminders = create<Status>(() => ({ onPhone, allowed: true, exact: true, next: null, count: 0 }))

/** Everything the list is made from. All reads start together, so a live query notices every later change. */
async function readRows(): Promise<ReminderRows> {
  const [prefs, checkinPrefs, tasks, events, checkins, debts, parking, notes] = await Promise.all([
    db.settings.get('reminders'), db.settings.get('checkin'), db.tasks.toArray(), db.events.toArray(), db.checkins.toArray(),
    db.debts.toArray(), db.parking.toArray(), db.memories.filter((m) => !!m.remindAt).toArray(),
  ])
  return { prefs: prefs?.value as Partial<ReminderPrefs> | undefined, checkinPrefs: checkinPrefs?.value as Partial<CheckinPrefs> | undefined, tasks, events, checkins, debts, parking, notes }
}

async function readStatus() {
  const { display } = await LocalNotifications.checkPermissions()
  const allowed = display === 'granted' && (await LocalNotifications.areEnabled()).value
  const exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted'
  useReminders.setState({ allowed, exact })
  return { allowed, exact }
}

/** What the last update knew. Empty when the app starts: then every reminder is set again, in case the phone dropped some. */
let armed = ''

async function update() {
  const { allowed, exact } = await readStatus()
  const now = Date.now()
  const plan = planReminders(await readRows(), now)
  const ahead = plan.filter((r) => r.at > now)
  useReminders.setState({ next: ahead[0] ?? null, count: ahead.length })

  const { notifications } = await LocalNotifications.getPending()
  const state = `${allowed} ${exact}`
  const { set, remove } = changes(plan, notifications.map((n) => ({ id: n.id, print: n.extra?.print })), now, armed !== state)
  if (remove.length) {
    // Waiting ones, then the ones already in your notifications
    await LocalNotifications.cancel({ notifications: remove.map((id) => ({ id })) })
    await LocalNotifications.removeDeliveredNotificationsById({ ids: remove })
  }
  if (allowed && set.length) {
    await LocalNotifications.schedule({
      notifications: set.map((r) => ({
        id: idOf(r.key), channelId: CHANNEL, title: r.title, body: r.body, largeBody: r.body,
        schedule: { at: new Date(r.at), allowWhileIdle: true },
        // Asking for an exact one without permission would open the phone's settings by itself
        isExactNotification: exact,
        // `at` and `exact` are also read by RemindersAfterRestart.java
        extra: { path: r.path, print: printOf(r), at: r.at, exact: r.exact },
      })),
    })
    if (exact) for (const r of set) if (r.exact) await AlarmClock.use({ id: idOf(r.key), at: r.at })
  }
  armed = state
}

let running: Promise<void> | null = null, again = false
/** One update at a time. A change during one means another one after it. */
export function syncReminders(): Promise<void> {
  if (!onPhone) return Promise.resolve()
  if (running) { again = true; return running }
  running = (async () => {
    do {
      again = false
      try { await update() } catch (e) { armed = ''; console.error('Could not set the reminders', e) }
    } while (again)
    running = null
  })()
  return running
}

let openPage: (path: string) => void = () => {}

/** Once, when the app starts. `open` goes to a page. */
export function startReminders(open: (path: string) => void) {
  openPage = open
  if (!onPhone) return
  // Also when the tap is what opened the app: the plugin keeps it until someone listens
  void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    const path = notification.extra?.path as string | undefined
    if (path === CHECKIN) useApp.getState().setCheckinOpen(true)
    else if (path) open(path)
  })
  let timer = 0
  const now = () => { clearTimeout(timer); timer = 0; void syncReminders() }
  LocalNotifications.createChannel({ id: CHANNEL, name: 'Reminders', description: 'Tasks, events and other reminders', importance: 4, visibility: 0, vibration: true })
    .catch((e: unknown) => console.error('Could not make the notification channel', e))
    .finally(() => liveQuery(readRows).subscribe(() => { clearTimeout(timer); timer = window.setTimeout(now, 400) }, (e) => console.error('Could not read the reminders', e)))
  // Leaving right after a change: set it before the app sleeps. Coming back: a new day, or something changed in the phone's settings.
  document.addEventListener('visibilitychange', () => { if (!document.hidden || timer) now() })
}

/** The next step to get reminders: allow notifications, then alarms on the minute. True when notifications are allowed. */
export async function allowReminders(): Promise<boolean> {
  if (!onPhone) return false
  const { allowed, exact } = await readStatus()
  if (!allowed) {
    const asked = Date.now()
    const { display } = await LocalNotifications.requestPermissions()
    // Answered at once = Android didn't ask you. It doesn't after two refusals, or when they were turned off in the phone's settings.
    if (Date.now() - asked < 400 && !(display === 'granted' && (await LocalNotifications.areEnabled()).value)) await AlarmClock.openSettings().catch(() => toast('Notifications are off. Turn them on for AnoYun in your phone’s settings.', undefined, 6000))
  } else if (!exact) await LocalNotifications.changeExactNotificationSetting()
  await syncReminders()
  return useReminders.getState().allowed
}

const KINDS = { task: 'tasks', event: 'events', debt: 'debts', parking: 'parking' } as const

/** "Remind me" was tapped: says when it will, or why not. `about` is like "task:<id>", `change` lets you pick another time. */
export async function tellReminder(about: string, change?: () => void) {
  const change_ = (label: string) => (change ? { label, run: change } : undefined)
  if (onPhone && !useReminders.getState().allowed && !(await allowReminders())) {
    return toast('No reminder: notifications are off for AnoYun.', { label: 'Settings', run: () => openPage('/settings') }, 6000)
  }
  const rows = await readRows()
  const kind = KINDS[about.slice(0, about.indexOf(':')) as keyof typeof KINDS]
  if (kind && !{ ...DEFAULT_REMINDERS, ...rows.prefs }[kind]) {
    return toast(`Reminders for ${kind} are off.`, { label: 'Settings', run: () => openPage('/settings') }, 6000)
  }
  const now = Date.now(), r = planReminders(rows, now).find((x) => x.at > now && x.about.includes(about))
  if (r) toast(`You’ll be reminded ${whenText(r.at)}.`, change_('Change'), 5000)
  else toast('Its reminder time has passed.', change_('Pick a time'), 5000)
}
