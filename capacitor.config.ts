// Capacitor app settings for the Android build.
import type { CapacitorConfig } from '@capacitor/cli';

const driveSpike = process.env.MODDUE_DRIVE_SPIKE === '1';

const config: CapacitorConfig = {
  appId: 'com.moddue.app',
  appName: 'Moddue',
  webDir: driveSpike ? 'spikes/drive/dist' : 'dist/app',
  // OAuth bridge responses contain credentials; do not mirror them into WebView logs.
  loggingBehavior: 'none',
  // Matches the Vite build target; older WebViews get Capacitor's update prompt instead of a blank screen.
  android: { minWebViewVersion: 140 },
  plugins: {
    SocialLogin: {
      providers: { google: true, facebook: false, apple: false, twitter: false },
      logLevel: 0,
    },
  },
};

export default config;
