import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

// A light tap, as a swipe action commits. A no-op in the browser dev mode; a failure is ignored,
// as the action itself has happened.
export async function impactLight(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // No vibration is not worth an error.
  }
}
