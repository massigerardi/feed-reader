// Connectivity: @capacitor/network on a device, navigator.onLine in the browser dev mode (the
// plugin's web code is loaded on first use, which fails while the browser is offline).
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';

// True when the status cannot be read, so a refresh is tried rather than skipped.
export async function isOnline(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return navigator.onLine;
  }
  try {
    return (await Network.getStatus()).connected;
  } catch {
    return true;
  }
}

// Calls `cb` each time the device goes online or offline: the plugin's networkStatusChange on a
// device, the window's online and offline events in the browser. Returns the unsubscribe function.
export function onNetworkChange(cb: (online: boolean) => void): () => void {
  if (Capacitor.isNativePlatform()) {
    const listener = Network.addListener('networkStatusChange', (status) => cb(status.connected));
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }
  const online = () => cb(true);
  const offline = () => cb(false);
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  return () => {
    window.removeEventListener('online', online);
    window.removeEventListener('offline', offline);
  };
}
