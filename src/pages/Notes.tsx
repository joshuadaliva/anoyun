import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Fuse from 'fuse.js'
import { format, isThisYear } from 'date-fns'
import { db } from '../db'
import type { Memory } from '../types'
import { Icon } from '../components/Icon'
import { MemoryCard } from '../components/MemoryCard'
import { useNavigate } from 'react-router'
import { Fab, PageHeader, ScrollReveal } from '../components/ui'
import { EmptyNotes } from '../components/EmptyPreview'

/** Notes: only your own voice, typed and photo notes (no tool entries), newest first, grouped by month, with search. */
export default function Notes() {
  const list = useLiveQuery(() => db.memories.orderBy('createdAt').reverse().toArray())
  const [q, setQ] = useState('')
  const nav = useNavigate()
  const fuse = useMemo(() => new Fuse(list ?? [], { keys: ['ai.title', 'text', 'transcript', 'photoText', 'tags'], threshold: 0.4, ignoreLocation: true }), [list])
  const shown = q.trim() ? fuse.search(q.trim()).map((r) => r.item) : list ?? []

  const groups = new Map<string, Memory[]>()
  for (const m of shown) {
    const d = new Date(m.createdAt)
    const g = q.trim() ? 'Results' : format(d, isThisYear(d) ? 'MMMM' : 'MMMM yyyy')
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g)!.push(m)
  }

  let i = 0
  return (
    <div>
      <PageHeader title="Notes" subtitle={list?.length ? `${list.length} ${list.length === 1 ? 'note' : 'notes'}` : 'Your voice and typed notes'} />
      {list && list.length > 0 && (
        <div className="relative mb-2">
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-3 h-5 w-5 text-stone-400" />
          <input className="input pl-11" placeholder="Search your notes" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {list && list.length === 0 && <EmptyNotes />}
      <Fab label="New note" onClick={() => nav('/capture')} />
      {q.trim() && shown.length === 0 && <p className="muted py-10 text-center">No note matches “{q}”.</p>}
      {[...groups].map(([title, items]) => (
        <section key={title}>
          <h2 className="section-title">{title}</h2>
          <div className="space-y-2">
            {/* Each card fades in the first time it scrolls into view */}
            {items.map((m) => <ScrollReveal key={m.id} i={i++}><MemoryCard m={m} showDate /></ScrollReveal>)}
          </div>
        </section>
      ))}
    </div>
  )
}
