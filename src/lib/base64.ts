/** Bytes as text and back. New phones do it themselves, much faster for a long recording. */
type Native = { toBase64?: () => string }

export function toBase64(bytes: Uint8Array): string {
  const native = bytes as Native
  if (native.toBase64) return native.toBase64()
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const native = Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array<ArrayBuffer> }
  return native.fromBase64 ? native.fromBase64(text) : Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}
