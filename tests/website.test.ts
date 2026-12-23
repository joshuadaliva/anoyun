/** The download page writes old website notes to a file (website/backup.js). The app has to be able to read it. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readBackup } from '../src/lib/backupFormat.ts'
import type { Media } from '../src/lib/media.ts'
// @ts-expect-error plain JavaScript, without types
import { makeBackup } from '../website/backup.js'

type Row = Record<string, unknown>
/** The few parts of a browser database that the page uses */
function fakeDb(version: number, tables: Record<string, Row[]>) {
  const later = (result: unknown) => { const r: { onsuccess?: () => void; result: unknown } = { result }; queueMicrotask(() => r.onsuccess?.()); return r }
  return {
    name: 'ano-nga-ba-yun', version, objectStoreNames: Object.keys(tables),
    transaction: () => ({ objectStore: (t: string) => ({ keyPath: t === 'settings' ? 'key' : 'id', getAll: () => later(tables[t]) }) }),
  }
}
const bytes = (n: number, k: number) => Uint8Array.from({ length: n }, (_, i) => (i * k + (i >> 8)) & 255)
const same = async (a: unknown, b: Uint8Array) => assert.ok(Buffer.from(await (a as Blob).arrayBuffer()).equals(Buffer.from(b)))
const keep = (b: Blob): Promise<Media> => Promise.resolve(b)

test('the app reads the file the download page makes', async () => {
  const photo = bytes(2_500_001, 7), small = bytes(10, 3), voice = bytes(900_000, 13)
  const memories: Row[] = [
    { id: 'a', text: 'Quotes " and \\ and {[ñ₱😀\n', photos: [new Blob([photo], { type: 'image/jpeg' }), new Blob([small], { type: 'image/png' })], tags: ['x'], ai: { title: 'T', tasks: [null, 1] } },
    { id: 'b', text: 'Voice', photos: [], audio: new Blob([voice], { type: 'audio/webm' }) },
    ...Array.from({ length: 900 }, (_, i) => ({ id: `n${i}`, text: `Note ${i}`, photos: [] })),
  ]
  const { file, missing } = await makeBackup(fakeDb(50, {
    memories, people: [{ id: 'p', name: 'Ana' }], tasks: [],
    settings: [{ key: 'theme', value: 'dark' }, { key: 'geminiApiKey', value: 'SECRET' }], embeddings: [{ id: 'a', model: 'EMBED' }],
  })) as { file: Blob; missing: number }
  assert.equal(missing, 0)
  const text = await file.text()
  assert.ok(!text.includes('SECRET'), 'the Gemini key is never in the file')
  assert.ok(!text.includes('EMBED'), 'the search index is left out')

  const rows = await readBackup(file, ['memories', 'people', 'tasks', 'settings'], keep) as Record<string, Row[]>
  assert.equal(rows.memories.length, 902)
  assert.equal(rows.memories[0].text, memories[0].text)
  assert.deepEqual(rows.memories[0].ai, memories[0].ai)
  const photos = rows.memories[0].photos as Blob[]
  assert.deepEqual(photos.map((p) => p.type), ['image/jpeg', 'image/png'])
  await same(photos[0], photo)
  await same(photos[1], small)
  await same(rows.memories[1].audio, voice)
  assert.deepEqual(rows.people, [{ id: 'p', name: 'Ana' }])
  assert.deepEqual(rows.settings, [{ key: 'theme', value: 'dark' }])
})

test('a photo the browser lost is left out, and the rest is saved', async () => {
  const lost = new Blob(['x'], { type: 'image/jpeg' })
  lost.arrayBuffer = () => Promise.reject(new Error('gone'))
  const { file, missing } = await makeBackup(fakeDb(30, { memories: [{ id: 'a', text: 'Hi', photos: [lost, new Blob(['ok'])] }] })) as { file: Blob; missing: number }
  assert.equal(missing, 1)
  const rows = await readBackup(file, ['memories'], keep) as Record<string, Row[]>
  assert.equal(rows.memories[0].text, 'Hi')
  assert.equal(await (rows.memories[0].photos as Blob[])[0].text(), 'ok')
  assert.equal((rows.memories[0].photos as Blob[]).length, 1)
})
