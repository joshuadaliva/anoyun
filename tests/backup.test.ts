/* eslint-disable @typescript-eslint/no-explicit-any */
/** Backups: the app and the website can open each other's files, and a bad file or a full phone never costs you anything. */
import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import Dexie from 'dexie'
import { readBackup, writeBackup } from '../src/lib/backupFormat.ts'
import { dropOld, hasNotes, printOf, restoreBackup, saveBackup, takeRows, type BackupFolder } from '../src/lib/backupPlan.ts'
import { LocalDb } from '../src/lib/localDb.ts'
import { StoredFile, toBlob } from '../src/lib/media.ts'
import { sqliteDisk } from '../src/lib/sqliteDisk.ts'
import { folder, sqlOf } from './fakes.ts'

// The app's files import each other without ".ts"
registerHooks({ resolve: (s, c, next) => { try { return next(s, c) } catch (e) { if (s.startsWith('.')) return next(`${s}.ts`, c); throw e } } })
const { moveLegacyPlans } = await import('../src/lib/legacyPlans.ts')

// What the website's library needs from a browser
const g = globalThis as any
g.self = globalThis
g.FileReader = class {
  result: any; onload: any; onloadend: any; private on: any = {}
  addEventListener(n: string, f: any) { this.on[n] = f }
  private give(p: Promise<any>) { p.then((r) => { this.result = r; const e = { target: this }; this.onload?.(e); this.onloadend?.(e); this.on.load?.(e) }) }
  readAsArrayBuffer(b: Blob) { this.give(b.arrayBuffer()) }
  readAsText(b: Blob) { this.give(b.text()) }
  readAsBinaryString(b: Blob) { this.give(b.arrayBuffer().then((r) => Buffer.from(r).toString('latin1'))) }
  abort() {}
}
// It reads an original photo this way: a byte above 127 becomes a letter from F780 to F7FF
g.XMLHttpRequest = class {
  status = 200; responseText = ''
  overrideMimeType(t: string) { assert.match(t, /x-user-defined/) }
  open() {}
  send() { this.responseText = Array.from(ORIGINAL, (b) => String.fromCharCode(b < 128 ? b : 0xf700 + b)).join('') }
}
const { exportDB, importInto } = await import('dexie-export-import')

const TABLES = ['memories', 'people', 'placements', 'parking', 'debts', 'facts', 'tasks', 'events', 'checkins', 'checkTypes', 'settings', 'embeddings']
let n = 0
/** The app's database, new each time */
function app() {
  const sql = sqlOf(new DatabaseSync(':memory:')), files = folder()
  const make = () => {
    const db = new LocalDb(sqliteDisk(async () => sql, async () => {}, files)) as any
    for (const t of TABLES) db[t] = db.table(t, t === 'settings' ? 'key' : 'id')
    return db
  }
  return { db: make(), make, sql, files }
}
/** The website's database, new each time. (The library checks the name inside the file, so it's always this one.) */
async function website() {
  await Dexie.delete('ano-nga-ba-yun')
  const db = new Dexie('ano-nga-ba-yun') as any
  db.version(5).stores(Object.fromEntries(TABLES.map((t) => [t, t === 'settings' ? 'key' : 'id'])))
  return db
}
/** Documents */
function documents() {
  const there = new Map<string, string>()
  const me = {
    there, failAt: Infinity, writes: 0,
    async write(name: string, text: string, start: boolean) { if (++me.writes >= me.failAt) throw new Error('phone full'); there.set(name, (start ? '' : there.get(name)!) + text) },
    async size(name: string) { return new Blob([there.get(name)!]).size },
    async rename(a: string, b: string) { there.set(b, there.get(a)!); there.delete(a) },
    async list() { return [...there].map(([name, t]) => ({ name, size: t.length })) },
    async remove(name: string) { there.delete(name) },
  } satisfies BackupFolder & Record<string, unknown>
  return me
}
const bytes = (size: number, seed = 1) => { const b = new Uint8Array(size); let x = seed; for (let i = 0; i < size; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x >> 16 } return b }
const same = async (m: any, b: Uint8Array, type: string) => { assert.equal(m.type, type); assert.deepEqual(new Uint8Array(await (await toBlob(m)).arrayBuffer()), b) }
const HARD = 'He said "hi" \\ C:\\new\\" [ ] { } , \n é ñ 😀 \u2028 "tableName":"people" $types'

