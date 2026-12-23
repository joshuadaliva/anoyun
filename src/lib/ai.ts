/**
 * Gemini client. The key lives only on this device (in its database) and requests go
 * straight from the browser to Google. Models are auto-detected from what the key can use.
 */
import type { GoogleGenAI, Part } from '@google/genai'
import { db, getSetting, setSetting } from '../db'
import type { Media } from './media'

const API = 'https://generativelanguage.googleapis.com/v1beta'

const CHAT_PREFS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash']
const EMBED_PREFS = ['gemini-embedding-2', 'gemini-embedding-2-preview', 'gemini-embedding-001', 'text-embedding-004']
export const EMBED_DIM = 768

export interface AiPrefs {
  transcribe: boolean
  extract: boolean
  photoText: boolean
  speak: boolean
  includeFacts: boolean
  /** File what the AI finds into Where is it / Did I do it / Parking without asking */
  autoFile: boolean
}
export const DEFAULT_PREFS: AiPrefs = { transcribe: true, extract: true, photoText: true, speak: false, includeFacts: true, autoFile: true }
export const getPrefs = async () => ({ ...DEFAULT_PREFS, ...(await getSetting<Partial<AiPrefs>>('aiPrefs', {})) })

export type AiErrorKind = 'nokey' | 'offline' | 'key' | 'quota' | 'busy' | 'other'

/** Errors are always plain sentences a person can act on, never raw JSON from Google. */
export class AiError extends Error {
  constructor(public kind: AiErrorKind, message: string) {
    super(message)
  }
  /** Worth trying again later without changing anything */
  get temporary() { return this.kind === 'busy' || this.kind === 'quota' || this.kind === 'offline' }
}

export async function getKey() {
  return (await getSetting<string>('geminiApiKey', '')).trim()
}

let client: { key: string; ai: GoogleGenAI } | null = null
async function getClient() {
  const key = await getKey()
  if (!key) throw new AiError('nokey', 'Add your Gemini API key in Settings to use AI.')
  if (!navigator.onLine) throw new AiError('offline', 'AI needs internet.')
  if (client?.key !== key) {
    // Loaded on first use so the app starts fast and works offline without it
    const { GoogleGenAI } = await import('@google/genai')
    client = { key, ai: new GoogleGenAI({ apiKey: key }) }
  }
  return client.ai
}

interface ModelInfo { name: string; supportedGenerationMethods?: string[] }

export async function listModels(key?: string): Promise<{ chat: string[]; embed: string[] }> {
  const k = key ?? (await getKey())
  const res = await fetch(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': k } })
  if (!res.ok) throw await httpError(res)
  const body = (await res.json()) as { models?: ModelInfo[] }
  const models = body.models ?? []
  const id = (m: ModelInfo) => m.name.replace(/^models\//, '')
  const chat = models.filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /gemini/.test(m.name) && !/(tts|image|live|audio|embedding|robotics|computer)/.test(m.name)).map(id)
  const embed = models.filter((m) => m.supportedGenerationMethods?.some((x) => /embed/i.test(x))).map(id)
  return { chat, embed }
}

function pick(available: string[], prefs: string[], fallback: RegExp) {
  return prefs.find((p) => available.includes(p)) ?? available.find((m) => fallback.test(m)) ?? available[0]
}

interface ModelChoice { chat: string; backup?: string; embed?: string; key: string; at: number }

/** Chosen models: the user's override from Settings, otherwise auto-detected and cached for a day.
 *  `backup` is a second chat model to fall back on when the main one is overloaded. */
export async function getModels(): Promise<{ chat: string; backup?: string; embed?: string }> {
  const key = await getKey()
  const override = await getSetting<{ chat?: string; embed?: string }>('aiModelOverride', {})
  let cached = await getSetting<ModelChoice | null>('aiModels', null)
  if (!cached || cached.key !== key.slice(-6) || Date.now() - cached.at > 86_400_000) {
    try {
      const { chat, embed } = await listModels(key)
      const main = pick(chat, CHAT_PREFS, /flash(?!-lite)/) ?? CHAT_PREFS[0]
      const rest = chat.filter((m) => m !== main)
      cached = {
        chat: main,
        backup: pick(rest, CHAT_PREFS, /flash/),
        embed: pick(embed, EMBED_PREFS, /embedding/),
        key: key.slice(-6),
        at: Date.now(),
      }
      await setSetting('aiModels', cached)
    } catch (e) {
      if (e instanceof AiError && e.kind === 'key') throw e
      cached = cached ?? { chat: CHAT_PREFS[0], embed: EMBED_PREFS[0], key: '', at: 0 }
    }
  }
  const chat = override.chat || cached.chat
  return { chat, backup: cached.backup !== chat ? cached.backup : undefined, embed: override.embed || cached.embed }
}

async function httpError(res: Response) {
  const body = await res.json().catch(() => null)
  return toAiError({ status: res.status, message: body?.error?.message ?? `HTTP ${res.status}` })
}

/** Pulls the human part out of Google's error text, which is often a JSON blob */
function cleanMessage(raw: string) {
  let msg = raw
  const json = raw.slice(raw.indexOf('{'))
  try {
    const body = JSON.parse(json)
    msg = body?.error?.message ?? body?.message ?? msg
  } catch { /* not JSON */ }
  return msg.replace(/\s+/g, ' ').trim()
}

function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e
  const err = e as { status?: number; message?: string; name?: string }
  const raw = err?.message ?? String(e)
  const status = err?.status ?? Number(raw.match(/"code":\s*(\d{3})/)?.[1] ?? raw.match(/\b(4\d\d|5\d\d)\b/)?.[1])
  if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(raw)) return new AiError('offline', "Can't reach the AI right now. Check your internet connection and try again.")
  if (status === 401 || status === 403 || /api key not valid|API_KEY_INVALID|permission/i.test(raw)) return new AiError('key', 'Your Gemini API key was rejected. Check it in Settings.')
  if (status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(raw)) return new AiError('quota', "You've hit Gemini's free usage limit for now. Wait a minute and try again.")
  if ((status >= 500 && status < 600) || /UNAVAILABLE|INTERNAL|DEADLINE_EXCEEDED/.test(raw) || /overloaded|high demand|timed? ?out/i.test(raw) || err?.name === 'AbortError')
    return new AiError('busy', "Google's AI is busy right now. This usually passes in a minute or two. Try again shortly.")
  const msg = cleanMessage(raw)
  // Still looks like code? Don't show it to a person.
  if (!msg || /[{}[\]"]/.test(msg) || msg.length > 160) return new AiError('other', 'The AI had a problem with this request. Try again.')
  return new AiError('other', `The AI had a problem: ${msg}`)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Runs a chat-model call, quietly retrying when Google is busy:
 * two retries on the main model, then one try on the backup model.
 */
async function withRetry<T>(call: (model: string) => Promise<T>): Promise<T> {
  const { chat, backup } = await getModels()
  const plan: Array<[string, number]> = [[chat, 0], [chat, 1500], [chat, 4000], ...(backup ? [[backup, 500] as [string, number]] : [])]
  let last: AiError | null = null
  for (const [model, wait] of plan) {
    if (wait) await sleep(wait)
    try {
      return await call(model)
    } catch (e) {
      last = toAiError(e)
      if (last.kind !== 'busy') throw last
    }
  }
  throw last!
}

export async function blobToBase64(blob: Media): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function inlinePart(blob: Media, mimeType?: string): Promise<Part> {
  return { inlineData: { mimeType: (mimeType ?? blob.type ?? 'application/octet-stream').split(';')[0], data: await blobToBase64(blob) } }
}

/** Generate JSON that matches a JSON Schema */
export async function generateJson<T>(opts: { parts: Part[]; schema: object; system?: string; temperature?: number }): Promise<T> {
  const ai = await getClient()
  return withRetry(async (model) => {
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: opts.parts }],
      config: {
        systemInstruction: opts.system,
        temperature: opts.temperature ?? 0.2,
        responseMimeType: 'application/json',
        responseJsonSchema: opts.schema,
      },
    })
    try {
      return JSON.parse(res.text ?? '{}') as T
    } catch {
      throw new AiError('other', 'The AI sent back an answer that could not be read. Try again.')
    }
  })
}

