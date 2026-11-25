import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSystemBarsDark } from '../../../src/platform/systemBars';
import {
  applyTheme,
  DEFAULT_TEXT_STEP,
  READER_TEXT_MULTIPLIERS,
  readerFontSizePx,
  resolveDark,
  textSizeFromStored,
} from '../../../src/ui/theme/appTheme';

vi.mock('../../../src/platform/systemBars', () => ({ setSystemBarsDark: vi.fn() }));
vi.mock('../../../src/platform/preferences', () => ({ getTheme: vi.fn() }));

const setBars = vi.mocked(setSystemBarsDark);

describe('resolveDark', () => {
  it('follows the choice, or the system scheme for system', () => {
    expect(resolveDark('light', false)).toBe(false);
    expect(resolveDark('light', true)).toBe(false);
    expect(resolveDark('dark', false)).toBe(true);
    expect(resolveDark('dark', true)).toBe(true);
    expect(resolveDark('system', false)).toBe(false);
    expect(resolveDark('system', true)).toBe(true);
  });
});

describe('reader text size', () => {
  it('has five steps around a 16px default', () => {
    expect(READER_TEXT_MULTIPLIERS).toEqual([0.875, 1, 1.125, 1.25, 1.5]);
    expect(DEFAULT_TEXT_STEP).toBe(1);
    expect([0, 1, 2, 3, 4].map(readerFontSizePx)).toEqual([14, 16, 18, 20, 24]);
  });

  it('reads a stored step only when it is an integer from 0 to 4', () => {
    expect(textSizeFromStored(null)).toBe(1);
    expect(textSizeFromStored('0')).toBe(0);
    expect(textSizeFromStored('4')).toBe(4);
    expect(textSizeFromStored('5')).toBe(1);
    expect(textSizeFromStored('-1')).toBe(1);
    expect(textSizeFromStored('2.5')).toBe(1);
    expect(textSizeFromStored('abc')).toBe(1);
  });
});

describe('applyTheme', () => {
  // A system scheme that the test can switch, with its change listeners.
  let systemDark = false;
  let listeners: Array<() => void> = [];
  const classes = new Set<string>();

  beforeEach(() => {
    systemDark = false;
    listeners = [];
    classes.clear();
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return systemDark;
      },
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
      removeEventListener: (_type: string, listener: () => void) => {
        listeners = listeners.filter((other) => other !== listener);
      },
    }));
    vi.stubGlobal('document', {
      documentElement: {
        classList: {
          toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setBars.mockReset();
  });

  const switchSystem = (dark: boolean) => {
    systemDark = dark;
    for (const listener of listeners) {
      listener();
    }
  };

  it('sets the palette class and the bars for each choice', () => {
    applyTheme('dark');
    expect(classes.has('ion-palette-dark')).toBe(true);
    expect(setBars).toHaveBeenLastCalledWith(true);

    applyTheme('light');
    expect(classes.has('ion-palette-dark')).toBe(false);
    expect(setBars).toHaveBeenLastCalledWith(false);

    systemDark = true;
    applyTheme('system');
    expect(classes.has('ion-palette-dark')).toBe(true);
    expect(setBars).toHaveBeenLastCalledWith(true);
  });

  it('follows the system scheme live for system, with one listener', () => {
    applyTheme('dark');
    applyTheme('system');
    expect(listeners).toHaveLength(1);
    switchSystem(true);
    expect(classes.has('ion-palette-dark')).toBe(true);
    expect(setBars).toHaveBeenLastCalledWith(true);
    switchSystem(false);
    expect(classes.has('ion-palette-dark')).toBe(false);
    expect(setBars).toHaveBeenLastCalledWith(false);
  });

  it('keeps a forced theme, and its bars, when the system scheme changes', () => {
    applyTheme('dark');
    setBars.mockClear();
    switchSystem(false);
    expect(classes.has('ion-palette-dark')).toBe(true);
    expect(setBars).toHaveBeenCalledWith(true);
    applyTheme('light');
    setBars.mockClear();
    switchSystem(true);
    expect(classes.has('ion-palette-dark')).toBe(false);
    expect(setBars).toHaveBeenCalledWith(false);
  });
});
