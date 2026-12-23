import { useLiveQuery } from '../lib/useLiveQuery'
import {
  AudioLines, Box, CalendarDays, Clock, FileText, Image as ImageIcon, KeyRound, ListTodo, MapPin, MessageCircle, Mic, Search, SquareCheck, Star,
} from 'lucide-react'
import { db } from '../db'
import { RingsAction, RingsEmpty } from './Rings'

/** Empty states, one per screen, all in the "rings" design (components/Rings.tsx). */

const useHasKey = () => !!(useLiveQuery(() => db.settings.get('geminiApiKey'))?.value as string | undefined)?.trim()

export const EmptyAll = () => (
  <RingsEmpty fit icon={Mic} title="Nothing here yet" hint="Tap the mic on Home or use a shortcut above. Everything you record shows up here."
    action={<RingsAction to="/" icon={Mic}>Record a note</RingsAction>} />
)

export const EmptyNotes = () => (
  <RingsEmpty icon={FileText} orbit={[AudioLines, Mic, ImageIcon, SquareCheck, Clock, Star]}
    title="No notes yet" hint="Your typed and recorded notes will show up here."
    action={<RingsAction to="/" icon={Mic}>Record a note</RingsAction>} />
)

export const EmptyStarred = () => (
  <RingsEmpty icon={Star} orbit={[FileText, ImageIcon, AudioLines, CalendarDays, SquareCheck, MapPin]}
    title="No starred memories yet"
    hint={<>Open any memory and tap <Star className="-mt-1 inline h-4 w-4 text-orange-600" /> at the top. It stays here so you can find it fast.</>} />
)

export function EmptyEvents() {
  const hasKey = useHasKey()
  return (
    <RingsEmpty icon={CalendarDays} orbit={[Clock, FileText, Star, SquareCheck, MapPin, AudioLines]}
      title="Nothing coming up"
      hint={hasKey ? 'When a note mentions a date, like “Dentist next Tuesday 3pm”, it shows up here.' : 'When a note mentions a date, like “Dentist next Tuesday 3pm”, it shows up here. Needs a Gemini key.'}
      action={!hasKey && <RingsAction to="/settings" icon={KeyRound}>Add Gemini key</RingsAction>} />
  )
}

export function EmptyTasks() {
  const hasKey = useHasKey()
  return (
    <RingsEmpty icon={ListTodo} orbit={[FileText, Clock, Star, CalendarDays, MapPin, AudioLines]}
      title="No tasks yet"
      hint={hasKey ? 'When a note says something you need to do, like “Bayaran ang kuryente sa Friday”, it shows up here.' : 'When a note says something you need to do, like “Bayaran ang kuryente sa Friday”, it shows up here. Needs a Gemini key.'}
      action={hasKey ? <RingsAction to="/" icon={Mic}>Record a note</RingsAction> : <RingsAction to="/settings" icon={KeyRound}>Add Gemini key</RingsAction>} />
  )
}

const THINGS_ORBIT = [MapPin, Search, ImageIcon, KeyRound, FileText, Clock]
const THINGS_HINT = 'Say where you put things, like “Susi nasa kitchen drawer”. Next time, just ask.'

/** Timeline → Things filter */
export const EmptyThingsPreview = () => (
  <RingsEmpty icon={Box} orbit={THINGS_ORBIT} title="Nothing saved yet" hint={THINGS_HINT}
    action={<RingsAction to="/where?add=1" icon={Mic}>Save where something is</RingsAction>} />
)

/** Where is it page */
export const EmptyThingsExamples = ({ onAdd }: { onAdd: () => void }) => (
  <RingsEmpty icon={Box} orbit={THINGS_ORBIT} title="Nothing saved yet" hint={THINGS_HINT}
    action={<RingsAction onClick={onAdd} icon={Mic}>Save where something is</RingsAction>} />
)

/** Conversations page */
export const EmptyConversations = ({ onAsk }: { onAsk: () => void }) => (
  <RingsEmpty icon={MessageCircle} orbit={[Search, FileText, Star, AudioLines, Box, CalendarDays]}
    title="No conversations yet" hint="Ask about anything you saved. Your chats stay here, only on this phone."
    action={<RingsAction onClick={onAsk} icon={MessageCircle}>Ask something</RingsAction>} />
)
