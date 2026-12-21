/** Check-in answer ids for tasks / events (db.checkins): `task:<Task id>`, `event:<CalEvent id>` */
export const taskCheckKey = (id: string) => `task:${id}`
export const eventCheckKey = (id: string) => `event:${id}`
/** The Task / CalEvent id inside a check-in id */
export const refOf = (checkKey: string) => checkKey.slice(checkKey.indexOf(':') + 1)
