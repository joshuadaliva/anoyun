import { useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { db } from '../db'
import { uid } from '../lib/format'
import { useOnce } from '../lib/once'

/** Pick people from the list, or add a new one by typing a name. */
export function PersonPicker({ value, onChange, single = false }: { value: string[]; onChange: (ids: string[]) => void; single?: boolean }) {
  const people = useLiveQuery(() => db.people.orderBy('name').toArray(), []) ?? []
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const shown = query ? people.filter((p) => p.name.toLowerCase().includes(query)) : people
  const exact = people.some((p) => p.name.toLowerCase() === query)

  function toggle(id: string) {
    if (single) return onChange(value[0] === id ? [] : [id])
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  }
  const add = useOnce(async () => {
    const name = q.trim()
    if (!name) return
    const id = uid()
    await db.people.add({ id, name, createdAt: Date.now() })
    onChange(single ? [id] : [...value, id])
    setQ('')
  })
  return (
    <div>
      <input className="input" placeholder="Type a name…" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!exact) add() } }} />
      <div className="mt-2 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
        {shown.map((p) => (
          <button type="button" key={p.id} onClick={() => toggle(p.id)} className={value.includes(p.id) ? 'chip-on' : 'chip'}>
            {p.name}
          </button>
        ))}
        {query && !exact && (
          <button type="button" onClick={add} className="chip border border-dashed border-orange-400 bg-transparent text-orange-600 dark:text-orange-400">+ Add “{q.trim()}”</button>
        )}
      </div>
    </div>
  )
}
