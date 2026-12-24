/**
 * Notes from the home screen widget, made while the app was closed: recorded (VoiceService.java) or written in its small box
 * (NoteBox.java). The widget can't write to the database, so it leaves each one as a file, and the app adds them when it opens.
 * A file goes only after its note is saved.
 */
import { Capacitor } from '@capacitor/core'
import { db } from '../db'
import { toast } from '../store'
import type { Memory } from '../types'
import { widgetFiles } from './files'
import { newMemory } from './newMemory'

/** When it was made, and how long a recording is, in milliseconds. One that isn't finished has another name. */
const NAME = /^(\d{13})(?:-(\d+)\.m4a|\.txt)$/

/** Adds the waiting ones as notes. Gives how many. */
export async function takeWidgetNotes(files: typeof widgetFiles): Promise<number> {
  let added = 0
  for (const name of (await files.list()).sort()) {
    const [, start, length] = NAME.exec(name) ?? []
    if (!start) continue
    try {
      // Always the same id for the same file: if the app closed between saving and removing, it isn't added twice
      const id = length ? `widget-${start}` : `widget-text-${start}`
      if (!(await db.memories.get(id))) {
        const what: Partial<Memory> = length
          ? { audio: await files.read(name, 'audio/mp4'), audioDuration: Number(length) / 1000, transcription: 'pending' }
          : { text: await (await files.read(name, 'text/plain')).text() }
        await db.memories.add(newMemory({ id, ...what }, Number(start)))
        added++
      }
      await files.remove(name)
    } catch (e) {
      // The file is still there: the next time the app opens tries again
      console.error('Could not add a note from the widget', e)
    }
  }
  return added
}

let taking: Promise<void> | null = null
const take = (added: () => void) => (taking ??= takeWidgetNotes(widgetFiles)
  .then((n) => {
    if (!n) return
    toast(n === 1 ? 'Added your note from the widget.' : `Added ${n} notes from the widget.`)
    added()
  })
  .catch((e: unknown) => console.error('Could not look for notes from the widget', e))
  .finally(() => { taking = null }))

/** Once, when the app starts. Looks again each time you come back to the app. `added` runs after new ones are saved. */
export function startWidgetNotes(added: () => void) {
  if (!Capacitor.isNativePlatform()) return
  void take(added)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void take(added) })
  // Stopped from the notification while the app is open: closing the notifications gives the app its focus back
  window.addEventListener('focus', () => void take(added))
}
