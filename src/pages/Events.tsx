import { useLiveQuery } from '../lib/useLiveQuery'
import { useState } from 'react'
import { ReminderNotice } from '../components/Reminders'
import { Fab, PageHeader } from '../components/ui'
import { QuickAddSheet } from '../components/QuickAddSheet'
import { EventsList } from '../components/PlanLists'
import { allEvents } from '../lib/plans'

/** Events: things that happen on a date, found by the AI in your notes. */
export default function Events() {
  const s = useLiveQuery(allEvents)
  const [adding, setAdding] = useState(false)
  return (
    <div>
      <PageHeader title="Events" subtitle={s?.count ? `${s.count} coming up` : 'Dates from your notes'} />
      <ReminderNotice className="mb-6" />
      <div className="-mt-3"><EventsList /></div>
      <Fab label="Add event" onClick={() => setAdding(true)} />
      <QuickAddSheet kind="event" open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}
