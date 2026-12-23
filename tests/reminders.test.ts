/** Reminders: when each kind comes, and that what the phone has waiting always follows what is saved. */
import assert from 'node:assert/strict'
import { test, mock } from 'node:test'
import './resolve.ts'
import { DatabaseSync } from 'node:sqlite'
import { folder, sqlOf } from './fakes.ts'
import type { Reminder } from '../src/lib/reminderPlan.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */

const { planReminders, changes, idOf, printOf, MOST, DEFAULT_REMINDERS } = await import('../src/lib/reminderPlan.ts')
const { db } = await import('../src/db.ts')
const { sqliteDisk } = await import('../src/lib/sqliteDisk.ts')
const store = await import('../src/lib/planStore.ts')
const checkin = await import('../src/lib/checkin.ts')

const at = (s: string) => new Date(s).getTime()
const NOW = at('2026-03-10T10:00')
const OLD = at('2026-03-01T09:00')
const none = { tasks: [], events: [], checkins: [], debts: [], parking: [], notes: [], checkinPrefs: { on: false } }
const task = (o: any) => ({ id: 't', memoryId: 'm', text: 'Send slides', owner: 'me', createdAt: OLD, updatedAt: OLD, ...o })
const event = (o: any) => ({ id: 'e', memoryId: 'm', what: 'Dentist', createdAt: OLD, updatedAt: OLD, ...o })
const plan = (o: any, now = NOW) => planReminders({ ...none, ...o } as any, now)
const when = (l: Reminder[]) => l.map((r) => [r.key, new Date(r.at).toString().slice(4, 21)])

test('a task or event with a time', () => {
  assert.deepEqual(when(plan({ tasks: [task({ due: '2026-03-10T15:00' })], events: [event({ date: '2026-03-10T14:00' })] })), [['event:e', 'Mar 10 2026 13:00'], ['task:t', 'Mar 10 2026 15:00']])
  const [t] = plan({ tasks: [task({ due: '2026-03-10T15:00', text: 'Send slides (to: Ana)', owner: 'other', person: 'Mark' })], prefs: { taskEarly: 30 } })
  assert.deepEqual([t.title, t.body, t.path, t.exact, t.at], ['Send slides', 'Mark’s task · 3:00 PM', '/tasks?task=t', true, at('2026-03-10T14:30')])
  // Written down when "1 hour before" was already over: at the time itself, not never
  assert.equal(plan({ events: [event({ date: '2026-03-10T10:30', updatedAt: NOW })] })[0].at, at('2026-03-10T10:30'))
  // Already reminded an hour before: opening the app after that must not bring a second one
  const later = plan({ events: [event({ date: '2026-03-10T10:30' })] })
  assert.deepEqual(later.map((r) => r.at), [at('2026-03-10T09:30')])
  assert.equal(changes(later, [], NOW).set.length, 0)
})

test('nothing for what is finished, answered or turned off', () => {
  const due = '2026-03-11T15:00', e = event({ date: due }), rec = (outcome: string, more = {}) => ({ id: 'event:e', kind: 'event', outcome, answeredAt: NOW, day: '2026-03-10', ...more })
  assert.equal(plan({ tasks: [task({ due, done: 5 })] }).length, 0)
  for (const o of ['went', 'missed', 'cancelled']) assert.equal(plan({ events: [e], checkins: [rec(o)] }).length, 0, o)
  assert.equal(plan({ events: [e], checkins: [rec('moved', { moveTo: null })] }).length, 0)
  assert.equal(plan({ events: [e], checkins: [rec('moved', { moveTo: '2026-03-20' })] })[0].at, at('2026-03-20T14:00'))
  assert.equal(plan({ tasks: [task({ due: 'someday' }), task({ id: 'x' })], events: [event({ date: '' })] }).length, 0)
  const every = { tasks: [task({ due }), task({ id: 'd', due: '2026-03-12' })], events: [event({ date: '2026-03-13T10:00', what: 'Dentist' })], debts: [{ id: 'd', personName: 'Ana', direction: 'iOwe', kind: 'money', dueDate: '2026-03-14', settled: false }], parking: [{ id: 'p', createdAt: NOW, timerEnd: NOW + 3_600_000, active: true }] }
  assert.equal(plan(every).length, 5)
  assert.equal(plan({ ...every, prefs: { tasks: false, events: false, debts: false, parking: false } }).length, 0)
})

