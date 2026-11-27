import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '../../../src/core';

const native = vi.hoisted(() => ({ value: false }));
const settings = vi.hoisted(() => ({
  backend: 'own-key' as string,
  consent: 1 as number | null,
  connection: null as Connection | null,
}));
const reads = vi.hoisted(() => ({ consent: 0, connection: 0, pending: 0 }));

vi.mock('../../../src/platform/appLifecycle', () => ({
  isNativeApp: () => native.value,
  isForeground: () => true,
}));
vi.mock('../../../src/platform/network', () => ({ isOnline: async () => true }));
vi.mock('../../../src/platform/preferences', () => ({
  getAiBackend: async () => settings.backend,
  getConnection: async () => {
    reads.connection += 1;
    return settings.connection;
  },
  getAnalysisPause: async () => ({
    reason: null,
    until: null,
    strikes: 0,
    barren: 0,
    barrenIds: [],
    rejectedInRow: 0,
  }),
  setAnalysisPause: async () => {},
}));
vi.mock('../../../src/platform/secretStore', () => ({
  readDeviceConsent: async () => {
    reads.consent += 1;
    return settings.consent;
  },
  hasApiKey: async () => true,
  recordDeviceConsent: async () => {},
}));
vi.mock('../../../src/services/database', () => ({ appDatabase: async () => ({}) }));
vi.mock('../../../src/services/feeds', () => ({ applyFeedSuggestions: async () => {} }));
vi.mock('../../../src/data/repos/analysis', () => ({
  MAX_ATTEMPTS: 3,
  REUSE_LIMIT: 500,
  createAnalysisRepo: () => ({
    reuseByLink: async () => [],
    pending: async () => {
      reads.pending += 1;
      return [];
    },
    sweepStuck: async () => [],
    countPending: async () => 0,
    countFailed: async () => 0,
    nextDueAt: async () => null,
  }),
}));

const { createProvider, isValidConnection, requestAnalysis } = await import(
  '../../../src/services/analysis'
);

const CONNECTION: Connection = {
  kind: 'compatible',
  model: 'local-model',
  baseURL: 'http://localhost:1234/v1',
  hasKey: false,
};

beforeEach(() => {
  native.value = false;
  Object.assign(settings, { backend: 'own-key', consent: 1, connection: CONNECTION });
  Object.assign(reads, { consent: 0, connection: 0, pending: 0 });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('createProvider', () => {
  it('gives the dev fake in the browser dev mode', async () => {
    const provider = await createProvider(CONNECTION);
    expect(provider).toMatchObject({ id: 'compatible', modelId: 'local-model' });
  });

  it('gives none in the app, so a device contacts no provider', async () => {
    native.value = true;
    expect(await createProvider(CONNECTION)).toBeNull();
  });

  it('gives none outside the dev mode, so a production build contacts no provider', async () => {
    vi.stubEnv('DEV', false);
    expect(await createProvider(CONNECTION)).toBeNull();
  });
});

describe('requestAnalysis', () => {
  it('reads nothing else when the backend is not own-key', async () => {
    settings.backend = 'none';
    await requestAnalysis();
    expect(reads).toEqual({ consent: 0, connection: 0, pending: 0 });
  });

  it('reads no connection and no article without consent to the current disclosure', async () => {
    for (const consent of [null, 2]) {
      settings.consent = consent;
      await requestAnalysis();
    }
    expect(reads).toEqual({ consent: 2, connection: 0, pending: 0 });
  });

  it('reads no article without a connection or a provider', async () => {
    settings.connection = null;
    await requestAnalysis();
    settings.connection = CONNECTION;
    native.value = true;
    await requestAnalysis();
    expect(reads).toEqual({ consent: 2, connection: 2, pending: 0 });
  });

  it('reads the queue when everything is in place', async () => {
    await requestAnalysis();
    expect(reads.pending).toBe(1);
  });
});

describe('isValidConnection', () => {
  it('needs an http(s) base URL with a host for a compatible server', () => {
    expect(isValidConnection(CONNECTION)).toBe(true);
    expect(isValidConnection({ ...CONNECTION, baseURL: 'https://openrouter.ai/api/v1' })).toBe(
      true,
    );
    for (const baseURL of [undefined, '', 'ftp://example.com/v1', 'not a url', 'file:///v1']) {
      expect(isValidConnection({ ...CONNECTION, baseURL })).toBe(false);
    }
    expect(isValidConnection({ kind: 'openai', model: 'm', hasKey: true })).toBe(true);
  });
});
