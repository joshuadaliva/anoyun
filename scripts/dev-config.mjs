/**
 * Settings for AnoYun Dev: the same as capacitor.config.ts, but the screens come from this computer (npm run phone).
 * GitHub runs this before building the Android apps.
 */
import { writeFileSync } from 'node:fs'
import config from '../capacitor.config.ts'

const dev = { ...config, appId: `${config.appId}.dev`, appName: 'AnoYun Dev', server: { url: 'http://localhost:5200', errorPath: 'dev-offline.html' } }
writeFileSync(new URL('../android/app/src/debug/assets/capacitor.config.json', import.meta.url), JSON.stringify(dev, null, 2) + '\n')
