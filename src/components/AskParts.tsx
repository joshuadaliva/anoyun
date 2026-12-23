import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { format, isThisYear, isToday, isYesterday, parseISO } from 'date-fns'
import { db } from '../db'
import { cleanDate } from '../lib/format'
import { plansOf } from '../lib/planStore'
import type { Doc } from '../lib/rag'
import { Photo, Sheet } from './ui'
import { Link } from 'react-router'
import { AlertCircle, ArrowRight, ChevronRight, RotateCw, Sparkles, Square, Volume2 } from 'lucide-react'
import type { AskMsg } from '../lib/useAsk'
import { speak, speakingText, speechSupported, stopSpeaking, subscribeSpeaking } from '../lib/speak'

export function NoKeyNotice() {
  return (
    <Link to="/settings" className="mb-4 flex items-center gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-3 text-sm dark:border-orange-500/30 dark:bg-orange-500/10">
      <Sparkles className="h-5 w-5 shrink-0 text-orange-600" />
      <span className="flex-1"><b>Turn on AI.</b> Paste your free Gemini API key in Settings.</span>
      <ChevronRight className="h-5 w-5 text-stone-400" />
    </Link>
  )
}

export function Thinking({ label }: { label: string }) {
  return (
    <div className="flex justify-start">
      <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-stone-200 bg-white px-4 py-2.5 text-sm text-stone-500 dark:border-stone-800 dark:bg-stone-900">
        {[0, 0.15, 0.3].map((d) => <span key={d} className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-orange-500" style={{ animationDelay: `${d}s` }} />)}
        {label}
      </div>
    </div>
  )
}

/** One chat message. Numbered source chips link to the notes the answer used. */
export function Bubble({ m, onRetry }: { m: AskMsg; onRetry?: () => void }) {
  const mine = m.role === 'user'
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[88%] rounded-2xl px-4 py-2.5 ${mine ? 'rounded-br-md bg-orange-500 text-white'
        : m.error ? 'rounded-bl-md border border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
          : 'rounded-bl-md border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900'}`}>
        {m.error ? (
          <p className="flex items-start gap-2 leading-relaxed"><AlertCircle className="mt-1 h-4 w-4 shrink-0" /> <span>{m.text}</span></p>
        ) : mine ? <p className="whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed">{m.text}</p> : <RichText text={m.text} sources={m.sources} />}
        {m.error && onRetry && (
          <button onClick={onRetry} className="mt-2 flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 ring-1 ring-red-200 hover:bg-red-50 dark:bg-stone-900 dark:text-stone-100 dark:ring-red-900"><RotateCw className="h-3.5 w-3.5" /> Try again</button>
        )}
        <Sources m={m} />
        {m.role === 'model' && !m.error && !m.offline && (
          <ReadAloudButton text={m.text} className="-ml-0.5 mt-2 text-xs font-semibold text-stone-500 dark:text-stone-400" />
        )}
      </div>
    </div>
  )
}

/** The day a source is from, short: "Today", "Yesterday", "Dec 19" (people and facts have none) */
function sourceDay(s: Doc) {
  if (s.kind === 'person' || s.kind === 'fact') return ''
  const day = cleanDate(s.date)
  const d = day ? parseISO(day) : new Date(s.at)
  if (isToday(d)) return 'Today'
  if (isYesterday(d)) return 'Yesterday'
  return format(d, isThisYear(d) ? 'MMM d' : 'MMM d, yyyy')
}

export function Sources({ m }: { m: AskMsg }) {
  if (!m.sources?.length) return null
  if (m.offline) {
    return (
      <div className="mt-2 space-y-1.5">
        {m.sources.map((s) => (
          <Link key={s.id} to={s.link} className="block rounded-xl border border-stone-200 px-3 py-2 text-sm hover:border-stone-300 dark:border-stone-700">{s.text.slice(0, 160)}</Link>
        ))}
      </div>
    )
  }
  // One chip per source, with a short date so two notes with the same name can be told apart.
  // Same name on the same day = one chip with both numbers ("1, 3").
  const chips: { key: string; nums: number[]; label: string; day: string; link: string }[] = []
  for (const s of m.sources) {
    const day = sourceDay(s)
    const same = chips.find((c) => c.label === s.label && c.day === day)
    if (same) { if (s.n) same.nums.push(s.n); continue }
    chips.push({ key: s.id, nums: s.n ? [s.n] : [], label: s.label, day, link: s.link })
  }
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <Link key={c.key} to={c.link} title={c.label}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-stone-200 px-2 py-0.5 text-xs font-medium text-stone-600 hover:border-orange-300 hover:text-orange-700 dark:border-stone-700 dark:text-stone-300">
          <span className="shrink-0 font-bold text-orange-600 dark:text-orange-400">{c.nums.join(', ') || '•'}</span>
          <span className="min-w-0 truncate">{c.label}</span>
          {c.day && <span className="shrink-0 text-stone-500 dark:text-stone-400">· {c.day}</span>}
        </Link>
      ))}
    </div>
  )
}

/** "Read aloud" that turns into an animated "Reading… Stop" while the phone is speaking this answer */
/** `pill`: always a fixed-height pill, so it lines up with buttons beside it and doesn't change size when tapped */
export function ReadAloudButton({ text, className = '', pill = false }: { text: string; className?: string; pill?: boolean }) {
  const now = useSyncExternalStore(subscribeSpeaking, speakingText)
  if (!speechSupported) return null
  const on = now === text
  const look = pill
    ? `h-8 px-3 ${on ? 'bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300' : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700'}`
    : on ? 'bg-orange-50 px-2.5 py-1 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300' : 'hover:text-stone-800 dark:hover:text-stone-200'
  return (
    <button type="button" onClick={() => (on ? stopSpeaking() : speak(text))} aria-pressed={on}
      aria-label={on ? 'Stop reading' : 'Read aloud'}
      className={`flex items-center gap-1.5 rounded-full transition ${look} ${className}`}>
      {on ? (
        <>
          <span className="flex h-3.5 items-end gap-[2px]" aria-hidden>
            {[0, 0.2, 0.4, 0.1].map((d, i) => <span key={i} className="speak-bar w-[3px] rounded-full bg-orange-500" style={{ animationDelay: `${d}s` }} />)}
          </span>
          Reading… <Square className="h-3 w-3" fill="currentColor" strokeWidth={0} /> Stop
        </>
      ) : <><Volume2 className="h-3.5 w-3.5" /> Read aloud</>}
    </button>
  )
}

/** Citations in the answer being drawn: number -> the note it points at */
const CiteCtx = createContext<{ sources?: Doc[]; open: (d: Doc) => void } | null>(null)

/** (3): orange, tappable when it points at a note; opens a short summary of that note */
function Cite({ nums }: { nums: number[] }) {
  const ctx = useContext(CiteCtx)
  return (
    <span className="whitespace-nowrap">
      {nums.map((n) => {
        const d = ctx?.sources?.find((s) => s.n === n)
        const look = 'ml-0.5 inline-block rounded text-[0.85em] font-bold text-orange-600 dark:text-orange-400'
        return d
          ? <button key={n} type="button" onClick={(e) => { e.stopPropagation(); ctx!.open(d) }} className={`${look} underline decoration-orange-300 underline-offset-2 hover:bg-orange-50 active:scale-90 dark:hover:bg-orange-500/10`} aria-label={`Source ${n}: ${d.label}`}>({n})</button>
          : <span key={n} className={look}>({n})</span>
      })}
    </span>
  )
}

/** Inline bits: **bold**, *italic*, and [n] citations shown as tappable orange (n) */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  // Range cites like [1-14] (older answers) are dropped
  text = text.replace(/\s*\[\d+\s*[-–—]\s*\d+\]/g, '')
  const re = /\*\*(.+?)\*\*|\*(?!\s)([^*]+?)\*|((?:\[\d+(?:\s*,\s*\d+)*\])+)/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text))) {
    let before = text.slice(last, m.index)
    const k = `${key}-${n++}`
    if (m[3] !== undefined) before = before.replace(/\s+$/, '')
    if (before) out.push(before)
    if (m[1] !== undefined) out.push(<strong key={k} className="font-semibold">{m[1]}</strong>)
    else if (m[2] !== undefined) out.push(<em key={k}>{m[2]}</em>)
    else out.push(<Cite key={k} nums={[...m[3].matchAll(/\d+/g)].map((x) => Number(x[0]))} />)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** The note behind a citation: title, when, a few lines, first photo, and a way to open it */
function CiteSheet({ doc, onClose }: { doc: Doc | null; onClose: () => void }) {
  const [shown, setShown] = useState<Doc | null>(null)
  if (doc && doc !== shown) setShown(doc)
  const d = doc ?? shown
  const memId = d?.kind === 'memory' ? d.id.slice(2) : null
  const mem = useLiveQuery(() => (memId ? db.memories.get(memId) : undefined), [memId])
  const plans = useLiveQuery(() => (memId ? plansOf(memId) : undefined), [memId])
  const nT = plans?.tasks.length ?? 0, nE = plans?.events.length ?? 0
  const body = mem ? (mem.text || mem.transcript || mem.photoText || '') : d && d.kind !== 'fact' ? d.text.replace(/^[^:]*:\s*/, '') : ''
  const title = mem?.ai?.title || d?.label || ''
  const when = mem ? format(mem.createdAt, 'EEE, MMM d, yyyy · h:mm a') : d?.at ? format(d.at, 'MMM d, yyyy') : ''
  return (
    <Sheet open={!!doc} onClose={onClose} title={d?.n ? `Source (${d.n})` : 'Source'}>
      {d && (
        <div>
          <p className="text-lg font-bold leading-snug">{title}</p>
          {when && <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">{when}</p>}
          {body && <p className="mt-3 line-clamp-6 whitespace-pre-wrap [overflow-wrap:anywhere] text-[15px] leading-relaxed text-stone-700 dark:text-stone-300">{body}</p>}
          {mem && mem.photos.length > 0 && (
            <div className="mt-3 flex gap-1.5">
              {mem.photos.slice(0, 4).map((p, i) => <Photo key={i} blob={p} className="h-16 w-16 rounded-lg" />)}
              {mem.photos.length > 4 && <span className="flex h-16 w-16 items-center justify-center rounded-lg bg-stone-100 text-sm font-bold text-stone-500 dark:bg-stone-800">+{mem.photos.length - 4}</span>}
            </div>
          )}
          {mem && (nT || nE) ? (
            <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">
              {[nT && `${nT} task${nT > 1 ? 's' : ''}`, nE && `${nE} event${nE > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}
            </p>
          ) : null}
          <Link to={d.link} onClick={onClose} className="btn-primary mt-5 w-full justify-center gap-1.5">
            {d.kind === 'memory' ? 'Open note' : 'Open'} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </Sheet>
  )
}

/** Shows an AI answer neatly: bullet and numbered lists, bold text, headings, no stray asterisks */
export function RichText({ text, className = '', sources }: { text: string; className?: string; sources?: Doc[] }) {
  const [cite, setCite] = useState<Doc | null>(null)
  const blocks: ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let para: string[] = []
  const flushPara = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`}>{inline(para.join(' '), `p${blocks.length}`)}</p>)
    para = []
  }
  const flushList = () => {
    if (!list) return
    const k = `l${blocks.length}`
    const items = list.items.map((it, i) => <li key={i} className="pl-1">{inline(it, `${k}-${i}`)}</li>)
    blocks.push(list.ordered
      ? <ol key={k} className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-orange-600">{items}</ol>
      : <ul key={k} className="list-disc space-y-1.5 pl-5 marker:text-orange-500">{items}</ul>)
    list = null
  }
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim()
    const bullet = /^[*\-•]\s+(.*)$/.exec(line)
    const num = /^\d+[.)]\s+(.*)$/.exec(line)
    const head = /^#{1,6}\s+(.*)$/.exec(line)
    if (!line) { flushPara(); flushList(); continue }
    if (bullet || num) {
      flushPara()
      const ordered = !!num
      if (list && list.ordered !== ordered) flushList()
      if (!list) list = { ordered, items: [] }
      list.items.push((bullet ?? num)![1])
      continue
    }
    flushList()
    if (head) { flushPara(); blocks.push(<p key={`h${blocks.length}`} className="font-bold">{inline(head[1], `h${blocks.length}`)}</p>); continue }
    para.push(line)
  }
  flushPara()
  flushList()
  return (
    <CiteCtx.Provider value={{ sources, open: setCite }}>
      <div className={`space-y-2.5 leading-relaxed [overflow-wrap:anywhere] ${className}`}>{blocks}</div>
      <CiteSheet doc={cite} onClose={() => setCite(null)} />
    </CiteCtx.Provider>
  )
}
