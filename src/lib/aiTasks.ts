import { format } from 'date-fns'
import { db } from '../db'
import type { ExtractedTask, Extraction, FoundDate, Memory } from '../types'
import { AiError, generateJson, inlinePart } from './ai'
import { toWav } from './wav'
import { cleanDate } from './format'
import { sameItem } from './plans'
import type { KnownItem } from './planStore'
import type { Media } from './media'

const today = () => format(new Date(), "EEEE, MMMM d, yyyy 'at' h:mm a")

// ---------- Voice transcription ----------

const TRANSCRIBE_PROMPT = `Transcribe this audio exactly as spoken.
The speaker may use Filipino, English, or Taglish (mixed). Keep the original language and words, do not translate.
Add natural punctuation. If several people talk, start each speaker's turn on a new line.
If there is no speech, return an empty transcript.`

export async function transcribe(audio: Media): Promise<string> {
  const run = async (blob: Media) => {
    const r = await generateJson<{ transcript: string }>({
      parts: [{ text: TRANSCRIBE_PROMPT }, await inlinePart(blob)],
      schema: { type: 'object', properties: { transcript: { type: 'string' } }, required: ['transcript'] },
      temperature: 0,
    })
    return (r.transcript ?? '').trim()
  }
  try {
    return await run(audio)
  } catch (e) {
    // Browsers record WebM/MP4; if Gemini rejects the container, convert to WAV and retry
    if (e instanceof AiError && e.kind === 'other' && !audio.type.includes('wav')) {
      return run(await toWav(audio))
    }
    throw e
  }
}

// ---------- Photo to text ----------

export async function readPhoto(photo: Media): Promise<{ text: string; description: string }> {
  const r = await generateJson<{ text: string; description: string }>({
    parts: [
      { text: 'Read this photo. "text": every readable word (receipts, whiteboards, letters, signs, screens), keeping line breaks; empty if there is none. "description": one short sentence describing the photo.' },
      await inlinePart(photo),
    ],
    schema: { type: 'object', properties: { text: { type: 'string' }, description: { type: 'string' } }, required: ['text', 'description'] },
    temperature: 0,
  })
  return { text: (r.text ?? '').trim(), description: (r.description ?? '').trim() }
}

// ---------- Auto-extraction ----------

const QUOTE = 'The words in WRITER\'S WORDS that this comes from, copied exactly (e.g. "bayaran ko to bukas"). Empty string if it appears only in TEXT FROM PHOTOS.'

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short title (max 8 words) in the same language as the note' },
    people: { type: 'array', items: { type: 'string' }, description: 'Names of people mentioned (not the writer). Use names from the known list when they match.' },
    tasks: {
      type: 'array',
      description: 'TASKS: actions someone must do and can check off when finished: promises, to-dos, errands, paying a bill, buying, sending, submitting, calling. owner=me if the writer must do it, other if someone promised to do it for the writer. Each thing goes in tasks OR dates, never both: if it is an action to complete, it is a task only. Anything the writer must act on by a date is a TASK even when phrased like an event: enrolling, registering, applying, paying (tuition, bills, fees), submitting (requirements, documents, forms), renewing (IDs, licenses, passports). E.g. "mamaya ang enrollment", "enrollment namin sa Lunes", "deadline ng requirements bukas" are tasks, with due set to that date.',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          owner: { type: 'string', enum: ['me', 'other'] },
          person: { type: 'string' },
          due: { type: 'string', description: 'yyyy-MM-dd or yyyy-MM-ddTHH:mm, resolved from relative words like "bukas"/"tomorrow" and "mamaya"/"later today"/"tonight" (= the day the note was written). Omit if unknown.' },
          quote: { type: 'string', description: QUOTE },
        },
        required: ['text', 'owner', 'quote'],
      },
    },
    dates: {
      type: 'array',
      description: 'EVENTS: things that happen on a date, which the writer attends or should know about but does not check off: appointments (dentist, doctor), meetings, birthdays, anniversaries, trips, parties, holidays, classes. Only things the writer just attends or needs to know about. Never put enrollment, registration, payments, submissions or renewals here (those are tasks), and never repeat a task here. date = yyyy-MM-dd, or yyyy-MM-ddTHH:mm if a time is stated. what = a short description in the note\'s language.',
      items: { type: 'object', properties: { date: { type: 'string' }, what: { type: 'string' }, quote: { type: 'string', description: QUOTE } }, required: ['date', 'what', 'quote'] },
    },
    tags: { type: 'array', items: { type: 'string' }, description: 'Up to 4 short lowercase topic tags in English' },
    placement: {
      type: 'object',
      description: 'Only if the note says where an object was put/left, e.g. "Nilagay ko ang susi sa drawer"',
      properties: { item: { type: 'string' }, location: { type: 'string' } },
      required: ['item', 'location'],
    },
    parking: {
      type: 'object',
      description: 'Only if the writer says where THEY parked a vehicle, e.g. "Nag-park ako sa B2, pillar 14". spot = the place, as said.',
      properties: { spot: { type: 'string' } },
      required: ['spot'],
    },
    debt: {
      type: 'object',
      description: 'Only if money or an item was lent/borrowed. owedToMe = they owe the writer; iOwe = the writer owes them.',
      properties: {
        person: { type: 'string' },
        direction: { type: 'string', enum: ['owedToMe', 'iOwe'] },
        amount: { type: 'number' },
        item: { type: 'string' },
        purpose: { type: 'string' },
      },
      required: ['person', 'direction'],
    },
  },
  required: ['people', 'tasks', 'dates', 'tags'],
}

