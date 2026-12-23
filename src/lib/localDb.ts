/**
 * The app's database. Every row is kept in memory, so screens read instantly; every change is also written to the disk
 * (SQLite on the phone, sqliteDisk.ts) before the save counts as done.
 *
 * It has the same commands Dexie had, as far as this app uses them, and gives the same answers (tests/localDb.test.ts).
 *
 * - Rows go in and come out as copies, so changing one you got never changes the database. Photos and recordings are
 *   not copied: they can't change.
 * - A transaction is written completely or not at all. Inside one, only wait for database commands (as with Dexie).
 */

import type { Media } from './media'

export type DiskOp =
  | { table: string; key: string; data: unknown }
  | { table: string; key: string; remove: true }
  | { table: string; clear: true }

/** Where the rows are kept when the app is closed */
export interface Disk {
  open(tables: string[]): Promise<void>
  load(table: string): Promise<object[]>
  /** What `write` gets as `data`. May put saved files in the row in place of new photos. Throws when it can't be saved. */
  encode(row: object): unknown
  /** All or nothing */
  write(ops: DiskOp[]): Promise<void>
  /** Save a photo or recording before its row: gives what to put in the row. Without this, the Blob itself goes in. */
  keep?(blob: Blob): Promise<Media>
  /** Delete everything */
  wipe(): Promise<void>
  /** Remove files no row uses. Gives how many. */
  tidy?(): Promise<number>
}

type Row = Record<string, unknown>
type Key = string | number | Key[]
/** `{ 'ai.title': 'x' }` changes only that part of the row. Undefined removes the field. */
export type Changes<T> = { [K in keyof T]?: T[K] | undefined } & { [path: `${string}.${string}`]: unknown }

const META = '_meta'

function copy<T>(v: T): T {
  if (Array.isArray(v)) return v.map(copy) as T
  if (v === null || typeof v !== 'object') return v
  const proto: unknown = Object.getPrototypeOf(v)
  if (proto !== Object.prototype && proto !== null) return v
  const out: Row = {}
  for (const k of Object.keys(v)) {
    const x = (v as Row)[k]
    if (x !== undefined) out[k] = copy(x)
  }
  return out as T
}

// ---------- The order IndexedDB uses: numbers, then text, then lists. Anything else is not in an index. ----------

const rank = (k: unknown): number => (typeof k === 'number' && !Number.isNaN(k) ? 1 : typeof k === 'string' ? 2 : Array.isArray(k) && k.every((x) => rank(x)) ? 3 : 0)
function compare(a: Key, b: Key): number {
  const by = rank(a) - rank(b)
  if (by) return by
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = compare(a[i], b[i])
      if (c) return c
    }
    return a.length - b.length
  }
  return a < b ? -1 : a > b ? 1 : 0
}

/** The values a row has in an index. `[a+b]` = both fields together; a list (tags) counts once for each thing in it. */
function indexValues(row: Row, index: string): Key[] {
  if (index.startsWith('[')) {
    const all = index.slice(1, -1).split('+').map((f) => row[f])
    return rank(all) ? [all as Key] : []
  }
  const v = row[index]
  if (Array.isArray(v)) return [...new Set(v)].filter((x) => rank(x)) as Key[]
  return rank(v) ? [v as Key] : []
}

function setPath(row: Row, path: string, value: unknown) {
  const dot = path.indexOf('.')
  if (dot < 0) {
    if (value === undefined) delete row[path]
    else row[path] = copy(value)
    return
  }
  const first = path.slice(0, dot)
  if (row[first] === null || typeof row[first] !== 'object') row[first] = {}
  setPath(row[first] as Row, path.slice(dot + 1), value)
}

// ---------- Screens that refresh themselves ----------

/** The queries running right now, and the tables each one has read so far */
const watching = new Set<Set<AnyTable>>()
const live = new Set<{ tables: Set<AnyTable>; again: () => void }>()