export interface ChatTurn { role: 'user' | 'model'; text: string }

export async function generateText(opts: { history: ChatTurn[]; parts: Part[]; system: string }): Promise<string> {
  const ai = await getClient()
  return withRetry(async (model) => {
    const res = await ai.models.generateContent({
      model,
      contents: [
        ...opts.history.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
        { role: 'user', parts: opts.parts },
      ],
      config: { systemInstruction: opts.system, temperature: 0.3 },
    })
    return (res.text ?? '').trim()
  })
}

/** Embeds texts for semantic search. Returns unit-length vectors. */
export async function embed(texts: string[], kind: 'doc' | 'query'): Promise<{ vectors: Float32Array[]; model: string }> {
  const ai = await getClient()
  const { embed: model } = await getModels()
  if (!model) throw new AiError('other', 'No embedding model is available for this key.')
  const v2 = !/embedding-001|text-embedding/.test(model)
  // gemini-embedding-2 takes the task as a text prefix; older models use taskType
  const prep = (t: string) => (v2 ? (kind === 'query' ? `task: question answering | query: ${t}` : `title: none | text: ${t}`) : t)
  const config = { outputDimensionality: EMBED_DIM, ...(v2 ? {} : { taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT' }) }
  const call = async (batch: string[]) => {
    const res = await ai.models.embedContent({ model, contents: batch.map((t) => ({ parts: [{ text: prep(t) }] })), config })
    return (res.embeddings ?? []).map((e) => normalize(e.values ?? []))
  }
  const callRetry = async (batch: string[]) => {
    for (const wait of [0, 1500, 4000]) {
      if (wait) await sleep(wait)
      try { return await call(batch) } catch (e) {
        const err = toAiError(e)
        if (err.kind !== 'busy' || wait === 4000) throw err
      }
    }
    return []
  }
  try {
    let vectors = await callRetry(texts)
    // Some models merge several inputs into one vector: fall back to one call per text
    if (vectors.length !== texts.length) {
      vectors = []
      for (const t of texts) vectors.push(...(await callRetry([t])))
    }
    return { vectors, model }
  } catch (e) {
    throw toAiError(e)
  }
}

function normalize(v: number[]) {
  let n = 0
  for (const x of v) n += x * x
  n = Math.sqrt(n) || 1
  return Float32Array.from(v, (x) => x / n)
}

export function cosine(a: Float32Array, b: Float32Array) {
  let s = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) s += a[i] * b[i]
  return s
}

export async function aiAvailable() {
  return navigator.onLine && !!(await getKey())
}

export async function clearAiCache() {
  await db.settings.delete('aiModels')
}
