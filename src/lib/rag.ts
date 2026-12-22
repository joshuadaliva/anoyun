/**
 * "Ask your memory": retrieval-augmented answers.
 * Everything is turned into small text documents, embedded with Gemini, and stored on-device.
 * A question pulls the closest documents (semantic + keyword + date hints) and Gemini answers from them only.
 */
import Fuse from 'fuse.js'
import { endOfMonth, format, isThisYear, isToday, isYesterday, isValid, parse, parseISO, startOfMonth, subDays, subMonths } from 'date-fns'
import { db } from '../db'
import { cosine, embed, generateText, getModels, getPrefs, type ChatTurn } from './ai'
import { cleanDate, peso } from './format'
import { describe } from './checkin'
import type { CheckinRecord } from '../types'

export interface Doc {
  id: string
  kind: 'memory' | 'person' | 'item' | 'debt' | 'fact' | 'task' | 'event'
  text: string
  /** Citation number in an answer, e.g. 3 for [3] */
  n?: number
  label: string
  link: string
  date?: string
  at: number
}

// Dates inside the indexed documents. Keep this format: changing it changes every document's hash,
// and the whole index would be embedded again. The AI sees spokenWhen() instead (see ask()).
const fmt = (ts: number) => format(ts, 'EEE, MMM d, yyyy h:mm a')

/** A day like "Mon, Dec 21" (+ time if it has one) for due dates / event dates stored as yyyy-MM-dd[THH:mm] */
function day(s: string) {
  const d = parseISO(s)
  if (!isValid(d)) return s
  return format(d, `${isThisYear(d) ? 'EEE, MMM d' : 'EEE, MMM d, yyyy'}${s.includes('T') ? ' h:mm a' : ''}`)
}

/** Every fmt() timestamp in a text, said the way people say it (spokenWhen) */
const FMT_RE = /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2}, \d{4} \d{1,2}:\d{2} [AP]M\b/g
function spoken(text: string) {
  return text.replace(FMT_RE, (m) => { const d = parse(m, 'EEE, MMM d, yyyy h:mm a', new Date()); return isValid(d) ? spokenWhen(d.getTime()) : m })
}

/** A date the way people say it: "today, 7:24 PM", "yesterday, 9:10 PM", "Sat, Dec 19, 8:00 AM" (year only if not this year) */
export function spokenWhen(ts: number) {
  const d = new Date(ts)
  const t = format(d, 'h:mm a')
  if (isToday(d)) return `today, ${t}`
  if (isYesterday(d)) return `yesterday, ${t}`
  return `${format(d, isThisYear(d) ? 'EEE, MMM d' : 'EEE, MMM d, yyyy')}, ${t}`
}

