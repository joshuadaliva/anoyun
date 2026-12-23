/** Long-press the app's icon: Voice note, Quick note, Where, Ask, Checks. Android shows them (ShortcutsPlugin.java). */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { getSetting } from '../db'

const Shortcuts = registerPlugin<{
  /** Also called for the shortcut that opened the app: Android keeps it until someone listens */
  addListener(event: 'open', then: (e: { id: string }) => void): Promise<PluginListenerHandle>
}>('Shortcuts')

const PAGES: Record<string, string> = { voice: '/?start=voice', note: '/capture', where: '/where', ask: '/?start=ask', checks: '/checks' }

export function startShortcuts(open: (path: string) => void) {
  if (!Capacitor.isPluginAvailable('Shortcuts') || !Capacitor.isNativePlatform()) return
  void Shortcuts.addListener('open', async ({ id }) => {
    const path = Object.hasOwn(PAGES, id) ? PAGES[id] : null
    // Not under the welcome slides: Voice note would record without being seen
    if (path && await getSetting('onboarded', false)) open(path)
  })
}
