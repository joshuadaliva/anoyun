import { useEffect, useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { db } from '../db'
import type { Fact } from '../types'
import { FACT_CATEGORIES, SENSITIVE_HINT } from '../lib/constants'
import { decrypt, encrypt } from '../lib/crypto'
import { uid } from '../lib/format'
import { useOnce } from '../lib/once'
import { PinDialog } from '../components/PinDialog'
import { Icon } from '../components/Icon'
import { Empty, Fab, Field, PageHeader, Sheet } from '../components/ui'
import { toast, useApp, confirmDelete } from '../store'
import { Lock as LockIcon } from 'lucide-react'
import { IconTile } from '../components/Icon'

const cat = (id: string) => FACT_CATEGORIES.find((c) => c.id === id) ?? FACT_CATEGORIES[FACT_CATEGORIES.length - 1]

export default function Facts() {
  const facts = useLiveQuery(() => db.facts.toArray())
  const vaultKey = useApp((s) => s.vaultKey)
  const setVaultKey = useApp((s) => s.setVaultKey)
  const [filter, setFilter] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [pinFor, setPinFor] = useState<null | ((k: CryptoKey) => void)>(null)
  const [editing, setEditing] = useState<Partial<Fact> | null>(null)

  useEffect(() => { if (!vaultKey) setRevealed({}) }, [vaultKey])
  // Hide revealed values again after 30 seconds
  useEffect(() => {
    if (!Object.keys(revealed).length) return
    const t = setTimeout(() => setRevealed({}), 30_000)
    return () => clearTimeout(t)
  }, [revealed])

  function withKey(fn: (k: CryptoKey) => void) {
    if (vaultKey) fn(vaultKey)
    else setPinFor(() => fn)
  }
  async function plain(f: Fact, k: CryptoKey) {
    return f.sensitive && f.iv ? decrypt(k, f.value, f.iv) : f.value
  }
  function reveal(f: Fact) {
    if (revealed[f.id] !== undefined) return setRevealed(({ [f.id]: _, ...rest }) => rest)
    withKey(async (k) => {
      const v = await plain(f, k)
      setRevealed((r) => ({ ...r, [f.id]: v }))
    })
  }
  async function copy(f: Fact) {
    const go = async (text: string) => {
      await navigator.clipboard.writeText(text)
      toast(`${f.label} copied.`)
    }
    if (!f.sensitive) return go(f.value)
    withKey(async (k) => go(await plain(f, k)))
  }
  function edit(f: Fact) {
    if (!f.sensitive) return setEditing(f)
    withKey(async (k) => setEditing({ ...f, value: await plain(f, k) }))
  }

  const shown = (facts ?? []).filter((f) => !filter || f.category === filter)
  const groups = FACT_CATEGORIES.map((c) => ({ ...c, facts: shown.filter((f) => cat(f.category).id === c.id).sort((a, b) => a.label.localeCompare(b.label)) })).filter((g) => g.facts.length)
  const filterCat = filter ? cat(filter) : null
  const missingTemplates = filterCat ? filterCat.template.filter((t) => !shown.some((f) => f.label.toLowerCase() === t.toLowerCase())) : []

  return (
    <div>
      <PageHeader title="Facts vault" subtitle="Numbers and details you always look up" right={
        vaultKey ? <button onClick={() => setVaultKey(null)} className="head-pill"><Icon name="lock" className="h-4 w-4" /> Lock</button> : null
      } />
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <button onClick={() => setFilter(null)} className={`${!filter ? 'chip-on' : 'chip'} shrink-0 px-3 py-1.5 text-sm`}>All</button>
        {FACT_CATEGORIES.map((c) => (
          <button key={c.id} onClick={() => setFilter(filter === c.id ? null : c.id)} className={`${filter === c.id ? 'chip-on' : 'chip'} shrink-0 px-3 py-1.5 text-sm`}><c.icon className="h-3.5 w-3.5" /> {c.label}</button>
        ))}
      </div>

      {missingTemplates.length > 0 && (
        <div className="mb-4">
          <p className="label">Quick add</p>
          <div className="flex flex-wrap gap-1.5">
            {missingTemplates.map((t) => (
              <button key={t} onClick={() => setEditing({ category: filterCat!.id, label: t, sensitive: SENSITIVE_HINT.test(t) })} className="chip border border-dashed border-orange-400 bg-transparent text-orange-600 dark:text-orange-400">+ {t}</button>
            ))}
          </div>
        </div>
      )}

      {facts && facts.length === 0 && !filter && <Empty icon={LockIcon} title="Your vault is empty" hint="Save plate numbers, sizes, ID numbers, Wi-Fi passwords… Pick a category above for quick templates." />}

      {groups.map((g) => (
        <section key={g.id} className="mb-5">
          <h2 className="section-title mt-0 flex items-center gap-2"><IconTile icon={g.icon} size="h-6 w-6" iconSize="h-3.5 w-3.5" className="rounded-lg" /> {g.label}</h2>
          <div className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
            {g.facts.map((f) => {
              const value = f.sensitive ? revealed[f.id] : f.value
              return (
                <div key={f.id} className="flex items-center gap-2 px-4 py-3">
                  <button onClick={() => edit(f)} className="min-w-0 flex-1 text-left">
                    <p className="text-xs font-medium text-stone-500 dark:text-stone-400">{f.label} {f.sensitive && <Icon name="lock" className="inline h-3 w-3" />}</p>
                    <p className={`truncate font-semibold ${f.sensitive && value === undefined ? 'select-none tracking-widest blur-[5px]' : ''}`}>
                      {value === undefined ? '••••••••••' : value || '…'}
                    </p>
                  </button>
                  {f.sensitive && (
                    <button onClick={() => reveal(f)} className="rounded-full p-2 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Show or hide"><Icon name="eye" className="h-4 w-4" /></button>
                  )}
                  <button onClick={() => copy(f)} className="rounded-full p-2 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Copy"><Icon name="copy" className="h-4 w-4" /></button>
                </div>
              )
            })}
          </div>
        </section>
      ))}

      <Fab label="Add fact" onClick={() => setEditing({ category: filter ?? 'other', sensitive: false })} />
      <EditFact key={editing ? `${editing.id ?? 'new'}-${editing.label ?? ''}` : 'closed'} value={editing} onClose={() => setEditing(null)} withKey={withKey} />
      <PinDialog open={!!pinFor} onClose={() => setPinFor(null)} onUnlocked={(k) => pinFor?.(k)} />
    </div>
  )
}

function EditFact({ value, onClose, withKey }: { value: Partial<Fact> | null; onClose: () => void; withKey: (fn: (k: CryptoKey) => void) => void }) {
  // Remounted (via key) each time it opens, so the initial state is the value being edited
  const [f, setF] = useState<Partial<Fact>>(() => value ?? {})
  const [touchedSensitive, setTouchedSensitive] = useState(!!value?.id)

  const template = cat(f.category ?? 'other').template

  function setLabel(label: string) {
    setF((x) => ({ ...x, label, sensitive: touchedSensitive ? x.sensitive : SENSITIVE_HINT.test(label) }))
  }
  // The same id for every try, so an encrypted one that is still saving is never stored twice
  const [newId] = useState(uid)
  const save = useOnce(async () => {
    const label = f.label?.trim()
    const text = f.value?.trim() ?? ''
    if (!label || !text) return toast('Fill in the label and the value.')
    const now = Date.now()
    const base = { id: f.id ?? newId, category: f.category ?? 'other', label, createdAt: f.createdAt ?? now, updatedAt: now }
    if (f.sensitive) {
      withKey(async (k) => {
        const c = await encrypt(k, text)
        await db.facts.put({ ...base, sensitive: true, value: c.value, iv: c.iv })
        toast('Saved and encrypted.')
        onClose()
      })
    } else {
      await db.facts.put({ ...base, sensitive: false, value: text })
      onClose()
    }
  })
  async function remove() {
    const existing = await db.facts.get(f.id!)
    if (!await confirmDelete({ title: `Delete ${existing?.label ?? 'this'}?`, body: 'It will be removed from your saved info.' })) return
    await db.facts.delete(f.id!)
    onClose()
    if (existing) toast(`${existing.label} deleted.`, { label: 'Undo', run: () => db.facts.put(existing) }, 6000)
  }
  return (
    <Sheet open={!!value} onClose={onClose} title={f.id ? 'Edit fact' : 'New fact'}>
      <form onSubmit={save} className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {FACT_CATEGORIES.map((c) => (
            <button type="button" key={c.id} onClick={() => setF({ ...f, category: c.id })} className={f.category === c.id ? 'chip-on px-3 py-1.5' : 'chip px-3 py-1.5'}><c.icon className="h-3.5 w-3.5" /> {c.label}</button>
          ))}
        </div>
        <Field label="Label">
          <input className="input" list="fact-labels" value={f.label ?? ''} onChange={(e) => setLabel(e.target.value)} placeholder="Plate number" autoFocus={!f.label} />
          <datalist id="fact-labels">{template.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        <Field label="Value"><input className="input" value={f.value ?? ''} onChange={(e) => setF({ ...f, value: e.target.value })} placeholder="ABC 1234" autoFocus={!!f.label} autoComplete="off" /></Field>
        <label className="flex items-start gap-3 rounded-xl bg-stone-50 p-3 dark:bg-stone-800/50">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-orange-600" checked={!!f.sensitive} onChange={(e) => { setTouchedSensitive(true); setF({ ...f, sensitive: e.target.checked }) }} />
          <span className="text-sm">
            <b>Sensitive</b>
            <span className="muted block">Encrypted with your PIN, hidden until you tap, and never sent to the AI.</span>
          </span>
        </label>
        <button className="btn-primary w-full">Save</button>
        {f.id && <button type="button" onClick={remove} className="btn-danger w-full">Delete</button>}
      </form>
    </Sheet>
  )
}