export async function buildDocs(): Promise<Doc[]> {
  const prefs = await getPrefs()
  const [memories, people, items, placements, debts, payments, facts, tasks, events, checkins] = await Promise.all([
    db.memories.toArray(), db.people.toArray(), db.items.toArray(), db.placements.toArray(),
    db.debts.toArray(), db.payments.toArray(), prefs.includeFacts ? db.facts.toArray() : Promise.resolve([]),
    db.tasks.toArray(), db.events.toArray(), db.checkins.toArray(),
  ])
  const name = Object.fromEntries(people.map((p) => [p.id, p.name]))
  const docs: Doc[] = []

  for (const m of memories) {
    const with_ = m.peopleIds.map((id) => name[id]).filter(Boolean)
    const body = [m.text, m.transcript && `(voice) ${m.transcript}`, m.photoText && `(photo text) ${m.photoText}`].filter(Boolean).join('\n')
    if (!body.trim()) {
      // A recording whose words aren't ready yet: at least the AI can say it exists
      if (m.audio) docs.push({ id: `m:${m.id}`, kind: 'memory', text: `Voice note (${fmt(m.createdAt)}), ${Math.round(m.audioDuration ?? 0)}s long: not turned into text yet, so its words are unknown.`, label: 'Voice note', link: `/memory/${m.id}`, date: m.date, at: m.createdAt })
      continue
    }
    const meta = [fmt(m.createdAt), with_.length && `with ${with_.join(', ')}`, m.place && `at ${m.place}`, m.tags.length && `tags: ${m.tags.join(', ')}`, m.important && 'important'].filter(Boolean).join(' · ')
    docs.push({ id: `m:${m.id}`, kind: 'memory', text: `Memory (${meta}):\n${body}`, label: m.ai?.title || body.slice(0, 40), link: `/memory/${m.id}`, date: m.date, at: m.createdAt })
  }
  for (const p of people) {
    const parts = [p.relation && `relation: ${p.relation}`, p.birthday && `birthday: ${p.birthday.replace(/^--/, '')}`, p.likes && `likes / gift ideas: ${p.likes}`, p.notes && `notes: ${p.notes}`].filter(Boolean)
    docs.push({ id: `p:${p.id}`, kind: 'person', text: `Person: ${p.name}${parts.length ? '\n' + parts.join('\n') : ''}`, label: p.name, link: `/people/${p.id}`, at: p.createdAt })
  }
  for (const i of items) {
    const hist = placements.filter((p) => p.itemId === i.id).sort((a, b) => b.createdAt - a.createdAt)
    if (!hist.length) continue
    const earlier = hist.slice(1, 4).map((p) => `${p.location} (${format(p.createdAt, 'MMM d')})`).join('; ')
    docs.push({ id: `i:${i.id}`, kind: 'item', text: `Where I put "${i.name}": ${hist[0].location} (saved ${fmt(hist[0].createdAt)})${earlier ? `. Earlier: ${earlier}` : ''}`, label: `Where: ${i.name}`, link: '/where', at: hist[0].createdAt })
  }
  for (const d of debts) {
    const paid = payments.filter((p) => p.debtId === d.id).reduce((a, p) => a + p.amount, 0)
    const what = d.kind === 'money' ? `${peso(d.amount ?? 0)}${paid ? ` (paid ${peso(paid)}, ${peso(Math.max(0, (d.amount ?? 0) - paid))} left)` : ''}` : `item: ${d.itemName}`
    const who = d.direction === 'owedToMe' ? `${d.personName} owes me` : `I owe ${d.personName}`
    docs.push({ id: `d:${d.id}`, kind: 'debt', text: `Debt: ${who} ${what}${d.purpose ? ` for ${d.purpose}` : ''}. Since ${d.date}${d.dueDate ? `, due ${d.dueDate}` : ''}. ${d.settled ? 'SETTLED' : 'Not yet settled'}.`, label: `Debt: ${d.personName}`, link: '/debts', date: d.date, at: d.createdAt })
  }
  // Tasks and events, with what happened to them (checked off, check-in answers, moves)
  const answer = new Map<string, CheckinRecord>(checkins.map((r) => [r.id, r]))
  for (const t of tasks) {
    const a = answer.get(`task:${t.id}`)
    const status = t.done ? `DONE (checked off ${fmt(t.done)})`
      : a?.outcome === 'skip' ? `NOT DONE: skipped in the daily check-in (${fmt(a.answeredAt)})` : 'NOT DONE yet'
    const parts = [
      t.owner === 'other' ? `for ${t.person ?? 'someone else'} to do` : '',
      t.due ? `due ${day(t.due)}` : 'no due date',
      t.movedFrom ? `moved here from ${day(t.movedFrom)}` : '',
    ].filter(Boolean).join(', ')
    docs.push({ id: `t:${t.id}`, kind: 'task', text: `Task: ${t.text} (${parts}). Status: ${status}. Saved ${fmt(t.createdAt)}.`, label: `Task: ${t.text}`, link: `/tasks?note=${t.memoryId}`, date: cleanDate(t.due)?.slice(0, 10), at: t.done ?? t.createdAt })
  }
  for (const e of events) {
    const a = answer.get(`event:${e.id}`)
    const status = !a ? 'no answer yet'
      : a.outcome === 'moved' ? (a.moveTo ? `RESCHEDULED to ${day(a.moveTo)}` : 'RESCHEDULED, new date not known yet')
      : `${describe(a).toUpperCase()} (answered ${fmt(a.answeredAt)})`
    docs.push({ id: `e:${e.id}`, kind: 'event', text: `Event: ${e.what}, on ${day(e.date)}. What happened: ${status}. Saved ${fmt(e.createdAt)}.`, label: `Event: ${e.what}`, link: `/events?note=${e.memoryId}`, date: cleanDate(e.date)?.slice(0, 10), at: e.createdAt })
  }
  // Sensitive facts are encrypted and never sent to the AI
  for (const f of facts.filter((f) => !f.sensitive)) {
    docs.push({ id: `f:${f.id}`, kind: 'fact', text: `Fact (${f.category}): ${f.label} = ${f.value}`, label: f.label, link: '/facts', at: f.updatedAt })
  }
  return docs
}

