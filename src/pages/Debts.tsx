import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { format, parseISO, isBefore } from 'date-fns'
import { db } from '../db'
import type { Debt, DebtDirection } from '../types'
import { dayKey, peso, uid } from '../lib/format'
import { downloadIcs } from '../lib/ics'
import { PersonPicker } from '../components/PersonPicker'
import { Icon } from '../components/Icon'
import { Empty, Fab, Field, PageHeader, Sheet } from '../components/ui'
import { toast, confirmDelete } from '../store'
import { Banknote, Handshake, Package, Receipt } from 'lucide-react'
import { IconTile } from '../components/Icon'
import { DictateButton } from '../components/DictateButton'
import { parseDebt } from '../lib/parse'
import { aiAvailable, AiError } from '../lib/ai'
import { parseCommand } from '../lib/aiTasks'

type Tab = 'owedToMe' | 'iOwe' | 'settled'

export default function Debts() {
  const [tab, setTab] = useState<Tab>('owedToMe')
  const [adding, setAdding] = useState(false)
  // ?open=<debtId> (from a note's "Debts" tag) opens that record straight away
  const [params, setParams] = useSearchParams()
  const [open, setOpenState] = useState<string | null>(params.get('open'))
  const setOpen = (id: string | null) => { setOpenState(id); if (!id && params.has('open')) setParams({}, { replace: true }) }
  const data = useLiveQuery(async () => {
    const [debts, payments] = await Promise.all([db.debts.toArray(), db.payments.toArray()])
    const paid: Record<string, number> = {}
    for (const p of payments) paid[p.debtId] = (paid[p.debtId] ?? 0) + p.amount
    const withLeft = debts.map((d) => ({ ...d, paid: paid[d.id] ?? 0, left: d.kind === 'money' ? Math.max(0, (d.amount ?? 0) - (paid[d.id] ?? 0)) : 0 }))
    const open = withLeft.filter((d) => !d.settled)
    const sum = (dir: DebtDirection) => open.filter((d) => d.direction === dir).reduce((a, d) => a + d.left, 0)
    return { all: withLeft, owedToMe: sum('owedToMe'), iOwe: sum('iOwe') }
  })

  const list = (data?.all ?? [])
    .filter((d) => (tab === 'settled' ? d.settled : !d.settled && d.direction === tab))
    .sort((a, b) => (tab === 'settled' ? (b.settledAt ?? 0) - (a.settledAt ?? 0) : (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')))

  const byPerson = new Map<string, number>()
  if (tab !== 'settled') for (const d of list) if (d.kind === 'money') byPerson.set(d.personName, (byPerson.get(d.personName) ?? 0) + d.left)

  const today = dayKey()

  return (
    <div>
      <PageHeader title="Debts & loans" subtitle="Who owes you, and who you owe" />
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-orange-500 p-4 text-white">
          <p className="text-xs font-semibold text-white/80">Owed to you</p>
          <p className="font-display text-2xl font-bold">{peso(data?.owedToMe ?? 0)}</p>
        </div>
        <div className="rounded-2xl bg-stone-900 p-4 text-white dark:bg-stone-800">
          <p className="text-xs font-semibold text-white/60">You owe</p>
          <p className="font-display text-2xl font-bold">{peso(data?.iOwe ?? 0)}</p>
        </div>
      </div>

      <div className="my-4 grid grid-cols-3 rounded-xl bg-stone-100 p-1 text-sm font-semibold dark:bg-stone-800">
        {([['owedToMe', 'Owed to me'], ['iOwe', 'I owe'], ['settled', 'Settled']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`rounded-lg py-2 ${tab === id ? 'bg-white shadow-sm dark:bg-stone-900' : 'text-stone-500'}`}>{label}</button>
        ))}
      </div>

      {byPerson.size > 1 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {[...byPerson].map(([name, total]) => <span key={name} className="chip">{name}: {peso(total)}</span>)}
        </div>
      )}

      {data && list.length === 0 && <Empty icon={tab === 'settled' ? Receipt : Handshake} title={tab === 'settled' ? 'Nothing settled yet' : 'All clear'} />}
      <div className="space-y-2">
        {list.map((d) => {
          const overdue = !d.settled && d.dueDate && isBefore(parseISO(d.dueDate), parseISO(today))
          return (
            <button key={d.id} onClick={() => setOpen(d.id)} className="card flex w-full items-center gap-3 py-3 text-left">
              <IconTile icon={d.kind === 'money' ? Banknote : Package} size="h-11 w-11" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{d.personName}</p>
                <p className="muted truncate text-xs">
                  {d.purpose || (d.kind === 'item' ? 'Borrowed item' : 'Money')} · {format(parseISO(d.date), 'MMM d')}
                </p>
                {/* Own line, so a long purpose never cuts off "overdue" */}
                {d.dueDate && <p className={`text-xs ${overdue ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-stone-500 dark:text-stone-400'}`}>Due {format(parseISO(d.dueDate), 'MMM d')}{overdue ? ' (overdue)' : ''}</p>}
              </div>
              <div className="text-right">
                <p className="font-bold">{d.kind === 'money' ? peso(d.settled ? d.amount ?? 0 : d.left) : d.itemName}</p>
                {d.kind === 'money' && d.paid > 0 && !d.settled && <p className="muted text-xs">of {peso(d.amount ?? 0)}</p>}
              </div>
            </button>
          )
        })}
      </div>

      <Fab label="Add" onClick={() => setAdding(true)} />
      <AddDebt open={adding} onClose={() => setAdding(false)} defaultDirection={tab === 'iOwe' ? 'iOwe' : 'owedToMe'} />
      <DebtSheet debt={data?.all.find((d) => d.id === open) ?? null} onClose={() => setOpen(null)} />
    </div>
  )
}

function AddDebt({ open, onClose, defaultDirection }: { open: boolean; onClose: () => void; defaultDirection: DebtDirection }) {
  const [direction, setDirection] = useState<DebtDirection>(defaultDirection)
  const [kind, setKind] = useState<'money' | 'item'>('money')
  const [person, setPerson] = useState<string[]>([])
  const [amount, setAmount] = useState('')
  const [itemName, setItemName] = useState('')
  const [purpose, setPurpose] = useState('')
  const [date, setDate] = useState(dayKey())
  const [dueDate, setDueDate] = useState('')
  const [wasOpen, setWasOpen] = useState(false)
  const [phrase, setPhrase] = useState('')
  const [newName, setNewName] = useState('')
  const [thinking, setThinking] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) { setDirection(defaultDirection); setKind('money'); setPerson([]); setAmount(''); setItemName(''); setPurpose(''); setDate(dayKey()); setDueDate(''); setPhrase(''); setNewName('') }
  }

  async function usePerson(name: string) {
    const p = await db.people.filter((x) => x.name.toLowerCase() === name.toLowerCase()).first()
    if (p) { setPerson([p.id]); setNewName('') } else { setPerson([]); setNewName(name) }
  }
  function fromPhrase(text: string) {
    setPhrase(text)
    const r = parseDebt(text)
    if (!r) return
    setDirection(r.direction); setKind('money'); setAmount(String(r.amount)); setPurpose(r.purpose ?? '')
    usePerson(r.person)
  }
  async function aiFill() {
    if (!(await aiAvailable())) return toast('Needs internet and a Gemini key. Fill in the form instead.')
    setThinking(true)
    try {
      const c = await parseCommand(phrase)
      if (c.kind !== 'debt' || !c.person) toast("Couldn't understand that as a debt. Fill in the form below.")
      else {
        if (c.direction) setDirection(c.direction)
        if (c.amount) { setKind('money'); setAmount(String(c.amount)) } else if (c.itemName) { setKind('item'); setItemName(c.itemName) }
        setPurpose(c.purpose ?? '')
        if (c.due && /^\d{4}-\d{2}-\d{2}$/.test(c.due)) setDueDate(c.due)
        await usePerson(c.person)
      }
    } catch (e) {
      toast(e instanceof AiError ? e.message : 'AI request failed.')
    }
    setThinking(false)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    let p = person[0] ? await db.people.get(person[0]) : undefined
    if (!p && newName.trim()) {
      p = { id: uid(), name: newName.trim(), createdAt: Date.now() }
      await db.people.add(p)
    }
    if (!p) return toast('Pick or add a person.')
    const amt = parseFloat(amount)
    if (kind === 'money' && !(amt > 0)) return toast('Enter an amount.')
    if (kind === 'item' && !itemName.trim()) return toast('What item?')
    await db.debts.add({
      id: uid(), personId: p.id, personName: p.name, direction, kind,
      amount: kind === 'money' ? amt : undefined, itemName: kind === 'item' ? itemName.trim() : undefined,
      purpose: purpose.trim() || undefined, date, dueDate: dueDate || undefined, settled: false, createdAt: Date.now(),
    })
    toast('Saved.')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="New record">
      <form onSubmit={save} className="space-y-3">
        <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800/50">
          <span className="label">Say it in one line</span>
          <input className="input" value={phrase} onChange={(e) => fromPhrase(e.target.value)} placeholder="Inutang ni Mark ang 500 para sa lunch" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <DictateButton onText={(t) => fromPhrase(phrase ? `${phrase} ${t}` : t)} />
            {phrase.trim().length > 3 && (
              <button type="button" onClick={aiFill} disabled={thinking} className="btn-ghost"><Icon name="sparkles" className="h-4 w-4" /> {thinking ? 'Thinking…' : 'Fill with AI'}</button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setDirection('owedToMe')} className={direction === 'owedToMe' ? 'btn-primary' : 'btn-ghost'}>They owe me</button>
          <button type="button" onClick={() => setDirection('iOwe')} className={direction === 'iOwe' ? 'btn bg-stone-900 text-orange-400 dark:bg-stone-700' : 'btn-ghost'}>I owe them</button>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setKind('money')} className={kind === 'money' ? 'chip-on px-3 py-1.5' : 'chip px-3 py-1.5'}><Banknote className="h-3.5 w-3.5" /> Money</button>
          <button type="button" onClick={() => setKind('item')} className={kind === 'item' ? 'chip-on px-3 py-1.5' : 'chip px-3 py-1.5'}><Package className="h-3.5 w-3.5" /> Borrowed item</button>
        </div>
        <Field label="Person">
          {newName && person.length === 0 && (
            <div className="mb-2 flex items-center gap-2 text-sm">
              <span className="chip-on">+ {newName}</span><span className="muted">new person, added when you save</span>
              <button type="button" onClick={() => setNewName('')} className="text-stone-400" aria-label="Clear"><Icon name="x" className="h-4 w-4" /></button>
            </div>
          )}
          <PersonPicker value={person} onChange={(v) => { setPerson(v); if (v.length) setNewName('') }} single />
        </Field>
        {kind === 'money'
          ? <Field label="Amount (₱)"><input className="input text-lg" type="number" inputMode="decimal" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500" /></Field>
          : <Field label="Item"><input className="input" value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="My book" /></Field>}
        <Field label="For what (optional)"><input className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Lunch" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value || dayKey())} /></Field>
          <Field label="Due (optional)"><input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        </div>
        <button className="btn-primary w-full">Save</button>
      </form>
    </Sheet>
  )
}

