/* eslint-disable @typescript-eslint/no-explicit-any */
/** Stand-ins for the phone's SQLite and folders, used by the tests */
import type { DatabaseSync } from 'node:sqlite'
import type { FileStore } from '../src/lib/media.ts'

/** Stands in for the phone's plugin (src/lib/sqlite.ts): same SQL, all or nothing, answers a little later */
export function sqlOf(file: DatabaseSync): Sql & { saves: number; breakNext: boolean } {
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
export function folder() {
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