const PHOTO = bytes(5000, 3), BIG = bytes(2_500_001, 7), ORIGINAL = bytes(70_000, 9)
const rows = (blob: (b: Uint8Array, type: string) => any = (b, type) => new Blob([b as any], { type })) => ({
  memories: [
    { id: 'a', createdAt: 1, updatedAt: 1, date: '2026-01-02', text: HARD, photos: [blob(PHOTO, 'image/jpeg'), blob(bytes(1, 5), 'image/png')], audio: blob(BIG, 'audio/webm;codecs=opus'), tags: ['x', HARD], peopleIds: ['p'], ai: { title: HARD, empty: [], none: null } },
    { id: 'b', createdAt: 2, updatedAt: 2, date: '2026-01-03', text: '', photos: [], tags: [], peopleIds: [] },
  ],
  people: [{ id: 'p', name: 'Ana', photo: blob(PHOTO, 'image/jpeg') }],
  facts: [{ id: 'f', label: 'PIN', sensitive: true, value: { iv: 'x', data: 'y' } }],
  debts: [{ id: 'd', amount: 12.5, personId: 'p' }],
  settings: [{ key: 'pin', value: { salt: 's' } }, { key: 'onboarded', value: true }],
})
async function fill(db: any, r: any = rows()) { for (const [t, list] of Object.entries(r)) await db[t].bulkPut(list) }

test('a backup from the website opens in the app', async () => {
  const site = await website()
  const r = rows() as any
  r.memories.push({ id: 'c', createdAt: 3, text: 'original', photos: [new File([ORIGINAL as any], 'IMG.jpg', { type: 'image/jpeg' })], tags: [], peopleIds: [], transcript: undefined, ai: { x: undefined, list: [1, undefined, 2] } })
  await fill(site, r)
  await site.settings.bulkPut([{ key: 'lastBackupAt', value: 5 }, { key: 'geminiApiKey', value: 'website key' }])
  await site.embeddings.put({ id: 'm:a', vector: new Float32Array([1, 2]) })
  for (const prettyJson of [false, true]) {
    const file = await exportDB(site, { prettyJson, filter: (t: string, v: any) => t !== 'embeddings' && v?.key !== 'geminiApiKey' })
    const { db, make, files } = app()
    await db.memories.put({ id: 'before', text: 'old', photos: [], tags: [], peopleIds: [] })
    await db.settings.bulkPut([{ key: 'geminiApiKey', value: 'my key' }, { key: 'lastBackupAt', value: 99 }])
    const got = await restoreBackup(db, file)
    assert.deepEqual(got, { memories: 3, photos: 4, recordings: 1, tasks: 0, events: 0, debts: 1, people: 1, facts: 1 })
    const later = make() // after closing and opening the app
    assert.deepEqual((await later.memories.toArray()).map((m: any) => m.id), ['a', 'b', 'c'])
    const a = await later.memories.get('a'), c = await later.memories.get('c')
    assert.equal(a.text, HARD)
    assert.deepEqual([a.ai, a.tags], [r.memories[0].ai, r.memories[0].tags])
    await same(a.photos[0], PHOTO, 'image/jpeg'); await same(a.photos[1], bytes(1, 5), 'image/png'); await same(a.audio, BIG, 'audio/webm;codecs=opus')
    await same(c.photos[0], ORIGINAL, 'image/jpeg')
    assert.ok(c.photos[0] instanceof StoredFile && !('transcript' in c))
    await same((await later.people.get('p')).photo, PHOTO, 'image/jpeg')
    assert.deepEqual(await later.facts.toArray(), r.facts)
    assert.equal((await later.settings.get('geminiApiKey')).value, 'my key')
    assert.equal((await later.settings.get('lastBackupAt')).value, 99)
    assert.deepEqual((await later.settings.get('pin')).value, { salt: 's' })
    assert.equal(await later.embeddings.count(), 0)
    assert.equal(files.there.size, 5)
  }
  site.close()
})

