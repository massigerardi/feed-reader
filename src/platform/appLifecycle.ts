// App lifecycle: the @capacitor/app `resume` event on a device; in the browser dev mode the page
// becoming visible again stands in for it.
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

// True in the Android (or iOS) app, false in the browser dev mode.
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

// The app starts in the foreground; on a device appStateChange keeps this current.
let active = true;
if (Capacitor.isNativePlatform()) {
  void App.addListener('appStateChange', ({ isActive }) => {
    active = isActive;
  });
}

// True while the app is on screen: the last appStateChange on a device, the page's visibility in
// the browser.
export function isForeground(): boolean {
  return Capacitor.isNativePlatform() ? active : document.visibilityState === 'visible';
}

// Calls `cb` each time the app comes back to the foreground. Returns the unsubscribe function.
export function onResume(cb: () => void): () => void {
  if (Capacitor.isNativePlatform()) {
    const listener = App.addListener('resume', cb);
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      cb();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => document.removeEventListener('visibilitychange', onVisibilityChange);
}
