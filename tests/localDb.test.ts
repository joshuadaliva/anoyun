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
import { StoredFile, toBlob, type FileStore } from '../src/lib/media.ts'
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

/** Stands in for the phone's folder (src/lib/files.ts) */
function folder() {
  const there = new Map<string, ArrayBuffer>()
  const me = {
    there, writes: 0, breakNext: false, slow: 0,
    async open() {},
    async write(name: string, content: Blob) {
      me.writes++
      if (me.breakNext) { me.breakNext = false; there.set(name, new ArrayBuffer(1)); throw new Error('phone full') }
      const all = await content.arrayBuffer()
      await new Promise((r) => setTimeout(r, me.slow))
      there.set(name, all)
    },
    async read(name: string) { const f = there.get(name); if (!f) throw new Error('missing'); return f },
    url: (name: string) => `file/${name}`,
    async list() { return [...there.keys()] },
    async remove(name: string) { there.delete(name) },
    async wipe() { there.clear() },
  } satisfies FileStore & Record<string, unknown>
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
  const sql = sqlOf(file), files = folder()
  const make = () => {
    const db = new LocalDb(sqliteDisk(async () => sql, async () => {}, files)) as any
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
  return { dexie, local, sql, files, make, same, sameData }
}
/** A field that is undefined and one that isn't there are the same thing to the app */
const none = () => { throw new Error('there is no file here') }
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
    const db: any = new LocalDb(sqliteDisk(async () => sql, async () => {}, folder()), async () => { times++; await db.settings.bulkAdd([{ key: 'x', value: 1 }]) })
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
  assert.deepEqual(decodeRow(encodeRow({ text: '{"$f32":"AAAA"}' }), none), { text: '{"$f32":"AAAA"}' })
  assert.deepEqual(decodeRow(encodeRow({ text: '{"$file":"a.jpg"}' }), none), { text: '{"$file":"a.jpg"}' })
})

test('a database that cannot open says so, and works once it can', async () => {
  let ok = false
  const disk = { ...sqliteDisk(async () => { if (!ok) throw new Error('locked'); return sqlOf(new DatabaseSync(':memory:')) }, async () => {}, folder()) } satisfies Disk
  const db: any = new LocalDb(disk); db.settings = db.table('settings', 'key')
  await assert.rejects(db.ready(), /locked/); await assert.rejects(db.settings.toArray(), /locked/)
  ok = true
  await db.ready()
  assert.deepEqual(await db.settings.toArray(), [])
})

// ---------- Photos and recordings ----------

const jpg = (text: string) => new Blob([text], { type: 'image/jpeg' })
const text = async (m: any) => (await toBlob(m)).text()

test('photos and recordings become files, and come back the same', async () => {
  const { local, files, make, sql } = both()
  const voice = new Blob(['hello'], { type: 'audio/webm;codecs=opus' })
  await local.notes.add({ id: 'a', photos: [jpg('one'), jpg('two')], audio: voice, tags: [], people: [] })
  const now = await local.notes.get('a')
  assert.ok(now.photos.every((p: any) => p instanceof StoredFile && !p.fresh))
  assert.equal(files.there.size, 3)
  const row = (await sql.query<any>('SELECT data FROM notes'))[0].data
  assert.ok(row.length < 500 && !row.includes('one'), 'the database has only the names')
  const later = await make().notes.get('a')
  assert.deepEqual([await text(later.photos[0]), await text(later.photos[1]), await text(later.audio)], ['one', 'two', 'hello'])
  assert.equal(later.audio.type, 'audio/webm;codecs=opus')
  assert.match(later.audio.name, /\.webm$/)
  assert.match(later.photos[0].name, /\.jpg$/)
  assert.equal(later.photos[0].size, 3)
})

test('changing a note keeps its files, and the same photo is written once', async () => {
  const { local, files } = both()
  const p = jpg('one')
  await local.notes.add({ id: 'a', photos: [p], tags: [], people: [] })
  const was = (await local.notes.get('a')).photos[0]
  await local.notes.update('a', { text: 'x', 'ai.title': 'y' })
  await local.notes.where('id').equals('a').modify((m: any) => { m.photos = [...m.photos, jpg('two')] })
  const now = await local.notes.get('a')
  assert.equal(now.photos[0], was) // the Edit screen compares with ===
  assert.equal(files.writes, 2)
  await local.taps.put({ id: 't', photo: p })
  assert.equal((await local.taps.get('t')).photo, was)
  assert.equal(files.writes, 2)
})

