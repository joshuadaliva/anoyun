/**
 * Writes and reads backup files. Same format as the website's (made by dexie-export-import), so each can open the other's.
 *
 * A backup can be bigger than the app's memory, because photos and recordings are inside it as text. So it's written and
 * read one row at a time. Nothing here changes the database (lib/backup.ts does).
 */
import { fromBase64, toBase64 } from './base64.ts'
import { StoredFile, type Media } from './media.ts'

/** The website's database */
const NAME = 'ano-nga-ba-yun'
const VERSION = 5
/** Read and written at a time */
const PART = 1024 * 1024
/** Photo and recording bytes turned into text at a time. Has to divide by 3 for the pieces to fit together. */
const BYTES = 768 * 1024

export type Rows = Record<string, object[]>
type Obj = Record<string, unknown>

const isMedia = (v: unknown): v is Media => v instanceof Blob || v instanceof StoredFile

// ---------- Writing ----------

export interface BackupTable { name: string; key: string; rows: object[] }

/** Calls `write` with about 1 MB of text at a time. Gives how many photos and recordings could not be read: they are left out. */
export async function writeBackup(tables: BackupTable[], write: (text: string) => Promise<void>, onProgress: (part: number) => void = () => {}): Promise<{ missing: number }> {
  let waiting = '', done = 0, missing = 0
  let total = 1
  const weigh = (v: unknown): number => (isMedia(v) ? v.size : Array.isArray(v) ? v.reduce((n: number, x) => n + weigh(x), 0) : v !== null && typeof v === 'object' ? weigh(Object.values(v)) : 0)
  for (const t of tables) total += weigh(t.rows) + t.rows.length * 500
  async function out(text: string) {
    waiting += text
    if (waiting.length < PART) return
    const now = waiting
    waiting = ''
    await write(now)
    onProgress(Math.min(1, done / total))
  }

  const about = { databaseName: NAME, databaseVersion: VERSION, tables: tables.map((t) => ({ name: t.name, schema: t.key, rowCount: t.rows.length })) }
  await out(`{"formatName":"dexie","formatVersion":1,"data":${JSON.stringify(about).slice(0, -1)},"data":[`)
  // Stands where the bytes of a photo go, until they're written. New each time, so no note can have it in its words.
  const mark = crypto.randomUUID()
  for (const [i, t] of tables.entries()) {
    await out(`${i ? ',' : ''}{"tableName":${JSON.stringify(t.name)},"inbound":true,"rows":[`)
    for (const [j, row] of t.rows.entries()) {
      const contents: Uint8Array[] = []
      const types: Record<string, string> = {}
      const plain = async (v: unknown, path: string): Promise<unknown> => {
        if (isMedia(v)) {
          try {
            contents.push(new Uint8Array(await v.arrayBuffer()))
          } catch (e) {
            console.warn('Left out of the backup', e)
            missing++
            return undefined
          }
          types[path] = 'blob2'
          return { type: v.type, data: mark }
        }
        if (Array.isArray(v)) {
          const list: unknown[] = []
          for (const x of v) {
            const y = await plain(x, `${path}.${list.length}`)
            if (y !== undefined || !isMedia(x)) list.push(y)
          }
          return list
        }
        if (v === null || typeof v !== 'object') return v
        const o: Obj = {}
        for (const [k, x] of Object.entries(v)) o[k] = await plain(x, path ? `${path}.${k}` : k)
        return o
      }
      const ready = (await plain(row, '')) as Obj
      if (contents.length) ready.$types = types
      const pieces = JSON.stringify(ready).split(mark)
      if (j) await out(',')
      for (const [k, piece] of pieces.entries()) {
        await out(piece)
        const bytes = contents[k]
        for (let at = 0; bytes && at < bytes.length; at += BYTES) {
          const part = bytes.subarray(at, at + BYTES)
          done += part.length
          await out(toBase64(part))
        }
      }
      done += 500
    }
    await out(']}')
  }
  await write(`${waiting}]}}`)
  onProgress(1)
  return { missing }
}

// ---------- Reading ----------

export class BackupError extends Error {}
const notOurs = () => new BackupError('this is not an AnoYun backup, or it is damaged. Nothing was changed.')
const cutOff = () => new BackupError('this backup file is not complete. Nothing was changed. Try downloading or copying it again.')

/** Text where each letter is one byte */
const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255)

