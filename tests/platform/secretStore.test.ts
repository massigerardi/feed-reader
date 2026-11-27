import { beforeEach, describe, expect, it, vi } from 'vitest';

// The secure-storage plugin's get: the stored JSON text parsed, or an error.
const get = vi.hoisted(() => vi.fn());
const set = vi.hoisted(() => vi.fn());
vi.mock('@aparajita/capacitor-secure-storage', () => ({ SecureStorage: { get, set } }));

const { hasApiKey, readDeviceConsent, recordDeviceConsent } = await import(
  '../../src/platform/secretStore'
);

beforeEach(() => {
  get.mockReset();
  set.mockReset();
});

describe('recordDeviceConsent', () => {
  it('stores the current disclosure version on ai.consent', async () => {
    await recordDeviceConsent();
    expect(set).toHaveBeenCalledWith('ai.consent', 1, false);
  });
});

describe('hasApiKey', () => {
  it('says whether ai.apiKey holds a value, false on any error', async () => {
    get.mockResolvedValue('secret');
    expect(await hasApiKey()).toBe(true);
    expect(get).toHaveBeenCalledWith('ai.apiKey', false);
    get.mockResolvedValue(null);
    expect(await hasApiKey()).toBe(false);
    get.mockRejectedValue(new Error('Invalid data'));
    expect(await hasApiKey()).toBe(false);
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

  it('returns null on any error, without logging', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    get.mockRejectedValue(new Error('Invalid data'));
    expect(await readDeviceConsent()).toBeNull();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
  });
});
