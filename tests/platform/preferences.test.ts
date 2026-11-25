import { beforeEach, describe, expect, it, vi } from 'vitest';

// @capacitor/preferences over an in-memory map.
const store = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: store.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      store.set(key, value);
    },
  },
}));

const { getLoadImages, setLoadImages } = await import('../../src/platform/preferences');

const KEY = 'images.autoLoad';

beforeEach(() => {
  store.clear();
});

describe('Load images automatically', () => {
  it('is off when unset', async () => {
    expect(await getLoadImages()).toBe(false);
  });

  it('is on only for the stored value true', async () => {
    for (const value of ['false', 'TRUE', '1', 'yes', '']) {
      store.set(KEY, value);
      expect(await getLoadImages()).toBe(false);
    }
    store.set(KEY, 'true');
    expect(await getLoadImages()).toBe(true);
  });

  it('writes true or false on its own key and touches no other', async () => {
    store.set('appearance.theme', 'dark');
    await setLoadImages(true);
    expect(Object.fromEntries(store)).toEqual({ 'appearance.theme': 'dark', [KEY]: 'true' });
    await setLoadImages(false);
    expect(Object.fromEntries(store)).toEqual({ 'appearance.theme': 'dark', [KEY]: 'false' });
  });
});