function hash(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36) + s.length
}

/** Embed new or changed documents and drop deleted ones. Returns how many were embedded. */
export async function syncIndex(onProgress?: (done: number, total: number) => void): Promise<number> {
  const { embed: model } = await getModels()
  if (!model) return 0
  const docs = await buildDocs()
  const rows = await db.embeddings.toArray()
  const byId = new Map(rows.map((r) => [r.id, r]))
  const wanted = new Set(docs.map((d) => d.id))
  const stale = rows.filter((r) => !wanted.has(r.id)).map((r) => r.id)
  if (stale.length) await db.embeddings.bulkDelete(stale)

  const todo = docs.filter((d) => {
    const r = byId.get(d.id)
    return !r || r.hash !== hash(d.text) || r.model !== model
  })
  for (let i = 0; i < todo.length; i += 20) {
    const batch = todo.slice(i, i + 20)
    const { vectors, model: used } = await embed(batch.map((d) => d.text.slice(0, 6000)), 'doc')
    await db.embeddings.bulkPut(batch.map((d, k) => ({ id: d.id, hash: hash(d.text), model: used, vector: vectors[k], updatedAt: Date.now() })))
    onProgress?.(Math.min(i + 20, todo.length), todo.length)
  }
  return todo.length
}

export async function indexStatus() {
  const [docs, rows] = await Promise.all([buildDocs(), db.embeddings.count()])
  return { docs: docs.length, indexed: Math.min(rows, docs.length) }
}

const MONTHS: Array<[RegExp, number]> = [
  [/\b(january|enero|jan)\b/i, 0], [/\b(february|pebrero|feb)\b/i, 1], [/\b(march|marso|mar)\b/i, 2], [/\b(april|abril|apr)\b/i, 3],
  [/\b(may|mayo)\b/i, 4], [/\b(june|hunyo|jun)\b/i, 5], [/\b(july|hulyo|jul)\b/i, 6], [/\b(august|agosto|aug)\b/i, 7],
  [/\b(september|setyembre|sept?)\b/i, 8], [/\b(october|oktubre|oct)\b/i, 9], [/\b(november|nobyembre|nov)\b/i, 10], [/\b(december|disyembre|dec)\b/i, 11],
]

