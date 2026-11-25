// The status and navigation bar icon style. The only caller of SystemBars: MainActivity resets the
// style from the system night mode on every resume and configuration change, so the app theme
// re-applies it then.
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

// Light icons for a dark app, dark icons for a light one. A no-op in the browser dev mode; a
// failure is ignored, as the app itself is already themed.
export async function setSystemBarsDark(dark: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  try {
    await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  } catch {
    // Nothing to show.
  }
}
