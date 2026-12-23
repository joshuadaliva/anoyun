/**
 * Keeps the database's rows in SQLite: one table each, with the row's key and the whole row as text (JSON).
 * Photos and recordings are files. The file is always written before the row that has it, so if the app is closed midway
 * the worst that can happen is a file nobody uses, and `tidy` removes those.
 */
import type { Disk } from './localDb'
// With its ending, so Node can run the tests (npm run test:db)
import { fileNameFor, StoredFile, type FileStore } from './media.ts'
import type { Sql } from './sqlite'

/** Rows read at a time, so a big table never has to cross from Android in one piece */
const PAGE = 2000

const toText = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const toBytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

/** The search index is made of lists of numbers: text keeps them small */
export function encodeRow(row: object): string {
  return JSON.stringify(row, (_, v: unknown) => {
    if (v instanceof Float32Array) return { $f32: toText(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) }
    if (v instanceof StoredFile) return { $file: v.name, type: v.type, size: v.size }
    if (v instanceof Blob) throw new Error('A photo or recording was not turned into a file')
    return v
  })
}
export function decodeRow(text: string, file: (name: string, type: string, size: number) => StoredFile): object {
  if (!text.includes('"$f32"') && !text.includes('"$file"')) return JSON.parse(text) as object
  return JSON.parse(text, (_, v: unknown) => {
    if (v === null || typeof v !== 'object') return v
    const { $f32, $file, type, size } = v as { $f32?: unknown; $file?: unknown; type: string; size: number }
    if (typeof $f32 === 'string') return new Float32Array(toBytes($f32).buffer)
    return typeof $file === 'string' ? file($file, type, size) : v
  }) as object
}

/** What `encode` gives to `write` */
interface Encoded { text: string; files: StoredFile[] }

export function sqliteDisk(connect: () => Promise<Sql>, remove: () => Promise<void>, files: FileStore): Disk {
  let sql: Sql
  let all: string[] = []
  /** Every file seen since the app opened. Undo may still bring back a deleted one, so `tidy` never touches these. */
  const known = new Map<string, StoredFile>()
  /** A photo saved twice is one file */
  const made = new WeakMap<Blob, StoredFile>()
  function fileOf(blob: Blob) {
    let f = made.get(blob)
    if (!f) {
      f = new StoredFile(files, fileNameFor(crypto.randomUUID(), blob.type), blob.type, blob.size, blob)
      made.set(blob, f)
      known.set(f.name, f)
    }
    return f
  }
  function found(name: string, type: string, size: number) {
    let f = known.get(name)
    if (!f) known.set(name, (f = new StoredFile(files, name, type, size)))
    return f
  }
  /** Puts a StoredFile in place of each Blob, and lists the ones that still have to be written */
  function swap(v: unknown, toWrite: StoredFile[]): unknown {
    if (v instanceof Blob) v = fileOf(v)
    if (v instanceof StoredFile) { if (v.fresh) toWrite.push(v); return v }
    if (Array.isArray(v)) v.forEach((x, i) => { v[i] = swap(x, toWrite) })
    else if (v !== null && typeof v === 'object' && !ArrayBuffer.isView(v)) for (const [k, x] of Object.entries(v)) if (typeof x === 'object') (v as Record<string, unknown>)[k] = swap(x, toWrite)
    return v
  }

  return {
    async open(tables) {
      all = tables
      await files.open()
      sql = await connect()
      await sql.save(tables.map((t) => ({ statement: `CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL)` })))
    },
    async load(table) {
      const out: object[] = []
      for (let after = ''; ;) {
        const rows = await sql.query<{ id: string; data: string }>(`SELECT id, data FROM ${table} WHERE id > ? ORDER BY id LIMIT ${PAGE}`, [after])
        for (const r of rows) out.push(decodeRow(r.data, found))
        if (rows.length < PAGE) return out
        after = rows[rows.length - 1].id
      }
    },
    encode(row): Encoded {
      const toWrite: StoredFile[] = []
      swap(row, toWrite)
      return { text: encodeRow(row), files: toWrite }
    },
    async write(ops) {
      for (const o of ops) if ('data' in o) for (const f of (o.data as Encoded).files) await f.save()
      await sql.save(ops.map((o) => (
        'clear' in o ? { statement: `DELETE FROM ${o.table}` }
          : 'remove' in o ? { statement: `DELETE FROM ${o.table} WHERE id = ?`, values: [o.key] }
            : { statement: `INSERT OR REPLACE INTO ${o.table} (id, data) VALUES (?, ?)`, values: [o.key, (o.data as Encoded).text] })))
    },
    async wipe() {
      await remove()
      await files.wipe()
    },
    async tidy() {
      const there = await files.list()
      const used = new Set<string>()
      for (const t of all) {
        for (const { data } of await sql.query<{ data: string }>(`SELECT data FROM ${t} WHERE data LIKE '%"$file":"%'`)) {
          for (const [, name] of data.matchAll(/"\$file":"([^"]+)"/g)) used.add(name)
        }
      }
      // `known` is looked at last: a photo saved while this was running is in it
      const unused = there.filter((name) => !used.has(name) && !known.has(name))
      for (const name of unused) await files.remove(name)
      return unused.length
    },
  }
}
