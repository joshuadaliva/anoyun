import { Link } from 'react-router'
import { useLiveQuery } from '../lib/useLiveQuery'
import { format } from 'date-fns'
import { AudioLines, Camera, ChevronRight, NotebookPen } from 'lucide-react'
import type { Memory } from '../types'
import { relatedMemories } from '../lib/related'
import { duration } from '../lib/format'

/** Up to 3 other notes about the same thing. Hidden when nothing is clearly related. */
export function RelatedEntries({ m }: { m: Memory }) {
  // Re-run when this note's words or tags change (e.g. right after it's transcribed and organized)
  const list = useLiveQuery(() => relatedMemories(m), [m.id, m.updatedAt, m.transcript, m.tags.join(), m.peopleIds.join()])
  if (!list?.length) return null

  return (
    <section className="mt-6">
      <h3 className="label">Related entries</h3>
      <div className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
        {list.map(({ m: o }) => {
          const title = o.ai?.title || o.text || o.transcript || 'Voice note'
          const kind = o.audio ? 'Voice note' : o.photos.length && !o.text ? 'Photo' : 'Note'
          const Ico = o.audio ? AudioLines : kind === 'Photo' ? Camera : NotebookPen
          const sameYear = new Date(o.createdAt).getFullYear() === new Date().getFullYear()
          return (
            <Link key={o.id} to={`/memory/${o.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-stone-50 active:bg-stone-100 dark:hover:bg-stone-800/50">
              <Ico className="h-4 w-4 shrink-0 text-orange-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{title}</span>
                <span className="block text-xs text-stone-500 dark:text-stone-400">
                  {format(o.createdAt, sameYear ? 'MMMM d' : 'MMMM d, yyyy')} · {kind}{o.audio && o.audioDuration ? ` · ${duration(o.audioDuration)}` : ''}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
            </Link>
          )
        })}
      </div>
    </section>
  )
}
