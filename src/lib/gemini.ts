/** Phase 1 only checks that the key works. AI features arrive in Phase 2. */
export async function testGeminiKey(key: string): Promise<{ ok: boolean; message: string }> {
  if (!navigator.onLine) return { ok: false, message: 'You are offline. Connect to the internet to test the key.' }
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
      headers: { 'x-goog-api-key': key.trim() },
    })
    if (res.ok) return { ok: true, message: 'The key works.' }
    const body = await res.json().catch(() => null)
    return { ok: false, message: body?.error?.message ?? `Google returned an error (${res.status}).` }
  } catch {
    return { ok: false, message: 'Could not reach Google. Check your connection.' }
  }
}
