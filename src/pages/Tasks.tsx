import { useLiveQuery } from '../lib/useLiveQuery'
import { useState } from 'react'
import { ReminderNotice } from '../components/Reminders'
import { Fab, PageHeader } from '../components/ui'
import { QuickAddSheet } from '../components/QuickAddSheet'
import { TasksList } from '../components/PlanLists'
import { allTasks } from '../lib/plans'

/** Tasks: things to do and check off, found by the AI in your notes. */
export default function Tasks() {
  const s = useLiveQuery(allTasks)
  const [adding, setAdding] = useState(false)
  const subtitle = s?.open ? `${s.open} open${s.overdue ? ` · ${s.overdue} overdue` : ''}` : 'Things to do, from your notes'
  return (
    <div>
      <PageHeader title="Tasks" subtitle={subtitle} />
      <ReminderNotice className="mb-6" />
      <div className="-mt-3"><TasksList /></div>
      <Fab label="Add task" onClick={() => setAdding(true)} />
      <QuickAddSheet kind="task" open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}
