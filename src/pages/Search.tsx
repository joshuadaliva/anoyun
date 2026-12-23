import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import Fuse from 'fuse.js'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ChevronRight, CircleDollarSign, Clock, FileText, KeyRound, LayoutGrid, Mic, Package, Search as SearchIcon, Sparkles, Square, Users, X, type LucideIcon } from 'lucide-react'
import { db } from '../db'
import { ago, peso } from '../lib/format'
import { FACT_CATEGORIES } from '../lib/constants'
import { dictationSupported, startDictation } from '../lib/speech'
import { useOnline } from '../lib/useOnline'
import { toast } from '../store'
import { MemoryCard } from '../components/MemoryCard'
import { Avatar } from './People'

type Filter = 'all' | 'people' | 'things' | 'debts' | 'notes' | 'facts'
const FILTERS: Array<{ id: Filter; label: string; icon?: LucideIcon }> = [
  { id: 'all', label: 'All' },
  { id: 'people', label: 'People', icon: Users },
  { id: 'things', label: 'Things', icon: Package },
  { id: 'debts', label: 'Debts', icon: CircleDollarSign },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'facts', label: 'Facts', icon: KeyRound },
]

// ---------- Recent searches (this device only) ----------
const RECENT_KEY = 'recentSearches'
const loadRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') } catch { return [] } }
function useRecent() {
  const [list, setList] = useState<string[]>(loadRecent)
  const save = (l: string[]) => { setList(l); localStorage.setItem(RECENT_KEY, JSON.stringify(l)) }
  return {
    list,
    add: (q: string) => { const t = q.trim(); if (t.length >= 2) save([t, ...loadRecent().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8)) },
    remove: (q: string) => save(list.filter((x) => x !== q)),
    clear: () => save([]),
  }
}

