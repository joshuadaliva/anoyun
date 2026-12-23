import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.anoyun.app',
  appName: 'AnoYun',
  // Its own folder, so building the app never touches the website's build in dist/
  webDir: 'dist-app',
  backgroundColor: '#faf7f2',
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_anoyun', iconColor: '#F97316' },
  },
}

export default config
