import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.anoyun.app',
  appName: 'AnoYun',
  // Its own folder, so building the app never touches the website's build in dist/
  webDir: 'dist-app',
  backgroundColor: '#faf7f2',
  plugins: {
    // Same as before SQLite: only the locked facts are encrypted, with the PIN (lib/crypto.ts)
    CapacitorSQLite: { androidIsEncryption: false },
    LocalNotifications: { smallIcon: 'ic_stat_anoyun', iconColor: '#F97316' },
  },
}

export default config
