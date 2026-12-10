import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kafish.halfspace',
  appName: 'Halfspace',
  webDir: 'dist-app',
  backgroundColor: '#0c0d0f',
  android: { backgroundColor: '#0c0d0f', allowMixedContent: false },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_halfspace', iconColor: '#FF6B4A' },
  },
};

export default config;
