import { useEffect, useSyncExternalStore } from 'react'
import { useLiveQuery } from './useLiveQuery'
import { db } from '../db'
import { AiError, DEFAULT_PREFS, type AiPrefs, type ChatTurn } from './ai'
import { ask, keywordMatches, type Doc } from './rag'
import { transcribe } from './aiTasks'
import { speak, stopSpeaking } from './speak'
import { useOnline } from './useOnline'
import { useRecorder } from './useRecorder'
import { uid } from './format'
import type { Conversation } from '../types'
import { confirmDelete, toast } from '../store'
import { useBack } from './back'

export interface AskMsg { role: 'user' | 'model'; text: string; sources?: Doc[]; offline?: boolean; error?: boolean; /** The question to resend when the user taps Try again */ retry?: string }

export const ASK_SUGGESTIONS = [
  'Saan ko nilagay ang susi ko?',
  'Ininom ko na ba ang gamot ngayon?',
  'Sino ang may utang sa akin?',
  'Ano ang mga pinangako ko this week?',
  'What did I talk about yesterday?',
]

const STORE = 'ask-chat'
/** Which saved conversation is open right now (per browser tab) */
const CURRENT = 'ask-conversation'

/** Sensitive facts can appear as sources: keep their text out of the saved copy */
const forSaving = (msgs: AskMsg[]) => msgs.map((m) => (m.sources ? { ...m, sources: m.sources.map((d) => (d.kind === 'fact' ? { ...d, text: '' } : d)) } : m))
const titleOf = (msgs: AskMsg[]) => {
  const q = msgs.find((m) => m.role === 'user')?.text.trim() ?? 'Conversation'
  return q.length > 70 ? q.slice(0, 68).trimEnd() + '…' : q
}
const load = (): AskMsg[] => {
  try {
    const msgs = JSON.parse(sessionStorage.getItem(STORE) ?? '[]') as AskMsg[]
    // Older versions could store raw error JSON from Google: replace it with a readable line
    return msgs.map((m) => (m.error && /[{}"]/.test(m.text) ? { ...m, text: 'The AI could not answer that time. Try asking again.' } : m))
  } catch { return [] }
}

// ---------- The conversation lives here, outside any screen ----------
// So a question keeps going when you switch to another tab: the answer still lands, and
// "Thinking…" / Stop are still there when you come back. Home's Ask pane and the Ask page share it.

interface AskState { msgs: AskMsg[]; busy: string | null; convId: string | null }

/** A question that was waiting when the app closed: its answer is never coming, so offer Try again */
const NO_ANSWER = 'No answer came back. Try asking again.'
function closeDangling(msgs: AskMsg[]): AskMsg[] {
  const last = msgs[msgs.length - 1]
  return last?.role === 'user' ? [...msgs, { role: 'model', text: NO_ANSWER, error: true, retry: last.text }] : msgs
}

let state: AskState = { msgs: closeDangling(load()), busy: null, convId: sessionStorage.getItem(CURRENT) }
const subs = new Set<() => void>()
/** Messages as they were when loaded (compared by content): no need to save those again */
let loaded = JSON.stringify(state.msgs)
let createdAt: number | undefined
/** Bumped by cancel(): an answer that arrives after Stop is thrown away */
let run = 0
/** How many Ask screens are open (answers are read aloud only while one is) */
let mounted = 0
/** The page is closing / reloading: its cut-off request is not a connection problem. Leave the
 *  question waiting; the next start turns it into "No answer came back" + Try again. */
let leaving = false
const markLeaving = () => {
  leaving = true
  // Still here a few seconds later (e.g. a download link, not a real reload): back to normal
  setTimeout(() => { leaving = false }, 3000)
}
window.addEventListener('beforeunload', markLeaving)
window.addEventListener('pagehide', markLeaving)

function set(patch: Partial<AskState>) {
  const before = state.msgs
  state = { ...state, ...patch }
  if (state.msgs !== before) persist()
  subs.forEach((f) => f())
}
const setMsgs = (f: (m: AskMsg[]) => AskMsg[]) => set({ msgs: f(state.msgs) })

/** Keep the chat for this browser tab, and save it in Conversations */
function persist() {
  const { msgs } = state
  sessionStorage.setItem(STORE, JSON.stringify(msgs.slice(-30)))
  const snapshot = JSON.stringify(msgs)
  if (snapshot === loaded || !msgs.some((m) => m.role === 'user')) return
  loaded = snapshot
  let id = state.convId
  if (!id) {
    id = uid()
    state = { ...state, convId: id }
    sessionStorage.setItem(CURRENT, id)
  }
  const now = Date.now()
  const convId = id
  void (async () => {
    createdAt ??= (await db.conversations.get(convId))?.createdAt ?? now
    await db.conversations.put({ id: convId, title: titleOf(msgs), createdAt, updatedAt: now, msgs: forSaving(msgs) })
  })()
}

/** Start a new conversation (the current one stays saved). An answer still on its way is thrown away. */
export function startNewChat() {
  run++
  loaded = '[]'
  createdAt = undefined
  sessionStorage.removeItem(CURRENT)
  set({ msgs: [], convId: null, busy: null })
  stopSpeaking()
}

/** Delete a saved conversation: asks first, with Undo. The open one is closed too, or the next question would save it again. Resolves true when deleted. */
export async function removeConversation(id: string) {
  const c = await db.conversations.get(id)
  if (!c || !await confirmDelete({ title: 'Delete this conversation?', body: `“${c.title.slice(0, 60)}” will be removed. Your notes are not affected.` })) return false
  // The newest copy: an answer may have arrived while the box was open
  const last: Conversation = (await db.conversations.get(id)) ?? c
  if (state.convId === id) startNewChat()
  await db.conversations.delete(id)
  toast('Conversation deleted.', { label: 'Undo', run: () => db.conversations.put(last) }, 6000)
  return true
}

/**
 * The "ask your memory" conversation, shared by the Ask screen on Home and the full Ask page.
 * The chat itself is kept outside the screen (above), so leaving mid-question loses nothing.
 */
export function useAsk(opts: { open?: string | null } = {}) {
  const online = useOnline()
  const hasKey = !!(useLiveQuery(() => db.settings.get('geminiApiKey'))?.value as string | undefined)?.trim()
  const prefs: AiPrefs = { ...DEFAULT_PREFS, ...((useLiveQuery(() => db.settings.get('aiPrefs'))?.value as Partial<AiPrefs>) ?? {}) }
  const { msgs, busy, convId } = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)
  const rec = useRecorder()
  const aiOn = online && hasKey

  useEffect(() => { mounted++; return () => { mounted--; stopSpeaking() } }, [])

  /** Continue a past conversation */
  async function openConversation(id: string) {
    const c = await db.conversations.get(id)
    if (!c) return false
    stopSpeaking()
    run++
    const msgs = closeDangling(c.msgs)
    loaded = JSON.stringify(msgs)
    createdAt = c.createdAt
    sessionStorage.setItem(CURRENT, c.id)
    set({ msgs, convId: c.id, busy: null })
    return true
  }
  useEffect(() => {
    if (opts.open && opts.open !== state.convId) openConversation(opts.open)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.open])

  async function send(question: string, base: AskMsg[] = state.msgs) {
    const q = question.trim()
    if (!q || state.busy) return
    const id = ++run
    // Only finished question/answer pairs go to the AI as history (no errors, no offline replies)
    const history: ChatTurn[] = []
    for (let i = 0; i + 1 < base.length; i++) {
      const [u, a] = [base[i], base[i + 1]]
      if (u.role === 'user' && a.role === 'model' && !a.error && !a.offline) history.push({ role: 'user', text: u.text }, { role: 'model', text: a.text })
    }
    set({ msgs: [...base, { role: 'user', text: q }] })
    if (!aiOn) {
      const found = await keywordMatches(q)
      setMsgs((m) => [...m, {
        role: 'model', offline: true, sources: found,
        text: found.length ? (hasKey ? "I'm offline, so here are notes that match your words:" : 'AI is off (no API key), so here are notes that match your words:') : `No notes match “${q}”.`,
      }])
      return
    }
    set({ busy: 'Thinking…' })
    try {
      const a = await ask(q, history)
      if (id !== run) return
      setMsgs((m) => [...m, { role: 'model', text: a.text, sources: a.sources }])
      if (prefs.speak && mounted > 0) speak(a.text)
    } catch (e) {
      if (id !== run || leaving) return
      setMsgs((m) => [...m, { role: 'model', text: e instanceof AiError ? e.message : 'Something went wrong. Try again.', error: true, retry: e instanceof AiError && e.kind === 'nokey' ? undefined : q }])
    } finally {
      if (id === run) set({ busy: null })
    }
  }

  /** Stop waiting: drop the question being answered (or being turned into text) so it can be asked again */
  function cancel() {
    run++
    set({ busy: null, msgs: state.msgs[state.msgs.length - 1]?.role === 'user' ? state.msgs.slice(0, -1) : state.msgs })
  }

  /** Throw away a voice question while it's being recorded */
  function cancelVoice() {
    rec.cancel()
  }
  useBack(rec.recording, cancelVoice)

  /** Resend the question behind a failed answer, replacing the failed pair */
  function retry() {
    const all = state.msgs
    const last = all[all.length - 1]
    if (!last?.retry || state.busy) return
    const prev = all[all.length - 2]
    const base = prev?.role === 'user' && prev.text === last.retry ? all.slice(0, -2) : all.slice(0, -1)
    send(last.retry, base)
  }

  async function toggleVoice() {
    if (!rec.recording) {
      stopSpeaking()
      return rec.start()
    }
    const r = await rec.stop()
    if (!r || r.duration < 0.6) return
    if (!aiOn) return setMsgs((m) => [...m, { role: 'model', text: 'Asking by voice needs internet and a Gemini key. You can type instead.', error: true }])
    set({ busy: 'Listening…' })
    const id = ++run
    try {
      const q = await transcribe(r.blob)
      if (id !== run) return
      set({ busy: null })
      if (q) await send(q)
      else setMsgs((m) => [...m, { role: 'model', text: "I didn't catch that. Try again?", error: true }])
    } catch (e) {
      if (id !== run || leaving) return
      set({ busy: null })
      setMsgs((m) => [...m, { role: 'model', text: e instanceof AiError ? e.message : 'Could not understand the audio.', error: true }])
    }
  }

  return { msgs, busy, send, retry, toggleVoice, cancel, cancelVoice, reset: startNewChat, openConversation, convId, rec, aiOn, hasKey, online, prefs }
}
