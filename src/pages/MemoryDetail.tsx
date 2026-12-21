import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { format } from 'date-fns'
import { db } from '../db'
import { deleteMemory } from '../lib/planStore'
import { moodOf } from '../lib/constants'
import { MapPin, MoreHorizontal, Trash2 } from 'lucide-react'
import { mapsUrl } from '../lib/geo'
import { useBlobUrl } from '../lib/useBlobUrl'
import { Icon } from '../components/Icon'
import { PageHeader, Photo } from '../components/ui'
import { PhotoViewer } from '../components/PhotoViewer'
import { toast, confirmDelete } from '../store'
import { AiPanel } from '../components/AiPanel'
import { AudioPlayer } from '../components/AudioPlayer'
import { ByAi, TranscriptPending } from '../components/TranscriptStatus'
import { RelatedEntries } from '../components/RelatedEntries'

export default function MemoryDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const m = useLiveQuery(() => db.memories.get(id!), [id])
  const people = useLiveQuery(async () => (m?.peopleIds.length ? (await db.people.bulkGet(m.peopleIds)).filter(Boolean) : []), [m]) ?? []
  const audioUrl = useBlobUrl(m?.audio)
  const [viewing, setViewing] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)

  if (m === undefined) return null
  if (m === null) return <PageHeader title="Memory not found" />

  async function remove() {
    const copy = m!
    if (!await confirmDelete({ title: 'Delete this memory?', body: `“${(copy.ai?.title || copy.text || copy.transcript || 'Voice note').slice(0, 60)}”${copy.audio ? ' and its recording' : ''}${copy.photos.length ? ` and ${copy.photos.length} photo${copy.photos.length > 1 ? 's' : ''}` : ''} will be removed.` })) return
    const restore = await deleteMemory(copy.id)
    nav(-1)
    toast('Memory deleted.', { label: 'Undo', run: restore }, 6000)
  }
  async function toggleImportant() {
    const on = !m!.important
    await db.memories.update(m!.id, { important: on })
    navigator.vibrate?.(10)
    if (on) toast('Starred. Find it in Starred.', { label: 'View', run: () => nav('/starred') }, 5000)
    else toast('Removed from Starred.')
  }

  return (
    <div>
      {/* Top bar: back on the left; star, edit, more on the right */}
      <div className="flex items-center pt-2">
        <button onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} className="head-btn" aria-label="Back"><Icon name="back" className="h-[18px] w-[18px]" /></button>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={toggleImportant} className={`head-btn ${m.important ? 'head-btn-on' : ''}`} aria-label={m.important ? 'Remove star' : 'Star this memory'} aria-pressed={!!m.important}>
            <Icon name="star" filled={m.important} className={`h-[18px] w-[18px] ${m.important ? 'text-orange-500' : ''}`} />
          </button>
          <Link to={`/memory/${m.id}/edit`} className="head-btn" aria-label="Edit"><Icon name="edit" className="h-[18px] w-[18px]" /></Link>
          <div className="relative">
            <button onClick={() => setMenu(!menu)} className={`head-btn ${menu ? 'head-btn-on' : ''}`} aria-label="More" aria-expanded={menu}><MoreHorizontal className="h-[18px] w-[18px]" /></button>
            {menu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
                <div className="absolute right-0 top-11 z-40 w-44 overflow-hidden rounded-2xl border border-stone-200 bg-white py-1 shadow-lg dark:border-stone-800 dark:bg-stone-900">
                  <button onClick={() => { setMenu(false); remove() }} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[15px] font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                    <Trash2 className="h-4 w-4" /> Delete memory
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Title, then when */}
      <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{m.ai?.title ?? format(m.createdAt, 'EEEE, MMM d')}</h1>
      <p className="mt-1 text-[15px] text-stone-500 dark:text-stone-400">
        {format(m.createdAt, new Date(m.createdAt).getFullYear() === new Date().getFullYear() ? 'EEE, MMM d · h:mm a' : 'EEE, MMM d, yyyy · h:mm a')}
        {m.date !== format(m.createdAt, 'yyyy-MM-dd') && ` · filed under ${format(new Date(m.date + 'T00:00'), 'MMM d')}`}
      </p>

      {/* One card: the recording on top, then the words */}
      <div className="card mt-5">
        {audioUrl && <AudioPlayer src={audioUrl} knownDuration={m.audioDuration} blob={m.audio} />}
        {m.text ? <p className={`whitespace-pre-wrap [overflow-wrap:anywhere] text-[17px] leading-relaxed ${audioUrl ? 'mt-4' : ''}`}>{m.text}</p>
          : !m.transcript && !audioUrl && <p className="muted italic">No text yet.</p>}
        {m.transcript && (
          <div className={m.text ? 'mt-3 rounded-xl bg-stone-50 p-3 dark:bg-stone-800/50' : audioUrl ? 'mt-4' : ''}>
            {m.text && <p className="label">Voice transcript</p>}
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[17px] leading-relaxed">{m.transcript}</p>
            <ByAi />
          </div>
        )}
        {m.audio && !m.transcript && m.transcription === 'pending' && <TranscriptPending m={m} />}
        {m.audio && !m.text && !m.transcript && m.transcription !== 'pending' && <p className="muted mt-3 text-sm italic">No words in this recording.</p>}
        {m.photos.length > 0 && (
          <div className={`mt-3 grid gap-2 ${m.photos.length === 1 ? 'grid-cols-1' : m.photos.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {m.photos.map((p, i) => <Photo key={i} blob={p} onClick={() => setViewing(i)}
              className={`w-full cursor-zoom-in rounded-xl ${m.photos.length === 1 ? 'max-h-[60vh] min-h-40 bg-stone-100 dark:bg-stone-800' : 'aspect-square'}`} />)}
          </div>
        )}
      </div>

      {m.photoText && (
        <details className="card mt-3 py-3">
          <summary className="cursor-pointer text-sm font-semibold">Text from photos</summary>
          <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">{m.photoText}</p>
        </details>
      )}

      <AiPanel m={m} />

      <div className="mt-4 space-y-2">
        {people.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="label mb-0 mr-1">People</span>
            {people.map((p) => p && <Link key={p.id} to={`/people/${p.id}`} className="chip border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-400">@{p.name}</Link>)}
          </div>
        )}
        {m.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="label mb-0 mr-1">Tags</span>
            {m.tags.map((t) => <Link key={t} to={`/search?q=${encodeURIComponent('#' + t)}`} className="chip">#{t}</Link>)}
          </div>
        )}
        {m.place && <p className="flex items-center gap-1.5 text-sm"><MapPin className="h-4 w-4 text-stone-400" /> {m.place}</p>}
        {moodOf(m.mood) && (() => { const md = moodOf(m.mood)!; return <p className="flex items-center gap-1.5 text-sm"><md.icon className="h-4 w-4 text-stone-400" /> Feeling {md.label.toLowerCase()}</p> })()}
        {m.location && (
          <a href={mapsUrl(m.location)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-orange-600 dark:text-orange-400">
            <Icon name="map" className="h-4 w-4" /> Open location in Google Maps
          </a>
        )}
      </div>

      <RelatedEntries m={m} />

      <PhotoViewer photos={m.photos} index={viewing} onClose={() => setViewing(null)} />
    </div>
  )
}