test('a backup from the app opens in the app and on the website', async () => {
  const { db } = app(), docs = documents()
  await fill(db)
  await db.settings.bulkPut([{ key: 'geminiApiKey', value: 'SECRET-KEY' }, { key: 'lastBackupAt', value: 1 }])
  await db.embeddings.put({ id: 'm:a', vector: new Float32Array([1]) })
  const seen: number[] = []
  const saved = await saveBackup(docs, await takeRows(db), 'manual', 'x', (p) => seen.push(p))
  const text = docs.there.get(saved.name)!
  assert.deepEqual([...docs.there.keys()], ['anoyun-backup-x.json'])
  assert.equal(saved.missing, 0)
  assert.ok(!text.includes('SECRET-KEY') && !text.includes('m:a'))
  assert.ok(docs.writes >= 3 && seen.at(-1) === 1 && seen.every((p, i) => !i || p >= seen[i - 1]))
  const file = new Blob([text])

  const other = app()
  await restoreBackup(other.db, file)
  const later = other.make()
  assert.deepEqual(printable(await later.memories.toArray()), printable(await db.memories.toArray()))
  const a = await later.memories.get('a')
  await same(a.photos[0], PHOTO, 'image/jpeg'); await same(a.audio, BIG, 'audio/webm;codecs=opus')

  const site = await website()
  await importInto(site, file)
  const s = await site.memories.get('a')
  assert.equal(s.text, HARD)
  await same(s.photos[1], bytes(1, 5), 'image/png'); await same(s.audio, BIG, 'audio/webm;codecs=opus')
  assert.equal(await site.people.count(), 1)
  site.close()
})
const printable = (v: any) => JSON.parse(JSON.stringify(v, (_, x) => (x instanceof StoredFile ? [x.type, x.size] : x)))

test('quotes and \\ wherever the 1 MB parts are cut', async () => {
  for (let shift = 0; shift < 12; shift++) {
    const memories = Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, text: 'x'.repeat(shift) + '\\"]}\\\\'.repeat(20_000 + i) }))
    let text = ''
    await writeBackup([{ name: 'memories', key: 'id', rows: memories }], async (t) => { text += t })
    assert.deepEqual((await readBackup(new Blob([text]), ['memories'], async (b) => b)).memories, memories)
  }
})

