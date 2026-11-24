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