/** One search bar for everything. Works offline and forgives typos. `@name` = a person, `#tag` = a tag. */
export default function Search() {
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const q = params.get('q') ?? ''
  const filter = (params.get('in') as Filter | null) ?? 'all'
  const set = (next: { q?: string; in?: Filter }) => {
    const v = { q: next.q ?? q, in: next.in ?? filter }
    setParams({ ...(v.q ? { q: v.q } : {}), ...(v.in !== 'all' ? { in: v.in } : {}) }, { replace: true })
  }
  const input = useRef<HTMLInputElement>(null)
  const recent = useRecent()
  // Voice search: words show in the box while you speak
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')

  const data = useLiveQuery(async () => {
    const [memories, people, items, placements, facts, debts] = await Promise.all([
      db.memories.toArray(), db.people.toArray(), db.items.toArray(), db.placements.toArray(), db.facts.toArray(), db.debts.toArray(),
    ])
    const names = Object.fromEntries(people.map((p) => [p.id, p.name]))
    const latest: Record<string, { id: string; location: string; createdAt: number }> = {}
    for (const p of placements) if (!latest[p.itemId] || latest[p.itemId].createdAt < p.createdAt) latest[p.itemId] = p
    return {
      memories: memories.map((m) => ({ ...m, peopleNames: m.peopleIds.map((id) => names[id]).filter(Boolean) })).sort((a, b) => b.createdAt - a.createdAt),
      people: people.sort((a, b) => a.name.localeCompare(b.name)),
      items: items.map((i) => ({ ...i, latest: latest[i.id] })).sort((a, b) => b.lastPlacedAt - a.lastPlacedAt),
      // Sensitive values are encrypted: only their labels are searchable
      facts: facts.map((f) => ({ ...f, searchValue: f.sensitive ? '' : f.value })),
      debts: debts.sort((a, b) => Number(a.settled) - Number(b.settled) || b.createdAt - a.createdAt),
    }
  })

  const fuses = useMemo(() => {
    if (!data) return null
    const opt = { threshold: 0.35, ignoreLocation: true, minMatchCharLength: 2 }
    return {
      memories: new Fuse(data.memories, { ...opt, keys: [{ name: 'text', weight: 2 }, { name: 'transcript', weight: 2 }, 'photoText', 'ai.title', 'tags', 'place', 'peopleNames'] }),
      people: new Fuse(data.people, { ...opt, keys: ['name', 'relation', 'likes', 'notes'] }),
      items: new Fuse(data.items, { ...opt, keys: [{ name: 'name', weight: 2 }, 'latest.location'] }),
      facts: new Fuse(data.facts, { ...opt, keys: [{ name: 'label', weight: 2 }, 'searchValue'] }),
      debts: new Fuse(data.debts, { ...opt, keys: ['personName', 'purpose', 'itemName'] }),
    }
  }, [data])

  const term = q.trim()
  const results = (() => {
    if (!data || !fuses) return null
    if (!term) {
      // A filter with nothing typed: show everything in it
      if (filter === 'all') return null
      return { memories: data.memories.slice(0, 30), people: data.people, items: data.items, facts: data.facts, debts: data.debts }
    }
    if (term.startsWith('#')) {
      const tag = term.slice(1).toLowerCase()
      return { memories: data.memories.filter((m) => m.tags.some((t) => t.startsWith(tag))), people: [], items: [], facts: [], debts: [] }
    }
    if (term.startsWith('@')) {
      const name = term.slice(1).trim()
      const people = name ? fuses.people.search(name, { limit: 8 }).map((r) => r.item) : data.people
      const ids = new Set(people.map((p) => p.id))
      return {
        people,
        memories: name ? data.memories.filter((m) => m.peopleIds.some((id) => ids.has(id))) : [],
        debts: name ? data.debts.filter((d) => (d.personId && ids.has(d.personId)) || people.some((p) => p.name.toLowerCase() === d.personName.toLowerCase())) : [],
        items: [], facts: [],
      }
    }
    return {
      memories: fuses.memories.search(term, { limit: 30 }).map((r) => r.item),
      people: fuses.people.search(term, { limit: 8 }).map((r) => r.item),
      items: fuses.items.search(term, { limit: 8 }).map((r) => r.item),
      facts: fuses.facts.search(term, { limit: 8 }).map((r) => r.item),
      debts: fuses.debts.search(term, { limit: 8 }).map((r) => r.item),
    }
  })()
  const show = (f: Filter) => filter === 'all' || filter === f
  const total = results
    ? (show('things') ? results.items.length : 0) + (show('people') ? results.people.length : 0) + (show('facts') ? results.facts.length : 0)
      + (show('debts') ? results.debts.length : 0) + (show('notes') ? results.memories.length : 0)
    : 0

  const focus = () => setTimeout(() => input.current?.focus(), 0)
  const peopleHint = data?.people.slice(0, 2).map((p) => `@${p.name.split(' ')[0]}`).join(', ') || '@Mama, @Ana'

  return (
    <div className="pt-4">
      <div className="flex items-center gap-2">
        <button onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} className="head-btn shrink-0" aria-label="Back">
          <ArrowLeft className="h-[18px] w-[18px]" />
        </button>
        <form className="min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); recent.add(q); input.current?.blur() }}>
          <div className="flex h-12 items-center gap-2 rounded-xl border border-stone-200 bg-white pl-3.5 pr-1 transition focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20 dark:border-stone-700 dark:bg-stone-900">
            {listening
              ? <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center gap-[2px]" aria-hidden>
                  {[0, 0.2, 0.4, 0.1].map((d, i) => <span key={i} className="speak-bar w-[3px] rounded-full bg-orange-500" style={{ animationDelay: `${d}s` }} />)}
                </span>
              : <SearchIcon className="h-[18px] w-[18px] shrink-0 text-stone-400" />}
            <input ref={input} type="search" enterKeyHint="search" autoFocus readOnly={listening}
              value={listening && interim ? `${q ? `${q} ` : ''}${interim}` : q}
              placeholder={listening ? 'Listening… say what you’re looking for' : 'Search everything…'} aria-label="Search"
              onChange={(e) => set({ q: e.target.value })}
              onBlur={() => total > 0 && recent.add(q)}
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-stone-400 [&::-webkit-search-cancel-button]:hidden" />
            {q && !listening && (
              <button type="button" onClick={() => { set({ q: '' }); focus() }} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-stone-400 hover:text-stone-600" aria-label="Clear search">
                <X className="h-4 w-4" />
              </button>
            )}
            <MicButton onText={(t) => set({ q: (q ? `${q} ` : '') + t.trim() })} onInterim={setInterim}
              onListening={(on) => { setListening(on); if (!on) setInterim('') }} />
          </div>
        </form>
      </div>

      {/* Filters */}
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => set({ in: f.id })} aria-pressed={filter === f.id}
            className={`${filter === f.id ? 'chip-on' : 'chip'} shrink-0 px-3 py-1.5 text-sm`}>
            {f.icon && <f.icon className="h-3.5 w-3.5" />} {f.label}
          </button>
        ))}
      </div>

      {!term && filter === 'all' && (
        <>
          {recent.list.length > 0 && (
            <section className="mt-6">
              <div className="mb-2 flex items-center justify-between px-1">
                <Label>Recent</Label>
                <button onClick={recent.clear} className="text-xs font-bold text-orange-600 dark:text-orange-400">Clear</button>
              </div>
              <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
                {recent.list.map((r) => (
                  <li key={r} className="flex items-center">
                    <button onClick={() => set({ q: r })} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3.5 text-left">
                      <Clock className="h-4 w-4 shrink-0 text-stone-400" />
                      <span className="truncate text-[15px]">{r}</span>
                    </button>
                    <button onClick={() => recent.remove(r)} className="flex h-10 w-10 shrink-0 items-center justify-center text-stone-400 hover:text-stone-600" aria-label={`Remove ${r}`}>
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-6">
            <Label className="mb-2 px-1">Search by</Label>
            <div className="grid grid-cols-2 gap-2">
              <SearchBy icon={Users} title="People" hint={peopleHint} onClick={() => { set({ in: 'people', q: '@' }); focus() }} />
              <SearchBy icon={Package} title="Things" hint="Where you put it" onClick={() => { set({ in: 'things' }); focus() }} />
              <SearchBy icon={FileText} title="Words" hint="Any text in notes" onClick={() => { set({ in: 'notes' }); focus() }} />
              <SearchBy icon={CircleDollarSign} title="Debts" hint="Who owes who" onClick={() => { set({ in: 'debts' }); focus() }} />
            </div>
          </section>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-sm text-stone-500 dark:text-stone-400">
            <Sparkles className="h-3.5 w-3.5 text-orange-500" /> Typos are okay, we’ll still find it
          </p>
        </>
      )}

      {results && total === 0 && (
        <div className="mt-12 flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"><LayoutGrid className="h-6 w-6" /></span>
          <p className="mt-3 text-lg font-bold">{term ? `Nothing found for “${term}”` : 'Nothing here yet'}</p>
          <p className="muted mt-1">{term ? 'Try fewer words, or search All.' : 'It shows up here once you save some.'}</p>
        </div>
      )}

      {results && (
        <div onClickCapture={() => recent.add(q)}>
          {show('things') && results.items.length > 0 && (
            <Section title="Where it is">
              {results.items.map((i) => (
                <Row key={i.id} to={i.latest ? `/where?placement=${i.latest.id}` : '/where'} icon={Package}
                  title={<><b>{i.name}</b>{i.latest && <> → {i.latest.location}</>}</>} detail={i.latest ? ago(i.latest.createdAt) : 'No place yet'} />
              ))}
            </Section>
          )}
          {show('people') && results.people.length > 0 && (
            <Section title="People">
              {results.people.map((p) => (
                <li key={p.id}>
                  <Link to={`/people/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800/60">
                    <Avatar name={p.name} photo={p.photo} size="h-9 w-9 text-sm" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                    {p.relation && <span className="muted truncate">{p.relation}</span>}
                    <ChevronRight className="h-4 w-4 shrink-0 text-stone-300" />
                  </Link>
                </li>
              ))}
            </Section>
          )}
          {show('debts') && results.debts.length > 0 && (
            <Section title="Debts">
              {results.debts.map((d) => (
                <Row key={d.id} to={`/debts?open=${d.id}`} icon={CircleDollarSign}
                  title={<>{d.direction === 'owedToMe' ? <><b>{d.personName}</b> owes you</> : <>You owe <b>{d.personName}</b></>} {d.kind === 'money' ? peso(d.amount ?? 0) : d.itemName}</>}
                  detail={[d.purpose, d.settled ? 'Settled' : 'Open'].filter(Boolean).join(' · ')} />
              ))}
            </Section>
          )}
          {show('facts') && results.facts.length > 0 && (
            <Section title="Facts">
              {results.facts.map((f) => (
                <Row key={f.id} to="/facts" icon={KeyRound} title={<><b>{f.label}</b>{!f.sensitive && <> · {f.value}</>}</>}
                  detail={`${FACT_CATEGORIES.find((c) => c.id === f.category)?.label ?? 'Fact'}${f.sensitive ? ' · hidden' : ''}`} />
              ))}
            </Section>
          )}
          {show('notes') && results.memories.length > 0 && (
            <section className="mt-6">
              <Label className="mb-2 px-1">Notes · {results.memories.length}</Label>
              <div className="space-y-2">{results.memories.map((m) => <MemoryCard key={m.id} m={m} showDate />)}</div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

const Label = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <h2 className={`text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 ${className}`}>{children}</h2>

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <Label className="mb-2 px-1">{title}</Label>
      <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">{children}</ul>
    </section>
  )
}

function Row({ to, icon: Icon, title, detail }: { to: string; icon: LucideIcon; title: ReactNode; detail?: string }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800/60">
        <Icon className="h-5 w-5 shrink-0 text-orange-600 dark:text-orange-400" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-snug">{title}</p>
          {detail && <p className="mt-0.5 truncate text-xs text-stone-500 dark:text-stone-400">{detail}</p>}
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-stone-300" />
      </Link>
    </li>
  )
}

function SearchBy({ icon: Icon, title, hint, onClick }: { icon: LucideIcon; title: string; hint: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-2xl border border-stone-200 bg-white p-3 text-left transition active:scale-[.98] dark:border-stone-800 dark:bg-stone-900">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
        <Icon className="h-4 w-4" strokeWidth={2} />
      </span>
      <p className="mt-2 text-[15px] font-bold">{title}</p>
      <p className="truncate text-xs text-stone-500 dark:text-stone-400">{hint}</p>
    </button>
  )
}

/** Mic inside the search box: say what you're looking for. Same look as the other mics: orange + pulse ring + stop square while listening. */
function MicButton({ onText, onInterim, onListening }: { onText: (t: string) => void; onInterim: (t: string) => void; onListening: (on: boolean) => void }) {
  const lang = useLiveQuery(() => db.settings.get('dictationLang'))?.value as string | undefined
  const online = useOnline()
  const [on, setOn] = useState(false)
  const stop = useRef<() => void>(() => {})
  useEffect(() => () => stop.current(), [])
  if (!dictationSupported) return null
  function toggle() {
    navigator.vibrate?.(15)
    if (on) return stop.current()
    if (!online) return toast('Voice search needs internet. Type instead, it works offline.')
    setOn(true)
    onListening(true)
    stop.current = startDictation({
      lang: lang ?? 'fil-PH',
      onText,
      onInterim,
      onEnd: (err) => { setOn(false); onListening(false); if (err) toast(err) },
    })
  }
  return (
    <motion.button type="button" onClick={toggle} whileTap={{ scale: 0.88 }} aria-label={on ? 'Stop listening' : 'Search by voice'} aria-pressed={on}
      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ${on
        ? 'recording-pulse bg-orange-500 text-white'
        : 'bg-stone-100 text-stone-600 hover:text-orange-600 dark:bg-stone-800 dark:text-stone-300'}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={on ? 'stop' : 'mic'} initial={{ scale: 0.4, opacity: 0, rotate: -45 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.4, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 28 }} className="flex">
          {on ? <Square className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} /> : <Mic className="h-[18px] w-[18px]" />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  )
}