/** Turns the special values back: `$types` says where they are */
async function revive(row: Obj, keep: (b: Blob) => Promise<Media>): Promise<Obj> {
  const types = row.$types as Record<string, string> | undefined
  delete row.$types
  // The deepest first
  for (const [path, type] of Object.entries(types ?? {}).sort((a, b) => b[0].length - a[0].length)) {
    if (type === 'arrayNonindexKeys') continue // an ordinary list
    const steps = path.split('.')
    const last = steps.pop()!
    let at = row
    for (const s of steps) at = at[s] as Obj
    const v = at[last]
    if (type === 'blob2') {
      const { type: kind, data } = v as { type: string; data: string }
      at[last] = await keep(new Blob([fromBase64(data)], { type: kind }))
    } else if (type === 'file' || type === 'blob') { // a photo the website kept as it was
      const { type: kind, stringContents } = v as { type: string; stringContents: string }
      at[last] = await keep(new Blob([latin(stringContents)], { type: kind }))
    } else if (type === 'undef') {
      if (Array.isArray(at)) at[Number(last)] = undefined
      else delete at[last]
    } else if (type === 'date') at[last] = new Date(v as number).toISOString()
    else if (type === 'nan' || type === 'infinity' || type === 'negativeInfinity') delete at[last] // never a value the app uses
    else throw new Error(`Unknown kind of value: ${type}`)
  }
  return row
}

/**
 * Reads the whole file and gives its rows. `keep` gets each photo and recording as it's read and gives what the row
 * should have instead, so they don't pile up in memory. Tables not in `tables` are skipped.
 * A wrong, damaged or half-downloaded file throws a BackupError.
 */
export async function readBackup(file: Blob, tables: string[], keep: (b: Blob) => Promise<Media>, onProgress: (part: number) => void = () => {}): Promise<Rows> {
  const rows: Rows = {}
  const text = new TextDecoder()
  /** Everything except the rows */
  let frame = ''
  let table = ''
  let depth = 0, inText = false, slashes = 0, started = false
  /** The row being read, if it's one we want. A row is { } inside data.data[ ].rows[ ], so 6 deep. */
  let row: Uint8Array[] | null = null
  let inRow = false

  for (let at = 0; at < file.size; at += PART) {
    const bytes = new Uint8Array(await file.slice(at, at + PART).arrayBuffer())
    if (bytes.length !== Math.min(PART, file.size - at)) throw cutOff()
    let from = 0
    const give = (to: number) => {
      if (inRow) row?.push(bytes.subarray(from, to))
      else frame += text.decode(bytes.subarray(from, to))
      from = to
    }
    for (let i = 0; i < bytes.length; i++) {
      if (inText) {
        // Straight to the next quote: photos are millions of letters without one
        let q = bytes.indexOf(34, i)
        if (q < 0) q = bytes.length
        let n = 0
        while (q - 1 - n >= i && bytes[q - 1 - n] === 92) n++
        if (q - n === i) n += slashes // they started in the part before
        slashes = 0
        if (q === bytes.length) slashes = n
        else inText = n % 2 === 1 // an odd number of \ before it: the quote is part of the text
        i = q
        continue
      }
      const c = bytes[i]
      if (c === 34) { inText = true; slashes = 0 }
      else if (c === 123 || c === 91) { // { [
        depth++
        started = true
        if (depth === 5 && c === 91) {
          give(i + 1)
          if (!new RegExp(`"databaseName"\\s*:\\s*"${NAME}"`).test(frame)) throw notOurs()
          table = [...frame.matchAll(/"tableName"\s*:\s*"([^"]+)"/g)].at(-1)?.[1] ?? ''
        } else if (depth === 6 && c === 123) {
          give(i)
          inRow = true
          row = tables.includes(table) ? [] : null
        }
      } else if (c === 125 || c === 93) { // } ]
        if (depth === 6 && inRow) {
          give(i + 1)
          inRow = false
          if (row) {
            let r: Obj
            try { r = JSON.parse(await new Blob(row as BlobPart[]).text()) as Obj } catch { throw notOurs() }
            // Not in the try: a full phone is not a damaged file
            const kept = { error: null as unknown }
            try {
              ;(rows[table] ??= []).push(await revive(r, (b) => keep(b).catch((e: unknown) => { kept.error = e; throw e })))
            } catch (e) {
              if (kept.error) throw kept.error
              console.warn('Backup could not be read', e)
              throw notOurs()
            }
            row = null
          }
        }
        depth--
        if (depth < 0) throw notOurs()
      } else if (c === 44 && depth === 5) { give(i); from = i + 1 } // the , between rows
      else if (!started && c > 32) throw notOurs()
    }
    give(bytes.length)
    onProgress(Math.min(1, (at + bytes.length) / file.size))
  }
  if (!started) throw notOurs()
  if (depth || inText) throw cutOff()
  let whole: { formatName?: string; data?: { databaseName?: string } }
  try { whole = JSON.parse(frame) as typeof whole } catch { throw notOurs() }
  if (whole.formatName !== 'dexie' || whole.data?.databaseName !== NAME) throw notOurs()
  return rows
}
