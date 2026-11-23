import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';

// The launch splash stays up (launchAutoHide: false) until the app shell has rendered.
export async function hideSplash(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  await SplashScreen.hide();
}
