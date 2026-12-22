import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'motion/react'
import { format, isToday, isYesterday, parseISO } from 'date-fns'
import { Check, ListTodo } from 'lucide-react'
import { allTodos, type Todo } from '../lib/todos'
import { setTaskDone } from '../lib/planStore'
import { same } from '../lib/plans'
import { dayKey, splitTask, taskDetailRows } from '../lib/format'
import { DeletePlanButton } from './DeletePlan'
import { Empty } from './ui'

/** All promises and to-dos the AI found in your notes, in one checklist. */
export function TodoList() {
  const data = useLiveQuery(allTodos)
  const [showDone, setShowDone] = useState(false)
  if (!data) return null

  const open = data.overdue.length + data.today.length + data.upcoming.length + data.someday.length
  if (open === 0 && data.done.length === 0) {
    return <Empty icon={ListTodo} title="No to-dos yet" hint="When you save a note like “I promised Mark the slides on Monday”, the AI adds it here. Needs a Gemini key." />
  }

  return (
    <div>
      {open === 0 && <p className="muted py-8 text-center">All done. Nothing open.</p>}
      <Group title="Overdue" tone="text-red-600" items={data.overdue} />
      <Group title="Today" items={data.today} />
      <Group title="Upcoming" items={data.upcoming} />
      <Group title="No date" items={data.someday} />
      {data.done.length > 0 && (
        <section className="mt-6">
          <button onClick={() => setShowDone(!showDone)} className="text-sm font-semibold text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200">
            {showDone ? 'Hide' : 'Show'} done ({data.done.length})
          </button>
          {showDone && <ul className="mt-2 space-y-1">{data.done.slice(0, 50).map((x) => <TodoRow key={x.t.id} x={x} />)}</ul>}
        </section>
      )}
    </div>
  )
}

function Group({ title, items, tone = '' }: { title: string; items: Todo[]; tone?: string }) {
  if (!items.length) return null
  return (
    <section className="mt-6">
      <h2 className={`text-xl font-bold tracking-tight ${tone}`}>{title} <span className="text-xs font-medium text-stone-600 dark:text-stone-400">· {items.length}</span></h2>
      <ul className="mt-2 space-y-1">
        <AnimatePresence initial={false}>
          {items.map((x) => <TodoRow key={x.t.id} x={x} />)}
        </AnimatePresence>
      </ul>
    </section>
  )
}

export function TodoRow({ x, focus }: { x: Todo; focus?: boolean }) {
  const { t, m } = x
  const done = !!t.done
  const today = dayKey()
  const dueDay = t.due?.slice(0, 10)
  const late = !done && dueDay && dueDay < today
  const pattern = !t.due ? '' : t.due.includes('T') ? (dueDay === today ? 'h:mm a' : 'EEE, MMM d · h:mm a') : dueDay === today ? '' : 'EEE, MMM d'
  const due = t.due && pattern ? format(parseISO(t.due), pattern) : ''
  // "from <note>" only helps when the note's title says something the task doesn't
  const source = m.ai?.title && !same(m.ai.title, t.text) ? m.ai.title : null
  const { title, details } = splitTask(t.text)
  const doneWhen = t.done ? (isToday(t.done) ? `Done today · ${format(t.done, 'h:mm a')}` : isYesterday(t.done) ? 'Done yesterday' : `Done ${format(t.done, 'MMM d')}`) : ''

  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}
      data-focus={focus ? 'true' : undefined}
      className={`flex items-start gap-3.5 rounded-2xl bg-white p-4 dark:bg-stone-900 ${focus ? 'focus-flash' : ''}`}>
      <button onClick={() => { navigator.vibrate?.(15); setTaskDone(t.id, !done) }} data-sound={done ? 'off' : 'done'} aria-label={done ? 'Mark not done' : 'Mark done'} aria-pressed={done}
        className={`tap-area mt-px flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 transition ${done ? 'border-orange-200 bg-orange-100 text-orange-600 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-400' : 'border-stone-300 hover:border-orange-400 dark:border-stone-600'}`}>
        {done && <Check className="h-4 w-4" strokeWidth={3} />}
      </button>
      <Link to={`/memory/${m.id}`} className="min-w-0 flex-1">
        <p className={`line-clamp-2 text-[15px] font-semibold leading-snug ${done ? 'text-stone-400 line-through decoration-stone-300 dark:text-stone-500 dark:decoration-stone-600' : ''}`}>{title}</p>
        {details.length > 0 && (
          <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px] leading-snug">
            {taskDetailRows(details).map((r, i) => r.label
              ? <div key={i} className="contents"><dt className="text-stone-500 dark:text-stone-400">{r.label}</dt><dd className="font-medium text-stone-700 dark:text-stone-300">{r.value}</dd></div>
              : <dd key={i} className="col-span-2 text-stone-500 dark:text-stone-400">{r.value}</dd>)}
          </dl>
        )}
        {done ? (
          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{doneWhen}{t.owner === 'other' && ` · ${t.person ?? 'Someone'}`}</p>
        ) : (
          <p className="mt-1.5 text-xs text-stone-500">
            <span className={t.owner === 'me' ? 'font-semibold text-orange-600 dark:text-orange-400' : 'font-semibold text-stone-700 dark:text-stone-300'}>
              {t.owner === 'me' ? 'You' : (t.person ?? 'Someone')}
            </span>
            {due && <span className={late ? 'font-semibold text-red-600' : ''}> · {due}</span>}
            {source && <span> · from {source}</span>}
          </p>
        )}
      </Link>
      <DeletePlanButton kind="task" id={t.id} what={title} />
    </motion.li>
  )
}