/** Date range hinted by the question ("kahapon", "last week", "Dec 1", "last month", "noong November"…) */
export function dateHint(q: string, now = new Date()): [string, string] | null {
  const k = (d: Date) => format(d, 'yyyy-MM-dd')
  // A day in a month: "Dec 1", "December 1", "1 Disyembre", "Disyembre 1"
  for (const [re, mi] of MONTHS) {
    const src = re.source.replace(/^\\b\(/, '(').replace(/\)\\b$/, ')')
    const m = q.match(new RegExp(`\\b${src}\\.?\\s+(\\d{1,2})\\b`, 'i')) ?? q.match(new RegExp(`\\b(\\d{1,2})\\s+(?:ng\\s+)?${src}\\b`, 'i'))
    // "may" is also a common Filipino word ("may 2 pa"): only with a cue like "noong May 2"
    if (!m || (mi === 4 && !/\b(noong|nung|last|on)\s+may\s+\d/i.test(q))) continue
    const dayNum = Number(m[1].match(/^\d+$/) ? m[1] : m[2])
    if (!(dayNum >= 1 && dayNum <= 31)) continue
    let d = new Date(now.getFullYear(), mi, dayNum)
    // A day still ahead stays this year ("may lakad ba ako sa Dec 25?"), unless it's said as past ("noong Dec 25")
    if (d > now && /\b(noong|nung|last)\b/i.test(q)) d = new Date(now.getFullYear() - 1, mi, dayNum)
    return [k(d), k(d)]
  }
  if (/\b(today|ngayon|kanina)\b/i.test(q)) return [k(now), k(now)]
  if (/\b(yesterday|kahapon)\b/i.test(q)) return [k(subDays(now, 1)), k(subDays(now, 1))]
  if (/(last week|this week|nakaraang linggo|ngayong linggo|isang linggo)/i.test(q)) return [k(subDays(now, 7)), k(now)]
  if (/(last month|nakaraang buwan|noong isang buwan|nung isang buwan)/i.test(q)) {
    const d = subMonths(now, 1)
    return [k(startOfMonth(d)), k(endOfMonth(d))]
  }
  if (/(this month|ngayong buwan)/i.test(q)) return [k(startOfMonth(now)), k(now)]
  for (const [re, mi] of MONTHS) {
    if (!re.test(q) || (mi === 4 && !/\b(noong|last|this|in|nung)\s+may\b/i.test(q))) continue
    const year = mi > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear()
    const d = new Date(year, mi, 1)
    return [k(startOfMonth(d)), k(endOfMonth(d))]
  }
  return null
}

export async function retrieve(question: string, limit = 14): Promise<Doc[]> {
  const docs = await buildDocs()
  const score = new Map<string, number>()
  const add = (id: string, s: number) => score.set(id, Math.max(score.get(id) ?? 0, s))

  // 1. Semantic search (if the index exists)
  try {
    const rows = await db.embeddings.toArray()
    if (rows.length) {
      const { vectors: [qv], model } = await embed([question], 'query')
      for (const r of rows) if (r.model === model) add(r.id, cosine(qv, r.vector))
    }
  } catch {
    // keyword search below still works
  }
  // 2. Keyword search (covers notes that are not indexed yet, and exact names)
  const fuse = new Fuse(docs, { keys: ['text'], threshold: 0.4, ignoreLocation: true, includeScore: true, minMatchCharLength: 3 })
  const words = question.split(/\s+/).filter((w) => w.length > 2)
  for (const w of words) for (const r of fuse.search(w, { limit: 8 })) add(r.item.id, 0.55 * (1 - (r.score ?? 1)))
  // 3. Date hints
  const range = dateHint(question)
  if (range) for (const d of docs) if (d.date && d.date >= range[0] && d.date <= range[1]) add(d.id, 0.6)

  const byId = new Map(docs.map((d) => [d.id, d]))
  const top = [...score].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => byId.get(id)).filter((d): d is Doc => !!d)
  // 4. The question names a tool ("tasks", "lakad", "utang"…): bring that tool's records too (newest first)
  const kinds = new Set(toolsIn(question).map((t) => t.kind).filter(Boolean))
  if (kinds.size) {
    const seen = new Set(top.map((d) => d.id))
    top.push(...docs.filter((d) => kinds.has(d.kind) && !seen.has(d.id)).sort((a, b) => b.at - a.at).slice(0, 30))
  }
  return top
}

/** How far back the "Did I do it" history goes in every answer */
const CHECK_DAYS = 14

/**
 * Always sent with a question: every "Did I do it" button with each tap in the last 14 days
 * (so "kahapon?", "kailan last?", "ilang beses this week?" work), and recent parking.
 */
