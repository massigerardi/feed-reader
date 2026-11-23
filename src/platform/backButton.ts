import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

// Capacitor only fires the document `backbutton` event, which Ionic turns into `ionBackButton`,
// while a `backButton` listener is registered. Without one, back only calls WebView.goBack().
export async function enableHardwareBackButton(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  await App.addListener('backButton', () => {
    // Ionic handles the back action through `ionBackButton`.
  });
}

// Sends the app to the background, as Android does for a root activity.
export async function minimizeApp(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  await App.minimizeApp();
}