type Observer<T> = { next?: (v: T) => void; error?: (e: unknown) => void }

/** Runs the query, and again each time a table it read changes */
export function liveQuery<T>(query: () => T | Promise<T>) {
  return {
    subscribe(to: Observer<T> | ((v: T) => void), onError?: (e: unknown) => void) {
      const { next, error }: Observer<T> = typeof to === 'function' ? { next: to, error: onError } : to
      let closed = false, running = false, stale = false
      const me = { tables: new Set<AnyTable>(), again: () => { void run() } }
      async function run() {
        if (running) { stale = true; return }
        running = true
        do {
          stale = false
          // Queries running at the same time also count each other's tables: a refresh too many, never one too few
          const read = new Set<AnyTable>()
          me.tables = read
          watching.add(read)
          try {
            const v = await query()
            if (!closed && !stale) next?.(v)
          } catch (e) {
            if (!closed && !stale) error?.(e)
          } finally {
            watching.delete(read)
          }
        } while (stale && !closed)
        running = false
      }
      live.add(me)
      void run()
      return { unsubscribe() { closed = true; live.delete(me) } }
    },
  }
}

// ---------- Tables ----------

/** Changes made together: what to write, and how to take them back */
interface Batch {
  ops: DiskOp[]
  undo: Array<{ table: AnyTable; key: string; before: Row | undefined; after: Row | undefined }>
  /** Transactions started inside this one */
  inner: Promise<unknown>[]
  failed: { error: unknown } | null
}
const newBatch = (): Batch => ({ ops: [], undo: [], inner: [], failed: null })

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTable = Table<any, any>

export class Table<T extends object, K extends keyof T & string> {
  readonly name: string
  readonly keyField: K
  private readonly db: LocalDb
  private rows = new Map<string, Row>()
  private inOrder: Row[] | null = null
  private loading: Promise<void> | null = null
  private loaded = false

  constructor(db: LocalDb, name: string, keyField: K) {
    this.db = db
    this.name = name
    this.keyField = keyField
  }

  /** @internal Read the rows from the disk, once */
  load(): Promise<void> {
    return (this.loading ??= this.db.start().then(() => this.db.disk.load(this.name)).then((rows) => {
      for (const r of rows as Row[]) this.rows.set(r[this.keyField] as string, r)
      this.inOrder = null
      this.loaded = true
    }).catch((e: unknown) => { this.loading = null; throw e }))
  }

  /** @internal All rows by key. Not copies: never change or hand them out. */
  async all(): Promise<Row[]> {
    for (const w of watching) w.add(this)
    if (!this.loaded) await this.load()
    return (this.inOrder ??= [...this.rows.values()].sort((a, b) => compare(a[this.keyField] as string, b[this.keyField] as string)))
  }

  /** @internal */
  set(key: string, row: Row | undefined) {
    const known = this.rows.has(key)
    if (row) this.rows.set(key, row)
    else this.rows.delete(key)
    // The same row in the same place keeps the order; a new or removed one doesn't
    if (known && row && this.inOrder) {
      const at = this.placeOf(key)
      if (at >= 0) { this.inOrder = this.inOrder.slice(); this.inOrder[at] = row; return } // a new list: a query may still be using the old one
    }
    this.inOrder = null
  }
  private placeOf(key: string) {
    const list = this.inOrder!
    let from = 0, to = list.length - 1
    while (from <= to) {
      const mid = (from + to) >> 1
      const c = compare(list[mid][this.keyField] as string, key)
      if (!c) return mid
      if (c < 0) from = mid + 1
      else to = mid - 1
    }
    return -1
  }
  /** @internal */
  current(key: string) { return this.rows.get(key) }

