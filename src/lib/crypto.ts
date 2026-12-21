/** PIN-based encryption for sensitive facts. Key = PBKDF2(PIN, salt) -> AES-GCM. */
import { getSetting, setSetting } from '../db'

const enc = new TextEncoder()
const dec = new TextDecoder()
const VERIFIER = 'ano-nga-ba-yun:ok'

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function deriveKey(pin: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 310_000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encrypt(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text))
  return { value: b64(ct), iv: b64(iv) }
}

export async function decrypt(key: CryptoKey, value: string, iv: string) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) as BufferSource }, key, unb64(value) as BufferSource)
  return dec.decode(pt)
}

interface PinRecord { salt: string; value: string; iv: string }

export async function hasPin() {
  return (await getSetting<PinRecord | null>('pin', null)) !== null
}

export async function createPin(pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(pin, salt)
  const v = await encrypt(key, VERIFIER)
  await setSetting('pin', { salt: b64(salt), ...v } satisfies PinRecord)
  return key
}

/** Returns the key if the PIN is right, otherwise null */
export async function unlock(pin: string) {
  const rec = await getSetting<PinRecord | null>('pin', null)
  if (!rec) return null
  const key = await deriveKey(pin, unb64(rec.salt))
  try {
    return (await decrypt(key, rec.value, rec.iv)) === VERIFIER ? key : null
  } catch {
    return null
  }
}
