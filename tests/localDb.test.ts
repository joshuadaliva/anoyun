/**
 * The new database layer must answer like Dexie. Each check runs the same commands on both: Dexie (on a stand-in for the
 * browser's database) and LocalDb (on a real SQLite), and compares. Run with: npm run test:db
 */
import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import Dexie from 'dexie'
import { LocalDb, liveQuery, type Disk } from '../src/lib/localDb.ts'
import { decodeRow, encodeRow, sqliteDisk } from '../src/lib/sqliteDisk.ts'
import type { Sql } from '../src/lib/sqlite.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Stands in for the phone's plugin (src/lib/sqlite.ts): same SQL, all or nothing, answers a little later */
function sqlOf(file: DatabaseSync): Sql & { saves: number; breakNext: boolean } {
  const later = () => new Promise((r) => setTimeout(r, 1))
  const me = {
    saves: 0, breakNext: false,
    async query<T>(q: string, v: any[] = []) { await later(); return file.prepare(q).all(...v).map((r) => ({ ...r })) as T[] },
    async save(steps: any[]) {
      await later()
      me.saves++
      file.exec('BEGIN')
      try {
        for (const s of steps) file.prepare(s.statement).run(...(s.values ?? []))
        if (me.breakNext) { me.breakNext = false; throw new Error('disk full') }
        file.exec('COMMIT')
      } catch (e) { file.exec('ROLLBACK'); throw e }
    },
  }
  return me
}

const SCHEMA = {
  notes: 'id, createdAt, date, *people, *tags, status, starred',
  taps: 'id, typeId, at, date, [typeId+date]',
  settings: 'key',
}
let n = 0
function both() {
  const dexie = new Dexie(`t${n++}`) as any
  dexie.version(1).stores(SCHEMA)
  const file = new DatabaseSync(':memory:')
  const sql = sqlOf(file)
  const make = () => {
    const db = new LocalDb(sqliteDisk(async () => sql, async () => {})) as any
    db.notes = db.table('notes', 'id'); db.taps = db.table('taps', 'id'); db.settings = db.table('settings', 'key')
    return db
  }
  const local = make()
  /** Runs on both and compares the answers */
  const same = async (what: string, run: (db: any) => any) => {
    const [a, b] = [await run(dexie), await run(local)]
    assert.deepEqual(plain(b), plain(a), what)
    return b
  }
  /** Everything stored: Dexie, the memory, and what the app would find in SQLite after a restart */
  const sameData = async (what: string) => {
    const again = make()
    for (const t of Object.keys(SCHEMA)) {
      const want = plain(await dexie[t].toArray())
      assert.deepEqual(plain(await local[t].toArray()), want, `${what}: ${t} in memory`)
      assert.deepEqual(plain(await again[t].toArray()), want, `${what}: ${t} on the disk`)
    }
  }
  return { dexie, local, sql, make, same, sameData }
}
/** A field that is undefined and one that isn't there are the same thing to the app */
const plain = (v: any): any => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

