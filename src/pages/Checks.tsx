import { useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { db } from '../db'
import type { CheckType } from '../types'
import { ago, dayKey, prettyDay, time, uid } from '../lib/format'
import { Icon } from '../components/Icon'
import { Empty, Field, PageHeader, Sheet } from '../components/ui'
import { toast, confirmDelete } from '../store'
import { motion } from 'motion/react'
import { CircleCheckBig } from 'lucide-react'
import { CHECK_ICONS, checkIcon, checkIconKey } from '../lib/checkIcons'
import { useFocusParam, useScrollToFocus } from '../lib/focus'
import { useOnce } from '../lib/once'


export default function Checks() {
  const today = dayKey()
  const types = useLiveQuery(() => db.checkTypes.orderBy('order').toArray())
  const stats = useLiveQuery(async () => {
    const all = await db.checkTypes.toArray()
    const out: Record<string, { last?: number; today: number }> = {}
    for (const t of all) {
      const last = await db.checkLogs.where('typeId').equals(t.id).reverse().sortBy('at').then((l) => l[0]?.at)
      const todayCount = await db.checkLogs.where('[typeId+date]').equals([t.id, today]).count()
      out[t.id] = { last, today: todayCount }
    }
    return out
  }, [today]) ?? {}
  // From a note's "Did I do it" tag: the exact log(s) it made glow in Recent
  const focusLogs = useFocusParam('log')
  const focusIds = new Set(focusLogs?.split(',') ?? [])
  const recent = useLiveQuery(async () => {
    const list = await db.checkLogs.orderBy('at').reverse().limit(30).toArray()
    // An older log the link points at still shows, at the end
    const missing = [...focusIds].filter((id) => !list.some((l) => l.id === id))
    const extra = missing.length ? (await db.checkLogs.bulkGet(missing)).filter((l) => !!l) : []
    return [...list, ...extra]
  }, [focusLogs])
  useScrollToFocus(recent, focusLogs)
  const [editing, setEditing] = useState<CheckType | 'new' | null>(null)
  const [manage, setManage] = useState(false)
  const [flash, setFlash] = useState<string | null>(null)

  async function log(t: CheckType) {
    if (manage) return setEditing(t)
    const id = uid()
    const at = Date.now()
    await db.checkLogs.add({ id, typeId: t.id, at, date: dayKey(at) })
    navigator.vibrate?.(30)
    setFlash(t.id)
    setTimeout(() => setFlash(null), 700)
    toast(`${t.label} · logged at ${time(at)}`, { label: 'Undo', run: () => db.checkLogs.delete(id) }, 7000)
  }

  return (
    <div>
      <PageHeader title="Did I already do it?" subtitle="One tap logs the exact time" right={
        manage
          ? <button onClick={() => setManage(false)} className="btn-primary h-9 rounded-full px-3.5 py-0 text-sm">Done</button>
          : <button onClick={() => setManage(true)} className="head-btn" aria-label="Edit buttons" title="Edit"><Icon name="edit" className="h-[18px] w-[18px]" /></button>
      } />
      {types?.length === 0 && <Empty icon={CircleCheckBig} title="No buttons yet" hint="Add things you tend to second-guess, like medicine or locking the door." />}
      <div className="grid grid-cols-2 gap-3">
        {types?.map((t) => {
          const s = stats[t.id]
          const TIcon = checkIcon(t)
          const done = t.dailyTarget ? (s?.today ?? 0) >= t.dailyTarget : (s?.today ?? 0) > 0
          return (
            <motion.button key={t.id} onClick={() => log(t)} whileTap={{ scale: 0.93 }} layout
              animate={flash === t.id ? { scale: [1, 1.05, 1] } : {}} transition={{ duration: 0.35 }}
              className={`card relative flex flex-col items-start gap-1 overflow-hidden text-left ${done ? '!border-orange-300 !bg-orange-50 dark:!border-orange-500/40 dark:!bg-orange-500/10' : ''} ${manage ? 'border-dashed !border-orange-400' : ''}`}>
              <motion.span layout="position" className={`mb-1 flex h-10 w-10 items-center justify-center rounded-xl ${done ? 'bg-orange-500 text-white' : 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400'}`}><TIcon className="h-5 w-5" /></motion.span>
              <motion.span layout="position" className="font-semibold leading-tight">{t.label}</motion.span>
              <motion.span layout="position" className="text-xs text-stone-500 dark:text-stone-400">
                {s?.last ? <>Last: <b className="text-stone-700 dark:text-stone-200">{s.last > Date.now() - 86_400_000 ? time(s.last) : prettyDay(dayKey(s.last))}</b> ({ago(s.last)})</> : 'Never logged'}
              </motion.span>
              {t.dailyTarget ? (
                <motion.span layout="position" className={`${done ? 'chip-on' : 'chip'} mt-1`}>{s?.today ?? 0}/{t.dailyTarget} today</motion.span>
              ) : done ? <motion.span layout="position" className="chip-on mt-1">Done today</motion.span> : null}
              {manage && <Icon name="edit" className="absolute right-3 top-3 h-4 w-4 text-orange-500" />}
              {flash === t.id && (
                <motion.span initial={{ scale: 0, opacity: 0.9 }} animate={{ scale: 8, opacity: 0 }} transition={{ duration: 0.7 }}
                  className="pointer-events-none absolute left-8 top-8 h-10 w-10 rounded-full bg-orange-400/40" />
              )}
            </motion.button>
          )
        })}
        <button onClick={() => setEditing('new')} className="flex min-h-32 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-stone-300 text-sm font-semibold text-stone-500 transition hover:border-orange-400 hover:text-orange-600 dark:border-stone-700">
          <Icon name="plus" /> Add button
        </button>
      </div>

      {recent && recent.length > 0 && (
        <>
          <h2 className="section-title">Recent</h2>
          <div className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
            {recent.map((l) => {
              const t = types?.find((x) => x.id === l.typeId)
              const TIcon = checkIcon(t)
              return (
                <div key={l.id} data-focus={focusIds.has(l.id) ? 'true' : undefined} className={`flex items-center gap-3 px-4 py-2.5 text-sm ${focusIds.has(l.id) ? 'focus-flash' : ''}`}>
                  <TIcon className="h-5 w-5 shrink-0 text-stone-400" />
                  {/* The date goes under the name: side by side, a long one squeezed the other and no two rows lined up */}
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[15px] font-medium leading-snug">{t?.label ?? 'Deleted button'}</p>
                    <p className="text-[13px] text-stone-500 dark:text-stone-400">{prettyDay(l.date)} · {time(l.at)}</p>
                  </div>
                  <button onClick={async () => { await db.checkLogs.delete(l.id); toast(`${t?.label ?? 'Log'} at ${time(l.at)} removed.`, { label: 'Undo', run: () => db.checkLogs.put(l) }, 6000) }} className="-my-2.5 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-stone-400 hover:text-rose-600" aria-label="Delete log"><Icon name="x" className="h-4 w-4" /></button>
                </div>
              )
            })}
          </div>
        </>
      )}
      <EditCheck value={editing} onClose={() => setEditing(null)} nextOrder={types?.length ?? 0} />
    </div>
  )
}

function EditCheck({ value, onClose, nextOrder }: { value: CheckType | 'new' | null; onClose: () => void; nextOrder: number }) {
  const existing = value && value !== 'new' ? value : null
  const [emoji, setEmoji] = useState('pill')
  const [label, setLabel] = useState('')
  const [target, setTarget] = useState('')
  const [key, setKey] = useState<string | null>(null)
  const currentKey = existing?.id ?? (value === 'new' ? 'new' : null)
  if (currentKey !== key) {
    setKey(currentKey)
    setEmoji(existing ? checkIconKey(existing) : 'pill')
    setLabel(existing?.label ?? '')
    setTarget(existing?.dailyTarget ? String(existing.dailyTarget) : '')
  }

  const save = useOnce(async () => {
    if (!label.trim()) return
    const dailyTarget = parseInt(target) > 0 ? parseInt(target) : undefined
    if (existing) await db.checkTypes.update(existing.id, { emoji, label: label.trim(), dailyTarget })
    else await db.checkTypes.add({ id: uid(), emoji, label: label.trim(), dailyTarget, order: nextOrder, createdAt: Date.now() })
    onClose()
  })
  async function remove() {
    if (!existing) return
    if (!await confirmDelete({ title: `Remove the “${existing.label}” button?`, body: 'It will no longer show in Did I do it.', confirmLabel: 'Remove' })) return
    await db.checkTypes.delete(existing.id)
    onClose()
    toast(`${existing.label} removed.`, { label: 'Undo', run: () => db.checkTypes.put(existing) }, 6000)
  }
  return (
    <Sheet open={!!value} onClose={onClose} title={existing ? 'Edit button' : 'New button'}>
      <form onSubmit={save} className="space-y-3">
        <div>
          <span className="label">Icon</span>
          <div className="grid grid-cols-8 gap-1.5">
            {Object.entries(CHECK_ICONS).map(([k, { icon: I, label: l }]) => (
              <button type="button" key={k} onClick={() => setEmoji(k)} title={l} aria-label={l} aria-pressed={emoji === k}
                className={`flex aspect-square items-center justify-center rounded-xl transition ${emoji === k ? 'bg-orange-500 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300'}`}>
                <I className="h-5 w-5" />
              </button>
            ))}
          </div>
        </div>
        <Field label="Label"><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Took my vitamins" autoFocus /></Field>
        <Field label="Times per day (optional)"><input className="input" type="number" min={1} max={12} inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 2" /></Field>
        <button className="btn-primary w-full">Save</button>
        {existing && <button type="button" onClick={remove} className="btn-danger w-full">Delete button</button>}
      </form>
    </Sheet>
  )
}