test('one thing that is both a task and an event reminds once', () => {
  const both = { tasks: [task({ due: '2026-03-11T15:00', text: 'Dentist' })], events: [event({ date: '2026-03-11T15:00' })] }
  assert.deepEqual(plan(both).map((r) => r.key), ['task:t'])
  both.tasks[0].done = 5
  assert.equal(plan(both).length, 0)
})

test('things with only a day come together in the morning', () => {
  const rows = {
    tasks: [task({ due: '2026-03-12' })], events: [event({ date: '2026-03-12' })],
    debts: [{ id: 'd', personName: 'Ana', direction: 'owedToMe', kind: 'item', itemName: 'drill', dueDate: '2026-03-12', settled: false }, { id: 's', personName: 'Ben', direction: 'iOwe', kind: 'money', dueDate: '2026-03-12', settled: true }],
  }
  const [r, ...rest] = plan(rows)
  assert.equal(rest.length, 0)
  assert.deepEqual([r.at, r.title, r.body, r.path, r.exact], [at('2026-03-12T08:00'), '3 things today', 'Send slides, Dentist, Get drill back from Ana', '/tasks', false])
  assert.deepEqual(plan({ debts: [rows.debts[0]], prefs: { hour: 7 } }).map((x) => [x.at, x.title, x.path]), [[at('2026-03-12T07:00'), 'Get drill back from Ana', '/debts?open=d']])
  // For today, written down after 8:00: too late to set
  assert.equal(changes(plan({ tasks: [task({ due: '2026-03-10' })] }), [], NOW).set.length, 0)
})

test('parking', () => {
  const p = (mins: number, o = {}) => plan({ parking: [{ id: 'p', createdAt: NOW, timerEnd: NOW + mins * 60_000, active: true, ...o }] })
  assert.equal(p(60)[0].at, NOW + 50 * 60_000)
  assert.equal(p(60)[0].title, 'Parking time ends at 11:00 AM')
  // A timer of 10 minutes or less: when it ends
  for (const m of [10, 5]) assert.equal(p(m)[0].at, NOW + m * 60_000)
  assert.equal(p(60, { active: false }).length, 0)
  assert.equal(p(60, { timerEnd: undefined }).length, 0)
})

test('a note', () => {
  const m = { id: 'm', text: '', audio: {}, remindAt: at('2026-03-10T15:00') }
  assert.deepEqual(plan({ notes: [m] }).map((r) => [r.key, r.title, r.path]), [['note:m', 'Voice note', '/memory/m']])
  // The AI later finds the same time in it
  assert.deepEqual(plan({ notes: [m], tasks: [task({ due: '2026-03-10T15:00' })] }).map((r) => r.key), ['task:t'])
  assert.equal(plan({ notes: [m], tasks: [task({ due: '2026-03-10T16:00' })] }).length, 2)
})

test('the daily check-in comes only on days with something to check', () => {
  const on = { checkinPrefs: { on: true, hour: 18 }, prefs: { tasks: false, events: false } }
  assert.equal(plan(on).length, 0)
  const rows = { ...on, tasks: [task({ due: '2026-03-12' })] }
  // From its day, while it is still open, for as long as the check-in shows it (7 days)
  const got = plan(rows)
  assert.deepEqual([got[0].at, got.length, got[0].body], [at('2026-03-12T18:00'), 8, '1 thing to check. How did it go?'])
  assert.equal(plan({ ...rows, prefs: { ...on.prefs, checkin: false } }).length, 0)
  // Skipped today: tomorrow again
  const today = { ...on, tasks: [task({ due: '2026-03-10' })], checkins: [{ id: 'task:t', kind: 'task', outcome: 'skip', day: '2026-03-10', answeredAt: NOW }] }
  assert.equal(plan(today)[0].at, at('2026-03-11T18:00'))
  // 7:30 PM is asked about an hour later, so not at 6 PM that day
  assert.equal(plan({ ...on, tasks: [task({ due: '2026-03-10T19:30' })] })[0].at, at('2026-03-11T18:00'))
})

test('no more than the phone allows, soonest first', () => {
  const tasks = Array.from({ length: 300 }, (_, i) => task({ id: `t${i}`, due: `2026-04-${String(28 - (i % 28)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:00` }))
  const list = plan({ tasks })
  assert.equal(list.length, MOST)
  assert.ok(list.every((r, i) => !i || r.at >= list[i - 1].at))
  const ids = new Set(Array.from({ length: 20_000 }, (_, i) => idOf(`task:${i.toString(36)}-${i}`)))
  assert.equal(ids.size, 20_000)
  assert.ok([...ids].every((x) => Number.isInteger(x) && x >= 1000 && x <= 2147483647))
})