let seed = 7
const rnd = (max: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % max
const pick = <T,>(l: T[]) => l[rnd(l.length)]
const words = ['susi', 'Ate Niña', 'Ñ', 'zebra', 'Apple', 'apple', '🔑 key', '', 'a"b', "o'clock", 'line\nbreak', '\\', '{"$f32":"x"}', '￿']
const day = () => `2026-0${1 + rnd(3)}-0${1 + rnd(9)}`
const note = (id: string) => ({
  id, createdAt: 1000 + rnd(30), date: pick([day(), day(), undefined]), text: pick(words), people: [...new Set([pick(words), pick(words)])].slice(0, rnd(3)),
  tags: [pick(words), pick(words)].slice(0, rnd(3)), status: pick(['pending', 'done', undefined, null]), starred: pick([true, false, undefined]),
  ai: pick([undefined, { title: pick(words), handled: ['x'], linked: { a: 1 } }]),
})
const tap = (id: string) => ({ id, typeId: pick(['pill', 'lock']), at: 1000 + rnd(40), date: day() })

async function fill(b: ReturnType<typeof both>) {
  const notes = Array.from({ length: 60 }, (_, i) => note(`n${(i * 37) % 60}`)), taps = Array.from({ length: 60 }, (_, i) => tap(`t${(i * 23) % 60}`))
  for (const db of [b.dexie, b.local]) { await db.notes.bulkPut(notes); await db.taps.bulkAdd(taps); await db.settings.put({ key: 'a', value: { x: [1, null, 'y'] } }) }
}

test('reading and searching', async () => {
  const b = both()
  await fill(b)
  const { same } = b
  const on = (what: string, make: (db: any) => any) => Promise.all([
    same(`${what} toArray`, (db) => make(db).toArray()), same(`${what} reverse`, (db) => make(db).reverse().toArray()),
    same(`${what} count`, (db) => make(db).count()), same(`${what} first`, (db) => make(db).first()), same(`${what} last`, (db) => make(db).last()),
    same(`${what} keys`, (db) => make(db).primaryKeys()), same(`${what} limit`, (db) => make(db).reverse().limit(4).toArray()),
    same(`${what} filter+limit`, (db) => make(db).reverse().filter((r: any) => (r.at ?? r.createdAt) % 2 === 0).limit(3).toArray()),
    same(`${what} filter first`, (db) => make(db).filter((r: any) => (r.at ?? r.createdAt) % 3 === 0).first()),
    same(`${what} sortBy`, (db) => make(db).sortBy(what.startsWith('taps') ? 'at' : 'createdAt')),
    same(`${what} reverse sortBy`, (db) => make(db).reverse().sortBy(what.startsWith('taps') ? 'at' : 'createdAt')),
  ])
  await on('all', (db) => db.notes.toCollection())
  await on('filter', (db) => db.notes.filter((m: any) => !!m.starred))
  for (const i of ['id', 'createdAt', 'date', 'status', 'people', 'tags', 'starred']) await on(`orderBy ${i}`, (db) => db.notes.orderBy(i))
  for (const w of words) {
    await on(`people = ${w}`, (db) => db.notes.where('people').equals(w))
    await on(`tags = ${w}`, (db) => db.notes.where('tags').equals(w))
  }
  await on('status', (db) => db.notes.where('status').equals('pending'))
  await on('anyOf', (db) => db.notes.where('id').anyOf(['n3', 'n9', 'nope', 'n3']))
  await on('startsWith', (db) => db.notes.where('id').startsWith('n1'))
  await on('date between, both ends', (db) => db.notes.where('date').between('2026-01-03', '2026-02-05', true, true))
  await on('createdAt between', (db) => db.notes.where('createdAt').between(1005, 1012, true, false))
  await on('createdAt between, defaults', (db) => db.notes.where('createdAt').between(1005, 1012))
  for (const c of ['above', 'aboveOrEqual', 'below', 'belowOrEqual']) {
    await on(`createdAt ${c}`, (db) => db.notes.where('createdAt')[c](1010))
    await on(`date ${c}`, (db) => db.notes.where('date')[c]('2026-02-04'))
  }
  await on('taps by type', (db) => db.taps.where('typeId').equals('pill'))
  await on('taps type+date', (db) => db.taps.where('[typeId+date]').equals(['pill', '2026-02-03']))
  await on('taps last of type', (db) => db.taps.where('[typeId+date]').between(['pill', ''], ['pill', '￿']))
  await same('get', (db) => db.notes.get('n5'))
  await same('get missing', (db) => db.notes.get('nope'))
  await same('bulkGet', (db) => db.notes.bulkGet(['n5', 'nope', 'n1', 'n5']))
  await same('settings', (db) => db.settings.get('a'))
  await same('count', (db) => db.notes.count())
})

test('saving, in 600 random steps, also after a restart', async () => {
  const b = both()
  await fill(b)
  const id = () => `n${rnd(80)}`
  const step: Array<() => (db: any) => any> = [
    () => { const r = note(id()); return (db) => db.notes.put(r) },
    () => { const r = note(id()); return (db) => db.notes.add(r).catch(() => 'taken') },
    () => { const k = id(), c = { text: pick(words), date: pick([day(), undefined]) }; return (db) => db.notes.update(k, c).then((x: number) => x > 0 ? 'found' : 'none') },
    () => { const k = id(), c = { 'ai.title': pick(words), 'ai.handled': undefined }; return (db) => db.notes.update(k, c).then(() => 0) },
    () => { const k = id(); return (db) => db.notes.delete(k) },
    () => { const k = [id(), id()]; return (db) => db.notes.bulkDelete(k) },
    () => { const r = [note(id()), note(id())]; return (db) => db.notes.bulkPut(r).then(() => 0) },
    () => { const c = [{ key: id(), changes: { starred: true } }, { key: id(), changes: { starred: false, status: undefined } }]; return (db) => db.notes.bulkUpdate(c).then(() => 0) },
    () => { const k = [id(), id(), id()], t = pick(words); return (db) => db.notes.where('id').anyOf(k).modify((m: any) => { m.tags = [...(m.tags ?? []), t] }) },
    () => { const d = day(); return (db) => db.notes.where('date').equals(d).modify({ starred: true }) },
    () => { const p = pick(words); return (db) => db.taps.filter((x: any) => x.at === 1000 + p.length).delete() },
    () => { const r = tap(`t${rnd(90)}`); return (db) => db.taps.put(r) },
    () => { const v = pick([1, null, { a: undefined, b: [1] }, 'x', false]); return (db) => db.settings.put({ key: pick(['a', 'b']), value: v }) },
  ]
  for (let i = 0; i < 600; i++) {
    const run = pick(step)()
    const after = seed
    await b.same(`step ${i}`, (db) => { seed = after; return run(db) })
    if (i % 100 === 99) await b.sameData(`after step ${i}`)
  }
  await b.same('clear', (db) => db.taps.clear())
  await b.sameData('at the end')
})

test('multi-step saves: all or nothing', async () => {
  const b = both()
  await fill(b)
  const { same, sameData } = b
  const go = (db: any, stop: boolean) => db.transaction('rw', db.notes, db.taps, async () => {
    const all = await db.notes.where('status').equals('pending').toArray()
    for (const m of all) await db.notes.update(m.id, { status: 'done' })
    await db.taps.clear()
    await db.taps.bulkPut([tap0, { ...tap0, id: 't-b' }])
    // One transaction inside another
    await db.transaction('rw', db.notes, async () => { await db.notes.put({ id: 'inner', createdAt: 5, people: [], tags: [] }) })
    const [x, y] = await Promise.all([db.taps.count(), db.notes.get('inner')])
    if (stop) throw new Error('stop')
    return [x, y.createdAt]
  })
  const tap0 = { id: 't-a', typeId: 'pill', at: 1, date: '2026-01-01' }
  await same('stopped', (db) => go(db, true).catch((e: Error) => e.message))
  await sameData('nothing changed')
  await same('finished', (db) => go(db, false))
  await sameData('everything changed')
  await same('inner one fails', (db) => db.transaction('rw', db.notes, async () => {
    await db.notes.put({ id: 'outer', createdAt: 5, people: [], tags: [] })
    await db.transaction('rw', db.notes, async () => { await db.notes.delete('inner'); throw new Error('no') })
  }).catch((e: Error) => e.message))
  await sameData('inner failure takes the outer one back')
  await same('many at once, one after the other', async (db) => {
    await db.settings.put({ key: 'n', value: 0 })
    await Promise.all(Array.from({ length: 25 }, () => db.transaction('rw', db.settings, async () => {
      const now = (await db.settings.get('n')).value
      await db.settings.get('a')
      await db.settings.put({ key: 'n', value: now + 1 })
    })))
    return (await db.settings.get('n')).value
  })
  await sameData('counted')
})

test('a transaction is one write', async () => {
  const { local, sql } = both()
  await local.notes.count(); await local.taps.count()
  const before = sql.saves
  await local.transaction('rw', local.notes, local.taps, async () => {
    for (let i = 0; i < 20; i++) { await local.notes.put(note(`x${i}`)); await local.taps.put(tap(`y${i}`)) }
  })
  assert.equal(sql.saves - before, 1)
})

test('when the disk fails, the change is taken back and reported', async () => {
  const { local, sql, make } = both()
  await local.notes.put({ id: 'a', text: 'old', tags: [], people: [] })
  const told: unknown[] = []
  local.onSaveError = (e: unknown) => told.push(e)
  sql.breakNext = true
  await assert.rejects(local.notes.update('a', { text: 'new' }), /disk full/)
  assert.equal((await local.notes.get('a')).text, 'old')
  assert.equal(told.length, 1)
  await local.notes.update('a', { text: 'newer' })
  assert.equal((await make().notes.get('a')).text, 'newer')
  // A failed one must not undo what was saved after it
  sql.breakNext = true
  const first = local.notes.update('a', { text: '1' }), second = local.notes.update('a', { text: '2' })
  await assert.rejects(first); await second
  assert.equal((await local.notes.get('a')).text, '2')
  assert.equal((await make().notes.get('a')).text, '2')
})

test('rows are copies', async () => {
  const { local } = both()
  const mine = { id: 'a', tags: ['x'], people: [] }
  await local.notes.put(mine)
  mine.tags.push('changed')
  const got = await local.notes.get('a')
  assert.deepEqual(got.tags, ['x'])
  got.tags.push('changed')
  ;(await local.notes.toArray())[0].tags.push('changed')
  assert.deepEqual((await local.notes.get('a')).tags, ['x'])
})

test('screens refresh for their own tables only', async () => {
  const { local } = both()
  const wait = () => new Promise((r) => setTimeout(r, 15))
  const seen: number[] = []; let settings = 0
  const sub = liveQuery(() => local.notes.count()).subscribe((v) => seen.push(v))
  await wait()
  const other = liveQuery(() => local.settings.toArray()).subscribe(() => settings++)
  await wait()
  await local.notes.put(note('a')); await wait()
  await local.notes.put(note('b')); await wait()
  await local.taps.put(tap('t')); await wait()
  assert.deepEqual(seen, [0, 1, 2])
  assert.equal(settings, 1)
  // In a stopped transaction the last thing shown is the truth
  await local.transaction('rw', local.notes, async () => { await local.notes.clear(); throw new Error('stop') }).catch(() => {})
  await wait()
  assert.equal(seen.at(-1), 2)
  sub.unsubscribe(); other.unsubscribe()
  const before = seen.length
  await local.notes.put(note('c')); await wait()
  assert.equal(seen.length, before)
})

test('the first start fills the database once', async () => {
  const file = new DatabaseSync(':memory:'), sql = sqlOf(file)
  let times = 0
  const open = () => {
    const db: any = new LocalDb(sqliteDisk(async () => sql, async () => {}), async () => { times++; await db.settings.bulkAdd([{ key: 'x', value: 1 }]) })
    db.settings = db.table('settings', 'key')
    return db
  }
  sql.breakNext = false
  const a = open()
  await a.ready(); await a.settings.delete('x')
  const b = open()
  await b.ready()
  assert.equal(await b.settings.count(), 0)
  assert.equal(times, 1)
})

test('more rows than one page, and the search index', async () => {
  const { local, make } = both()
  const v = new Float32Array([0.1, -2, 3.5])
  await local.notes.bulkPut(Array.from({ length: 4500 }, (_, i) => ({ id: `r${i}`, n: i, v: i === 7 ? v : undefined })))
  const again = make()
  assert.equal(await again.notes.count(), 4500)
  assert.deepEqual((await again.notes.get('r7')).v, v)
  assert.deepEqual(decodeRow(encodeRow({ text: '{"$f32":"AAAA"}' })), { text: '{"$f32":"AAAA"}' })
  assert.throws(() => encodeRow({ photos: [new Blob(['x'])] }))
  await assert.rejects(local.notes.bulkPut([{ id: 'ok' }, { id: 'photo', photos: [new Blob(['x'])] }]))
  assert.equal(await local.notes.get('ok'), undefined)
})

test('a database that cannot open says so, and works once it can', async () => {
  let ok = false
  const disk = { ...sqliteDisk(async () => { if (!ok) throw new Error('locked'); return sqlOf(new DatabaseSync(':memory:')) }, async () => {}) } satisfies Disk
  const db: any = new LocalDb(disk); db.settings = db.table('settings', 'key')
  await assert.rejects(db.ready(), /locked/); await assert.rejects(db.settings.toArray(), /locked/)
  ok = true
  await db.ready()
  assert.deepEqual(await db.settings.toArray(), [])
})
