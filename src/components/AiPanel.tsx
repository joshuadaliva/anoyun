import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { format, isThisYear, parseISO } from 'date-fns'
import { db } from '../db'
import type { Extraction, Memory, RemovedPlan } from '../types'
import { aiAvailable, AiError } from '../lib/ai'
import { doExtract, doPhotos, doTranscribe, kickAi } from '../lib/aiWorker'
import { placeItem } from '../lib/places'
import { sameName, samePerson, taggedByAi } from '../lib/noteEdit'
import { cleanDate, dayKey, peso, splitTask, taskDetailRows, uid } from '../lib/format'
import { downloadIcs } from '../lib/ics'
import { toast, useApp } from '../store'
import { plansOf, restorable, restorePlan, setTaskDone } from '../lib/planStore'
import { answerPhotoSuggestion, photoSuggestionCount } from '../lib/photoSuggest'
import { fileOffer } from '../lib/autoFile'
import { DeletePlanButton } from './DeletePlan'
import { BellPlus, CalendarDays, Car, Check, CircleCheck, Images, ListTodo, PackageSearch, RefreshCw, RotateCcw, UserPlus, X, HandCoins, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'

/** Shows what the AI found in a memory, with one-tap actions. */
export function AiPanel({ m }: { m: Memory }) {
  const people = useLiveQuery(() => db.people.toArray()) ?? []
  // The AI is on THIS note right now, started by you or in the background
  const working = useApp((s) => s.readingIds.includes(m.id))
  const [busy, setBusy] = useState<string | null>(null)
  const ai = m.ai
  const plans = useLiveQuery(() => plansOf(m.id), [m.id])
  const tasks = plans?.tasks ?? [], events = plans?.events ?? []
  const deleted = plans ? restorable(m, tasks, events) : []
  const hasPhotoSuggestions = photoSuggestionCount(ai) > 0
  // From the Timeline's "N suggestions" tag: jump to them
  useEffect(() => {
    if (hasPhotoSuggestions && location.hash === '#photo-suggestions') setTimeout(() => document.getElementById('photo-suggestions')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350)
  }, [hasPhotoSuggestions])
  const checkTypes = useLiveQuery(() => db.checkTypes.toArray()) ?? []
  const handled = new Set(ai?.handled ?? [])
  const linkedNames = new Set(people.filter((p) => m.peopleIds.includes(p.id)).map((p) => p.name.toLowerCase()))
  // People you took off this note or dismissed: not suggested again, also under a longer or shorter name
  const noPeople = [...people.filter((p) => m.removedPeople?.includes(p.id)).map((p) => p.name), ...(ai?.handled ?? []).flatMap((k) => (k.startsWith('person:') ? k.slice(7) : []))]
  const newPeople = (ai?.people ?? []).filter((n) => !noPeople.some((x) => sameName(x, n)) && ![...linkedNames].some((l) => samePerson(l, n)))

  async function markHandled(key: string) {
    const cur = await db.memories.get(m.id)
    if (cur?.ai) await db.memories.update(m.id, { ai: { ...cur.ai, handled: [...cur.ai.handled, key] } })
  }
  async function personId(name: string) {
    const existing = people.find((p) => p.name.toLowerCase() === name.toLowerCase())
    if (existing) return existing
    const p = { id: uid(), name, createdAt: Date.now() }
    await db.people.add(p)
    return p
  }
  async function addPerson(name: string) {
    const p = await personId(name)
    const cur = await db.memories.get(m.id)
    if (cur && !cur.peopleIds.includes(p.id)) await db.memories.update(m.id, { peopleIds: [...cur.peopleIds, p.id], aiPeople: [...taggedByAi(cur, people), p.id] })
    await markHandled(`person:${name}`)
    toast(`${name} linked.`)
  }
  /** Mark a suggestion done and remember what it created, so the note and the entry show as one */
  async function markSaved(key: string, link: NonNullable<Extraction['linked']>) {
    const cur = await db.memories.get(m.id)
    if (cur?.ai) await db.memories.update(m.id, { ai: { ...cur.ai, handled: [...cur.ai.handled, key], linked: { ...cur.ai.linked, ...link } } })
  }
  async function savePlacement() {
    if (!ai?.placement) return
    const r = await placeItem(ai.placement.item, ai.placement.location, undefined, m.createdAt)
    await markSaved('placement', { placementId: r.placementId })
    toast(`Saved: ${ai.placement.item} → ${ai.placement.location}`)
  }
  async function saveDebt() {
    const d = ai?.debt
    if (!d) return
    const p = await personId(d.person)
    const id = uid()
    await db.debts.add({
      id, personId: p.id, personName: p.name, direction: d.direction, kind: d.amount ? 'money' : 'item',
      amount: d.amount, itemName: d.amount ? undefined : d.item, purpose: d.purpose, date: m.date, settled: false, createdAt: Date.now(),
    })
    await markSaved('debt', { debtId: id })
    toast('Added to Debts & loans.')
  }

  async function runNow(kind: 'transcribe' | 'photos' | 'extract') {
    if (!(await aiAvailable())) return toast('Needs internet and a Gemini key (Settings).')
    setBusy(kind)
    try {
      await db.memories.update(m.id, { aiTries: 0 })
      const fresh = (await db.memories.get(m.id))!
      if (kind === 'transcribe') await doTranscribe(fresh)
      else if (kind === 'photos') await doPhotos(fresh)
      else await doExtract(m.id)
      kickAi(500)
    } catch (e) {
      toast(e instanceof AiError ? e.message : 'AI request failed.')
    }
    setBusy(null)
  }

  const statusLine = (() => {
    // Voice notes waiting for text show that inside their own box (TranscriptPending), not here
    if (m.audio && m.transcription === 'pending') return null
    if (working && m.photoStatus === 'pending') return 'Reading photo…'
    if (working && m.aiStatus !== 'done') return 'Organizing memory…'
    if (m.photoStatus === 'pending') return 'Photo waiting to be read.'
    if (m.aiStatus === 'pending') return 'Waiting to be organized by AI.'
    if (m.aiStatus === 'error') return 'AI could not organize this note.'
    return null
  })()

  const suggestions: Array<{ key: string; icon: LucideIcon; title: React.ReactNode; detail: string; run: () => void }> = [
    ...newPeople.map((n) => ({ key: `person:${n}`, icon: UserPlus, title: <>Link <b>{n}</b></>, detail: 'Add to People and tag this note', run: () => addPerson(n) })),
    ...(ai?.placement && !handled.has('placement') ? [{
      key: 'placement', icon: PackageSearch, title: <><b>{ai.placement.item}</b> → {ai.placement.location}</>, detail: 'Save to Where did I put it', run: savePlacement,
    }] : []),
    ...(ai?.debt && !handled.has('debt') ? [{
      key: 'debt', icon: HandCoins,
      title: ai.debt.direction === 'owedToMe'
        ? <><b>{ai.debt.person}</b> owes you {ai.debt.amount ? peso(ai.debt.amount) : ai.debt.item}</>
        : <>You owe <b>{ai.debt.person}</b> {ai.debt.amount ? peso(ai.debt.amount) : ai.debt.item}</>,
      detail: 'Save to Debts & loans', run: saveDebt,
    }] : []),
    ...(ai?.offer?.includes('checks') && !handled.has('checks') ? [{
      key: 'checks', icon: CircleCheck, title: <b>{checkTypes.filter((c) => ai.checks?.includes(c.id)).map((c) => c.label).join(', ')}</b>,
      detail: 'Save to Did I do it', run: () => { fileOffer(m.id, 'checks') },
    }] : []),
    ...(ai?.offer?.includes('parking') && ai.parking && !handled.has('parking') ? [{
      key: 'parking', icon: Car, title: <>Parked at <b>{ai.parking.spot}</b></>, detail: 'Save to Parking', run: () => { fileOffer(m.id, 'parking') },
    }] : []),
  ]

  // What the AI already filed into the tools from this note
  const filed: Array<{ key: string; icon: LucideIcon; text: React.ReactNode; to: string; where: string }> = []
  if (ai?.auto && !ai.auto.undone) {
    if (ai.auto.placementId && ai.placement) filed.push({ key: 'p', icon: PackageSearch, to: `/where?placement=${ai.auto.placementId}`, where: 'Where is it', text: <><b>{ai.placement.item}</b> → {ai.placement.location}</> })
    for (const id of ai.checks ?? []) {
      const t = checkTypes.find((c) => c.id === id)
      if (t && ai.auto.checkLogIds?.length) filed.push({ key: `c:${id}`, icon: CircleCheck, to: `/checks?log=${ai.auto.checkLogIds.join(',')}`, where: 'Did I do it', text: <><b>{t.label}</b> logged</> })
    }
    if (ai.auto.parkingId && ai.parking) filed.push({ key: 'k', icon: Car, to: '/parking', where: 'Parking', text: <>Parked at <b>{ai.parking.spot}</b></> })
  }
  // Saved by you from the suggestions
  if (ai?.linked?.placementId && ai.placement && !filed.some((f) => f.key === 'p')) filed.push({ key: 'p', icon: PackageSearch, to: `/where?placement=${ai.linked.placementId}`, where: 'Where is it', text: <><b>{ai.placement.item}</b> → {ai.placement.location}</> })
  if (ai?.linked?.debtId && ai.debt) filed.push({ key: 'd', icon: HandCoins, to: `/debts?open=${ai.linked.debtId}`, where: 'Debts & loans', text: ai.debt.direction === 'owedToMe' ? <><b>{ai.debt.person}</b> owes you {ai.debt.amount ? peso(ai.debt.amount) : ai.debt.item}</> : <>You owe <b>{ai.debt.person}</b> {ai.debt.amount ? peso(ai.debt.amount) : ai.debt.item}</> })

  if (!ai && !statusLine) return null
  const fmtDue = (s: string) => { const d = cleanDate(s); return d ? format(parseISO(d), d.includes('T') ? 'MMM d, h:mm a' : 'MMM d') : 'no date' }

  return (
    <section className="mt-6 space-y-6">
      {statusLine && (
        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-stone-300 p-3 text-sm dark:border-stone-700">
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-orange-500" />
          <span className="flex-1 text-stone-600 dark:text-stone-300">{statusLine}</span>
          {m.audio && m.transcription === 'pending' && <button onClick={() => runNow('transcribe')} disabled={!!busy} className="btn-ghost px-3 py-1.5 text-xs">{busy === 'transcribe' ? 'Transcribing…' : 'Transcribe now'}</button>}
          {!working && m.transcription !== 'pending' && m.photoStatus === 'pending' && <button onClick={() => runNow('photos')} disabled={!!busy} className="btn-ghost px-3 py-1.5 text-xs">{busy === 'photos' ? 'Reading…' : 'Read now'}</button>}
          {!working && m.transcription !== 'pending' && m.photoStatus !== 'pending' && (m.aiStatus === 'pending' || m.aiStatus === 'error') && <button onClick={() => runNow('extract')} disabled={!!busy} className="btn-ghost px-3 py-1.5 text-xs">{busy === 'extract' ? 'Analyzing…' : 'Analyze now'}</button>}
        </div>
      )}

      {/* One fixed spot for Re-analyze: top of the AI section, on every note the AI has finished */}
      {ai && m.aiStatus === 'done' && (
        <div className="flex items-center justify-between border-t border-stone-200 pt-4 dark:border-stone-800">
          <p className="text-xs font-semibold text-stone-600 dark:text-stone-400">{m.kind ? (m.kind === 'task' ? 'Your task' : 'Your event') : tasks.length || events.length || filed.length || suggestions.length || deleted.length || photoSuggestionCount(ai) ? 'Found by AI' : 'AI found nothing to do here'}</p>
          <ReanalyzeButton busy={working || busy === 'extract'} onClick={() => runNow('extract')} />
        </div>
      )}

      {filed.length > 0 && (
        <div>
          <h3 className="section-title !mt-0">Saved from this note</h3>
          <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
            {filed.map((f) => (
              <li key={f.key}>
                <Link to={f.to} className="flex items-center gap-3 py-2.5 pl-3 pr-3 hover:bg-stone-50 dark:hover:bg-stone-800/60">
                  <f.icon className="h-5 w-5 shrink-0 text-orange-500" strokeWidth={1.75} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-snug">{f.text}</p>
                    <p className="text-xs text-stone-500">In {f.where}</p>
                  </div>
                  <Check className="h-4 w-4 text-stone-400" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {suggestions.length > 0 && (
        <div>
          <div className="mb-2 flex items-end justify-between">
            <h3 className="section-title !m-0">Suggested</h3>
          </div>
          <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
            {suggestions.map((s) => (
              <li key={s.key} className="flex items-center gap-3 py-2.5 pl-3 pr-2">
                <s.icon className="h-5 w-5 shrink-0 text-stone-400" strokeWidth={1.75} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] leading-snug">{s.title}</p>
                  <p className="text-xs text-stone-500">{s.detail}</p>
                </div>
                <button onClick={s.run} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-orange-600 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-500/10">Save</button>
                <button onClick={() => markHandled(s.key)} className="rounded-lg p-1.5 text-stone-300 hover:bg-stone-100 hover:text-stone-500 dark:text-stone-600 dark:hover:bg-stone-800 dark:hover:text-stone-300" aria-label="Dismiss"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ai && photoSuggestionCount(ai) > 0 && (
        <div id="photo-suggestions" className="scroll-mt-20">
          {[...(ai.photoTasks ?? []), ...(ai.photoDates ?? [])].some((x) => x.again) ? <>
            <h3 className="section-title !m-0 flex items-center gap-1.5"><RefreshCw className="h-3.5 w-3.5" /> Found this time</h3>
            <p className="mb-2 mt-1 text-xs text-stone-500 dark:text-stone-400">Not added on its own, in case you already have it. Add the ones you want.</p>
          </> : <>
            <h3 className="section-title !m-0 flex items-center gap-1.5"><Images className="h-3.5 w-3.5" /> Suggested from photos</h3>
            <p className="mb-2 mt-1 text-xs text-stone-500 dark:text-stone-400">Found only in the photos, not in what you wrote or said. Add the ones you want.</p>
          </>}
          <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-orange-200 bg-white dark:divide-stone-800 dark:border-orange-500/25 dark:bg-stone-900">
            {(ai.photoTasks ?? []).map((t, i) => (
              <PhotoSuggestion key={`t${i}:${t.text}`} icon={ListTodo} text={t.text} detail={['Task', t.due && fmtDue(t.due), t.owner === 'other' && (t.person ?? 'Someone')].filter(Boolean).join(' · ')}
                onAdd={() => answerPhotoSuggestion(m.id, 'task', i, true).then(() => toast('Added to Tasks.'))}
                onDismiss={() => answerPhotoSuggestion(m.id, 'task', i, false)} />
            ))}
            {(ai.photoDates ?? []).map((d, i) => (
              <PhotoSuggestion key={`e${i}:${d.what}`} icon={CalendarDays} text={d.what} detail={`Event · ${fmtDue(d.date)}`}
                onAdd={() => answerPhotoSuggestion(m.id, 'event', i, true).then(() => toast('Added to Events.'))}
                onDismiss={() => answerPhotoSuggestion(m.id, 'event', i, false)} />
            ))}
          </ul>
        </div>
      )}

      {tasks.length > 0 && (
        <div>
          <h3 className="section-title !mt-0">Tasks <span className="font-medium text-stone-600 dark:text-stone-400">· {tasks.length}</span></h3>
          <ul className="space-y-2">
            {tasks.map((t) => {
              const { title, details } = splitTask(t.text)
              const rows = taskDetailRows(details)
              const dueDay = t.due?.slice(0, 10)
              const late = !t.done && !!dueDay && dueDay < dayKey()
              const today = !t.done && dueDay === dayKey()
              const canRemind = !t.done && !!t.due && t.due >= dayKey()
              return (
                <li key={t.id} className="card p-3.5">
                  <div className="flex items-start gap-3">
                    <button onClick={() => { navigator.vibrate?.(15); setTaskDone(t.id, !t.done) }} data-sound={t.done ? 'off' : 'done'} aria-label={t.done ? 'Mark not done' : 'Mark done'} aria-pressed={!!t.done}
                      className={`tap-area flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 transition active:scale-90 ${t.done ? 'border-orange-500 bg-orange-500 text-white' : 'border-stone-300 hover:border-orange-400 dark:border-stone-600'}`}>
                      {t.done && <Check className="h-4 w-4" strokeWidth={3} />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={`pt-[3px] text-[15px] font-semibold leading-snug [overflow-wrap:anywhere] ${t.done ? 'text-stone-400 line-through decoration-stone-300' : ''}`}>{title}</p>
                      {(t.due || t.owner !== 'me') && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {t.due && (
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${late ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
                              : today ? 'bg-orange-500 text-white' : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'}`}>
                              {late ? 'Overdue · ' : today ? 'Today' : 'Due '}{today ? (t.due.includes('T') ? ` · ${format(parseISO(t.due), 'h:mm a')}` : '') : fmtDue(t.due)}
                            </span>
                          )}
                          {t.owner !== 'me' && <span className="text-xs font-semibold text-stone-500">For {t.person ?? 'someone else'}</span>}
                        </div>
                      )}
                    </div>
                  </div>
                  {rows.length > 0 && (
                    <dl className={`ml-10 mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-stone-100 pt-2.5 text-[13px] dark:border-stone-800 ${t.done ? 'opacity-60' : ''}`}>
                      {rows.map((r, i) => r.label
                        ? <div key={i} className="contents"><dt className="text-stone-500 dark:text-stone-400">{r.label}</dt><dd className="font-medium">{r.value}</dd></div>
                        : <dd key={i} className="col-span-2 text-stone-600 dark:text-stone-300">{r.value}</dd>)}
                    </dl>
                  )}
                  {/* The buttons get their own row, so a long title has the card's full width. Made by hand: no delete, it goes with the note (the ⋯ menu) */}
                  {(canRemind || !m.kind) && (
                    <div className="-mb-1.5 ml-10 mt-2.5 flex items-center border-t border-stone-100 pt-1.5 dark:border-stone-800">
                      {canRemind && (
                        <button onClick={() => downloadIcs({ title: t.text, start: parseISO(t.due!), allDay: !t.due!.includes('T'), alarmMinutesBefore: 30 })}
                          className="-ml-2 flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" title="Add a reminder to your phone's calendar">
                          <BellPlus className="h-4 w-4" /> Remind
                        </button>
                      )}
                      {!m.kind && <span className="ml-auto"><DeletePlanButton kind="task" id={t.id} what={title} /></span>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {events.length > 0 && (
        <div>
          <h3 className="section-title !mt-0">Events <span className="font-medium text-stone-600 dark:text-stone-400">· {events.length}</span></h3>
          <ul className="space-y-2">
            {events.map((d) => {
              const dt = parseISO(d.date)
              const past = d.date.slice(0, 10) < dayKey()
              return (
                <li key={d.id} className="card flex items-center gap-1 p-0 pr-3">
                  <Link to={`/events?note=${m.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-3 transition active:scale-[.99]">
                    <div className="w-12 shrink-0 text-center leading-tight">
                      <p className={`text-[11px] font-bold uppercase ${past ? 'text-stone-400' : 'text-orange-600 dark:text-orange-400'}`}>{format(dt, 'EEE')}</p>
                      <p className={`font-display text-xl font-bold ${past ? 'text-stone-400' : ''}`}>{format(dt, 'd')}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold leading-snug">{d.what}</p>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{format(dt, isThisYear(dt) ? 'MMM d' : 'MMM d, yyyy')}{d.date.includes('T') && ` · ${format(dt, 'h:mm a')}`}</p>
                    </div>
                  </Link>
                  {!m.kind && <DeletePlanButton kind="event" id={d.id} what={d.what} />}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {deleted.length > 0 && <Deleted m={m} items={deleted} />}
    </section>
  )
}

function PhotoSuggestion({ icon: Icon, text, detail, onAdd, onDismiss }: { icon: LucideIcon; text: string; detail: string; onAdd: () => void; onDismiss: () => void }) {
  return (
    <li className="flex items-center gap-3 py-2.5 pl-3 pr-2">
      <Icon className="h-5 w-5 shrink-0 text-stone-400" strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-snug">{text}</p>
        <p className="text-xs text-stone-500">{detail}</p>
      </div>
      <button onClick={onAdd} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-orange-600 hover:bg-orange-50 active:scale-95 dark:text-orange-400 dark:hover:bg-orange-500/10">Add</button>
      <button onClick={onDismiss} className="rounded-lg p-1.5 text-stone-300 hover:bg-stone-100 hover:text-stone-500 dark:text-stone-600 dark:hover:bg-stone-800 dark:hover:text-stone-300" aria-label="Dismiss"><X className="h-4 w-4" /></button>
    </li>
  )
}

/** "You deleted 1 task from this note": Re-analyze never brings these back, only Restore does */
function Deleted({ m, items }: { m: Memory; items: RemovedPlan[] }) {
  const kinds = new Set(items.map((x) => x.kind))
  const what = kinds.size > 1 ? 'items' : `${items[0].kind}${items.length > 1 ? 's' : ''}`
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 px-4 py-3 dark:border-stone-700">
      <p className="text-[13px] text-stone-600 dark:text-stone-400">You deleted {items.length} {what} from this note</p>
      <ul>
        {items.map((x) => {
          const { title } = splitTask(x.text)
          const date = cleanDate(x.date)
          return (
            <li key={x.id} className="mt-2 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold leading-snug">{title}</p>
                {date && <p className="text-xs text-stone-500 dark:text-stone-400">{format(parseISO(date), date.includes('T') ? 'EEE, MMM d · h:mm a' : 'EEE, MMM d')}</p>}
              </div>
              <button onClick={() => restorePlan(m.id, x.id).then(() => toast(x.kind === 'task' ? 'Task restored.' : 'Event restored.'))} aria-label={`Restore ${title}`}
                className="btn-ghost shrink-0 gap-1.5 px-3 py-1.5 text-sm"><RotateCcw className="h-4 w-4" /> Restore</button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ReanalyzeButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={busy} className="flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-300 disabled:opacity-60">
      <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> {busy ? 'Analyzing' : 'Re-analyze'}
    </button>
  )
}