/** The phone: what it has waiting, and what it has shown */
function phone() {
  const there = new Map<number, { print: string; at: number; title: string }>()
  const rows = async () => {
    const [s, c] = await Promise.all([db.settings.get('reminders'), db.settings.get('checkin')])
    return { prefs: s?.value, checkinPrefs: c?.value, tasks: await db.tasks.toArray(), events: await db.events.toArray(), checkins: await db.checkins.toArray(), debts: await db.debts.toArray(), parking: await db.parking.toArray(), notes: await db.memories.toArray() } as any
  }
  return {
    there,
    async sync(all = false) {
      const list = planReminders(await rows(), Date.now()), c = changes(list, [...there].map(([id, x]) => ({ id, print: x.print })), Date.now(), all)
      for (const id of c.remove) there.delete(id)
      for (const r of c.set) there.set(idOf(r.key), { print: printOf(r), at: r.at, title: r.title })
      return c.set.length + c.remove.length
    },
    titles: () => [...there.values()].sort((a, b) => a.at - b.at).map((x) => x.title),
  }
}

test('what the phone has waiting follows every change, and Undo', async (t) => {
  mock.timers.enable({ apis: ['Date'], now: NOW })
  t.after(() => mock.timers.reset())
  const sql = sqlOf(new DatabaseSync(':memory:'))
  db.disk = sqliteDisk(async () => sql, async () => {}, folder()) as any
  await db.settings.put({ key: 'checkin', value: { on: false } })
  const p = phone(), note = { id: 'm', createdAt: OLD, updatedAt: OLD, date: '2026-03-01', text: 'x', photos: [], tags: [], peopleIds: [] }
  await db.memories.put(note as any)
  await db.tasks.put(task({ due: '2026-03-10T15:00' }) as any)
  await db.events.put(event({ date: '2026-03-11T15:00' }) as any)
  await p.sync()
  assert.deepEqual(p.titles(), ['Send slides', 'Dentist'])
  assert.equal(await p.sync(), 0) // nothing changed: the phone is left alone
  assert.equal(await p.sync(true), 2) // a new start sets them again

  await store.setTaskDone('t', true); await p.sync()
  assert.deepEqual(p.titles(), ['Dentist'])
  await store.setTaskDone('t', false); await p.sync()
  assert.deepEqual(p.titles(), ['Send slides', 'Dentist'])

  await store.patchTask('t', () => ({ due: '2026-03-12T09:00', text: 'Send the slides' })); await p.sync()
  assert.deepEqual([...p.there.values()].map((x) => x.at).sort(), [at('2026-03-11T14:00'), at('2026-03-12T09:00')])

  const undo = await store.deletePlan('task', 't'); await p.sync()
  assert.deepEqual(p.titles(), ['Dentist'])
  await undo(); await p.sync()
  assert.deepEqual(p.titles(), ['Dentist', 'Send the slides'])

  const card = { key: 'event:e', kind: 'event', text: 'Dentist', memoryId: 'm', due: '2026-03-11T15:00', ready: 0, overdue: false } as const
  const answer = await checkin.answer(card, 'moved', '2026-03-20'); await p.sync()
  assert.equal(p.there.get(idOf('event:e'))!.at, at('2026-03-20T14:00'))
  await checkin.undoAnswer(answer); await p.sync()
  assert.equal(p.there.get(idOf('event:e'))!.at, at('2026-03-11T14:00'))

  const back = await store.deleteMemory('m'); await p.sync()
  assert.deepEqual(p.titles(), [])
  await back(); await p.sync()
  assert.deepEqual(p.titles(), ['Dentist', 'Send the slides'])

  // Shown at 9:00 and still in the notifications: it stays while the task is open, and goes when it is done
  mock.timers.setTime(at('2026-03-12T09:05'))
  assert.equal(await p.sync(), 0)
  assert.ok(p.there.has(idOf('task:t')))
  await store.setTaskDone('t', true); await p.sync()
  assert.ok(!p.there.has(idOf('task:t')))

  await db.settings.put({ key: 'reminders', value: { ...DEFAULT_REMINDERS, events: false } }); await p.sync()
  assert.deepEqual(p.titles(), [])
  // Someone else's notification (the App test page) is never touched
  assert.deepEqual(changes([], [{ id: 1 }], NOW).remove, [])
})