  /** @internal */
  async change<R>(work: (b: Batch) => R): Promise<R> {
    if (!this.loaded) await this.load()
    return this.db.change(work)
  }
  /** @internal */
  write(b: Batch, row: T, how: 'put' | 'add' = 'put'): string {
    const next = copy(row) as Row
    const key = next[this.keyField]
    if (typeof key !== 'string') throw new Error(`${this.name}: a row needs "${this.keyField}"`)
    const before = this.rows.get(key)
    if (how === 'add' && before) throw new Error(`${this.name}: "${key}" is already there`)
    const data = this.db.disk.encode(next)
    b.ops.push({ table: this.name, key, data })
    b.undo.push({ table: this, key, before, after: next })
    this.set(key, next)
    return key
  }
  /** @internal */
  remove(b: Batch, key: string) {
    const before = this.rows.get(key)
    if (!before) return
    b.ops.push({ table: this.name, key, remove: true })
    b.undo.push({ table: this, key, before, after: undefined })
    this.set(key, undefined)
  }
  /** @internal */
  edit(b: Batch, key: string, changes: Changes<T> | ((row: T) => void)) {
    const now = this.rows.get(key)
    if (!now) return 0
    const next = copy(now)
    if (typeof changes === 'function') changes(next as T)
    else for (const path of Object.keys(changes)) setPath(next, path, (changes as Row)[path])
    if (next[this.keyField] !== key) throw new Error(`${this.name}: "${this.keyField}" can't be changed`)
    this.write(b, next as T)
    return 1
  }

  // --- Reading ---
  async get(key: T[K] | undefined): Promise<T | undefined> {
    for (const w of watching) w.add(this)
    if (!this.loaded) await this.load()
    return copy(this.rows.get(key as string)) as T | undefined
  }
  async bulkGet(keys: T[K][]): Promise<Array<T | undefined>> {
    for (const w of watching) w.add(this)
    if (!this.loaded) await this.load()
    return keys.map((k) => copy(this.rows.get(k as string)) as T | undefined)
  }
  toCollection() { return new Collection<T, K>(this, async () => this.all()) }
  toArray() { return this.toCollection().toArray() }
  async count() { return (await this.all()).length }
  filter(test: (row: T) => boolean) { return this.toCollection().filter(test) }
  orderBy(index: string) { return this.where(index).all() }
  where(index: string) { return new Where<T, K>(this, index, index === this.keyField) }

  // --- Saving ---
  put(row: T) { return this.change((b) => this.write(b, row) as T[K]) }
  add(row: T) { return this.change((b) => this.write(b, row, 'add') as T[K]) }
  bulkPut(rows: T[]) { return this.change((b) => { for (const r of rows) this.write(b, r) }) }
  bulkAdd(rows: T[]) { return this.change((b) => { for (const r of rows) this.write(b, r, 'add') }) }
  /** How many rows changed: 1, or 0 when it's not there */
  update(key: T[K], changes: Changes<T> | ((row: T) => void)) { return this.change((b) => this.edit(b, key as string, changes)) }
  bulkUpdate(list: Array<{ key: T[K]; changes: Changes<T> }>) { return this.change((b) => list.reduce((n, x) => n + this.edit(b, x.key as string, x.changes), 0)) }
  delete(key: T[K]) { return this.change((b) => this.remove(b, key as string)) }
  bulkDelete(keys: T[K][]) { return this.change((b) => { for (const k of keys) this.remove(b, k as string) }) }
  clear() {
    return this.change((b) => {
      b.ops.push({ table: this.name, clear: true })
      for (const [key, before] of this.rows) b.undo.push({ table: this, key, before, after: undefined })
      this.rows = new Map()
      this.inOrder = null
    })
  }
  /** @internal */
  keyOf(row: Row) { return row[this.keyField] as string }
}

