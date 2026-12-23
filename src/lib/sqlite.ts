/** The only file that talks to the SQLite plugin, so another plugin can take its place (docs/mobile-app-plan.md, phase 2). */
import { CapacitorSQLite } from '@capacitor-community/sqlite'

export type SqlValue = string | number | null
export interface SqlStep { statement: string; values?: SqlValue[] }

export interface Sql {
  /** Read rows */
  query<T>(statement: string, values?: SqlValue[]): Promise<T[]>
  /** Save: every step is written, or (one fails, the app closes midway) none of them */
  save(steps: SqlStep[]): Promise<void>
}

const open = new Map<string, Promise<Sql>>()

/** Opens the database, or makes it the first time. Asking again gives the same one. */
export function openSql(database: string): Promise<Sql> {
  let sql = open.get(database)
  if (!sql) {
    sql = connect(database)
    open.set(database, sql)
    sql.catch(() => open.delete(database)) // so the next call tries again
  }
  return sql
}

/** Deletes the database's file */
export async function removeSql(database: string) {
  await openSql(database)
  await CapacitorSQLite.deleteDatabase({ database, readonly: false })
  open.delete(database)
}

async function connect(database: string): Promise<Sql> {
  // After the page reloads, Android still holds the old connection and refuses a second one
  await CapacitorSQLite.closeConnection({ database, readonly: false }).catch(() => {})
  await CapacitorSQLite.createConnection({ database, encrypted: false, mode: 'no-encryption', version: 1, readonly: false })
  await CapacitorSQLite.open({ database, readonly: false })
  return {
    async query<T>(statement: string, values: SqlValue[] = []) {
      return ((await CapacitorSQLite.query({ database, statement, values, readonly: false })).values ?? []) as T[]
    },
    async save(steps) {
      if (!steps.length) return
      await CapacitorSQLite.executeSet({
        database, transaction: true, readonly: false, returnMode: 'no',
        set: steps.map((s) => ({ statement: s.statement, values: s.values ?? [] })),
      })
    },
  }
}
