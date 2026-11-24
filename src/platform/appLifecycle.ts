// App lifecycle: the @capacitor/app `resume` event on a device; in the browser dev mode the page
// becoming visible again stands in for it.
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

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