test('a photo can be shown while it is still being written', async () => {
  const { local, files } = both()
  files.slow = 30
  await local.notes.count()
  const saving = local.notes.add({ id: 'a', photos: [jpg('one')], tags: [], people: [] })
  await new Promise((r) => setTimeout(r, 5))
  const now = await local.notes.get('a')
  assert.ok(now.photos[0].fresh)
  assert.equal(await text(now.photos[0]), 'one')
  await saving
  assert.equal(now.photos[0].fresh, undefined)
  assert.equal(await text(now.photos[0]), 'one')
})

test('the file fails: no note, a clear error, and trying again works', async () => {
  const { local, files, make } = both()
  const told: unknown[] = []; local.onSaveError = (e: unknown) => told.push(e)
  const m = { id: 'a', photos: [jpg('one')], tags: [], people: [] }
  files.breakNext = true
  await assert.rejects(local.notes.add(m), /phone full/)
  assert.equal(await local.notes.get('a'), undefined)
  assert.equal(await make().notes.get('a'), undefined)
  assert.equal(told.length, 1)
  await local.notes.add(m)
  assert.equal(await text((await make().notes.get('a')).photos[0]), 'one')
})

test('the row fails after the file: no note, and the file is removed later', async () => {
  const { local, files, sql, make } = both()
  await local.notes.count()
  sql.breakNext = true
  await assert.rejects(local.notes.add({ id: 'a', photos: [jpg('one')], tags: [], people: [] }), /disk full/)
  assert.equal(files.there.size, 1)
  assert.equal(await local.disk.tidy(), 0) // not yet: it may be tried again
  const later = make(); await later.ready()
  assert.equal(await later.disk.tidy(), 1)
  assert.equal(files.there.size, 0)
})

test('Undo after a delete still has the photos; the next start removes files nobody uses', async () => {
  const { local, files, make } = both()
  await local.notes.bulkAdd(['a', 'b', 'c'].map((id) => ({ id, photos: [jpg(id)], tags: [], people: [] })))
  await local.taps.put({ id: 'spot', photo: jpg('spot') })
  const again = make(); await again.ready()
  const gone = await again.notes.get('a')
  await again.notes.delete('a')
  assert.equal(await again.disk.tidy(), 0)
  await again.notes.add(gone)
  assert.equal(await text((await again.notes.get('a')).photos[0]), 'a')
  await again.notes.delete('b')
  await again.notes.update('c', { photos: [] })
  const last = make(); await last.ready()
  assert.equal(await last.disk.tidy(), 2)
  assert.equal(files.there.size, 2)
  assert.equal(await text((await last.notes.get('a')).photos[0]), 'a')
  assert.equal(await text((await last.taps.get('spot')).photo), 'spot')
})

test('cleaning up while a photo is being saved never removes it', async () => {
  const { local, files, make } = both()
  await local.notes.add({ id: 'old', photos: [jpg('old')], tags: [], people: [] })
  await local.notes.delete('old')
  for (let i = 0; i < 25; i++) {
    const db = make(); await db.ready(); await db.notes.count()
    files.slow = i % 5
    const save = new Promise((r) => setTimeout(r, i % 7)).then(() => db.notes.add({ id: `n${i}`, photos: [jpg(`p${i}`)], tags: [], people: [] }))
    await Promise.all([save, db.disk.tidy()])
    assert.equal(await text((await make().notes.get(`n${i}`)).photos[0]), `p${i}`)
  }
  assert.equal(files.there.size, 25)
})

test('cleaning up keeps a photo whose file is written but whose note is not saved yet', async () => {
  const { files, sql, make } = both()
  const db = make(); await db.ready(); await db.notes.count()
  const { list } = files, { save } = sql
  let letGo = () => {}, saving: Promise<unknown> = Promise.resolve()
  sql.save = async (...a: Parameters<typeof save>) => { await new Promise<void>((r) => { letGo = r }); return save.apply(sql, a) }
  files.list = async () => { // the photo arrives while the folder is being read
    saving = db.notes.add({ id: 'a', photos: [jpg('one')], tags: [], people: [] })
    while (!files.there.size) await new Promise((r) => setTimeout(r, 1))
    return list()
  }
  assert.equal(await db.disk.tidy(), 0)
  letGo(); await saving
  sql.save = save
  assert.equal(await text((await make().notes.get('a')).photos[0]), 'one')
})

test('if the database cannot be read, the cleanup removes nothing', async () => {
  const { local, files, sql, make } = both()
  await local.notes.add({ id: 'a', photos: [jpg('one')], tags: [], people: [] })
  const again = make(); await again.ready()
  sql.query = async () => { throw new Error('cannot read') }
  await assert.rejects(again.disk.tidy(), /cannot read/)
  assert.equal(files.there.size, 1)
})

test('delete all data also deletes the files', async () => {
  const { local, files } = both()
  await local.notes.add({ id: 'a', photos: [jpg('one')], tags: [], people: [] })
  await local.delete()
  assert.equal(files.there.size, 0)
})
