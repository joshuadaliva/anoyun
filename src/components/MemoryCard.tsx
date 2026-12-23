import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { AudioLines, CalendarDays, Car, ChevronRight, CircleCheckBig, HandCoins, Images, ListTodo, MapPin, PackageSearch, Sparkles, Star } from 'lucide-react'
import { photoSuggestionCount } from '../lib/photoSuggest'
import { plansOf } from '../lib/planStore'
import { db } from '../db'
import { useApp } from '../store'
import type { Memory } from '../types'
import { duration, time } from '../lib/format'
import { moodOf } from '../lib/constants'
import { Photo } from './ui'

/** What each card showed last, while the app is open */
const kept = new Map<string, unknown>()
/**
 * A live query that starts from its last answer. Tags and names load just after the card, which makes it taller:
 * going back to a long list, all those cards growing at once made the page jump.
 */
function useKeptQuery<T>(key: string, query: () => Promise<T> | T): T | undefined {
  const value = useLiveQuery(query, [key], kept.get(key) as T | undefined)
  useEffect(() => { if (value !== undefined) kept.set(key, value) }, [key, value])
  return value
}

/**
 * A saved note. Flat white card: title (if the AI made one), the words, photos, then one quiet meta line.
 * In the timeline the time sits on the rail, so `showTime` is off there.
 */
