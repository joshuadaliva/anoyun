import { App as Phone } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { ComponentType } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { Layout } from './components/Layout'
import { ErrorScreen } from './components/ErrorScreen'
import { DbNotice } from './components/DbNotice'
import { kickAi } from './lib/aiWorker'
import { AGAIN, pressBack } from './lib/back'
import { startReminders } from './lib/reminders'
import { startShortcuts } from './lib/shortcuts'
import { startWidgetNotes } from './lib/widgetNotes'
import Home from './pages/Home'
import { toast } from './store'

// Pages load on demand (all are precached, so this still works offline). The router loads a page BEFORE going to it,
// so it fades in with its content; with React's lazy() the first visit faded in blank and the content popped in after.
const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await load()).default })
const Capture = page(() => import('./pages/Capture'))
const NewEntry = page(() => import('./pages/NewEntry'))
const MemoryDetail = page(() => import('./pages/MemoryDetail'))
const Timeline = page(() => import('./pages/Timeline'))
const People = page(() => import('./pages/People'))
const PersonDetail = page(() => import('./pages/PersonDetail'))
const Search = page(() => import('./pages/Search'))
const Where = page(() => import('./pages/Where'))
const Checks = page(() => import('./pages/Checks'))
const ParkingPage = page(() => import('./pages/Parking'))
const Debts = page(() => import('./pages/Debts'))
const Facts = page(() => import('./pages/Facts'))
const Settings = page(() => import('./pages/Settings'))
const Ask = page(() => import('./pages/Ask'))
const Conversations = page(() => import('./pages/Conversations'))
const Tasks = page(() => import('./pages/Tasks'))
const Events = page(() => import('./pages/Events'))
const Starred = page(() => import('./pages/Starred'))
const Notes = page(() => import('./pages/Notes'))
const info = (which: 'privacy' | 'terms' | 'help') => async () => {
  const { default: Info } = await import('./pages/Info')
  return { element: <Info page={which} /> }
}

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <ErrorScreen />,
    hydrateFallbackElement: <></>, // opened straight on a page: nothing until it has loaded
    children: [
      { path: '/', element: <Home /> },
      { path: '/capture', lazy: NewEntry },
      { path: '/memory/:id', lazy: MemoryDetail },
      { path: '/memory/:id/edit', lazy: Capture },
      { path: '/timeline', lazy: Timeline },
      { path: '/calendar/*', element: <Navigate to="/timeline" replace /> },
      { path: '/people', lazy: People },
      { path: '/people/:id', lazy: PersonDetail },
      { path: '/search', lazy: Search },
      { path: '/where', lazy: Where },
      { path: '/checks', lazy: Checks },
      { path: '/parking', lazy: ParkingPage },
      { path: '/debts', lazy: Debts },
      { path: '/facts', lazy: Facts },
      { path: '/tasks', lazy: Tasks },
      { path: '/events', lazy: Events },
      { path: '/plans', element: <Navigate to="/tasks" replace /> },
      { path: '/starred', lazy: Starred },
      { path: '/notes', lazy: Notes },
      { path: '/settings', lazy: Settings },
      { path: '/privacy', lazy: info('privacy') },
      { path: '/terms', lazy: info('terms') },
      { path: '/help', lazy: info('help') },
      { path: '/ask', lazy: Ask },
      { path: '/conversations', lazy: Conversations },
      { path: '/tools', element: <Navigate to="/timeline" replace /> },
      { path: '*', element: <Home /> },
    ],
  },
])

// Tapping a reminder opens its page
startReminders((path) => { void router.navigate(path) })

// Long-press the app's icon. Voice note and Ask are Home itself: no extra Back step when Home is already open.
startShortcuts((path) => { void router.navigate(path, { replace: path.startsWith('/?') && router.state.location.pathname === '/' }) })
// Voice notes recorded on the home screen widget
startWidgetNotes(() => kickAi(300))
// The phone's Back button. A page with unsaved changes still asks first.
if (Capacitor.isPluginAvailable('App') && Capacitor.isNativePlatform()) void Phone.addListener('backButton', () => {
  pressBack(router.state.location.pathname, (history.state as { idx?: number } | null)?.idx ?? 0, {
    back: () => { void router.navigate(-1) },
    home: () => { void router.navigate('/', { replace: true }) },
    ask: () => toast('Press Back again to close the app.', undefined, AGAIN),
    leave: () => { void Phone.minimizeApp() },
  })
})

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      <DbNotice />
    </>
  )
}
