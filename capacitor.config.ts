import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.anoyun.app',
  appName: 'AnoYun',
  webDir: 'dist',
  backgroundColor: '#faf7f2',
  plugins: {
    // Same as before SQLite: only the locked facts are encrypted, with the PIN (lib/crypto.ts)
    CapacitorSQLite: { androidIsEncryption: false },
    LocalNotifications: { smallIcon: 'ic_stat_anoyun', iconColor: '#F97316' },
  },
}

export default config
