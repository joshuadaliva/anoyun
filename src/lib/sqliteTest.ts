/** Temporary (phase 2A): does SQLite work on this phone, and how fast is it? Uses its own database, never your notes. */
import { openSql, type SqlStep } from './sqlite'

export const TEST_NOTES = 5000
const INSERT = 'INSERT INTO notes (id, date, data) VALUES (?, ?, ?)'

async function testDb() {
  const sql = await openSql('apptest')
  await sql.save([
    { statement: 'CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, date TEXT NOT NULL, data TEXT NOT NULL)' },
    { statement: 'CREATE INDEX IF NOT EXISTS notes_date ON notes (date)' },
  ])
  return sql
}

export async function countTestNotes() {
  return (await (await testDb()).query<{ n: number }>('SELECT COUNT(*) AS n FROM notes'))[0].n
}

export async function clearTestNotes() {
  await (await testDb()).save([{ statement: 'DELETE FROM notes' }])
}

const dayOf = (i: number) => new Date(Date.UTC(2020, 0, 1 + (i % 1000))).toISOString().slice(0, 10)
/** About as long as a real note, with the characters most likely to break */
const noteOf = (i: number) => JSON.stringify({
  id: `n${i}`, date: dayOf(i), tags: ['bahay', 'susi'], photos: [],
  text: `Note ${i}: nilagay ko ang susi sa "drawer" ni Ate Niña's room 🔑\n${'Bumili ng gatas, tinapay at itlog. '.repeat(8)}`,
})

export interface SqliteResult { save: number; read: number; search: number; same: boolean; undone: boolean }

/** Times are in milliseconds */
export async function runSqliteTest(): Promise<SqliteResult> {
  const sql = await testDb()
  const timed = async <T>(work: () => Promise<T>) => { const from = performance.now(); const got = await work(); return [Math.round(performance.now() - from), got] as const }

  await clearTestNotes()
  const notes = Array.from({ length: TEST_NOTES }, (_, i) => noteOf(i))
  const steps: SqlStep[] = notes.map((data, i) => ({ statement: INSERT, values: [`n${i}`, dayOf(i), data] }))
  const [save] = await timed(() => sql.save(steps))

  // What a screen does: get every row and turn it back into notes
  const [read, rows] = await timed(async () => (await sql.query<{ id: string; data: string }>('SELECT id, data FROM notes'))
    .map((r) => ({ ...r, note: JSON.parse(r.data) as { id: string } })))
  const same = rows.length === TEST_NOTES && rows.every((r) => r.note.id === r.id && r.data === notes[Number(r.id.slice(1))])

  // 7 of the 1,000 days
  const [search, week] = await timed(() => sql.query('SELECT data FROM notes WHERE date BETWEEN ? AND ?', [dayOf(100), dayOf(106)]))

  // The second step fails (that id is taken), so the first one must be undone too
  const failed = await sql.save([
    { statement: INSERT, values: ['extra', '2020-01-01', '{}'] },
    { statement: INSERT, values: ['n0', '2020-01-01', '{}'] },
  ]).then(() => false, () => true)
  const undone = failed && (await countTestNotes()) === TEST_NOTES

  return { save, read, search, same: same && week.length === 7 * (TEST_NOTES / 1000), undone }
}