async function liveContext(question = '') {
  const since = subDays(new Date(), CHECK_DAYS).getTime()
  const asked = dateHint(question)
  // The question names a day or month older than the 14 days: send that time's taps too
  const older = asked && asked[0] < format(since, 'yyyy-MM-dd') ? asked : null
  const [types, recent, parking, items] = await Promise.all([
    db.checkTypes.orderBy('order').toArray(), db.checkLogs.where('at').above(since).toArray(),
    db.parking.orderBy('createdAt').reverse().limit(10).toArray(), db.items.orderBy('lastPlacedAt').reverse().limit(40).toArray(),
  ])
  const olderTaps = older ? await db.checkLogs.where('date').between(older[0], older[1], true, true).toArray() : []
  const lines: string[] = []
  if (types.length) lines.push(`"Did I do it" buttons (the user taps one when they did that thing; each tap = done once). History of the last ${CHECK_DAYS} days only (older taps are not listed, except the date the question asks about, below):`)
  else lines.push('"Did I do it": the user has no buttons yet.')
  for (const t of types) {
    const taps = recent.filter((l) => l.typeId === t.id).sort((x, y) => y.at - x.at)
    let older = ''
    if (!taps.length) {
      const last = await db.checkLogs.where('[typeId+date]').between([t.id, ''], [t.id, '\uffff']).last()
      older = last ? `none in the last ${CHECK_DAYS} days; last tapped ${fmt(last.at)}` : 'never tapped'
    }
    const today = taps.filter((l) => isToday(l.at)).length
    lines.push(`- "${t.label}"${t.dailyTarget ? ` (goal: ${t.dailyTarget} a day, ${today} today)` : ''}: ${older || `${taps.length} tap(s), newest first: ${taps.slice(0, 40).map((l) => fmt(l.at)).join('; ')}`}`)
  }
  if (older && types.length) {
    const label = older[0] === older[1] ? day(older[0]) : `${day(older[0])} to ${day(older[1])}`
    lines.push(`"Did I do it" taps on ${label} (the date the question asks about):`)
    for (const t of types) {
      const taps = olderTaps.filter((l) => l.typeId === t.id).sort((x, y) => y.at - x.at)
      lines.push(`- "${t.label}": ${taps.length ? `${taps.length} tap(s): ${taps.map((l) => fmt(l.at)).join('; ')}` : 'no taps'}`)
    }
  }
  if (parking.length) {
    lines.push('Parking (newest first):')
    for (const p of parking) lines.push(`- ${p.active ? 'PARKED NOW since' : 'Parked'} ${fmt(p.createdAt)}${p.note ? ` — note: ${p.note}` : ''}${p.location ? ' (GPS saved)' : ''}`)
  } else lines.push('Parking: nothing saved.')
  if (items.length) lines.push(`"Where is it" item names: ${items.map((i) => i.name).join(', ')}`)
  return lines.join('\n')
}

/** Which tools a question is about, so their records come first */
const TOOLS: Array<{ name: string; re: RegExp; kind?: Doc['kind'] }> = [
  { name: 'Did I do it (check buttons, in LIVE STATUS)', re: /did i do it|\bchecks?\b|na-?check|nakasaksak|naka-?(lock|sara|patay|off|bunot)|\b(ininom|uminom|nainom|pinakain|kinandado)\b/i },
  { name: 'Parking (in LIVE STATUS)', re: /\bpark(ing|ed)?\b|pinarada|nakaparada|\b(kotse|sasakyan|motor)\b/i },
  { name: 'Tasks', kind: 'task', re: /\b(tasks?|to-?dos?|gagawin|gawain|kailangan kong|dapat kong|tapos ko na|nagawa ko na|natapos|bayaran|babayaran)\b/i },
  { name: 'Events', kind: 'event', re: /\b(events?|lakad|appointments?|sched(ule)?|birthday|kaarawan|meeting|pupuntahan|pumunta|nakapunta|okasyon|kasal|party|reschedule)\b/i },
  { name: 'Where is it', kind: 'item', re: /where is it|where did i (put|leave)|\bnasaan\b|saan ko (nilagay|inilagay|tinago|iniwan)/i },
  { name: 'Debts', kind: 'debt', re: /\b(utang|owes?|debts?|singil|pautang|hiniram|nanghiram)\b/i },
]
const toolsIn = (q: string) => TOOLS.filter((t) => t.re.test(q))

