import {
  ArrowLeft, Brain, CalendarDays, Camera, Check, ChevronLeft, ChevronRight, CircleCheckBig, Copy, Download, Eye, HandCoins,
  History, House, KeyRound, Keyboard, LayoutGrid, List, Lock, Map, MapPin, Mic, Pencil, Plus, Search, Settings, ShieldCheck,
  Sparkles, Square, Star, Trash2, Undo2, Upload, Users, WifiOff, X, CarFront, PackageSearch, type LucideIcon,
} from 'lucide-react'

/** App-wide icon names mapped to Lucide icons */
const icons: Record<string, LucideIcon> = {
  home: House, list: List, plus: Plus, calendar: CalendarDays, users: Users, search: Search, settings: Settings,
  back: ArrowLeft, mic: Mic, stop: Square, camera: Camera, pin: MapPin, trash: Trash2, edit: Pencil, star: Star, x: X,
  copy: Copy, eye: Eye, lock: Lock, chevronL: ChevronLeft, chevronR: ChevronRight, check: Check, undo: Undo2, map: Map,
  download: Download, upload: Upload, wifiOff: WifiOff, sparkles: Sparkles, grid: LayoutGrid, history: History,
  keyboard: Keyboard, brain: Brain, key: KeyRound, shield: ShieldCheck, checkCircle: CircleCheckBig, car: CarFront,
  coins: HandCoins, package: PackageSearch,
}

export function Icon({ name, className = 'h-5 w-5', filled = false }: { name: string; className?: string; filled?: boolean }) {
  const C = icons[name] ?? Sparkles
  return <C className={className} strokeWidth={2} fill={filled ? 'currentColor' : 'none'} aria-hidden />
}

export type Tone = 'accent' | 'soft' | 'neutral' | 'dark'
const TONES: Record<Tone, string> = {
  accent: 'bg-orange-500 text-white',
  soft: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400',
  neutral: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  dark: 'bg-stone-900 text-orange-400 dark:bg-stone-800',
}

/** A Lucide icon on a flat, solid tile */
export function IconTile({ icon: C, tone = 'soft', size = 'h-11 w-11', iconSize = 'h-5 w-5', className = '' }: {
  icon: LucideIcon; tone?: Tone; size?: string; iconSize?: string; className?: string
}) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-xl ${TONES[tone]} ${size} ${className}`}>
      <C className={iconSize} strokeWidth={2} />
    </span>
  )
}
