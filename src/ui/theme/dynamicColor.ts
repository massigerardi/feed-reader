import { getDynamicColors } from '../../platform/dynamicColor';
import { primaryColorCss } from './colorVariants';

// On Android 12+ the Ionic primary follows the wallpaper accent. Elsewhere the brand primary from
// theme.css stays. The style element comes after theme.css, so it wins at equal specificity.
export async function applyDynamicColor(): Promise<void> {
  const colors = await getDynamicColors();
  if (!colors.available) {
    return;
  }
  const style = document.createElement('style');
  style.textContent = primaryColorCss(colors.light, colors.dark);
  document.head.append(style);
}
