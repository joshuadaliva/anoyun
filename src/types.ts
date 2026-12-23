import type { Media } from './lib/media'

export type Mood = 'great' | 'good' | 'okay' | 'bad' | 'awful'

export interface GeoPoint {
  lat: number
  lng: number
  accuracy?: number
}

export interface Memory {
  id: string
  createdAt: number
  updatedAt: number
  /** yyyy-MM-dd, the day this memory belongs to */
  date: string
  text: string
  audio?: Media
  audioDuration?: number
  /** pending = recorded offline, waiting for Phase 2 transcription */
  transcription?: 'pending' | 'done'
  photos: Media[]
  tags: string[]
  peopleIds: string[]
  place?: string
  mood?: Mood
  location?: GeoPoint
  important?: boolean
  /**
   * Made by hand as a task or an event on the New screen (its row is in db.tasks / db.events).
   * The AI still gives it a title, tags and people, but never adds tasks, events or tool entries from it.
   */
  kind?: 'task' | 'event'
  /** AI (Phase 2) */
  transcript?: string
  transcriptionError?: string
  photoText?: string
  photoStatus?: 'pending' | 'done' | 'error'
  aiStatus?: 'pending' | 'done' | 'error'
  aiTries?: number
  ai?: Extraction
  /** What you took off this note. The AI never puts it back. */
  removedTags?: string[]
  /** Person ids */
  removedPeople?: string[]
  /** Person ids tagged because the note names them (by the AI, or Save on its suggestion). An edit that takes the name out takes the tag off; people you picked are not listed here. */
  aiPeople?: string[]
  removedPlans?: RemovedPlan[]
  /** "Remind me" on the note itself: when (ms) */
  remindAt?: number
}

/** A task / event you deleted from a note. The AI never brings it back; Restore on the note does. */
export interface RemovedPlan {
  id: string
  kind: 'task' | 'event'
  text: string
  date?: string
  /** The row as it was, and its check-in answer, for Restore (missing on ones deleted before Restore existed) */
  task?: Task
  event?: CalEvent
  answer?: CheckinRecord
}

/** A task as the AI found it in a note (saved for real as a Task row) */
export interface ExtractedTask {
  text: string
  owner: 'me' | 'other'
  person?: string
  /** yyyy-MM-dd or yyyy-MM-ddTHH:mm */
  due?: string
  /** Old notes only (before v5): when it was checked off */
  done?: number
  /** Old notes only (before v5): the due date before "Tomorrow" moved it */
  movedFrom?: string
  /** Suggestions only: found when the note was read again, not in its photos */
  again?: boolean
}

export interface FoundDate { date: string; what: string; again?: boolean }

/** A task, in its own table. It points back to the note it came from. */
export interface Task {
  id: string
  memoryId: string
  text: string
  owner: 'me' | 'other'
  person?: string
  /** yyyy-MM-dd or yyyy-MM-ddTHH:mm */
  due?: string
  /** When it was checked off */
  done?: number
  /** The due date before "Tomorrow" moved it in the daily check-in */
  movedFrom?: string
  /** You tapped Add on a photo suggestion, or edited the task: the AI never changes it */
  added?: boolean
  createdAt: number
  updatedAt: number
}

/** An event (something that happens on a date), in its own table. Check-in answers live in `checkins` under `event:<id>`. */
export interface CalEvent {
  id: string
  memoryId: string
  /** yyyy-MM-dd or yyyy-MM-ddTHH:mm (the original date; a check-in move is applied on top) */
  date: string
  what: string
  /** Other notes that mention this same event. If its own note is deleted, the event moves to one of these. */
  alsoIn?: string[]
  /** You tapped Add on a photo suggestion */
  added?: boolean
  createdAt: number
  updatedAt: number
}

