/** Check-in answer ids for tasks / events (db.checkins): `task:<Task id>`, `event:<CalEvent id>` */
export const taskCheckKey = (id: string) => `task:${id}`
export const eventCheckKey = (id: string) => `event:${id}`
/** The Task / CalEvent id inside a check-in id */
export const refOf = (checkKey: string) => checkKey.slice(checkKey.indexOf(':') + 1)

/** Remembers a dismissed (x) task / event suggestion in the note's ai.handled */
export const dismissKey = (kind: 'task' | 'event', text: string) => `photo-:${kind}:${text.trim().toLowerCase()}`
/** Texts of the suggestions the user dismissed, for one kind */
export function dismissed(handled: string[], kind: 'task' | 'event') {
  const pre = dismissKey(kind, '')
  return handled.filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length))
}
