import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { requestPersistence } from './lib/backup'
import { startAiWorker } from './lib/aiWorker'
import { linkOldSaves } from './lib/autoFile'
import { loadSpeakPrefs } from './lib/speak'
import { startButtonSounds } from './lib/sounds'
import { watchTheme } from './lib/theme'
import { startDbGuard } from './lib/dbGuard'
import './index.css'

// Two copies of the app (Chrome tab + installed app) must not lock each other out of the database
startDbGuard()

// Light / dark mode (also follows the phone when set to System)
watchTheme()
// Ask the browser not to auto-delete our data when storage runs low
requestPersistence()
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