function DebtSheet({ debt, onClose }: { debt: (Debt & { paid: number; left: number }) | null; onClose: () => void }) {
  const payments = useLiveQuery(async () => (debt ? db.payments.where('debtId').equals(debt.id).sortBy('at') : []), [debt?.id]) ?? []
  const [pay, setPay] = useState('')
  if (!debt) return null

  async function addPayment(e: React.FormEvent) {
    e.preventDefault()
    const amt = parseFloat(pay)
    if (!(amt > 0)) return
    await db.payments.add({ id: uid(), debtId: debt!.id, amount: amt, at: Date.now() })
    if (amt >= debt!.left) await db.debts.update(debt!.id, { settled: true, settledAt: Date.now() })
    setPay('')
    toast(amt >= debt!.left ? 'Fully paid.' : `${peso(debt!.left - amt)} left.`)
  }
  async function toggleSettled() {
    await db.debts.update(debt!.id, debt!.settled ? { settled: false, settledAt: undefined } : { settled: true, settledAt: Date.now() })
    onClose()
  }
  async function remove() {
    const copy = { ...debt! }
    const pays = payments
    if (!await confirmDelete({ title: 'Delete this record?', body: `${title}${pays.length ? `, with ${pays.length} payment${pays.length > 1 ? 's' : ''}` : ''}. This removes it from your list.` })) return
    await db.transaction('rw', db.debts, db.payments, async () => {
      await db.payments.bulkDelete(pays.map((p) => p.id))
      await db.debts.delete(copy.id)
    })
    onClose()
    toast('Record deleted.', { label: 'Undo', run: async () => { const { paid: _p, left: _l, ...d } = copy; await db.debts.put(d); await db.payments.bulkPut(pays) } }, 6000)
  }
  const title = debt.direction === 'owedToMe' ? `${debt.personName} owes you` : `You owe ${debt.personName}`

  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="space-y-4">
        <div className="text-center">
          <p className="text-4xl font-bold">{debt.kind === 'money' ? peso(debt.settled ? 0 : debt.left) : debt.itemName}</p>
          {debt.kind === 'money' && <p className="muted">{debt.settled ? 'Settled' : 'left'} · original {peso(debt.amount ?? 0)}</p>}
          {debt.purpose && <p className="mt-1">For: {debt.purpose}</p>}
          <p className="muted text-xs">Since {format(parseISO(debt.date), 'MMM d, yyyy')}{debt.dueDate ? ` · due ${format(parseISO(debt.dueDate), 'MMM d, yyyy')}` : ''}</p>
        </div>
        {payments.length > 0 && (
          <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-800/50">
            <p className="label">Payments</p>
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between py-0.5">
                <span>{format(p.at, 'MMM d, h:mm a')}</span><span className="font-semibold">{peso(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
        {debt.kind === 'money' && !debt.settled && (
          <form onSubmit={addPayment} className="flex gap-2">
            <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={pay} onChange={(e) => setPay(e.target.value)} placeholder="Partial payment ₱" />
            <button className="btn-primary shrink-0">Add</button>
          </form>
        )}
        <button onClick={toggleSettled} className={debt.settled ? 'btn-ghost w-full' : 'btn-primary w-full'}>
          <Icon name="check" className="h-4 w-4" />
          {debt.settled ? 'Mark as not settled' : debt.kind === 'money' ? 'Mark fully paid' : 'Mark as returned'}
        </button>
        {debt.dueDate && !debt.settled && (
          <button onClick={() => downloadIcs({ title: `${title}: ${debt.kind === 'money' ? peso(debt.left) : debt.itemName}`, start: parseISO(debt.dueDate!), allDay: true, description: debt.purpose })} className="btn-ghost w-full">
            <Icon name="calendar" className="h-4 w-4" /> Add due date to my calendar
          </button>
        )}
        <button onClick={remove} className="btn-danger w-full">Delete record</button>
      </div>
    </Sheet>
  )
}
