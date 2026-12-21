import { useEffect, useState } from 'react'
import { createPin, hasPin, unlock } from '../lib/crypto'
import { useApp } from '../store'
import { Sheet } from './ui'

/** Asks for the vault PIN (or creates one the first time). Calls onUnlocked with the key. */
export function PinDialog({ open, onClose, onUnlocked }: { open: boolean; onClose: () => void; onUnlocked?: (k: CryptoKey) => void }) {
  const setVaultKey = useApp((s) => s.setVaultKey)
  const [exists, setExists] = useState<boolean | null>(null)
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) { hasPin().then(setExists); setPin(''); setConfirm(''); setErr('') }
  }, [open])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    if (!/^\d{4,8}$/.test(pin)) return setErr('Use 4 to 8 digits.')
    if (!exists && pin !== confirm) return setErr('The PINs do not match.')
    if (!crypto.subtle) return setErr('The vault needs https:// or localhost. Open the app that way to use it.')
    setBusy(true)
    const key = exists ? await unlock(pin) : await createPin(pin)
    setBusy(false)
    if (!key) return setErr('Wrong PIN.')
    setVaultKey(key)
    onUnlocked?.(key)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={exists ? 'Enter your PIN' : 'Create a vault PIN'}>
      {exists === null ? null : (
        <form onSubmit={submit} className="space-y-3">
          {!exists && <p className="muted">Sensitive facts are encrypted on this device with this PIN. There is no way to recover it if you forget it, so pick one you will remember.</p>}
          <input className="input text-center text-2xl tracking-[.5em]" type="password" inputMode="numeric" autoComplete="off" autoFocus
            maxLength={8} placeholder="••••" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          {!exists && (
            <input className="input text-center text-2xl tracking-[.5em]" type="password" inputMode="numeric" autoComplete="off"
              maxLength={8} placeholder="Confirm" value={confirm} onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))} />
          )}
          {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Checking…' : exists ? 'Unlock' : 'Create PIN'}</button>
        </form>
      )}
    </Sheet>
  )
}
