import { getDynamicColors } from '../../platform/dynamicColor';
import { primaryColorCss } from './colorVariants';

// Startup waits for the colours before the first render, and the splash stays up until then, so a
// slow read must not hold the app.
export const DYNAMIC_COLOR_TIMEOUT_MS = 1000;

// The stylesheet with the Material You primary, or undefined to keep the brand primary from
// theme.css: when dynamic colour is unavailable, the read fails or times out, or a colour is
// malformed.
export async function loadDynamicPrimaryCss(): Promise<string | undefined> {
  const timeout = new Promise<undefined>((resolve) => {
    setTimeout(resolve, DYNAMIC_COLOR_TIMEOUT_MS);
  });
  try {
    const colors = await Promise.race([getDynamicColors(), timeout]);
    if (!colors?.available) {
      return undefined;
    }
    return primaryColorCss(colors.light, colors.dark);
  } catch {
    return undefined;
  }
}

// On Android 12+ the Ionic primary follows the wallpaper accent. Elsewhere the brand primary from
// theme.css stays. The style element comes after theme.css, so it wins at equal specificity.
export async function applyDynamicColor(): Promise<void> {
  const css = await loadDynamicPrimaryCss();
  if (!css) {
    return;
  }
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
}
