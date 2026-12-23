import { Capacitor } from '@capacitor/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { db } from './db'
import { startAiWorker } from './lib/aiWorker'
import { autoBackup } from './lib/backup'
import { clearLeftovers } from './lib/files'
import { linkOldSaves } from './lib/autoFile'
import { loadSpeakPrefs } from './lib/speak'
import { startButtonSounds } from './lib/sounds'
import { watchTheme } from './lib/theme'
import './index.css'

// Open the notes right away (a problem is shown by components/DbNotice.tsx)
db.ready().then(() => {
  // Photos of notes deleted before the app was last closed. Later, so it doesn't slow down opening.
  setTimeout(() => { db.disk.tidy?.().catch((e: unknown) => console.warn('Could not remove unused files', e)); if (Capacitor.isNativePlatform()) clearLeftovers().catch((e: unknown) => console.warn('Could not remove old copies', e)) }, 15_000)
  // Once a week. Also checked when coming back to the app, which can stay open for days.
  const check = () => { if (document.visibilityState === 'visible') autoBackup().catch((e: unknown) => console.warn('Could not check the backups', e)) }
  setTimeout(() => { check(); document.addEventListener('visibilitychange', check) }, 30_000)
}).catch((e: unknown) => console.error('Could not open the database', e))

// Light / dark mode (also follows the phone when set to System)
watchTheme()
// Transcribe, read photos, organize, and index in the background when online
startAiWorker()
linkOldSaves().catch(() => {})
// Remember which language answers are read aloud in
loadSpeakPrefs()
// Optional click when you tap a button
startButtonSounds()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
