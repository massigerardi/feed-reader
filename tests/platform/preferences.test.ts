import { beforeEach, describe, expect, it, vi } from 'vitest';

// @capacitor/preferences over an in-memory map.
const store = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: store.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      store.set(key, value);
    },
    remove: async ({ key }: { key: string }) => {
      store.delete(key);
    },
  },
}));

const {
  getAiBackend,
  getAnalysisPause,
  getConnection,
  getDailyCap,
  getLoadImages,
  getSetupDismissed,
  setAiBackend,
  setAnalysisPause,
  setConnection,
  setDailyCap,
  setLoadImages,
  setSetupDismissed,
} = await import('../../src/platform/preferences');
const { EMPTY_ANALYSIS_PAUSE } = await import('../../src/core');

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

describe('the AI backend', () => {
  const BACKEND = 'ai.backend';

  it('is none unless the stored value is exactly own-key', async () => {
    expect(await getAiBackend()).toBe('none');
    for (const value of ['', 'none', 'OWN-KEY', 'own-key ', 'on-device']) {
      store.set(BACKEND, value);
      expect(await getAiBackend()).toBe('none');
    }
    store.set(BACKEND, 'own-key');
    expect(await getAiBackend()).toBe('own-key');
  });

  it('writes its own key', async () => {
    await setAiBackend('own-key');
    expect(Object.fromEntries(store)).toEqual({ [BACKEND]: 'own-key' });
  });
});

describe('the setup card dismissal', () => {
  const DISMISSED = 'ai.setupDismissed';

  it('is false when unset or for any value other than true', async () => {
    expect(await getSetupDismissed()).toBe(false);
    for (const value of ['', 'false', 'TRUE', '1', 'true ', 'yes']) {
      store.set(DISMISSED, value);
      expect(await getSetupDismissed()).toBe(false);
    }
  });

  it('is true after it is set, on its own key', async () => {
    await setSetupDismissed();
    expect(Object.fromEntries(store)).toEqual({ [DISMISSED]: 'true' });
    expect(await getSetupDismissed()).toBe(true);
  });
});

describe('the AI connection', () => {
  const CONNECTION = 'ai.connection';
  const compatible = {
    kind: 'compatible',
    model: 'local-model',
    baseURL: 'http://localhost:1234/v1',
    hasKey: false,
  };

  it('is null when unset', async () => {
    expect(await getConnection()).toBeNull();
  });

  it('reads a well-formed connection, with or without a JSON mode', async () => {
    store.set(CONNECTION, JSON.stringify(compatible));
    expect(await getConnection()).toEqual(compatible);
    store.set(CONNECTION, JSON.stringify({ ...compatible, jsonMode: 'json_object' }));
    expect(await getConnection()).toEqual({ ...compatible, jsonMode: 'json_object' });
    store.set(CONNECTION, JSON.stringify({ kind: 'anthropic', model: 'claude', hasKey: true }));
    expect(await getConnection()).toEqual({ kind: 'anthropic', model: 'claude', hasKey: true });
  });

  it('drops properties a connection does not have', async () => {
    store.set(CONNECTION, JSON.stringify({ ...compatible, apiKey: 'sk-secret' }));
    expect(await getConnection()).toEqual(compatible);
  });

  it('reads anything else as null', async () => {
    const { baseURL: _, ...withoutBaseUrl } = compatible;
    for (const value of [
      'not json',
      'null',
      '"text"',
      '[]',
      JSON.stringify({ ...compatible, kind: 'google' }),
      JSON.stringify({ ...compatible, model: '' }),
      JSON.stringify({ ...compatible, model: 3 }),
      JSON.stringify({ ...compatible, hasKey: 'false' }),
      JSON.stringify(withoutBaseUrl),
      JSON.stringify({ ...compatible, baseURL: 42 }),
      JSON.stringify({ ...compatible, jsonMode: 'yaml' }),
    ]) {
      store.set(CONNECTION, value);
      expect(await getConnection()).toBeNull();
    }
  });

  it('writes JSON on its own key, and null removes it', async () => {
    store.set('appearance.theme', 'dark');
    await setConnection({ kind: 'openai', model: 'gpt', hasKey: true });
    expect(JSON.parse(store.get(CONNECTION) ?? '')).toEqual({
      kind: 'openai',
      model: 'gpt',
      hasKey: true,
    });
    await setConnection(null);
    expect(Object.fromEntries(store)).toEqual({ 'appearance.theme': 'dark' });
  });
});

describe('the analysis pause', () => {
  const PAUSE = {
    reason: 'hold' as const,
    until: 1_000,
    strikes: 2,
    barren: 1,
    barrenIds: [4, 5],
    rejectedInRow: 1,
  };

  it('is no pause when unset', async () => {
    expect(await getAnalysisPause()).toEqual(EMPTY_ANALYSIS_PAUSE);
  });

  it('round-trips as JSON on ai.pause and touches no other key', async () => {
    await setAnalysisPause(PAUSE);
    expect([...store.keys()]).toEqual(['ai.pause']);
    expect(await getAnalysisPause()).toEqual(PAUSE);
  });

  it('reads anything malformed as no pause', async () => {
    for (const value of [
      'not json',
      'null',
      '[]',
      JSON.stringify({ ...PAUSE, reason: 'bad-address' }),
      JSON.stringify({ ...PAUSE, until: 'soon' }),
      JSON.stringify({ ...PAUSE, strikes: undefined }),
      JSON.stringify({ ...PAUSE, barrenIds: [0] }),
    ]) {
      store.set('ai.pause', value);
      expect(await getAnalysisPause()).toEqual(EMPTY_ANALYSIS_PAUSE);
    }
  });
});

describe('the daily token cap', () => {
  const CAP = 'ai.dailyCap';

  it('is 200,000 when unset', async () => {
    expect(await getDailyCap()).toBe(200_000);
  });

  it('reads anything but ASCII digits from 20,000 to the largest safe integer as 200,000', async () => {
    for (const value of [
      '',
      'abc',
      '1.5',
      '50000.0',
      '200,000',
      '-50000',
      '+50000',
      ' 50000',
      '5e4',
      '０５００００',
      '19999',
      '0',
      '9007199254740992',
      '99999999999999999999',
    ]) {
      store.set(CAP, value);
      expect(await getDailyCap()).toBe(200_000);
    }
  });

  it('keeps a whole number from 20,000 to the largest safe integer', async () => {
    for (const [value, cap] of [
      ['20000', 20_000],
      ['50000', 50_000],
      ['9007199254740991', Number.MAX_SAFE_INTEGER],
    ] as const) {
      store.set(CAP, value);
      expect(await getDailyCap()).toBe(cap);
    }
  });

  it('writes the digits on its own key and touches no other', async () => {
    store.set('ai.backend', 'own-key');
    await setDailyCap(75_000);
    expect(Object.fromEntries(store)).toEqual({ 'ai.backend': 'own-key', [CAP]: '75000' });
    expect(await getDailyCap()).toBe(75_000);
  });
});
