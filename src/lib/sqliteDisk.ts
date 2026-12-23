/** Keeps the database's rows in SQLite: one table each, with the row's key and the whole row as text (JSON). */
import type { Disk } from './localDb'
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
    // Phase 2B of docs/mobile-app-plan.md
    if (v instanceof Blob) throw new Error('Photos and recordings can’t be saved in the app yet.')
    return v
  })
}
export function decodeRow(text: string): object {
  if (!text.includes('"$f32"')) return JSON.parse(text) as object
  return JSON.parse(text, (_, v: unknown) => {
    const f = v !== null && typeof v === 'object' ? (v as { $f32?: unknown }).$f32 : undefined
    return typeof f === 'string' ? new Float32Array(toBytes(f).buffer) : v
  }) as object
}

export function sqliteDisk(connect: () => Promise<Sql>, remove: () => Promise<void>): Disk {
  let sql: Sql
  return {
    async open(tables) {
      sql = await connect()
      await sql.save(tables.map((t) => ({ statement: `CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL)` })))
    },
    async load(table) {
      const out: object[] = []
      for (let after = ''; ;) {
        const rows = await sql.query<{ id: string; data: string }>(`SELECT id, data FROM ${table} WHERE id > ? ORDER BY id LIMIT ${PAGE}`, [after])
        for (const r of rows) out.push(decodeRow(r.data))
        if (rows.length < PAGE) return out
        after = rows[rows.length - 1].id
      }
    },
    encode: encodeRow,
    write: (ops) => sql.save(ops.map((o) => (
      'clear' in o ? { statement: `DELETE FROM ${o.table}` }
        : 'remove' in o ? { statement: `DELETE FROM ${o.table} WHERE id = ?`, values: [o.key] }
          : { statement: `INSERT OR REPLACE INTO ${o.table} (id, data) VALUES (?, ?)`, values: [o.key, o.data as string] }))),
    wipe: remove,
  }
}