export interface Answer { text: string; sources: Doc[] }

export async function ask(question: string, history: ChatTurn[]): Promise<Answer> {
  const docs = await retrieve(question)
  const live = await liveContext(question)
  // The AI copies dates as it sees them, so it gets "yesterday, 7:24 PM", not "Sun, Dec 20, 2026 7:24 PM"
  const context = docs.map((d, i) => `[${i + 1}] ${spoken(d.text)}`).join('\n\n')
  const focus = toolsIn(question).map((t) => t.name)
  const system = `You are "AnoYun", the user's personal memory assistant. The user is forgetful and relies on you.
Rules:
- Answer ONLY from the user's records below: LIVE STATUS ("Did I do it" buttons with their taps, parking) and SAVED NOTES (notes, tasks, events, people, items, debts, facts). If the answer is not there, say so plainly and suggest saving it next time. Never make things up.
- "Did I do it" = the check buttons in LIVE STATUS. A tap means the user did it at that time. Use the taps to answer "did I…?", "when did I last…?", "kahapon?", "how many times…?".
- If the user asks whether they did something and NO button matches it (and no note says it), say that there is no button for it in Did I do it, and offer to make one, e.g. "Walang 'nakasaksak' na button sa Did I do it. Gusto mo bang gumawa? Pumunta sa Did I do it → Add button." Never answer "never tapped" for a button that doesn't exist.
- If you can't find the answer AND the question has no date, end with one short tip to add a date, in the user's language, e.g. "Hindi ko ito makita sa huling 14 na araw. Para mas sigurado, lagyan mo ng petsa, hal. 'noong Dec 1' o 'last month'." Don't add this tip when the question already has a date or when you found the answer.
- Tasks show if they are DONE or NOT DONE; events show what happened (went, didn't go, cancelled, rescheduled). Say the status clearly.
- Reply in the same language the user used (Filipino, English, or Taglish).
- Start with ONE short sentence that answers the question directly.
- If the answer covers two or more separate things (items, checks, steps, dates, people, amounts), list them right after that sentence, one per line starting with "- ", in this shape: "- **TV** — naka-off, kahapon 9:10 PM [1]". Put each line's citation at the end of that line.
- No long paragraphs: at most two short sentences outside a list.
- Say dates the way people talk, in the user's language: today = "kanina" / "earlier today", yesterday = "kahapon" / "yesterday", other days = "noong Dec 19" / "on Dec 19". Add the time only when it helps. Never write the year unless it is not this year, and never copy a full timestamp.
- Cite only the notes you actually used, one number per bracket like [1] or [2][3]. Never cite a range like [1-14]. If the notes do not have the answer, cite nothing.
- Today is ${format(new Date(), "EEEE, MMMM d, yyyy, h:mm a")}.`
  const text = await generateText({
    system,
    history: history.slice(-8),
    parts: [{ text: `LIVE STATUS:\n${spoken(live) || '(none)'}\n\nSAVED NOTES:\n${context || '(nothing relevant found)'}\n\n${focus.length ? `THE QUESTION IS ABOUT: ${focus.join(', ')}\n\n` : ''}QUESTION: ${question}` }],
  })
  const used = new Set([...text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(',').map((x) => Number(x) - 1)))
  // Drop range cites ("[1-14]") and numbers that point at nothing
  const clean = text.replace(/\s*\[\d+\s*[-–—]\s*\d+\]/g, '').replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (all, list: string) =>
    list.split(',').every((x) => docs[Number(x) - 1]) ? all : '')
  return { text: clean, sources: docs.flatMap((d, i) => (used.has(i) ? [{ ...d, n: i + 1 }] : [])) }
}

/** Offline / no-key fallback: plain keyword matches */
export async function keywordMatches(question: string, limit = 8): Promise<Doc[]> {
  const docs = await buildDocs()
  const fuse = new Fuse(docs, { keys: ['text'], threshold: 0.4, ignoreLocation: true })
  return fuse.search(question, { limit }).map((r) => r.item)
}

