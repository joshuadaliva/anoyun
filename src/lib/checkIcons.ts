import type { LucideIcon } from 'lucide-react'
import {
  AlarmClock, AppWindow, Baby, Car, Cat, CircleCheck, Coffee, DoorClosed, Droplets, Dumbbell, Flame, Footprints,
  KeyRound, Lightbulb, Lock, Phone, Pill, Plug, Smile, Sprout, Trash2, UtensilsCrossed, WashingMachine, Dog,
} from 'lucide-react'
import type { CheckType } from '../types'

/** Icons a "Did I do it?" button can use. Keys are stored in the database, so never rename one. */
export const CHECK_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  pill: { icon: Pill, label: 'Medicine' },
  lock: { icon: Lock, label: 'Lock' },
  door: { icon: DoorClosed, label: 'Door' },
  window: { icon: AppWindow, label: 'Window' },
  flame: { icon: Flame, label: 'Stove' },
  plug: { icon: Plug, label: 'Plug' },
  light: { icon: Lightbulb, label: 'Lights' },
  keys: { icon: KeyRound, label: 'Keys' },
  dog: { icon: Dog, label: 'Dog' },
  cat: { icon: Cat, label: 'Cat' },
  baby: { icon: Baby, label: 'Baby' },
  water: { icon: Droplets, label: 'Water' },
  plant: { icon: Sprout, label: 'Plants' },
  laundry: { icon: WashingMachine, label: 'Laundry' },
  trash: { icon: Trash2, label: 'Trash' },
  teeth: { icon: Smile, label: 'Teeth' },
  meal: { icon: UtensilsCrossed, label: 'Meal' },
  coffee: { icon: Coffee, label: 'Coffee' },
  workout: { icon: Dumbbell, label: 'Workout' },
  walk: { icon: Footprints, label: 'Walk' },
  call: { icon: Phone, label: 'Call' },
  car: { icon: Car, label: 'Car' },
  alarm: { icon: AlarmClock, label: 'Alarm' },
  check: { icon: CircleCheck, label: 'Other' },
}

/** Buttons made before icons existed stored an emoji; map those over. */
const FROM_EMOJI: Record<string, string> = {
  '💊': 'pill', '🔒': 'lock', '🔥': 'flame', '🐶': 'dog', '🐱': 'cat', '💧': 'water', '🪴': 'plant', '🔌': 'plug',
  '🚪': 'door', '🪟': 'window', '🧺': 'laundry', '🗑️': 'trash', '🦷': 'teeth', '🍽️': 'meal', '🏃': 'walk', '📞': 'call',
}

export function checkIconKey(t?: Pick<CheckType, 'emoji'> | null) {
  if (!t) return 'check'
  return CHECK_ICONS[t.emoji] ? t.emoji : FROM_EMOJI[t.emoji] ?? 'check'
}
export const checkIcon = (t?: Pick<CheckType, 'emoji'> | null) => CHECK_ICONS[checkIconKey(t)].icon
