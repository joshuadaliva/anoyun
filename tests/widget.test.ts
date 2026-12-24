/** Voice notes from the home screen widget: each becomes one note, and none is lost or added twice. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import './resolve.ts'
import { DatabaseSync } from 'node:sqlite'
import { folder, sqlOf } from './fakes.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */

const { db } = await import('../src/db.ts')
const { sqliteDisk } = await import('../src/lib/sqliteDisk.ts')
const { takeWidgetNotes } = await import('../src/lib/widgetNotes.ts')

const START = new Date('2026-03-10T23:58:00').getTime()
const NAME = `${START}-4200.m4a`

const sql = sqlOf(new DatabaseSync(':memory:')), media = folder()
db.disk = sqliteDisk(async () => sql, async () => {}, media) as any

/** The widget's folder with these files */
function fresh(names: string[]) {
  const there = new Map(names.map((n) => [n, `sound of ${n}`]))
  const files = {
    there, stuck: false, unreadable: '',
    list: async () => [...there.keys()],
    read: async (n: string) => { if (n === files.unreadable) throw new Error('unreadable'); return new Blob([there.get(n)!], { type: 'audio/mp4' }) },
    remove: async (n: string) => { if (files.stuck) throw new Error('closed'); there.delete(n) },
  }
  return { files }
}

test.beforeEach(() => db.memories.clear())

test('a recording becomes a note of the moment it was recorded', async () => {
  const { files } = fresh([NAME, 'recording.part'])
  assert.equal(await takeWidgetNotes(files as any), 1)
  const [m, ...more] = await db.memories.toArray()
  assert.equal(more.length, 0)
  assert.deepEqual([m.createdAt, m.date, m.audioDuration, m.transcription, m.aiStatus, m.text], [START, '2026-03-10', 4.2, 'pending', 'pending', ''])
  assert.equal(m.audio!.type, 'audio/mp4')
  assert.equal(new TextDecoder().decode(await m.audio!.arrayBuffer()), `sound of ${NAME}`)
  assert.deepEqual([...files.there.keys()], ['recording.part']) // one still being recorded stays
  assert.equal(await takeWidgetNotes(files as any), 0)
})

test('the app closed before the file was removed: not added twice', async () => {
  const { files } = fresh([NAME])
  files.stuck = true
  await takeWidgetNotes(files as any)
  files.stuck = false
  assert.equal(await takeWidgetNotes(files as any), 0)
  assert.equal(await db.memories.count(), 1)
  assert.equal(files.there.size, 0)
})

test('the phone is full: the recording waits, and is added the next time', async () => {
  const { files } = fresh([NAME])
  media.breakNext = true
  assert.equal(await takeWidgetNotes(files as any), 0)
  assert.equal(files.there.size, 1)
  assert.equal(await takeWidgetNotes(files as any), 1)
  assert.equal(files.there.size, 0)
})

test('one that cannot be read does not hold back the others', async () => {
  const other = `${START + 60_000}-900.m4a`
  const { files } = fresh([NAME, other])
  files.unreadable = NAME
  assert.equal(await takeWidgetNotes(files as any), 1)
  assert.deepEqual([...files.there.keys()], [NAME])
})
