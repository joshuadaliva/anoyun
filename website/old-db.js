/** Reads the notes that the old AnoYun website left in this browser. It never changes them. */
const NAME = 'ano-nga-ba-yun'

/** The old website's database, or null if this browser has none. Looking doesn't create an empty one. */
export function openOld() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return resolve(null)
    const r = indexedDB.open(NAME)
    let isNew = false
    r.onupgradeneeded = () => { isNew = true; r.transaction.abort() }
    r.onsuccess = () => resolve(r.result)
    r.onerror = (e) => { e.preventDefault(); if (isNew) resolve(null); else reject(r.error) }
  })
}

const ask = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })

export const tablesOf = (db) => [...db.objectStoreNames]
export const keyOf = (db, table) => String(db.transaction(table).objectStore(table).keyPath)
export const rowsOf = (db, table) => ask(db.transaction(table).objectStore(table).getAll())

/** What the person made. Settings and the ready-made check buttons are in every copy, so they don't count. */
const THEIRS = { memories: ['note', 'notes'], tasks: ['task', 'tasks'], events: ['event', 'events'], people: ['person', 'people'], items: ['thing you put somewhere', 'things you put somewhere'], debts: ['debt', 'debts'], facts: ['fact', 'facts'], checkLogs: ['check', 'checks'], parking: ['parking spot', 'parking spots'], conversations: ['Ask chat', 'Ask chats'] }

/** Such as ["51 notes", "20 tasks"]. Empty when there is nothing to save. */
export async function countOld(db) {
  const found = []
  for (const [table, [one, many]] of Object.entries(THEIRS)) {
    if (!db.objectStoreNames.contains(table)) continue
    const n = await ask(db.transaction(table).objectStore(table).count())
    if (n) found.push(`${n.toLocaleString('en-US')} ${n === 1 ? one : many}`)
  }
  return found
}
