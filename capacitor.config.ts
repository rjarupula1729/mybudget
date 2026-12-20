import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rjarupula.mybudget',
  appName: 'My Budget',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 0,
      backgroundColor: '#0d9488',
      androidScaleType: 'CENTER_CROP',
    },
  },
};

export default config;
