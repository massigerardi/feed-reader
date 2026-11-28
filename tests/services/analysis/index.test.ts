import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '../../../src/core';

const native = vi.hoisted(() => ({ value: false }));
const settings = vi.hoisted(() => ({
  backend: 'own-key' as string,
  consent: 1 as number | null,
  connection: null as Connection | null,
}));
const reads = vi.hoisted(() => ({ consent: 0, connection: 0, pending: 0 }));
// The secure-storage key entry, and every settings write in order.
const secret = vi.hoisted(() => ({ entry: null as { origin: string; key: string } | null }));
const writes = vi.hoisted(() => ({ steps: [] as string[], failAt: null as string | null }));
const step = vi.hoisted(() => async (name: string) => {
  if (writes.failAt === name) {
    throw new Error('write failed');
  }
  writes.steps.push(name);
});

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
  setAiBackend: async (backend: string) => {
    await step(`backend:${backend}`);
    settings.backend = backend;
  },
  setConnection: async (connection: Connection | null) => {
    await step(`connection:${connection === null ? 'null' : connection.kind}`);
    settings.connection = connection;
  },
}));
vi.mock('../../../src/platform/secretStore', () => ({
  readDeviceConsent: async () => {
    reads.consent += 1;
    return settings.consent;
  },
  hasApiKeyFor: async (origin: string) => secret.entry?.origin === origin,
  writeApiKey: async (origin: string, key: string) => {
    await step(`write:${origin}`);
    secret.entry = { origin, key };
  },
  deleteApiKey: async () => {
    await step('delete');
    secret.entry = null;
  },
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

const {
  createProvider,
  hasSavedKey,
  isValidConnection,
  removeAnalysisKey,
  requestAnalysis,
  saveAnalysisKey,
  subscribeAnalysis,
} = await import('../../../src/services/analysis');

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
  secret.entry = null;
  Object.assign(writes, { steps: [], failAt: null });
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

const ANTHROPIC: Connection = { kind: 'anthropic', model: 'claude-haiku-5-5', hasKey: true };

describe('hasSavedKey', () => {
  it("counts a key only when it was saved for the connection's origin", async () => {
    secret.entry = { origin: 'https://api.anthropic.com', key: 'k' };
    expect(await hasSavedKey(ANTHROPIC)).toBe(true);
    expect(await hasSavedKey({ ...ANTHROPIC, kind: 'openai' })).toBe(false);
    secret.entry = { origin: 'https://openrouter.ai', key: 'k' };
    expect(
      await hasSavedKey({ ...CONNECTION, baseURL: 'https://openrouter.ai/api/v1', hasKey: true }),
    ).toBe(true);
  });

  it('has none for a base URL with no origin', async () => {
    secret.entry = { origin: 'null', key: 'k' };
    expect(await hasSavedKey({ ...CONNECTION, baseURL: 'not a url', hasKey: true })).toBe(false);
  });
});

describe('the key gate', () => {
  it('reads as missing-key when the key was saved for another origin, and reads no article', async () => {
    settings.connection = ANTHROPIC;
    secret.entry = { origin: 'https://api.openai.com', key: 'k' };
    const conditions: string[] = [];
    const stop = subscribeAnalysis((event) => {
      if (event.kind === 'status') conditions.push(event.status.condition);
    });
    await requestAnalysis();
    stop();
    expect(conditions).toEqual(['missing-key']);
    expect(reads.pending).toBe(0);
  });
});

describe('saveAnalysisKey', () => {
  it("writes the key for the saved connection's origin", async () => {
    settings.connection = ANTHROPIC;
    await saveAnalysisKey('sk-test');
    expect(secret.entry).toEqual({ origin: 'https://api.anthropic.com', key: 'sk-test' });
  });

  it('throws without a saved connection, writing nothing', async () => {
    settings.connection = null;
    await expect(saveAnalysisKey('sk-test')).rejects.toThrow();
    expect(writes.steps).toEqual([]);
  });

  it('throws when the write fails', async () => {
    settings.connection = ANTHROPIC;
    writes.failAt = 'write:https://api.anthropic.com';
    await expect(saveAnalysisKey('sk-test')).rejects.toThrow();
    expect(secret.entry).toBeNull();
  });
});

describe('removeAnalysisKey', () => {
  it('deletes the key, then turns analysis off, then forgets the connection', async () => {
    settings.connection = ANTHROPIC;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'k' };
    await removeAnalysisKey();
    expect(writes.steps).toEqual(['delete', 'backend:none', 'connection:null']);
    expect(secret.entry).toBeNull();
    expect(settings).toMatchObject({ backend: 'none', connection: null, consent: 1 });
  });

  it('stops at the first failed step', async () => {
    settings.connection = ANTHROPIC;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'k' };
    writes.failAt = 'delete';
    await expect(removeAnalysisKey()).rejects.toThrow();
    expect(writes.steps).toEqual([]);
    expect(settings).toMatchObject({ backend: 'own-key', connection: ANTHROPIC });
  });
});
