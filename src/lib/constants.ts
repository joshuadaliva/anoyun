import type { LucideIcon } from 'lucide-react'
import { Car, CircleCheckBig, CloudRain, Frown, Laugh, Meh, Smile, HandCoins, HeartPulse, House, IdCard, KeyRound, PackageSearch, Pin, Shirt } from 'lucide-react'
import type { Mood } from '../types'

export const MOODS: Array<{ id: Mood; icon: LucideIcon; label: string }> = [
  { id: 'great', icon: Laugh, label: 'Great' },
  { id: 'good', icon: Smile, label: 'Good' },
  { id: 'okay', icon: Meh, label: 'Okay' },
  { id: 'bad', icon: Frown, label: 'Bad' },
  { id: 'awful', icon: CloudRain, label: 'Awful' },
]
export const moodOf = (m?: Mood) => MOODS.find((x) => x.id === m)

export const FACT_CATEGORIES: Array<{ id: string; icon: LucideIcon; label: string; template: string[] }> = [
  { id: 'vehicle', icon: Car, label: 'Vehicle', template: ['Plate number', 'Model', 'Insurance'] },
  { id: 'sizes', icon: Shirt, label: 'Sizes', template: ['Shirt size', 'Pants size', 'Shoe size'] },
  { id: 'ids', icon: IdCard, label: 'IDs', template: ['PhilHealth', 'SSS', 'TIN', 'Pag-IBIG', 'Passport'] },
  { id: 'home', icon: House, label: 'Home', template: ['Address', 'Wi-Fi password', 'Meter number'] },
  { id: 'health', icon: HeartPulse, label: 'Health', template: ['Blood type', 'Allergies', 'Doctor'] },
  { id: 'other', icon: Pin, label: 'Other', template: [] },
]
export const SENSITIVE_HINT = /(id|number|passport|tin|sss|philhealth|pag-?ibig|password|pin|account|card|license)/i

/** Shown on the Privacy, Terms and Help pages. Empty = not shown. */
export const CONTACT = { name: 'Joshua Daliva', email: 'joshuadalivaa@gmail.com' }

/** An automatic backup after this long, if something changed */
export const BACKUP_EVERY = 7 * 24 * 3600 * 1000

export const QUICK_ACTIONS: Array<{ to: string; icon: LucideIcon; label: string; hint: string }> = [
  { to: '/where', icon: PackageSearch, label: 'Where did I put it?', hint: 'Find your things' },
  { to: '/checks', icon: CircleCheckBig, label: 'Did I already do it?', hint: 'One-tap log' },
  { to: '/parking', icon: Car, label: 'Parking', hint: 'Find your car' },
  { to: '/debts', icon: HandCoins, label: 'Debts & loans', hint: 'Who owes who' },
  { to: '/facts', icon: KeyRound, label: 'Facts vault', hint: 'IDs, sizes, numbers' },
]
