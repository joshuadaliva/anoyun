import type { Memory } from '../types'
import { dayKey, uid } from './format'

/** A note just made, waiting for the AI. `at` is when, if not now. */
export const newMemory = (patch: Partial<Memory>, at = Date.now()): Memory =>
  ({ id: uid(), createdAt: at, updatedAt: at, date: dayKey(at), text: '', photos: [], tags: [], peopleIds: [], aiStatus: 'pending', aiTries: 0, ...patch })
