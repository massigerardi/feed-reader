// The app theme (D-09): Light, Dark or the system's scheme, for the whole app. Dark adds Ionic's
// ion-palette-dark class to <html>, which theme.css and the Material You stylesheet follow too, and
// sets the system bar icons to match.
import { getTheme } from '../../platform/preferences';
import { setSystemBarsDark } from '../../platform/systemBars';
import { resolveDark, type ThemePreference } from './appearance';

export {
  DEFAULT_TEXT_STEP,
  READER_TEXT_MULTIPLIERS,
  readerFontSizePx,
  resolveDark,
  type ThemePreference,
  textSizeFromStored,
} from './appearance';

const DARK_CLASS = 'ion-palette-dark';
const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

// Stops following the system scheme for the previous choice.
let stopFollowingSystem: (() => void) | null = null;

// Themes the app for the choice now and on every system scheme change from then on. A change
// re-applies the bar style for every choice, since MainActivity resets the bars from the system
// night mode on a configuration change.
export function applyTheme(pref: ThemePreference): void {
  const query = matchMedia(SYSTEM_DARK_QUERY);
  const apply = () => {
    const dark = resolveDark(pref, query.matches);
    document.documentElement.classList.toggle(DARK_CLASS, dark);
    void setSystemBarsDark(dark);
  };
  apply();
  stopFollowingSystem?.();
  query.addEventListener('change', apply);
  stopFollowingSystem = () => query.removeEventListener('change', apply);
}

// The stored theme, applied before the first render; the system scheme when the read fails.
export async function applyInitialTheme(): Promise<void> {
  let pref: ThemePreference;
  try {
    pref = await getTheme();
  } catch {
    pref = 'system';
  }
  applyTheme(pref);
}
