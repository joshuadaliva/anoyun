import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import Fuse from 'fuse.js'
import { db } from '../db'
import type { Item } from '../types'
import { ago } from '../lib/format'
import { parseWhere } from '../lib/parse'
import { DictateButton } from '../components/DictateButton'
import { PhotoPicker } from '../components/PhotoPicker'
import { Icon } from '../components/Icon'
import { Fab, Field, PageHeader, Photo, Sheet } from '../components/ui'
import { EmptyThingsExamples } from '../components/EmptyPreview'
import { PhotoViewer } from '../components/PhotoViewer'
import type { Media } from '../lib/media'
import { toast, confirmDelete } from '../store'
import { Box, Maximize2 } from 'lucide-react'
import { IconTile } from '../components/Icon'
import { aiAvailable, AiError } from '../lib/ai'
import { parseCommand } from '../lib/aiTasks'
import { placeItem } from '../lib/places'
import { useOnce } from '../lib/once'


export default function Where() {
  const items = useLiveQuery(async () => {
    const list = await db.items.orderBy('lastPlacedAt').reverse().toArray()
    const latest = await Promise.all(list.map((i) => db.placements.where('itemId').equals(i.id).reverse().sortBy('createdAt').then((p) => p[0])))
    return list.map((i, k) => ({ ...i, latest: latest[k] }))
  })
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [open, setOpenState] = useState<Item | null>(null)
  // ?placement=<id> (from a note's "Where is it" tag) opens the item that was put there
  const [params, setParams] = useSearchParams()
  const setOpen = (i: Item | null) => { setOpenState(i); if (!i && params.has('placement')) setParams({}, { replace: true }) }
  // ?add=1 (from the Timeline's "Save where something is") opens the add sheet
  useEffect(() => {
    if (params.get('add') !== '1') return
    setAdding(true)
    setParams({}, { replace: true })
  }, [params])
  useEffect(() => {
    const pid = params.get('placement')
    if (!pid) return
    db.placements.get(pid).then((p) => p && db.items.get(p.itemId)).then((i) => { if (i) setOpenState(i) })
  }, [params])

  const fuse = useMemo(() => new Fuse(items ?? [], { keys: ['name', 'latest.location'], threshold: 0.4, ignoreLocation: true }), [items])
  const shown = q.trim() ? fuse.search(q.trim()).map((r) => r.item) : items ?? []

  return (
    <div>
      <PageHeader title="Where did I put it?" subtitle="Save where things are, find them later" />
      <div className="relative mb-4">
        <Icon name="search" className="pointer-events-none absolute left-3.5 top-3 h-5 w-5 text-stone-400" />
        <input className="input pl-11 text-lg" placeholder="Where is my…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {q.trim() && shown[0]?.latest && (
        <div className="mb-4 rounded-3xl bg-orange-500 p-5 text-white ">
          <p className="text-sm text-orange-100">Your {shown[0].name.toLowerCase()} is in</p>
          <p className="text-2xl font-bold">{shown[0].latest.location}</p>
          <p className="text-sm text-orange-100">saved {ago(shown[0].latest.createdAt)}</p>
        </div>
      )}

      {items && items.length === 0 && <EmptyThingsExamples onAdd={() => setAdding(true)} />}
      {q.trim() && shown.length === 0 && <p className="muted card text-center">No match for “{q}”.</p>}

      <div className="space-y-2">
        {shown.map((i) => (
          <button key={i.id} onClick={() => setOpen(i)} className="card flex w-full items-center gap-3 py-3 text-left">
            {i.latest?.photo ? <Photo blob={i.latest.photo} className="h-12 w-12 rounded-xl" /> : <IconTile icon={Box} size="h-12 w-12" />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{i.name}</p>
              <p className="truncate text-sm">{i.latest?.location}</p>
            </div>
            <span className="muted shrink-0 text-xs">{i.latest && ago(i.latest.createdAt)}</span>
          </button>
        ))}
      </div>

      {/* The empty state has its own "Save where something is" button */}
      {items && items.length > 0 && <Fab label="I put something…" onClick={() => setAdding(true)} />}
      <AddPlacement open={adding} onClose={() => setAdding(false)} names={(items ?? []).map((i) => i.name)} />
      <ItemSheet item={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function AddPlacement({ open, onClose, names, presetName = '' }: { open: boolean; onClose: () => void; names: string[]; presetName?: string }) {
  const [name, setName] = useState(presetName)
  const [location, setLocation] = useState('')
  const [phrase, setPhrase] = useState('')
  const [photos, setPhotos] = useState<Media[]>([])
  const [thinking, setThinking] = useState(false)

  function fromPhrase(text: string) {
    setPhrase(text)
    const r = parseWhere(text)
    if (r) { setName(r.item); setLocation(r.location) }
  }
  /** Messy phrasing: let Gemini figure out what and where */
  async function aiFill() {
    if (!(await aiAvailable())) return toast('Needs internet and a Gemini key. Fill in What and Where instead.')
    setThinking(true)
    try {
      const c = await parseCommand(phrase)
      if (c.kind === 'placement' && c.item && c.location) { setName(c.item); setLocation(c.location) }
      else toast("Couldn't tell what and where. Fill them in below.")
    } catch (e) {
      toast(e instanceof AiError ? e.message : 'AI request failed.')
    }
    setThinking(false)
  }
  const save = useOnce(async () => {
    if (!name.trim() || !location.trim()) return toast('Fill in what and where.')
    await placeItem(name, location, photos[0])
    toast(`Saved: ${name.trim()} → ${location.trim()}`)
    setName(presetName); setLocation(''); setPhrase(''); setPhotos([])
    onClose()
  })
  return (
    <Sheet open={open} onClose={onClose} title={presetName ? `Moved ${presetName}` : 'Where did you put it?'}>
      <form onSubmit={save} className="space-y-3">
        {!presetName && (
          <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800/50">
            <span className="label">Say it in one line</span>
            <input className="input" value={phrase} onChange={(e) => fromPhrase(e.target.value)} placeholder="Nilagay ko ang passport sa asul na bag" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <DictateButton onText={(t) => fromPhrase(phrase ? `${phrase} ${t}` : t)} />
              {phrase.trim().length > 3 && (
                <button type="button" onClick={aiFill} disabled={thinking} className="btn-ghost"><Icon name="sparkles" className="h-4 w-4" /> {thinking ? 'Thinking…' : 'Fill with AI'}</button>
              )}
            </div>
          </div>
        )}
        {!presetName && (
          <Field label="What">
            <input className="input" list="item-names" value={name} onChange={(e) => setName(e.target.value)} placeholder="Keys" autoFocus />
            <datalist id="item-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
          </Field>
        )}
        <Field label="Where"><input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bedroom drawer" autoFocus={!!presetName} /></Field>
        <PhotoPicker photos={photos} onChange={setPhotos} max={1} label="Photo of spot" />
        <button className="btn-primary w-full">Save</button>
      </form>
    </Sheet>
  )
}

function ItemSheet({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const history = useLiveQuery(async () => (item ? db.placements.where('itemId').equals(item.id).reverse().sortBy('createdAt') : []), [item?.id]) ?? []
  const [moving, setMoving] = useState(false)
  const [viewing, setViewing] = useState<Media | null>(null)
  async function remove() {
    if (!item) return
    const placements = await db.placements.where('itemId').equals(item.id).toArray()
    if (!await confirmDelete({ title: `Delete ${item.name}?`, body: `Its history of ${placements.length} place${placements.length === 1 ? '' : 's'} will be removed too.` })) return
    await db.transaction('rw', db.items, db.placements, async () => {
      await db.placements.bulkDelete(placements.map((p) => p.id))
      await db.items.delete(item.id)
    })
    onClose()
    toast(`${item.name} deleted.`, { label: 'Undo', run: async () => { await db.items.put(item); await db.placements.bulkPut(placements) } }, 6000)
  }
  return (
    <>
      <Sheet open={!!item && !moving} onClose={onClose} title={item?.name ?? ''}>
        <div className="space-y-3">
          {history.map((p, i) => (
            <div key={p.id} className={`flex gap-3 ${i > 0 ? 'opacity-60' : ''}`}>
              <div className="flex flex-col items-center">
                <span className={`mt-1.5 h-3 w-3 rounded-full ${i === 0 ? 'bg-orange-600' : 'bg-stone-300 dark:bg-stone-600'}`} />
                {i < history.length - 1 && <span className="w-px flex-1 bg-stone-200 dark:bg-stone-700" />}
              </div>
              <div className="flex-1 pb-2">
                <p className={i === 0 ? 'text-lg font-bold' : 'font-medium'}>{p.location}</p>
                <p className="muted text-xs">{i === 0 ? 'Latest · ' : 'Before · '}{ago(p.createdAt)}</p>
                {p.photo && (
                  <button type="button" onClick={() => setViewing(p.photo!)} aria-label={`View photo of ${p.location} full screen`}
                    className="group relative mt-2 block w-full cursor-zoom-in overflow-hidden rounded-xl">
                    <Photo blob={p.photo} className="h-40 w-full rounded-xl transition group-active:scale-[.98]" />
                    <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm"><Maximize2 className="h-3.5 w-3.5" /></span>
                  </button>
                )}
              </div>
            </div>
          ))}
          <button onClick={() => setMoving(true)} className="btn-primary w-full">I moved it</button>
          <button onClick={remove} className="btn-danger w-full">Delete item</button>
        </div>
      </Sheet>
      <PhotoViewer photos={viewing ? [viewing] : []} index={viewing ? 0 : null} onClose={() => setViewing(null)} />
      {item && <AddPlacement open={moving} onClose={() => setMoving(false)} names={[]} presetName={item.name} />}
    </>
  )
}