export function MemoryCard({ m, showDate = false, showTime = true }: { m: Memory; showDate?: boolean; showTime?: boolean }) {
  const people = useKeptQuery(`people ${m.peopleIds.join()}`, () => (m.peopleIds.length ? db.people.bulkGet(m.peopleIds) : [])) ?? []
  const body = m.text || m.transcript
  const transcribing = useApp((s) => s.transcribingId === m.id)

  return (
    <Link to={`/memory/${m.id}`}
      className="block rounded-2xl border border-stone-200 bg-white p-3.5 transition hover:border-stone-300 active:scale-[.99] dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-700">
      {(showDate || showTime) && (
        <p className="mb-1 text-xs font-medium text-stone-500 dark:text-stone-400">
          {showDate && new Date(m.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' · '}{time(m.createdAt)}
        </p>
      )}

      {m.ai?.title && (
        <p className="flex items-start gap-1.5 font-semibold leading-snug">
          {m.important && <Star className="mt-[3px] h-3.5 w-3.5 shrink-0 fill-orange-500 text-orange-500" />}
          <span className="min-w-0 [overflow-wrap:anywhere]">{m.ai.title}</span>
        </p>
      )}
      {body ? (
        <p className={`line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-[15px] leading-relaxed ${m.ai?.title ? 'mt-0.5 text-stone-600 dark:text-stone-400' : ''}`}>
          {!m.ai?.title && m.important && <Star className="mb-0.5 mr-1.5 inline h-3.5 w-3.5 fill-orange-500 text-orange-500" />}
          {body}
        </p>
      ) : (
        transcribing ? (
          <p className="flex items-center gap-1.5 text-[15px] font-medium text-orange-600 dark:text-orange-400"><Sparkles className="h-4 w-4 animate-pulse" /> Transcribing…</p>
        ) : (
          <p className="text-[15px] italic text-stone-500 dark:text-stone-400">
            {m.audio ? (m.transcription === 'pending' ? 'Voice note · transcribes when online' : 'Voice note') : m.photos.length ? '' : 'Empty note'}
          </p>
        )
      )}

      {m.photos.length === 1 && <Photo blob={m.photos[0]} className="mt-2.5 aspect-[16/10] w-full rounded-xl" />}
      {m.photos.length > 1 && (
        <div className="mt-2.5 grid grid-cols-3 gap-1">
          {m.photos.slice(0, 3).map((p, i) => (
            <div key={i} className="relative">
              <Photo blob={p} className="aspect-square w-full rounded-lg" />
              {i === 2 && m.photos.length > 3 && <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-stone-900/50 text-sm font-bold text-white">+{m.photos.length - 3}</span>}
            </div>
          ))}
        </div>
      )}

      {/* Row 1, quiet info: voice length · with who · place · mood · #tags (one line) */}
      {(m.audio || m.place || moodOf(m.mood) || people.filter(Boolean).length > 0 || m.tags.length > 0) && (
        <div className="mt-2.5 flex min-w-0 items-center gap-x-2 whitespace-nowrap text-xs text-stone-500 dark:text-stone-400">
          {m.audio && <span className="flex shrink-0 items-center gap-1 font-medium text-orange-600 dark:text-orange-400"><AudioLines className="h-3.5 w-3.5" /> {duration(m.audioDuration ?? 0)}</span>}
          {people.filter(Boolean).length > 0 && <span className="shrink-0">with {people.filter(Boolean).map((p) => p!.name.split(' ')[0]).join(', ')}</span>}
          {m.place && <span className="flex min-w-0 shrink items-center gap-1"><MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{m.place}</span></span>}
          {moodOf(m.mood) && (() => { const md = moodOf(m.mood)!; return <span className="flex shrink-0 items-center gap-1"><md.icon className="h-3.5 w-3.5" /> {md.label}</span> })()}
          {m.tags.length > 0 && <span className="min-w-0 truncate">{m.tags.map((t) => `#${t}`).join('\u00a0\u00a0')}</span>}
        </div>
      )}

      {/* Row 2, what this note made (tap to open it): suggestions first, then Task / Event / … */}
      <FiledChips m={m} className="mt-2" />
    </Link>
  )
}

/** The tappable chips for what a note made: photo suggestions, then Task / Event / Where is it / … Renders nothing when there are none. */
export function FiledChips({ m, className = '' }: { m: Memory; className?: string }) {
  const plans = useKeptQuery(`plans ${m.id}`, () => plansOf(m.id))
  const allTasks = plans?.tasks.length ?? 0
  const tasks = plans?.tasks.filter((t) => !t.done).length ?? 0
  // What the AI filed from this note into the tools, so the timeline doesn't show it twice
  const auto = m.ai?.auto && !m.ai.auto.undone ? m.ai.auto : undefined
  const linked = m.ai?.linked
  const placementId = auto?.placementId ?? linked?.placementId
  // Each tag opens the exact entry this note saved
  const events = plans?.events.length ?? 0
  const suggest = photoSuggestionCount(m.ai)
  const plural = (n: number, w: string) => (n > 1 ? `${n} ${w}s` : w)
  const filed = [
    ...(allTasks ? [{ icon: ListTodo, label: tasks || !allTasks ? plural(allTasks, 'Task') : allTasks > 1 ? 'Tasks done' : 'Task done', to: `/tasks?note=${m.id}` }] : []),
    ...(events ? [{ icon: CalendarDays, label: plural(events, 'Event'), to: `/events?note=${m.id}` }] : []),
    ...(placementId ? [{ icon: PackageSearch, label: 'Where is it', to: `/where?placement=${placementId}` }] : []),
    ...(auto?.checkLogIds?.length ? [{ icon: CircleCheckBig, label: 'Did I do it', to: `/checks?log=${auto.checkLogIds.join(',')}` }] : []),
    ...(auto?.parkingId ? [{ icon: Car, label: 'Parking', to: '/parking' }] : []),
    ...(linked?.debtId ? [{ icon: HandCoins, label: 'Debts', to: `/debts?open=${linked.debtId}` }] : []),
  ]
  const nav = useNavigate()

  return (
    <>
      {(filed.length > 0 || suggest > 0) && (
        <div className={`flex flex-wrap gap-1.5 text-xs ${className}`}>
          {suggest > 0 && (
            <span role="link" tabIndex={0} title="Review what the AI found in the photos"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); nav(`/memory/${m.id}#photo-suggestions`) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); nav(`/memory/${m.id}#photo-suggestions`) } }}
              className="flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-orange-100 px-2 font-semibold text-orange-700 transition hover:bg-orange-200 active:scale-95 dark:bg-orange-500/15 dark:text-orange-300">
              <Images className="h-3.5 w-3.5" /> {suggest} suggestion{suggest > 1 ? 's' : ''} <ChevronRight className="-ml-0.5 h-3 w-3 opacity-60" />
            </span>
          )}
          {filed.map((f) => (
            // A span acting as a link (a real <a> can't sit inside the card's link)
            <span key={f.label} role="link" tabIndex={0} title={`Open in ${f.label}`}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); nav(f.to) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); nav(f.to) } }}
              className="flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-stone-100 px-2 font-medium text-stone-600 transition hover:bg-orange-100 hover:text-orange-700 active:scale-95 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-orange-500/15 dark:hover:text-orange-400">
              <f.icon className="h-3.5 w-3.5" /> {f.label} <ChevronRight className="-ml-0.5 h-3 w-3 opacity-60" />
            </span>
          ))}
        </div>
      )}
    </>
  )
}
