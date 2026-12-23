/** Only for working on the app in a browser on a computer, where there is no SQLite: keeps the rows in the browser. */
import type { Disk } from './localDb'

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })

export function browserDisk(name: string): Disk {
  let idb: IDBDatabase
  return {
    async open(tables) {
      const r = indexedDB.open(name, 1)
      r.onupgradeneeded = () => { for (const t of tables) r.result.createObjectStore(t) }
      idb = await done(r)
    },
    load: (table) => done(idb.transaction(table).objectStore(table).getAll()) as Promise<object[]>,
    encode: (row) => row,
    write: (ops) => new Promise((ok, no) => {
      const tx = idb.transaction([...new Set(ops.map((o) => o.table))], 'readwrite')
      tx.oncomplete = () => ok()
      tx.onabort = tx.onerror = () => no(tx.error)
      for (const o of ops) {
        const t = tx.objectStore(o.table)
        if ('clear' in o) t.clear()
        else if ('remove' in o) t.delete(o.key)
        else t.put(o.data, o.key)
      }
    }),
    async wipe() {
      idb.close()
      await done(indexedDB.deleteDatabase(name))
    },
  }
}
