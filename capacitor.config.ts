import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.ambulando.feedreader',
  appName: 'feed-reader',
  webDir: 'dist',
  // The bridge logs no plugin calls in any build, so a stored secret never reaches logcat (SET-02).
  loggingBehavior: 'none',
  plugins: {
    CapacitorHttp: {
      enabled: false,
    },
    // Insets reach the page as CSS safe-area variables; bar icons follow the system dark mode.
    SystemBars: {
      insetsHandling: 'css',
      style: 'DEFAULT',
      initialViewportFitValueHint: 'cover',
    },
    // src/platform/splash.ts hides the splash once the app shell has rendered.
    SplashScreen: {
      launchAutoHide: false,
    },
  },
};

export default config;
