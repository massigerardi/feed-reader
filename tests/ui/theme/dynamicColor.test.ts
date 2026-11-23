import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDynamicColors } from '../../../src/platform/dynamicColor';
import { primaryColorCss } from '../../../src/ui/theme/colorVariants';
import {
  DYNAMIC_COLOR_TIMEOUT_MS,
  loadDynamicPrimaryCss,
} from '../../../src/ui/theme/dynamicColor';

vi.mock('../../../src/platform/dynamicColor', () => ({ getDynamicColors: vi.fn() }));

const read = vi.mocked(getDynamicColors);

describe('loadDynamicPrimaryCss', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    read.mockReset();
  });

  it('builds the primary stylesheet from the Material You colours', async () => {
    read.mockResolvedValue({ available: true, light: '#495D92', dark: '#B2C5FF' });
    await expect(loadDynamicPrimaryCss()).resolves.toBe(primaryColorCss('#495D92', '#B2C5FF'));
  });

  it('keeps the brand primary when dynamic colour is unavailable', async () => {
    read.mockResolvedValue({ available: false });
    await expect(loadDynamicPrimaryCss()).resolves.toBeUndefined();
  });

  it('keeps the brand primary when the read fails', async () => {
    read.mockRejectedValue(new Error('plugin not implemented'));
    await expect(loadDynamicPrimaryCss()).resolves.toBeUndefined();
  });

  it('keeps the brand primary when the read never answers', async () => {
    read.mockReturnValue(new Promise(() => {}));
    const css = loadDynamicPrimaryCss();
    await vi.advanceTimersByTimeAsync(DYNAMIC_COLOR_TIMEOUT_MS);
    await expect(css).resolves.toBeUndefined();
  });

  it('keeps the brand primary when a colour is malformed', async () => {
    read.mockResolvedValue({ available: true, light: '#495D92', dark: 'rgb(178, 197, 255)' });
    await expect(loadDynamicPrimaryCss()).resolves.toBeUndefined();
  });
});