class Where<T extends object, K extends keyof T & string> {
  private readonly table: Table<T, K>
  private readonly index: string
  private readonly isKey: boolean
  constructor(table: Table<T, K>, index: string, isKey: boolean) {
    this.table = table
    this.index = index
    this.isKey = isKey
  }
  private matching(test: (v: Key) => boolean) {
    return new Collection<T, K>(this.table, async () => {
      const rows = await this.table.all()
      if (this.isKey) return rows.filter((r) => test(this.table.keyOf(r)))
      const hits: Array<[Key, Row]> = []
      for (const r of rows) for (const v of indexValues(r, this.index)) if (test(v)) hits.push([v, r])
      return hits.sort((a, b) => compare(a[0], b[0])).map((h) => h[1])
    })
  }
  all() { return this.matching(() => true) }
  equals(v: Key) { return this.matching((x) => compare(x, v) === 0) }
  anyOf(list: Key[]) { return this.matching((x) => list.some((v) => compare(x, v) === 0)) }
  above(v: Key) { return this.matching((x) => compare(x, v) > 0) }
  aboveOrEqual(v: Key) { return this.matching((x) => compare(x, v) >= 0) }
  below(v: Key) { return this.matching((x) => compare(x, v) < 0) }
  belowOrEqual(v: Key) { return this.matching((x) => compare(x, v) <= 0) }
  between(from: Key, to: Key, withFrom = true, withTo = false) {
    return this.matching((x) => {
      const a = compare(x, from), b = compare(x, to)
      return (withFrom ? a >= 0 : a > 0) && (withTo ? b <= 0 : b < 0)
    })
  }
  startsWith(text: string) { return this.matching((x) => typeof x === 'string' && x.startsWith(text)) }
}

export class Collection<T extends object, K extends keyof T & string> {
  private readonly table: Table<T, K>
  private readonly source: () => Promise<Row[]>
  private readonly tests: Array<(row: T) => boolean> = []
  private backwards = false
  private most = Infinity

  constructor(table: Table<T, K>, source: () => Promise<Row[]>) {
    this.table = table
    this.source = source
  }
  filter(test: (row: T) => boolean) { this.tests.push(test); return this }
  reverse() { this.backwards = !this.backwards; return this }
  limit(n: number) { this.most = Math.min(this.most, n); return this }

  private async rows(): Promise<Row[]> {
    let list = await this.source()
    for (const t of this.tests) list = list.filter((r) => t(r as T))
    if (this.backwards) list = [...list].reverse()
    return list.length > this.most ? list.slice(0, this.most) : list
  }
  async toArray() { return (await this.rows()).map((r) => copy(r) as T) }
  async count() { return (await this.rows()).length }
  async first() { return copy((await this.rows())[0]) as T | undefined }
  async last() { return copy((await this.rows()).at(-1)) as T | undefined }
  async primaryKeys() { return (await this.rows()).map((r) => this.table.keyOf(r) as T[K]) }
  /** After reverse(): the biggest first */
  async sortBy(field: keyof T & string) {
    const dir = this.backwards ? -1 : 1
    return (await this.toArray()).sort((a, b) => {
      const x = a[field] as Key, y = b[field] as Key
      return x < y ? -dir : x > y ? dir : 0
    })
  }
  async modify(changes: Changes<T> | ((row: T) => void)) {
    const keys = await this.primaryKeys()
    return this.table.change((b) => keys.reduce((n, k) => n + this.table.edit(b, k as string, changes), 0))
  }
  async delete() {
    const keys = await this.primaryKeys()
    return this.table.change((b) => { for (const k of keys) this.table.remove(b, k as string); return keys.length })
  }
}

// ---------- The database ----------

export class LocalDb {
  /** @internal */
  readonly disk: Disk
  readonly tables: AnyTable[] = []
  /** Called when a save fails (the phone is full, a row that can't be saved) */
  onSaveError: ((e: unknown) => void) | null = null
  private readonly firstTime: () => Promise<unknown>
  private opened: Promise<void> | null = null
  /** The transaction running now. Its commands don't wait for the disk, so nothing else gets a turn in between. */
  private now: Batch | null = null
  private turn: Promise<unknown> = Promise.resolve()
  private disked: Promise<unknown> = Promise.resolve()

