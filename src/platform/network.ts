// Connectivity through @capacitor/network: the system network state on a device,
// navigator.onLine in the browser dev mode.
import { Network } from '@capacitor/network';

// True when the status cannot be read, so a refresh is tried rather than skipped.
export async function isOnline(): Promise<boolean> {
  try {
    return (await Network.getStatus()).connected;
  } catch {
    return true;
  }
}
