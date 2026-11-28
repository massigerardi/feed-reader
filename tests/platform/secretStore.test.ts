import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

// The secure-storage plugin's get: the stored JSON text parsed, or an error.
const get = vi.hoisted(() => vi.fn());
const set = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
vi.mock('@aparajita/capacitor-secure-storage', () => ({ SecureStorage: { get, set, remove } }));

const {
  deleteApiKey,
  hasApiKeyFor,
  readApiKey,
  readDeviceConsent,
  recordDeviceConsent,
  writeApiKey,
} = await import('../../src/platform/secretStore');

const ANTHROPIC = 'https://api.anthropic.com';
const OPENAI = 'https://api.openai.com';
const CANARY = 'sk-canary-SET02-0000';

// The plugin as an in-memory map of JSON text, like its web and native builds.
const entries = new Map<string, string>();
function useMapStorage() {
  get.mockImplementation(async (key: string) => {
    const text = entries.get(key);
    return text === undefined ? null : JSON.parse(text);
  });
  set.mockImplementation(async (key: string, data: unknown) => {
    entries.set(key, JSON.stringify(data));
  });
  remove.mockImplementation(async (key: string) => entries.delete(key));
}

const CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const;
let consoleSpies: MockInstance[] = [];

beforeEach(() => {
  get.mockReset();
  set.mockReset();
  remove.mockReset();
  entries.clear();
  consoleSpies = CONSOLE_METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  );
});

afterEach(() => {
  // Nothing in the adapter ever logs.
  for (const spy of consoleSpies) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

describe('recordDeviceConsent', () => {
  it('stores the current disclosure version on ai.consent', async () => {
    await recordDeviceConsent();
    expect(set).toHaveBeenCalledWith('ai.consent', 1, false);
  });
});

describe('API key', () => {
  beforeEach(useMapStorage);

  it('stores one ai.apiKey entry with its origin and reads it back for that origin', async () => {
    await writeApiKey(ANTHROPIC, CANARY);
    expect(set).toHaveBeenCalledWith('ai.apiKey', { origin: ANTHROPIC, key: CANARY }, false);
    expect([...entries.keys()]).toEqual(['ai.apiKey']);
    expect(await readApiKey(ANTHROPIC)).toBe(CANARY);
    expect(get).toHaveBeenCalledWith('ai.apiKey', false);
    expect(await hasApiKeyFor(ANTHROPIC)).toBe(true);
  });

  it('replaces the key kept before', async () => {
    await writeApiKey(ANTHROPIC, 'first');
    await writeApiKey(OPENAI, CANARY);
    expect(await readApiKey(ANTHROPIC)).toBeNull();
    expect(await readApiKey(OPENAI)).toBe(CANARY);
  });

  it('returns null for another origin', async () => {
    await writeApiKey(OPENAI, CANARY);
    expect(await readApiKey(ANTHROPIC)).toBeNull();
    expect(await hasApiKeyFor(ANTHROPIC)).toBe(false);
  });

  it('returns null for a missing entry', async () => {
    expect(await readApiKey(ANTHROPIC)).toBeNull();
    expect(await hasApiKeyFor(ANTHROPIC)).toBe(false);
  });

  it('returns null for a plain string and for malformed data', async () => {
    for (const value of [
      CANARY,
      42,
      true,
      [ANTHROPIC, CANARY],
      { key: CANARY },
      { origin: ANTHROPIC },
      { origin: ANTHROPIC, key: '' },
      { origin: ANTHROPIC, key: 42 },
      { origin: [ANTHROPIC], key: CANARY },
    ]) {
      entries.set('ai.apiKey', JSON.stringify(value));
      expect(await readApiKey(ANTHROPIC)).toBeNull();
    }
  });

  it('returns null when get throws', async () => {
    get.mockRejectedValue(new Error('Invalid data'));
    expect(await readApiKey(ANTHROPIC)).toBeNull();
    expect(await hasApiKeyFor(ANTHROPIC)).toBe(false);
  });

  it('deleteApiKey removes the entry', async () => {
    await writeApiKey(ANTHROPIC, CANARY);
    await deleteApiKey();
    expect(remove).toHaveBeenCalledWith('ai.apiKey');
    expect(entries.has('ai.apiKey')).toBe(false);
    expect(await readApiKey(ANTHROPIC)).toBeNull();
  });

  it('leaves the consent record alone', async () => {
    await recordDeviceConsent();
    await writeApiKey(ANTHROPIC, CANARY);
    await deleteApiKey();
    expect(entries.get('ai.consent')).toBe('1');
  });
});

describe('readDeviceConsent', () => {
  it('reads the ai.consent entry without date conversion', async () => {
    get.mockResolvedValue(1);
    expect(await readDeviceConsent()).toBe(1);
    expect(get).toHaveBeenCalledWith('ai.consent', false);
  });

  it('returns a positive integer only', async () => {
    for (const value of [null, 0, -1, 1.5, '1', true, { version: 1 }, Number.NaN]) {
      get.mockResolvedValue(value);
      expect(await readDeviceConsent()).toBeNull();
    }
    get.mockResolvedValue(2);
    expect(await readDeviceConsent()).toBe(2);
  });

  it('returns null on any error', async () => {
    get.mockRejectedValue(new Error('Invalid data'));
    expect(await readDeviceConsent()).toBeNull();
  });
});
