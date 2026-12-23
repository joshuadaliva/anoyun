import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { format } from 'date-fns'
import { db } from '../db'
import type { Person } from '../types'
import { ago, peso } from '../lib/format'
import { nextBirthday } from '../lib/birthday'
import { MemoryCard } from '../components/MemoryCard'
import { PhotoPicker } from '../components/PhotoPicker'
import { Icon } from '../components/Icon'
import { Field, PageHeader, Sheet } from '../components/ui'
import { Avatar } from './People'
import { toast, confirmDelete } from '../store'
import { Cake, Trash2 } from 'lucide-react'

export default function PersonDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  // Undefined = still loading, null = there is no such person
  const person = useLiveQuery(async () => (await db.people.get(id!)) ?? null, [id])
  const memories = useLiveQuery(() => db.memories.where('peopleIds').equals(id!).reverse().sortBy('createdAt'), [id])
  const debts = useLiveQuery(() => db.debts.where('personId').equals(id!).filter((d) => !d.settled).toArray(), [id])
  const [editing, setEditing] = useState(false)
  /** Deleted here: "not found" must not flash before the page closes */
  const [deleting, setDeleting] = useState(false)

  if (person === undefined || (person === null && deleting)) return null
  if (person === null) return <PageHeader title="Person not found" />

  const bday = person.birthday ? nextBirthday(person.birthday) : null

  async function remove() {
    const copy = person!
    if (!await confirmDelete({ title: `Delete ${copy.name}?`, body: 'Their details are deleted. Memories and debts with them are kept.' })) return
    setDeleting(true)
    await db.people.delete(copy.id)
    nav('/people', { replace: true })
    toast(`${copy.name} deleted. Memories were kept.`, { label: 'Undo', run: () => db.people.put(copy) }, 6000)
  }

  return (
    <div>
      <PageHeader title="" right={
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing(true)} className="head-btn" aria-label="Edit person" title="Edit"><Icon name="edit" className="h-[18px] w-[18px]" /></button>
          <button onClick={remove} className="head-btn hover:text-red-600" aria-label="Delete person" title="Delete"><Trash2 className="h-[18px] w-[18px]" /></button>
        </div>
      } />
      <div className="-mt-4 mb-4 flex flex-col items-center text-center">
        <Avatar name={person.name} photo={person.photo} size="h-20 w-20 text-3xl" />
        <h1 className="mt-2 text-2xl font-bold">{person.name}</h1>
        {person.relation && <p className="muted">{person.relation}</p>}
        {memories && memories.length > 0 && <p className="muted text-xs">Last memory {ago(memories[0].createdAt)}</p>}
      </div>

      <div className="space-y-2">
        {bday && (
          <div className="card flex items-center gap-3 py-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400"><Cake className="h-5 w-5" /></span>
            <div>
              <p className="font-semibold">{format(bday.date, 'MMMM d')}</p>
              <p className="muted text-xs">{bday.days === 0 ? 'Today!' : `In ${bday.days} day${bday.days === 1 ? '' : 's'}`}</p>
            </div>
          </div>
        )}
        {person.likes && <div className="card py-3"><p className="label">Likes</p><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{person.likes}</p></div>}
        {person.notes && <div className="card py-3"><p className="label">Notes</p><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{person.notes}</p></div>}
        {debts && debts.length > 0 && (
          <Link to="/debts" className="card block py-3">
            <p className="label">Open debts</p>
            {debts.map((d) => (
              <p key={d.id} className="text-sm">{d.direction === 'owedToMe' ? 'Owes you' : 'You owe'} {d.kind === 'money' ? peso(d.amount ?? 0) : d.itemName}{d.purpose ? ` · ${d.purpose}` : ''}</p>
            ))}
          </Link>
        )}
      </div>

      <div className="mt-6 mb-2 flex items-center justify-between">
        <h2 className="text-lg font-bold">Memories</h2>
        <Link to={`/capture?person=${person.id}`} className="btn-primary px-3 py-1.5"><Icon name="plus" className="h-4 w-4" /> Add</Link>
      </div>
      {memories?.length === 0 && <p className="muted card text-center">No memories with {person.name} yet.</p>}
      <div className="space-y-3">{memories?.map((m) => <MemoryCard key={m.id} m={m} showDate />)}</div>

      <EditPerson person={person} open={editing} onClose={() => setEditing(false)} onDelete={remove} />
    </div>
  )
}

function EditPerson({ person, open, onClose, onDelete }: { person: Person; open: boolean; onClose: () => void; onDelete: () => void }) {
  const [p, setP] = useState(person)
  useEffect(() => { if (open) setP(person) }, [open, person])
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!p.name.trim()) return
    await db.people.put({ ...p, name: p.name.trim() })
    onClose()
  }
  const set = (k: keyof Person) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setP({ ...p, [k]: e.target.value || undefined })
  return (
    <Sheet open={open} onClose={onClose} title="Edit person">
      <form onSubmit={save} className="space-y-3">
        <PhotoPicker photos={p.photo ? [p.photo] : []} onChange={(ph) => setP({ ...p, photo: ph[0] })} max={1} label="Photo" />
        <Field label="Name"><input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Relation"><input className="input" value={p.relation ?? ''} onChange={set('relation')} placeholder="Friend, boss…" /></Field>
          <Field label="Birthday"><input type="date" className="input" value={p.birthday ?? ''} onChange={set('birthday')} /></Field>
        </div>
        <Field label="Likes / gift ideas"><textarea className="input" rows={2} value={p.likes ?? ''} onChange={set('likes')} placeholder="Milk tea, K-dramas…" /></Field>
        <Field label="Notes"><textarea className="input" rows={3} value={p.notes ?? ''} onChange={set('notes')} placeholder="Kids' names, allergies, things to ask about…" /></Field>
        <button className="btn-primary w-full">Save</button>
        <button type="button" onClick={() => { onClose(); onDelete() }} className="btn-danger w-full">Delete person</button>
      </form>
    </Sheet>
  )
}