test('a wrong, damaged or cut-off file changes nothing', async () => {
  const from = app(), docs = documents()
  const small = rows() as any
  delete small.memories[0].audio
  await fill(from.db, small)
  const { name } = await saveBackup(docs, await takeRows(from.db), 'manual', 'x')
  const good = docs.there.get(name)!
  const { db, make, sql } = app()
  await fill(db, { memories: [{ id: 'mine', text: 'keep me', photos: [jpg()], tags: [], peopleIds: [] }] })
  const saves = sql.saves
  const bad: Array<[string, any, RegExp]> = [
    ['empty', '', /not an AnoYun backup/], ['a photo', bytes(3000), /not an AnoYun backup/], ['words', 'hello', /not an AnoYun backup/], ['a list', '[1,2]', /not an AnoYun backup/],
    ['another app', '{"formatName":"dexie","formatVersion":1,"data":{"databaseName":"other","tables":[],"data":[{"tableName":"memories","inbound":true,"rows":[{"id":"z"}]}]}}', /not an AnoYun backup/],
    ['other JSON', '{"a":[{"b":[{"c":[{"d":1}]}]}]}', /not an AnoYun backup/],
    ['a row without its key', good.replace('"id":"b"', '"ix":"b"'), /damaged/],
    ['a broken row', good.replace('"id":"b"', '"id" "b"'), /damaged/],
    ['a broken photo', good.replace(/"data":"..../, '"data":"*!*!'), /damaged/],
  ]
  for (let i = 1; i <= 60; i++) bad.push([`cut at ${i}/61`, good.slice(0, Math.floor((good.length * i) / 61)), /not complete|not an AnoYun backup/])
  bad.push(['the last letter is missing', good.slice(0, -1), /not complete/])
  for (const [what, content, why] of bad) {
    await assert.rejects(restoreBackup(db, new Blob([content])), why, what)
    assert.deepEqual((await db.memories.toArray()).map((m: any) => m.id), ['mine'], what)
  }
  assert.equal(sql.saves, saves, 'the database was never touched')
  assert.equal(await (await toBlob((await make().memories.get('mine')).photos[0])).text(), 'photo')
})
const jpg = () => new Blob(['photo'], { type: 'image/jpeg' })

test('the phone gets full while restoring: nothing changes', async () => {
  const from = app(), docs = documents()
  await fill(from.db)
  const { name } = await saveBackup(docs, await takeRows(from.db), 'manual', 'x')
  const file = new Blob([docs.there.get(name)!])
  const { db, make, sql, files } = app()
  await fill(db, { memories: [{ id: 'mine', text: 'keep me', photos: [jpg()], tags: [], peopleIds: [] }] })
  files.breakNext = true
  await assert.rejects(restoreBackup(db, file), /phone full/)
  sql.breakNext = true
  await assert.rejects(restoreBackup(db, file), /disk full/)
  for (const x of [db, make()]) assert.deepEqual((await x.memories.toArray()).map((m: any) => m.id), ['mine'])
  assert.equal(await (await toBlob((await make().memories.get('mine')).photos[0])).text(), 'photo')
  const saves = sql.saves
  await restoreBackup(db, file)
  assert.equal(sql.saves, saves + 1, 'old out and new in, in one save')
  assert.equal(await make().memories.count(), 2)
  // The next opening removes the old photo and what the failed tries left
  const later = make(); await later.start()
  await later.disk.tidy()
  assert.equal(files.there.size, 4)
  await same((await later.memories.get('a')).audio, BIG, 'audio/webm;codecs=opus')
})

test('a backup that fails leaves no file, and an unfinished one is removed next time', async () => {
  const { db } = app(), docs = documents()
  await fill(db)
  docs.failAt = 3
  await assert.rejects(saveBackup(docs, await takeRows(db), 'manual', 'x'), /phone full/)
  assert.equal(docs.there.size, 0)
  docs.failAt = Infinity
  docs.there.set('anoyun-auto-old.json.part', 'half'); docs.there.set('my own file.part', 'x')
  await saveBackup(docs, await takeRows(db), 'manual', 'y')
  assert.deepEqual([...docs.there.keys()].sort(), ['anoyun-backup-y.json', 'my own file.part'])
})

test('a photo that is gone is left out and counted; the rest is saved', async () => {
  const { db, files } = app(), docs = documents()
  await fill(db)
  files.there.delete((await db.memories.get('a')).photos[0].name)
  const { name, missing } = await saveBackup(docs, await takeRows(db), 'manual', 'x')
  assert.equal(missing, 1)
  const other = app()
  await restoreBackup(other.db, new Blob([docs.there.get(name)!]))
  const a = await other.db.memories.get('a')
  assert.equal(a.photos.length, 1)
  await same(a.photos[0], bytes(1, 5), 'image/png'); await same(a.audio, BIG, 'audio/webm;codecs=opus')
})

test('old automatic backups: keeps 3, never yours, and never drops the only full one', async () => {
  const docs = documents(), names = () => [...docs.there.keys()].sort()
  docs.there.set('anoyun-backup-mine.json', 'x'); docs.there.set('photo.jpg', 'x')
  for (let i = 1; i <= 5; i++) docs.there.set(`anoyun-auto-${i}.json`, 'x'.repeat(100))
  await dropOld(docs)
  assert.deepEqual(names(), ['anoyun-auto-3.json', 'anoyun-auto-4.json', 'anoyun-auto-5.json', 'anoyun-backup-mine.json', 'photo.jpg'])
  for (let i = 6; i <= 9; i++) { docs.there.set(`anoyun-auto-${i}.json`, 'x'); await dropOld(docs) }
  assert.deepEqual(names().filter((x) => x.includes('auto')), ['anoyun-auto-5.json', 'anoyun-auto-7.json', 'anoyun-auto-8.json', 'anoyun-auto-9.json'])
})

test('knows if something changed, and if there is anything to back up', async () => {
  const { db, make } = app()
  await db.settings.put({ key: 'onboarded', value: true }); await db.checkTypes.put({ id: 'x' })
  assert.equal(hasNotes(await takeRows(db)), false)
  await fill(db)
  const now = async (x = db) => printOf(await takeRows(x))
  const first = await now()
  assert.equal(hasNotes(await takeRows(db)), true)
  assert.equal(await now(make()), first, 'the same after opening the app again')
  await db.settings.bulkPut([{ key: 'lastBackupAt', value: 5 }, { key: 'backupPrint', value: first }])
  await db.embeddings.put({ id: 'm:a', vector: new Float32Array([1]) })
  assert.equal(await now(), first)
  await db.memories.update('b', { text: 'x' })
  const second = await now()
  assert.notEqual(second, first)
  await db.memories.update('b', { photos: [jpg()] })
  assert.notEqual(await now(), second)
})

test('a very old backup: tasks and events inside the notes move to their tables', async () => {
  const site = await website()
  await site.memories.put({ id: 'a', createdAt: 1, text: 'x', photos: [], tags: [], peopleIds: [], ai: { title: 't', tasks: [{ text: 'Pay rent', done: true }], dates: [{ date: '2026-02-03', what: 'Dentist' }] } })
  await site.checkins.put({ id: 't:a:pay rent', answer: 'yes' })
  const file = await exportDB(site)
  const { db, make } = app()
  const got = await restoreBackup(db, file, () => moveLegacyPlans(db))
  assert.deepEqual([got.tasks, got.events], [1, 1])
  const later = make(), [task] = await later.tasks.toArray()
  assert.deepEqual([task.text, task.done, task.memoryId], ['Pay rent', true, 'a'])
  assert.deepEqual((await later.memories.get('a')).ai, { title: 't' })
  assert.equal((await later.checkins.toArray())[0].id, `task:${task.id}`)
  site.close()
})
