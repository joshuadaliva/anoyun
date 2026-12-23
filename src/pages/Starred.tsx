import { useMemo, useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import Fuse from 'fuse.js'
import { format, isThisYear } from 'date-fns'
import { db } from '../db'
import type { Memory } from '../types'
import { Icon } from '../components/Icon'
import { MemoryCard } from '../components/MemoryCard'
import { PageHeader, ScrollReveal } from '../components/ui'
import { EmptyStarred } from '../components/EmptyPreview'

/** Starred: the notes you marked important, newest first, grouped by month, with search. */
export default function Starred() {
  const list = useLiveQuery(async () => (await db.memories.filter((m) => !!m.important).toArray()).sort((a, b) => b.createdAt - a.createdAt))
  const [q, setQ] = useState('')
  const fuse = useMemo(() => new Fuse(list ?? [], { keys: ['ai.title', 'text', 'transcript', 'tags'], threshold: 0.4, ignoreLocation: true }), [list])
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
      <PageHeader title="Starred" subtitle={list?.length ? `${list.length} important ${list.length === 1 ? 'note' : 'notes'}` : 'Your important notes'} />
      {list && list.length > 0 && (
        <div className="relative mb-2">
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-3 h-5 w-5 text-stone-400" />
          <input className="input pl-11" placeholder="Search starred notes" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {list && list.length === 0 && <EmptyStarred />}
      {q.trim() && shown.length === 0 && <p className="muted py-10 text-center">No starred note matches “{q}”.</p>}
      {[...groups].map(([title, items]) => (
        <section key={title}>
          <h2 className="section-title">{title}</h2>
          <div className="space-y-2">
            {items.map((m) => <ScrollReveal key={m.id} i={i++}><MemoryCard m={m} showDate /></ScrollReveal>)}
          </div>
        </section>
      ))}
    </div>
  )
}