  /** firstTime fills a new, empty database */
  constructor(disk: Disk, firstTime: () => Promise<unknown> = async () => {}) {
    this.disk = disk
    this.firstTime = firstTime
  }

  table<T extends object, K extends keyof T & string>(name: string, key: K) {
    const t = new Table<T, K>(this, name, key)
    this.tables.push(t)
    return t
  }

  /** @internal */
  start(): Promise<void> {
    return (this.opened ??= this.disk.open([META, ...this.tables.map((t) => t.name)]).catch((e: unknown) => { this.opened = null; throw e }))
  }

  private isReady: Promise<void> | null = null
  /** Opens the database and fills it the first time. Rejects when it can't be opened. */
  ready(): Promise<void> {
    return (this.isReady ??= (async () => {
      await this.start()
      if ((await this.disk.load(META)).length) return
      // In one go with the note that it's done: closing the app midway can't leave half of it, or do it twice
      await this.transaction('rw', async () => {
        await this.firstTime()
        this.now!.ops.push({ table: META, key: 'made', data: this.disk.encode({ id: 'made', at: Date.now() }) })
      })
    })().catch((e: unknown) => { this.isReady = null; throw e }))
  }

  /** Deletes everything. Reload the page after this. */
  async delete() {
    await this.start()
    await this.disked
    await this.disk.wipe()
  }

  transaction<R>(mode: 'rw' | 'r', ...rest: [...Array<AnyTable | AnyTable[]>, () => Promise<R> | R]): Promise<R>
  async transaction<R>(_mode: string, ...rest: unknown[]): Promise<R> {
    const body = rest.pop() as () => Promise<R> | R
    const outer = this.now
    if (outer) {
      // Inside another one: part of it, and both fail together
      const p = (async () => body())()
      outer.inner.push(p.catch((error: unknown) => { outer.failed ??= { error } }))
      return p
    }
    await Promise.all((rest as Array<AnyTable | AnyTable[]>).flat().map((t) => t.load()))
    // One at a time
    let done!: () => void
    const before = this.turn
    this.turn = new Promise<void>((r) => { done = r })
    await before
    const b = (this.now = newBatch())
    let result: R
    try {
      result = await body()
      for (let i = 0; i < b.inner.length; i++) await b.inner[i]
      if (b.failed) throw b.failed.error
    } catch (e) {
      this.now = null
      this.takeBack(b)
      done()
      throw e
    }
    this.now = null
    done()
    await this.save(b)
    return result
  }

  /** @internal Make changes now: as part of the running transaction, or on their own */
  async change<R>(work: (b: Batch) => R): Promise<R> {
    const b = this.now ?? newBatch()
    const [ops, undo] = [b.ops.length, b.undo.length]
    let result: R
    try {
      result = work(b)
    } catch (e) {
      // Only this command's part (the row before the one that failed)
      const mine = { ...newBatch(), undo: b.undo.splice(undo) }
      b.ops.length = ops
      this.takeBack(mine)
      this.onSaveError?.(e)
      throw e
    }
    if (b !== this.now) await this.save(b)
    return result
  }

  private async save(b: Batch) {
    if (!b.ops.length) return
    this.tell(b)
    // In the order they were made
    const write = this.disked.then(() => this.disk.write(b.ops))
    this.disked = write.catch(() => {})
    try {
      await write
    } catch (e) {
      this.takeBack(b)
      this.onSaveError?.(e)
      throw e
    }
  }

  private takeBack(b: Batch) {
    for (const u of b.undo.reverse()) if (u.table.current(u.key) === u.after) u.table.set(u.key, u.before)
    this.tell(b)
  }

  private tell(b: Batch) {
    const changed = new Set(b.undo.map((u) => u.table))
    if (changed.size) for (const l of [...live]) if ([...changed].some((t) => l.tables.has(t))) l.again()
  }
}
