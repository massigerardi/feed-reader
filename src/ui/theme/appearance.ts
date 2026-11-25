// The appearance settings as plain values, without the DOM, so the Preferences adapter can parse
// them and tests can check them: the theme choice and the reader text-size step.

export type ThemePreference = 'light' | 'dark' | 'system';

// Whether the app shows its dark palette for this choice and the system's colour scheme.
export function resolveDark(pref: ThemePreference, systemDark: boolean): boolean {
  return pref === 'system' ? systemDark : pref === 'dark';
}

// The five reader text-size steps as multiples of the 16px reader body (14 / 16 / 18 / 20 / 24px).
export const READER_TEXT_MULTIPLIERS = [0.875, 1, 1.125, 1.25, 1.5] as const;
export const DEFAULT_TEXT_STEP = 1;

const READER_BASE_FONT_PX = 16;

// The stored step: an integer string from 0 to 4, else the default.
export function textSizeFromStored(value: string | null): number {
  if (value === null || !/^\d$/.test(value)) {
    return DEFAULT_TEXT_STEP;
  }
  const step = Number(value);
  return step < READER_TEXT_MULTIPLIERS.length ? step : DEFAULT_TEXT_STEP;
}

// The reader body size in px for a step.
export function readerFontSizePx(step: number): number {
  return READER_BASE_FONT_PX * READER_TEXT_MULTIPLIERS[step];
}
