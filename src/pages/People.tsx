import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { db } from '../db'
import { ago, uid } from '../lib/format'
import { birthdaySoon } from '../lib/birthday'
import { Empty, Fab, PageHeader, Photo, Reveal, Sheet } from '../components/ui'
import { Cake, UsersRound } from 'lucide-react'
import type { Media } from '../lib/media'
import { useOnce } from '../lib/once'

export function Avatar({ name, photo, size = 'h-11 w-11 text-base' }: { name: string; photo?: Media; size?: string }) {
  if (photo) return <Photo blob={photo} className={`${size} shrink-0 rounded-full`} />
  return (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-orange-100 font-bold text-orange-700 dark:bg-orange-500/15 dark:text-orange-400`}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  )
}

export default function People() {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const people = useLiveQuery(async () => {
    const list = await db.people.orderBy('name').toArray()
    const mems = await db.memories.toArray()
    return list.map((p) => {
      const mine = mems.filter((m) => m.peopleIds.includes(p.id))
      return { ...p, count: mine.length, last: Math.max(0, ...mine.map((m) => m.createdAt)) }
    })
  })
  const shown = (people ?? []).filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()))

  const add = useOnce(async () => {
    if (!name.trim()) return
    const id = uid()
    await db.people.add({ id, name: name.trim(), createdAt: Date.now() })
    setName('')
    setAdding(false)
    nav(`/people/${id}`)
  })

  return (
    <div>
      <PageHeader title="People" back={false} subtitle="Everything you talked about, per person" />
      {people && people.length > 0 && <input className="input mb-3" placeholder="Search people…" value={q} onChange={(e) => setQ(e.target.value)} />}
      {people && people.length === 0 && <Empty icon={UsersRound} title="No people yet" hint="Add someone, then tag them in memories to remember what they said." />}
      <div className="space-y-2">
        {shown.map((p, i) => {
          const bday = birthdaySoon(p.birthday)
          return (
          <Reveal key={p.id} i={i}>
          <Link to={`/people/${p.id}`} className="card flex items-center gap-3 py-3 transition active:scale-[.98]">
            <Avatar name={p.name} photo={p.photo} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.name}</p>
              <p className="muted truncate text-xs">
                {p.relation ? `${p.relation} · ` : ''}{p.count} {p.count === 1 ? 'memory' : 'memories'}{p.last ? ` · last ${ago(p.last)}` : ''}
              </p>
              {bday && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-orange-700 dark:text-orange-400"><Cake className="h-3.5 w-3.5 shrink-0" /> {bday}</p>}
            </div>
          </Link>
          </Reveal>
          )
        })}
      </div>
      <Fab label="Add person" onClick={() => setAdding(true)} />
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a person">
        <form onSubmit={add} className="space-y-3">
          <input className="input" autoFocus placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary w-full">Add</button>
        </form>
      </Sheet>
    </div>
  )
}
