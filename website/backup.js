/**
 * Puts the old website's notes in a backup file the app can restore. The format is the one the old website used itself
 * (dexie-export-import). The app reads it in src/lib/backupFormat.ts: change both together.
 */
import { keyOf, rowsOf, tablesOf } from './old-db.js'

const PART = 1024 * 1024
/** Divides by 3, so the pieces of base64 fit together */
const BYTES = 768 * 1024

function toBase64(bytes) {
  if (bytes.toBase64) return bytes.toBase64()
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Gives the file, and how many photos and recordings the browser could not read (they are left out) */
export async function makeBackup(db, onProgress = () => {}) {
  // The search index is made again by the app, and the Gemini key never leaves this browser
  const tables = []
  for (const name of tablesOf(db)) {
    if (name === 'embeddings') continue
    const rows = (await rowsOf(db, name)).filter((r) => !(name === 'settings' && r.key === 'geminiApiKey'))
    tables.push({ name, key: keyOf(db, name), rows })
  }

  // Finished parts go into Blobs, which the browser can keep outside its memory: photos make this file big
  const parts = []
  let waiting = '', missing = 0
  const out = (text) => {
    waiting += text
    if (waiting.length >= PART) { parts.push(new Blob([waiting])); waiting = '' }
  }
  const total = tables.reduce((n, t) => n + t.rows.length, 0) || 1
  let done = 0

  const about = { databaseName: db.name, databaseVersion: db.version / 10, tables: tables.map((t) => ({ name: t.name, schema: t.key, rowCount: t.rows.length })) }
  out(`{"formatName":"dexie","formatVersion":1,"data":${JSON.stringify(about).slice(0, -1)},"data":[`)
  // Stands where a photo's bytes go. New each time, so no note can have it in its words.
  const mark = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('-')
  for (const [i, t] of tables.entries()) {
    out(`${i ? ',' : ''}{"tableName":${JSON.stringify(t.name)},"inbound":true,"rows":[`)
    for (const [j, row] of t.rows.entries()) {
      const contents = [], types = {}
      const plain = async (v, path) => {
        if (v instanceof Blob) {
          let bytes
          try { bytes = new Uint8Array(await v.arrayBuffer()) } catch (e) { console.warn('Left out of the file', e); missing++; return undefined }
          contents.push(bytes)
          types[path] = 'blob2'
          return { type: v.type, data: mark }
        }
        if (Array.isArray(v)) {
          const list = []
          for (const x of v) {
            const y = await plain(x, `${path}.${list.length}`)
            if (y !== undefined || !(x instanceof Blob)) list.push(y)
          }
          return list
        }
        if (v instanceof Date) return v.toISOString()
        if (v === null || typeof v !== 'object') return v
        const o = {}
        for (const [k, x] of Object.entries(v)) o[k] = await plain(x, path ? `${path}.${k}` : k)
        return o
      }
      const ready = await plain(row, '')
      if (contents.length) ready.$types = types
      if (j) out(',')
      for (const [k, piece] of JSON.stringify(ready).split(mark).entries()) {
        out(piece)
        const bytes = contents[k]
        for (let at = 0; bytes && at < bytes.length; at += BYTES) out(toBase64(bytes.subarray(at, at + BYTES)))
      }
      if (++done % 200 === 0 || contents.length) { onProgress(done / total); await new Promise((r) => setTimeout(r)) }
    }
    out(']}')
  }
  parts.push(new Blob([`${waiting}]}}`]))
  onProgress(1)
  return { file: new Blob(parts, { type: 'application/json' }), missing }
}
