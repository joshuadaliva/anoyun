import { useEffect, useState } from 'react'
import { useLiveQuery } from '../lib/useLiveQuery'
import { format } from 'date-fns'
import { db } from '../db'
import type { GeoPoint, Parking } from '../types'
import { ago, uid } from '../lib/format'
import { bearing, compass, distance, getLocation, mapsUrl, meters, osmEmbed } from '../lib/geo'
import { downloadIcs } from '../lib/ics'
import { useOnline } from '../lib/useOnline'
import { PhotoPicker } from '../components/PhotoPicker'
import { PhotoViewer } from '../components/PhotoViewer'
import { Icon } from '../components/Icon'
import { Field, PageHeader, Photo } from '../components/ui'
import { toast } from '../store'
import { Maximize2, Navigation, SquareParking } from 'lucide-react'
import { IconTile } from '../components/Icon'
import type { Media } from '../lib/media'

export default function ParkingPage() {
  // Undefined = still loading, null = no spot saved now
  const active = useLiveQuery(async () => (await db.parking.orderBy('createdAt').reverse().filter((p) => p.active).first()) ?? null)
  const past = useLiveQuery(() => db.parking.orderBy('createdAt').reverse().filter((p) => !p.active).limit(5).toArray())
  return (
    <div>
      <PageHeader title="Parking" subtitle="Never wander around the parking lot again" />
      {active === undefined ? null : active ? <ActiveParking p={active} /> : <SaveParking />}
      {past && past.length > 0 && (
        <>
          <h2 className="section-title">Previous</h2>
          <div className="space-y-2">
            {past.map((p) => (
              <div key={p.id} className="card flex items-center gap-3 py-3 text-sm">
                <IconTile icon={SquareParking} size="h-10 w-10" iconSize="h-5 w-5" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{format(p.createdAt, 'MMM d, h:mm a')}</p>
                  <p className="muted truncate">{p.note || 'No note'}</p>
                </div>
                {p.location && <a href={mapsUrl(p.location)} target="_blank" rel="noreferrer" className="text-orange-600 dark:text-orange-400"><Icon name="map" /></a>}
                <button onClick={async () => { await db.parking.delete(p.id); toast('Parking spot deleted.', { label: 'Undo', run: () => db.parking.put(p) }, 6000) }} className="-my-2 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-stone-400 hover:text-rose-600" aria-label="Delete"><Icon name="trash" className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function SaveParking() {
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<Media[]>([])
  const [timer, setTimer] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    let location: GeoPoint | undefined
    try { location = await getLocation() } catch (e) { toast(`${(e as Error).message} Saved without GPS.`) }
    const mins = parseInt(timer)
    await db.parking.add({
      id: uid(), createdAt: Date.now(), location, note: note.trim() || undefined, photo: photos[0],
      timerEnd: mins > 0 ? Date.now() + mins * 60_000 : undefined, active: true,
    })
    if (mins > 0 && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission()
    setBusy(false)
    toast('Parking saved.')
  }

  return (
    <div className="card space-y-4">
      <button onClick={save} disabled={busy} className="btn-primary w-full py-5 text-lg">
        <Icon name="pin" className="h-6 w-6" /> {busy ? 'Getting GPS…' : 'Save my parking spot'}
      </button>
      <Field label="Note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Level 3, B12, near the elevator" /></Field>
      <PhotoPicker photos={photos} onChange={setPhotos} max={1} label="Photo" />
      <Field label="Paid parking timer, minutes (optional)">
        <div className="flex gap-2">
          {[30, 60, 120, 180].map((m) => (
            <button key={m} type="button" onClick={() => setTimer(timer === String(m) ? '' : String(m))} className={timer === String(m) ? 'chip-on px-3 py-1.5' : 'chip px-3 py-1.5'}>{m < 60 ? `${m}m` : `${m / 60}h`}</button>
          ))}
          <input className="input py-1.5" type="number" inputMode="numeric" min={1} value={timer} onChange={(e) => setTimer(e.target.value)} placeholder="Other" />
        </div>
      </Field>
    </div>
  )
}

function ActiveParking({ p }: { p: Parking }) {
  const online = useOnline()
  const [here, setHere] = useState<GeoPoint | null>(null)
  const [locating, setLocating] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [viewing, setViewing] = useState(false)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // In-app alert 10 minutes before the timer ends (while the app is open)
  useEffect(() => {
    if (!p.timerEnd) return
    const warnAt = p.timerEnd - 10 * 60_000 - Date.now()
    if (warnAt < 0) return
    const t = setTimeout(() => {
      toast('Parking time ends in 10 minutes.', undefined, 10000)
      if ('Notification' in window && Notification.permission === 'granted') {
        navigator.serviceWorker?.ready.then((r) => r.showNotification('Parking time ends in 10 minutes', { body: p.note ?? '', icon: '/pwa-192x192.png' }))
      }
    }, warnAt)
    return () => clearTimeout(t)
  }, [p.timerEnd, p.note])

  async function locate() {
    setLocating(true)
    try { setHere(await getLocation()) } catch (e) { toast((e as Error).message) }
    setLocating(false)
  }
  async function done() {
    // All of them: two spots could be active before notes learned to replace the old one
    await db.parking.filter((x) => x.active).modify({ active: false })
    toast('Parking cleared.', { label: 'Undo', run: () => db.parking.update(p.id, { active: true }) }, 6000)
  }

  const left = p.timerEnd ? p.timerEnd - now : 0
  const fmtLeft = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000))
    return `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }

  return (
    <div className="space-y-3">
      <div className="card">
        <p className="muted">Parked {ago(p.createdAt)} · {format(p.createdAt, 'h:mm a')}</p>
        {p.note && <p className="mt-1 text-2xl font-bold">{p.note}</p>}
        {p.photo && (
          <button type="button" onClick={() => setViewing(true)} aria-label="View parking photo full screen"
            className="group relative mt-3 block w-full cursor-zoom-in overflow-hidden rounded-xl">
            <Photo blob={p.photo} className="max-h-64 w-full rounded-xl transition group-active:scale-[.98]" />
            <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm"><Maximize2 className="h-3.5 w-3.5" /></span>
          </button>
        )}
        {p.photo && <PhotoViewer photos={[p.photo]} index={viewing ? 0 : null} onClose={() => setViewing(false)} />}
        {p.timerEnd && (
          <div className={`mt-3 rounded-xl p-3 text-center ${left <= 10 * 60_000 ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' : 'bg-stone-100 dark:bg-stone-800'}`}>
            <p className="text-xs font-semibold uppercase">{left > 0 ? 'Time left' : 'Time is up'}</p>
            <p className="font-mono text-3xl font-bold">{fmtLeft(left)}</p>
            <button onClick={() => downloadIcs({ title: 'Parking time ends', start: new Date(p.timerEnd!), alarmMinutesBefore: 10, description: p.note })} className="mt-1 text-xs font-semibold underline">Add reminder to my calendar</button>
          </div>
        )}
      </div>

      {p.location ? (
        <div className="card space-y-3">
          {online ? (
            <iframe title="Map" src={osmEmbed(p.location)} className="h-56 w-full rounded-xl border-0" loading="lazy" />
          ) : (
            <p className="muted rounded-xl bg-stone-100 p-3 text-center dark:bg-stone-800">The map needs internet, but your spot is saved: {p.location.lat.toFixed(5)}, {p.location.lng.toFixed(5)}</p>
          )}
          {here && (
            <div className="flex items-center justify-center gap-3 rounded-xl bg-orange-50 p-3 dark:bg-orange-950/50">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-orange-500 text-white" style={{ transform: `rotate(${bearing(here, p.location) - 45}deg)` }}><Navigation className="h-6 w-6" fill="currentColor" /></span>
              <div>
                <p className="text-xl font-bold">{meters(distance(here, p.location))}</p>
                <p className="muted text-xs">heading {compass(bearing(here, p.location))} (north-up)</p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={locate} disabled={locating} className="btn-ghost">{locating ? 'Locating…' : 'How far is it?'}</button>
            <a href={mapsUrl(p.location)} target="_blank" rel="noreferrer" className="btn-ghost">Google Maps</a>
          </div>
        </div>
      ) : (
        <p className="muted card text-center">No GPS was saved for this spot.</p>
      )}
      <button onClick={done} className="btn-primary w-full py-3.5"><Icon name="check" /> I got my car</button>
    </div>
  )
}
