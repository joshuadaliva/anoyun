import { lazy } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { Layout } from './components/Layout'
import { ErrorScreen } from './components/ErrorScreen'
import { DbNotice } from './components/DbNotice'
import Home from './pages/Home'

// Pages load on demand (all are precached, so this still works offline)
const Capture = lazy(() => import('./pages/Capture'))
const NewEntry = lazy(() => import('./pages/NewEntry'))
const MemoryDetail = lazy(() => import('./pages/MemoryDetail'))
const Timeline = lazy(() => import('./pages/Timeline'))
const People = lazy(() => import('./pages/People'))
const PersonDetail = lazy(() => import('./pages/PersonDetail'))
const Search = lazy(() => import('./pages/Search'))
const Where = lazy(() => import('./pages/Where'))
const Checks = lazy(() => import('./pages/Checks'))
const ParkingPage = lazy(() => import('./pages/Parking'))
const Debts = lazy(() => import('./pages/Debts'))
const Facts = lazy(() => import('./pages/Facts'))
const Settings = lazy(() => import('./pages/Settings'))
const Ask = lazy(() => import('./pages/Ask'))
const Conversations = lazy(() => import('./pages/Conversations'))
const Tasks = lazy(() => import('./pages/Tasks'))
const Events = lazy(() => import('./pages/Events'))
const Starred = lazy(() => import('./pages/Starred'))
const Notes = lazy(() => import('./pages/Notes'))
const Info = lazy(() => import('./pages/Info'))

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <ErrorScreen />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/capture', element: <NewEntry /> },
      { path: '/memory/:id', element: <MemoryDetail /> },
      { path: '/memory/:id/edit', element: <Capture /> },
      { path: '/timeline', element: <Timeline /> },
      { path: '/calendar/*', element: <Navigate to="/timeline" replace /> },
      { path: '/people', element: <People /> },
      { path: '/people/:id', element: <PersonDetail /> },
      { path: '/search', element: <Search /> },
      { path: '/where', element: <Where /> },
      { path: '/checks', element: <Checks /> },
      { path: '/parking', element: <ParkingPage /> },
      { path: '/debts', element: <Debts /> },
      { path: '/facts', element: <Facts /> },
      { path: '/tasks', element: <Tasks /> },
      { path: '/events', element: <Events /> },
      { path: '/plans', element: <Navigate to="/tasks" replace /> },
      { path: '/starred', element: <Starred /> },
      { path: '/notes', element: <Notes /> },
      { path: '/settings', element: <Settings /> },
      { path: '/privacy', element: <Info page="privacy" /> },
      { path: '/terms', element: <Info page="terms" /> },
      { path: '/help', element: <Info page="help" /> },
      { path: '/ask', element: <Ask /> },
      { path: '/conversations', element: <Conversations /> },
      { path: '/tools', element: <Navigate to="/timeline" replace /> },
      { path: '*', element: <Home /> },
    ],
  },
])

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      <DbNotice />
    </>
  )
}