export interface Extraction {
  title?: string
  /** You wrote or changed the title on the Edit screen: the AI never replaces it */
  titleMine?: boolean
  people: string[]
  /** Old notes only (before v5): tasks / events lived here. They are moved to the tasks / events tables. */
  tasks?: ExtractedTask[]
  dates?: FoundDate[]
  tags: string[]
  placement?: { item: string; location: string }
  debt?: { person: string; direction: 'owedToMe' | 'iOwe'; amount?: number; item?: string; purpose?: string }
  /** "Did I do it" buttons (CheckType ids) the note says were already done */
  checks?: string[]
  /** Where the writer says they parked */
  parking?: { spot: string }
  /** What was filed automatically from this note (so it's done once, and can be shown/undone) */
  auto?: { placementId?: string; checkLogIds?: string[]; parkingId?: string; /** user tapped Undo */ undone?: boolean }
  /** What the user saved from this note's suggestions (Save on "Where is it" / "Debt"), so the timeline shows it once */
  linked?: { placementId?: string; debtId?: string }
  /**
   * Suggestions until the user taps Add (then they become Task / CalEvent rows): found ONLY in the note's photos,
   * or new when a note that didn't change was read again (`again`).
   */
  photoTasks?: ExtractedTask[]
  photoDates?: FoundDate[]
  /** Tool entries found when an unchanged note was read again: you tap Save, they are not filed on their own */
  offer?: Array<'checks' | 'parking'>
  /** suggestion keys the user already applied or dismissed */
  handled: string[]
  /** Which words this answer is about (noteEdit.ts wordsKey): the same = the note didn't change since */
  readOf?: string
  at: number
}

export interface EmbeddingRow {
  id: string
  hash: string
  model: string
  vector: Float32Array
  updatedAt: number
}

export interface Person {
  id: string
  name: string
  birthday?: string // yyyy-MM-dd or --MM-dd
  relation?: string
  likes?: string
  notes?: string
  photo?: Media
  createdAt: number
}

/** "Where did I put it?" */
export interface Item {
  id: string
  name: string
  createdAt: number
  lastPlacedAt: number
}

export interface Placement {
  id: string
  itemId: string
  location: string
  photo?: Media
  createdAt: number
}

/** "Did I already do it?" */
export interface CheckType {
  id: string
  label: string
  /** Icon key from CHECK_ICONS (older buttons may hold an emoji) */
  emoji: string
  dailyTarget?: number
  order: number
  createdAt: number
}

export interface CheckLog {
  id: string
  typeId: string
  at: number
  date: string
}

export interface Parking {
  id: string
  createdAt: number
  location?: GeoPoint
  note?: string
  photo?: Media
  timerEnd?: number
  active: boolean
}

export type DebtDirection = 'owedToMe' | 'iOwe'

export interface Debt {
  id: string
  personId?: string
  personName: string
  direction: DebtDirection
  kind: 'money' | 'item'
  amount?: number
  itemName?: string
  purpose?: string
  date: string
  dueDate?: string
  settled: boolean
  settledAt?: number
  createdAt: number
}

export interface Payment {
  id: string
  debtId: string
  amount: number
  at: number
}

export interface Fact {
  id: string
  category: string
  label: string
  /** plain text, or base64 ciphertext when sensitive */
  value: string
  sensitive: boolean
  iv?: string
  createdAt: number
  updatedAt: number
}

export interface Setting {
  key: string
  value: unknown
}

export type CheckinOutcome = 'done' | 'skip' | 'tomorrow' | 'went' | 'missed' | 'moved' | 'cancelled'

/** An answer given in the daily check-in (lib/checkin.ts). id = `task:<Task id>` or `event:<CalEvent id>`. */
export interface CheckinRecord {
  id: string
  kind: 'task' | 'event'
  memoryId: string
  text: string
  outcome: CheckinOutcome
  answeredAt: number
  /** yyyy-MM-dd the answer was given */
  day: string
  /** Event "Na-reschedule": the new day, or null = "Hindi ko pa alam" */
  moveTo?: string | null
  /** Task "Tomorrow": the due date before the move (for Undo) */
  fromDue?: string
  /** The answer this one replaced (for Undo) */
  prev?: CheckinRecord
}

/** A saved "Ask your memory" chat */
export interface Conversation {
  id: string
  /** The first question, shortened */
  title: string
  createdAt: number
  updatedAt: number
  msgs: import('./lib/useAsk').AskMsg[]
}