/** Parts of an AI answer, whatever it really sent */
const str = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
const array = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
const object = (x: unknown) => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
const objects = (x: unknown) => array(x).map(object)
function readDebt(x: Record<string, unknown>): Extraction['debt'] {
  const person = str(x.person), item = str(x.item) || undefined
  const amount = typeof x.amount === 'number' && x.amount > 0 ? x.amount : undefined
  if (!person || !(amount || item) || (x.direction !== 'iOwe' && x.direction !== 'owedToMe')) return undefined
  return { person, direction: x.direction, amount, item, purpose: str(x.purpose) || undefined }
}

/**
 * One found task / event. auto = from your own words (or a photos-only note), so it may be saved without asking.
 * ref = the saved item the AI says it is (KnownItem.ref); none = the AI calls it new.
 */
interface FoundPart { auto: boolean; ref?: string }
export type FoundTask = FoundPart & { t: ExtractedTask }
export type FoundEvent = FoundPart & { d: FoundDate }

/** What the AI found in a note: `ai` is stored on the note; `tasks` / `dates` are matched and saved by lib/planStore.ts saveFound */
export interface Found { ai: Extraction; tasks: FoundTask[]; dates: FoundEvent[] }

/** known = what this note already has, or had and you removed (planStore.ts knownItems) */
export async function extract(m: Memory, known: KnownItem[] = []): Promise<Found> {
  const names = (await db.people.toArray()).map((p) => p.name)
  const checkTypes = await db.checkTypes.orderBy('order').toArray()
  // Routine checks are matched only against the user's own buttons (never invented)
  const base = known.length ? withSameAs(known) : EXTRACT_SCHEMA
  const schema = checkTypes.length ? {
    ...base,
    properties: {
      ...base.properties,
      checks: {
        type: 'array',
        description: 'ids of routine checks the note says the writer ALREADY DID (past or just now, e.g. "uminom na ako ng gamot", "naka-lock na ang pinto"). Not plans, not questions, not someone else.',
        items: { type: 'string', enum: checkTypes.map((c) => c.id) },
      },
    },
  } : base
  // Tasks / events are automatic when they come from your own words (typed text + voice), or when the note is photos only.
  // The photo text is shown too, so "bayaran ko 'to" + a photo of the bill becomes one task with the bill's
  // due date. Each item must quote the words it came from, and the quote is checked against your words
  // here in code: no real quote = it came from the photos = a suggestion. (The AI's own judgment alone was not reliable.)
  const own = [m.text?.trim(), m.transcript?.trim()].filter(Boolean).join('\n\n')
  const photoText = m.photoText?.trim() ?? ''
  const body = [
    `WRITER'S WORDS (typed or spoken by the writer):\n${own || '(none, only photos)'}`,
    photoText && `TEXT FROM PHOTOS (read from attached screenshots, receipts, papers; NOT the writer's words):\n${photoText}`,
  ].filter(Boolean).join('\n\n')
  const r = await generateJson<Record<string, unknown>>({
    system: 'You organize personal notes for a forgetful person. Notes may be in Filipino, English, or Taglish. Only extract what is actually stated. Never invent.',
    parts: [{
      text: `Today is ${today()}. This note was written on ${format(new Date(m.date + 'T12:00'), 'EEEE, MMMM d, yyyy')}; resolve relative dates against that day.
Known people: ${names.join(', ') || '(none yet)'}
Routine checks (id = label): ${checkTypes.map((c) => `${c.id} = ${c.label}`).join('; ') || '(none)'}

Rules for this note:
- List tasks and dates from BOTH parts. When the writer's words point at something in the photos ("bayaran ko 'to", "eto yung schedule"), make ONE item and fill in details (amount, name, which bill or assignment) from the photo text, with quote = the writer's words.
- Dates: the writer's own date ALWAYS wins ("bukas", "sa Lunes" = when they plan to do it). Use a date from the photos only when the writer gave none. If the photo shows a different deadline, keep the writer's date as due and add the deadline to the text, e.g. "Gawin ang essay (due Dec 22)". Never make a second item for that deadline.
- "mamaya", "mamayang gabi", "ngayong araw", "today", "tonight" = the day the note was written: always set that day as due / date. Add a time only if the writer states one.
- A time word at the start covers the whole list after it, also in the next sentences, until another time is said: "Mamaya, kailangan kong maghugas, magsaing. Kailangan ko din maglaba" = 3 tasks, all due that day.
- quote must be copied from WRITER'S WORDS. Things only in the photos get quote "".
- If the same thing appears in more than one photo (front and back of one bill, two screenshots of one invite), or in both the words and a photo, make only ONE item. Different things on the same topic (3 exams on one schedule, 2 different bills) stay separate items.
- If there are no writer's words, list the tasks and dates the photos show.
- From TEXT FROM PHOTOS, only take things MEANT FOR THE WRITER: their bills and payment due dates, their assignments, homework and deadlines, their appointments, invitations addressed to them, their tickets, bookings and schedules. Each photo can be about something different; judge each one on its own.
- Never take dates that are only mentioned in articles, news, social media posts, ads, announcements for the public, or other general reading (e.g. "the concert is on Jan 5" in an article). That text is kept for search; it is not a task or event.
- title, placement, parking, debt and checks come from the writer's words (title may use the photos only when there are no words).
${known.length ? `- This note was read before. ALREADY SAVED below lists what is saved from it, and what the writer removed. For EVERY task and date you list, set same_as to the id of the item it is, even if you would word it differently, in another language, with fewer details, or call it an event instead of a task (or the other way around). Items marked "removed" count too. Use "new" only for something really not on the list. A different bill, or the same bill for another due date, is "new".
- Keep listing the saved items the note still mentions, with their dates and details. A saved item with "no date" gets one if the note gives it.
` : ''}${m.tags.length ? `- Tags already on this note: ${m.tags.join(', ')}. Use these again; give a new tag only for a topic they don't cover.\n` : ''}${m.removedTags?.length ? `- Never use these tags: ${m.removedTags.join(', ')}.\n` : ''}
${known.length ? `ALREADY SAVED (id | kind | text | day | state):\n${known.map((k) => `${k.id} | ${k.kind} | ${k.text} | ${k.day ?? 'no date'} | ${k.state}`).join('\n')}\n\n` : ''}${body}`,
    }],
    schema,
  })

  const checkIds = new Set(checkTypes.map((c) => c.id))
  const said = fromWords(own)
  const refs = new Map(known.map((k) => [k.id, k.ref]))
  // Nothing in the answer is taken for granted: an item with a part missing or a date that doesn't exist never costs you the rest
  const foundTasks = objects(r.tasks).flatMap((x) => {
    const t: ExtractedTask = { text: str(x.text), owner: x.owner === 'other' ? 'other' : 'me', person: str(x.person) || undefined, due: cleanDate(x.due) }
    return t.text ? [{ t, quote: str(x.quote), mine: said(str(x.quote)), ref: refs.get(str(x.same_as)) }] : []
  })
  // An event needs a real day
  const foundDates = objects(r.dates).flatMap((x) => {
    const [what, date] = [str(x.what), cleanDate(x.date)]
    return what && date ? [{ d: { date, what } as FoundDate, mine: said(str(x.quote)), ref: refs.get(str(x.same_as)) }] : []
  })
  dateToday(own, m.date, foundTasks)
  const placement = { item: str(object(r.placement).item), location: str(object(r.placement).location) }
  const debt = readDebt(object(r.debt))
  const spot = str(object(r.parking).spot)
  const tasks = dedupe(foundTasks, (x) => x.t.text, (x) => x.t.due, (x, w) => ({ ...x, t: { ...x.t, due: w } }))
  const dates = dedupe(foundDates, (x) => x.d.what, (x) => x.d.date, (x, w) => ({ ...x, d: { ...x.d, date: w } }))
  // Photos only, no words: the photos ARE the note, so what they show is created automatically.
  // Words + photos: the words decide; photo things the words don't mention are only suggestions.
  const photoOnly = !own
  const auto = (x: { mine: boolean }) => photoOnly || x.mine
  return {
    ai: {
      title: str(r.title) || undefined,
      people: [...new Set(array(r.people).map(str).filter(Boolean))],
      tags: [...new Set(array(r.tags).map((t) => str(t).toLowerCase().replace(/^#/, '').trim()).filter(Boolean))].slice(0, 4),
      // Never filed from a photo alone
      placement: !photoOnly && placement.item && placement.location ? placement : undefined,
      debt: photoOnly ? undefined : debt,
      checks: photoOnly ? [] : [...new Set(array(r.checks).map(str).filter((id) => checkIds.has(id)))],
      parking: !photoOnly && spot ? { spot } : undefined,
      handled: [],
      at: Date.now(),
    },
    tasks: tasks.map((x) => ({ t: x.t, auto: auto(x), ref: x.ref })),
    dates: dates.map((x) => ({ d: x.d, auto: auto(x), ref: x.ref })),
  }
}

/** "mamaya" and the like: later on the day the note was written. ("ngayon" alone is left to the AI: "hanggang ngayon", "ngayong buwan".) */
const TODAY = /\b(mamaya|mamayang|ngayong (araw|umaga|tanghali|hapon|gabi)|today|tonight)\b/i
/** Any other day, so "mamaya" may not be about everything in the note */
const OTHER_TIME = /\b(bukas|makalawa|kahapon|kagabi|kanina|kinabukasan|susunod|lunes|martes|miy[ei]rkules|huwebes|biyernes|sabado|linggo|buwan|taon|araw-araw|minsan|balang|tomorrow|yesterday|next|someday|every|(mon|tues|wednes|thurs|fri|satur|sun)day|week|weekend|month|year|(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]* \d{1,2}|\d{1,2}[/-]\d{1,2})\b/i

/**
 * The AI sometimes leaves out the date of "mamaya". Checked here in code, only for tasks from your own words that have no date:
 *   - the words the task comes from say it, or
 *   - the note says it, names no other day, and the AI gave NO task a date ("Mamaya, maghugas, magsaing. Maglaba din").
 */
export function dateToday(own: string, day: string, tasks: Array<{ t: ExtractedTask; quote: string; mine: boolean }>) {
  const wholeNote = TODAY.test(own) && !OTHER_TIME.test(own) && !tasks.some((x) => x.t.due)
  for (const x of tasks) if (x.mine && !x.t.due && (wholeNote || (TODAY.test(x.quote) && !OTHER_TIME.test(x.quote)))) x.t.due = day
}

/** The answer's shape when the note has saved items: each task / date must also say which one it is */
function withSameAs(known: KnownItem[]) {
  const same_as = { type: 'string', enum: ['new', ...known.map((k) => k.id)], description: 'The id from ALREADY SAVED of the item this is, or "new"' }
  const add = <L extends { items: { properties: object; required: string[] } }>(list: L) =>
    ({ ...list, items: { ...list.items, properties: { ...list.items.properties, same_as }, required: [...list.items.required, 'same_as'] } })
  const p = EXTRACT_SCHEMA.properties
  return { ...EXTRACT_SCHEMA, properties: { ...p, tasks: add(p.tasks), dates: add(p.dates) } }
}

/**
 * The same item listed twice (e.g. once per photo of the same bill) is kept once.
 * Same = sameItem() wording AND the same day (or one has no date). Keeps the one from your own words,
 * then the one with a date, then the one with a time. Different bills / different exams stay separate.
 */
export function dedupe<T extends { mine: boolean; ref?: string }>(list: T[], text: (x: T) => string, when: (x: T) => string | undefined,
  withWhen: (x: T, w: string) => T = (x) => x): T[] {
  const score = (x: T) => (x.mine ? 4 : 0) + (when(x) ? 2 : 0) + (when(x)?.includes('T') ? 1 : 0)
  const out: T[] = []
  for (const x of list) {
    const i = out.findIndex((y) => {
      const a = when(x)?.slice(0, 10), b = when(y)?.slice(0, 10)
      // Two saved items stay two, whatever their words
      return !(x.ref && y.ref && x.ref !== y.ref) && (!a || !b || a === b) && sameItem(text(x), text(y))
    })
    if (i < 0) { out.push(x); continue }
    const [keep, drop] = score(x) > score(out[i]) ? [x, out[i]] : [out[i], x]
    // Keep the better one, but don't lose the other's date/time (e.g. your words + the date from the photo)
    let merged: T = { ...keep, mine: keep.mine || drop.mine, ref: keep.ref ?? drop.ref }
    const kw = when(keep), dw = when(drop)
    if (dw && (!kw || (!kw.includes('T') && dw.includes('T')))) merged = withWhen(merged, dw)
    out[i] = merged
  }
  return out
}

/** Is this quote really from the writer's words? Most of its words must appear there (small wording slips allowed). */
export function fromWords(own: string) {
  const words = (x: string) => x.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  const mine = new Set(words(own))
  return (quote?: string) => {
    // Tiny words ("sa", "ko", "to") prove nothing, so only words of 4+ letters count ("mga", "ang" are too common too)
    const q = words(quote ?? '').filter((w) => w.length >= 4)
    if (!q.length || !mine.size) return false
    return q.filter((w) => mine.has(w)).length / q.length >= 0.75
  }
}

// ---------- Natural-language commands ("Inutang ni Mark ang 500…") ----------

export interface Command {
  kind: 'placement' | 'debt' | 'none'
  item?: string
  location?: string
  person?: string
  direction?: 'owedToMe' | 'iOwe'
  amount?: number
  itemName?: string
  purpose?: string
  due?: string
}

export async function parseCommand(text: string): Promise<Command> {
  return generateJson<Command>({
    system: 'You turn one short sentence (Filipino, English, or Taglish) into structured data. Never invent values.',
    parts: [{ text: `Today is ${today()}.\nSentence: ${text}` }],
    schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['placement', 'debt', 'none'], description: 'placement = where an object was put; debt = money/item lent or borrowed' },
        item: { type: 'string', description: 'placement: the object' },
        location: { type: 'string', description: 'placement: where it is' },
        person: { type: 'string', description: 'debt: the other person' },
        direction: { type: 'string', enum: ['owedToMe', 'iOwe'], description: 'owedToMe = they owe the speaker / borrowed from the speaker; iOwe = the speaker owes them' },
        amount: { type: 'number', description: 'debt: money amount in pesos' },
        itemName: { type: 'string', description: 'debt: borrowed object, if not money' },
        purpose: { type: 'string' },
        due: { type: 'string', description: 'debt due date yyyy-MM-dd, if stated' },
      },
      required: ['kind'],
    },
    temperature: 0,
  })
}
