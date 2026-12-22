import { create } from 'zustand'

interface Toast { id: number; text: string; action?: { label: string; run: () => void } }

export interface ConfirmAsk { title: string; body?: string; confirmLabel?: string; resolve: (ok: boolean) => void }

interface AppState {
  /** The open "Are you sure?" box, if any */
  confirm: ConfirmAsk | null
  closeConfirm: (ok: boolean) => void
  /** Key for sensitive facts, kept only in memory while the app is open */
  vaultKey: CryptoKey | null
  setVaultKey: (k: CryptoKey | null) => void
  toasts: Toast[]
  /** Daily check-in sheet open */
  checkinOpen: boolean
  setCheckinOpen: (o: boolean) => void
  /** What the background AI is doing right now, shown in the header */
  aiActivity: string | null
  setAiActivity: (a: string | null) => void
  /** The voice note being turned into text right now, so its own card can say so */
  transcribingId: string | null
  /** The notes being organized (or having their photos read) right now, so only they say so */
  readingIds: string[]
  toast: (text: string, action?: Toast['action'], ms?: number) => void
  dismiss: (id: number) => void
}

export const useApp = create<AppState>((set, get) => ({
  confirm: null,
  closeConfirm: (ok) => { get().confirm?.resolve(ok); set({ confirm: null }) },
  vaultKey: null,
  setVaultKey: (vaultKey) => set({ vaultKey }),
  toasts: [],
  checkinOpen: false,
  setCheckinOpen: (checkinOpen) => set({ checkinOpen }),
  aiActivity: null,
  setAiActivity: (aiActivity) => set({ aiActivity }),
  transcribingId: null,
  readingIds: [],
  toast: (text, action, ms = 3500) => {
    const id = Date.now() + Math.random()
    set({ toasts: [...get().toasts, { id, text, action }] })
    setTimeout(() => get().dismiss(id), ms)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))

export const toast = (...a: Parameters<AppState['toast']>) => useApp.getState().toast(...a)

/** Ask before deleting something important. Resolves true only if the user taps the red button. */
export function confirmDelete(opts: { title: string; body?: string; confirmLabel?: string }) {
  return new Promise<boolean>((resolve) => {
    useApp.getState().confirm?.resolve(false)
    useApp.setState({ confirm: { ...opts, resolve } })
  })
}
