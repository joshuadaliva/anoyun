import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'motion/react'
import { isThisYear, isToday, isYesterday, format } from 'date-fns'
import { Lock, MessagesSquare, Plus, Search, Trash2 } from 'lucide-react'
import { db } from '../db'
import type { Conversation } from '../types'
import { PageHeader, Reveal } from '../components/ui'
import { EmptyConversations } from '../components/EmptyPreview'
import { toast, confirmDelete } from '../store'

const when = (ts: number) => isToday(ts) ? format(ts, 'h:mm a') : isYesterday(ts) ? 'Yesterday' : format(ts, isThisYear(ts) ? 'MMM d' : 'MMM d, yyyy')

/** Past "Ask your memory" chats. Tap one to continue it. */
export default function Conversations() {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const all = useLiveQuery(() => db.conversations.orderBy('updatedAt').reverse().toArray())
  const needle = q.trim().toLowerCase()
  const list = all?.filter((c) => !needle || c.msgs.some((m) => m.text.toLowerCase().includes(needle)))

  async function remove(c: Conversation) {
    if (!await confirmDelete({ title: 'Delete this conversation?', body: `“${c.title.slice(0, 60)}” will be removed. Your notes are not affected.` })) return
    await db.conversations.delete(c.id)
    // If it was the open one, start fresh next time instead of showing a deleted chat
    if (sessionStorage.getItem('ask-conversation') === c.id) {
      sessionStorage.removeItem('ask-conversation')
      sessionStorage.removeItem('ask-chat')
    }
    toast('Conversation deleted.', { label: 'Undo', run: () => db.conversations.put(c) }, 6000)
  }
  function startNew() {
    sessionStorage.removeItem('ask-conversation')
    sessionStorage.removeItem('ask-chat')
    // A new chat opens the chat screen, ready to type (the mic is still there)
    nav('/ask?new=1')
  }

  return (
    <div>
      <PageHeader title="Conversations" subtitle={<span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" /> Saved only on this device</span>}
        right={!!all?.length && <button onClick={startNew} className="btn-primary shrink-0 px-3 py-2"><Plus className="h-4 w-4" /> New</button>} />

      {!!all?.length && (
        <label className="mb-4 flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 focus-within:border-orange-500 dark:border-stone-700 dark:bg-stone-900">
          <Search className="h-4 w-4 text-stone-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations" className="min-w-0 flex-1 bg-transparent py-2.5 placeholder:text-stone-400 focus:outline-none" />
        </label>
      )}

      {all && all.length === 0 && (
        <EmptyConversations onAsk={startNew} />
      )}
      {list && all && all.length > 0 && list.length === 0 && <p className="muted py-10 text-center">No conversations mention “{q}”.</p>}

      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {list?.map((c, i) => {
            const answers = c.msgs.filter((m) => m.role === 'model' && !m.error)
            const last = answers[answers.length - 1]
            const questions = c.msgs.filter((m) => m.role === 'user').length
            return (
              <motion.li key={c.id} layout exit={{ opacity: 0, x: -40, transition: { duration: 0.18 } }}>
                <Reveal i={i}>
                  <div className="card flex items-start gap-3 p-3.5">
                    <Link to={`/ask?c=${c.id}`} className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <p className="min-w-0 flex-1 truncate font-semibold">{c.title}</p>
                        <span className="shrink-0 text-xs text-stone-500 dark:text-stone-400">{when(c.updatedAt)}</span>
                      </div>
                      <p className="muted mt-0.5 line-clamp-2 text-[13px]">{last ? last.text : 'No answer yet'}</p>
                      <p className="mt-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">{questions} {questions === 1 ? 'question' : 'questions'}</p>
                    </Link>
                    <button onClick={() => remove(c)} className="icon-btn -mr-1 h-9 w-9 shrink-0 text-stone-400 hover:text-red-600" aria-label={`Delete “${c.title}”`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Reveal>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </div>
  )
}

/** The newest few conversations, for the Ask screen on Home */
export function RecentConversations({ exclude }: { exclude?: string | null }) {
  const recent = useLiveQuery(() => db.conversations.orderBy('updatedAt').reverse().limit(4).toArray())
  const list = recent?.filter((c) => c.id !== exclude).slice(0, 3)
  if (!list?.length) return null
  return (
    <div className="w-full" data-nodrag>
      <p className="section-title !mt-6">Recent conversations</p>
      <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
        {list.map((c) => (
          <li key={c.id}>
            <Link to={`/ask?c=${c.id}`} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-stone-50 dark:hover:bg-stone-800/60">
              <MessagesSquare className="h-4 w-4 shrink-0 text-stone-400" />
              <span className="min-w-0 flex-1 truncate text-sm">{c.title}</span>
              <span className="shrink-0 text-xs text-stone-500 dark:text-stone-400">{when(c.updatedAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
