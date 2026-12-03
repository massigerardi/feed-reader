import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Connection, requestEstimate } from '../../../src/core';
import type { HttpPostOptions, HttpPostResult } from '../../../src/platform/httpPort';
import type { createMigratedDatabase } from '../../data/testDatabase';

const native = vi.hoisted(() => ({ value: false }));
const settings = vi.hoisted(() => ({
  backend: 'own-key' as string,
  consent: 1 as number | null,
  connection: null as Connection | null,
  cap: 200_000,
}));
const reads = vi.hoisted(() => ({ consent: 0, connection: 0, pending: 0 }));
const network = vi.hoisted(() => ({ online: true }));
// How many times the controller cleared waits: a passing key test does, through testPassed().
const clears = vi.hoisted(() => ({ waits: 0 }));
// The secure-storage key entry, and every settings write in order.
const secret = vi.hoisted(() => ({ entry: null as { origin: string; key: string } | null }));
const writes = vi.hoisted(() => ({ steps: [] as string[], failAt: null as string | null }));
// What the native POST port was given, and what it answers: a 401 unless answer is set.
const posts = vi.hoisted(() => ({
  sent: [] as HttpPostOptions[],
  // Called as each request is sent.
  onSend: null as (() => void) | null,
  answer: null as ((options: HttpPostOptions) => HttpPostResult) | null,
}));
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
vi.mock('../../../src/platform/network', () => ({ isOnline: async () => network.online }));
vi.mock('../../../src/platform/http', () => ({
  httpPost: async (options: HttpPostOptions) => {
    posts.sent.push(options);
    posts.onSend?.();
    return posts.answer?.(options) ?? { ok: true, status: 401, headers: {}, text: '{}' };
  },
}));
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
  getDailyCap: async () => settings.cap,
  setDailyCap: async (cap: number) => {
    await step(`cap:${cap}`);
    settings.cap = cap;
  },
  setAiBackend: async (backend: string) => {
    await step(`backend:${backend}`);
    settings.backend = backend;
  },
  setConnection: async (connection: Connection | null) => {
    await step(`connection:${connection === null ? 'null' : connection.kind}`);
    settings.connection = connection;
  },
  getSetupDismissed: async () => false,
  setSetupDismissed: () => step('setupDismissed'),
}));
vi.mock('../../../src/platform/secretStore', () => ({
  readDeviceConsent: async () => {
    reads.consent += 1;
    return settings.consent;
  },
  hasApiKeyFor: async (origin: string) => secret.entry?.origin === origin,
  readApiKey: async (origin: string) => (secret.entry?.origin === origin ? secret.entry.key : null),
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
// The usage ledger is a real repository over its own in-memory database.
const ledgerDb = vi.hoisted(() => ({
  sqlite: null as Awaited<ReturnType<typeof createMigratedDatabase>>['sqlite'] | null,
}));
vi.mock('../../../src/data/repos/usage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/data/repos/usage')>();
  const { createMigratedDatabase } = await import('../../data/testDatabase');
  const { db, sqlite } = await createMigratedDatabase();
  ledgerDb.sqlite = sqlite;
  return { ...actual, createUsageRepo: () => actual.createUsageRepo(db) };
});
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
    clearWaits: async () => {
      clears.waits += 1;
    },
  }),
}));

const { localDay } = await import('../../../src/data/repos/usage');
const {
  analysisUsage,
  connectAnalysis,
  createProvider,
  hasSavedKey,
  isValidConnection,
  removeAnalysisKey,
  requestAnalysis,
  SAMPLE_ARTICLES,
  saveAnalysisKey,
  setDailyTokenCap,
  subscribeAnalysis,
  testAnalysisDraft,
  testAnalysisKey,
} = await import('../../../src/services/analysis');

const CONNECTION: Connection = {
  kind: 'compatible',
  model: 'local-model',
  baseURL: 'http://localhost:1234/v1',
  hasKey: false,
};

const ANTHROPIC: Connection = { kind: 'anthropic', model: 'claude-haiku-5-5', hasKey: true };

beforeEach(() => {
  native.value = false;
  Object.assign(settings, { backend: 'own-key', consent: 1, connection: CONNECTION, cap: 200_000 });
  Object.assign(reads, { consent: 0, connection: 0, pending: 0 });
  secret.entry = null;
  Object.assign(writes, { steps: [], failAt: null });
  posts.sent = [];
  posts.onSend = null;
  posts.answer = null;
  network.online = true;
  clears.waits = 0;
  ledgerDb.sqlite?.exec('DELETE FROM usage_ledger');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// The dev fake records its calls in localStorage, which Node lacks.
const stubFakeStorage = () =>
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });

describe('createProvider', () => {
  it('gives the dev fake in the browser dev mode', async () => {
    const provider = await createProvider(CONNECTION);
    expect(provider).toMatchObject({ id: 'compatible', modelId: 'local-model' });
  });

  it('gives none outside the dev mode, so a production build contacts no provider', async () => {
    vi.stubEnv('DEV', false);
    expect(await createProvider(CONNECTION)).toBeNull();
    expect(await createProvider(ANTHROPIC)).toBeNull();
  });

  it("gives the connection's own provider in the app, sending its key to its origin only", async () => {
    native.value = true;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'sk-test' };
    const provider = await createProvider(ANTHROPIC);
    expect(provider).toMatchObject({ id: 'anthropic', modelId: 'claude-haiku-5-5' });
    expect(await provider?.analyze([{ ref: 'r1', title: 'Cup final' }])).toMatchObject({
      ok: false,
      kind: 'auth',
    });
    expect(posts.sent).toHaveLength(1);
    expect(posts.sent[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(posts.sent[0].headers['x-api-key']).toBe('sk-test');
  });

  it('gives a keyless compatible server in the app without reading a key', async () => {
    native.value = true;
    secret.entry = { origin: 'http://localhost:1234', key: 'sk-other' };
    const provider = await createProvider(CONNECTION);
    expect(provider).toMatchObject({ id: 'compatible', modelId: 'local-model' });
    await provider?.analyze([{ ref: 'r1', title: 'Cup final' }]);
    expect(posts.sent[0].url).toBe('http://localhost:1234/v1/chat/completions');
    expect(posts.sent[0].headers.authorization).toBeUndefined();
  });

  it('gives none in the app when a needed key is missing or saved for another origin', async () => {
    native.value = true;
    expect(await createProvider(ANTHROPIC)).toBeNull();
    secret.entry = { origin: 'https://api.openai.com', key: 'sk-test' };
    expect(await createProvider(ANTHROPIC)).toBeNull();
    expect(await createProvider({ ...CONNECTION, hasKey: true })).toBeNull();
  });

  it('gives none in the app for a disallowed base URL', async () => {
    native.value = true;
    for (const baseURL of ['http://example.com/v1', 'https://u:p@example.com/v1', 'nope']) {
      secret.entry = { origin: 'http://example.com', key: 'sk-test' };
      expect(await createProvider({ ...CONNECTION, baseURL })).toBeNull();
      expect(await createProvider({ ...CONNECTION, baseURL, hasKey: true })).toBeNull();
    }
    expect(posts.sent).toEqual([]);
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
    vi.stubEnv('DEV', false);
    await requestAnalysis();
    expect(reads).toEqual({ consent: 2, connection: 2, pending: 0 });
  });

  it('reads the queue when everything is in place', async () => {
    await requestAnalysis();
    expect(reads.pending).toBe(1);
  });
});

describe('isValidConnection', () => {
  it("needs a compatible server's base URL to pass the base URL policy", () => {
    expect(isValidConnection(CONNECTION)).toBe(true);
    for (const baseURL of ['https://openrouter.ai/api/v1', 'http://192.168.1.10:11434/v1']) {
      expect(isValidConnection({ ...CONNECTION, baseURL })).toBe(true);
    }
    for (const baseURL of [
      undefined,
      '',
      'ftp://example.com/v1',
      'not a url',
      'file:///v1',
      'http://example.com/v1',
      'https://user:pw@example.com/v1',
      'https://example.com/v1?x=1',
    ]) {
      expect(isValidConnection({ ...CONNECTION, baseURL })).toBe(false);
    }
    expect(isValidConnection({ kind: 'openai', model: 'm', hasKey: true })).toBe(true);
  });

  it('reads a disallowed saved base URL as bad-address and reads no article', async () => {
    settings.connection = { ...CONNECTION, baseURL: 'http://example.com/v1' };
    const conditions: string[] = [];
    const stop = subscribeAnalysis((event) => {
      if (event.kind === 'status') conditions.push(event.status.condition);
    });
    await requestAnalysis();
    stop();
    expect(conditions).toEqual(['bad-address']);
    expect(reads.pending).toBe(0);
  });
});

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

describe('connectAnalysis', () => {
  it('saves the key for the provider origin, then the connection, then turns analysis on', async () => {
    settings.connection = null;
    settings.backend = 'none';
    expect(
      await connectAnalysis({ kind: 'anthropic', key: 'sk-test', model: 'claude-haiku-5-5' }),
    ).toEqual(ANTHROPIC);
    expect(writes.steps).toEqual([
      'write:https://api.anthropic.com',
      'connection:anthropic',
      'backend:own-key',
      'setupDismissed',
    ]);
    expect(secret.entry).toEqual({ origin: 'https://api.anthropic.com', key: 'sk-test' });
    expect(settings).toMatchObject({ backend: 'own-key', connection: ANTHROPIC });
  });

  it('connects OpenAI with its default model', async () => {
    settings.connection = null;
    await connectAnalysis({ kind: 'openai', key: 'sk-test', model: 'gpt-6-luna' });
    expect(settings.connection).toEqual({ kind: 'openai', model: 'gpt-6-luna', hasKey: true });
    expect(secret.entry?.origin).toBe('https://api.openai.com');
  });

  it('saves a keyless compatible server with its checked base URL and no key', async () => {
    settings.connection = null;
    const connection = await connectAnalysis({
      kind: 'compatible',
      key: '',
      baseURL: ' http://192.168.1.10:11434/v1/ ',
      model: 'local',
    });
    expect(connection).toEqual({
      kind: 'compatible',
      model: 'local',
      baseURL: 'http://192.168.1.10:11434/v1',
      hasKey: false,
    });
    expect(writes.steps).toEqual(['connection:compatible', 'backend:own-key', 'setupDismissed']);
    expect(secret.entry).toBeNull();
  });

  it("binds a compatible server's key to its base URL origin", async () => {
    settings.connection = null;
    await connectAnalysis({
      kind: 'compatible',
      key: 'sk-test',
      baseURL: 'https://openrouter.ai/api/v1',
      model: 'm',
    });
    expect(secret.entry).toEqual({ origin: 'https://openrouter.ai', key: 'sk-test' });
    expect(settings.connection).toMatchObject({ hasKey: true });
  });

  it('writes nothing for input the form refuses', async () => {
    settings.connection = null;
    for (const input of [
      { kind: 'anthropic', key: '', model: 'claude-haiku-5-5' },
      { kind: 'anthropic', key: 'sk-test', model: '' },
      { kind: 'compatible', key: '', baseURL: 'http://example.com/v1', model: 'm' },
      { kind: 'compatible', key: 'k', baseURL: 'https://example.com/v1?x=1', model: 'm' },
      { kind: 'compatible', key: '', baseURL: 'https://example.com/v1', model: '' },
    ] as const) {
      await expect(connectAnalysis(input)).rejects.toThrow();
    }
    expect(writes.steps).toEqual([]);
  });

  it('stops at the first failed step', async () => {
    settings.connection = null;
    settings.backend = 'none';
    writes.failAt = 'connection:anthropic';
    await expect(
      connectAnalysis({ kind: 'anthropic', key: 'sk-test', model: 'claude-haiku-5-5' }),
    ).rejects.toThrow();
    expect(writes.steps).toEqual(['write:https://api.anthropic.com']);
    expect(settings).toMatchObject({ backend: 'none', connection: null });
  });

  it('still connects when dismissing the setup card fails', async () => {
    settings.connection = null;
    settings.backend = 'none';
    writes.failAt = 'setupDismissed';
    expect(
      await connectAnalysis({ kind: 'anthropic', key: 'sk-test', model: 'claude-haiku-5-5' }),
    ).toEqual(ANTHROPIC);
    expect(writes.steps).toEqual([
      'write:https://api.anthropic.com',
      'connection:anthropic',
      'backend:own-key',
    ]);
    expect(settings).toMatchObject({ backend: 'own-key', connection: ANTHROPIC });
  });
});

// A compatible server that rejects any request for structured output with a 400 and answers every
// article of a plain-text request.
function textOnlyServer(options: HttpPostOptions): HttpPostResult {
  const body = JSON.parse(options.body);
  if (body.response_format !== undefined) {
    return { ok: true, status: 400, headers: {}, text: '{}' };
  }
  const user = body.messages.find((message: { role: string }) => message.role === 'user');
  const text = typeof user.content === 'string' ? user.content : user.content[0].text;
  const results = JSON.parse(text).articles.map((article: { ref: string }) => ({
    ref: article.ref,
    category: 'sport',
    lang: 'en',
  }));
  const reply = {
    id: 'chat_1',
    object: 'chat.completion',
    created: 1_800_000_000,
    model: 'local-model',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: JSON.stringify({ results }) },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
  };
  return { ok: true, status: 200, headers: {}, text: JSON.stringify(reply) };
}

const DRAFT = {
  kind: 'compatible',
  key: '',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
} as const;

const bookings = () => ledgerDb.sqlite?.prepare('SELECT requests FROM usage_ledger').all();

describe('testAnalysisDraft', () => {
  it('tests the typed values in the browser through the fake, writing nothing', async () => {
    stubFakeStorage();
    settings.connection = null;
    expect(
      await testAnalysisDraft({ kind: 'anthropic', key: 'sk-test', model: 'claude-haiku-5-5' }),
    ).toEqual({ ok: true });
    expect(await testAnalysisDraft(DRAFT)).toEqual({ ok: true, jsonMode: 'json_schema' });
    expect(writes.steps).toEqual([]);
    expect(secret.entry).toBeNull();
    expect(settings.connection).toBeNull();
    // One booking per provider.
    expect(bookings()).toEqual([{ requests: 1 }, { requests: 1 }]);
  });

  it('sends nothing and books nothing without consent, offline or for refused input', async () => {
    native.value = true;
    settings.consent = null;
    expect(
      await testAnalysisDraft({ kind: 'anthropic', key: 'sk-test', model: 'claude-haiku-5-5' }),
    ).toEqual({
      ok: false,
      kind: null,
    });
    settings.consent = 1;
    network.online = false;
    expect(
      await testAnalysisDraft({ kind: 'anthropic', key: 'sk-test', model: 'claude-haiku-5-5' }),
    ).toEqual({
      ok: false,
      kind: 'offline',
    });
    network.online = true;
    for (const input of [
      { kind: 'anthropic', key: '', model: 'claude-haiku-5-5' },
      { kind: 'anthropic', key: 'sk-test', model: '' },
      { ...DRAFT, baseURL: 'http://example.com/v1' },
      { ...DRAFT, model: '' },
    ] as const) {
      expect(await testAnalysisDraft(input)).toEqual({ ok: false, kind: null });
    }
    expect(posts.sent).toEqual([]);
    expect(bookings()).toEqual([]);
  });

  it('sends the typed key to the provider origin with the default model, saving nothing', async () => {
    native.value = true;
    expect(
      await testAnalysisDraft({ kind: 'anthropic', key: 'sk-typed', model: 'claude-haiku-5-5' }),
    ).toEqual({
      ok: false,
      kind: 'auth',
    });
    expect(posts.sent).toHaveLength(1);
    expect(posts.sent[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(posts.sent[0].headers['x-api-key']).toBe('sk-typed');
    expect(JSON.parse(posts.sent[0].body).model).toBe('claude-haiku-5-5');
    expect(secret.entry).toBeNull();
    expect(writes.steps).toEqual([]);
  });
});

describe('the JSON mode ladder', () => {
  it('finds text mode on a server that accepts only plain text, and connectAnalysis saves it', async () => {
    native.value = true;
    settings.connection = null;
    posts.answer = textOnlyServer;
    const result = await testAnalysisDraft(DRAFT);
    expect(result).toEqual({ ok: true, jsonMode: 'text' });
    expect(posts.sent).toHaveLength(3);
    expect(bookings()).toEqual([{ requests: 3 }]);
    const connection = await connectAnalysis(DRAFT, result.ok ? result.jsonMode : undefined);
    expect(connection).toMatchObject({ jsonMode: 'text' });
    expect(settings.connection).toEqual({
      kind: 'compatible',
      model: 'local-model',
      baseURL: 'http://localhost:1234/v1',
      hasKey: false,
      jsonMode: 'text',
    });
  });

  it('saves the mode that worked for a saved compatible connection, then clears the pause', async () => {
    native.value = true;
    posts.answer = textOnlyServer;
    expect(await testAnalysisKey()).toEqual({ ok: true, jsonMode: 'text' });
    expect(posts.sent).toHaveLength(3);
    expect(writes.steps).toEqual(['connection:compatible']);
    expect(settings.connection).toEqual({ ...CONNECTION, jsonMode: 'text' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(clears.waits).toBe(1);
  });

  it('writes nothing when the connection is removed or replaced while the test runs', async () => {
    native.value = true;
    posts.answer = textOnlyServer;
    const other = { ...CONNECTION, baseURL: 'http://localhost:5678/v1' };
    for (const replacement of [null, other, { ...CONNECTION, model: 'other-model' }]) {
      settings.connection = CONNECTION;
      posts.onSend = () => {
        settings.connection = replacement;
      };
      await testAnalysisKey();
      expect(writes.steps).toEqual([]);
      expect(settings.connection).toEqual(replacement);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(clears.waits).toBe(0);
    }
  });

  it('writes nothing when the saved mode already worked', async () => {
    stubFakeStorage();
    settings.connection = { ...CONNECTION, jsonMode: 'json_schema' };
    expect(await testAnalysisKey()).toEqual({ ok: true, jsonMode: 'json_schema' });
    expect(writes.steps).toEqual([]);
  });

  it('stops after one request when the server rejects the key', async () => {
    native.value = true;
    expect(await testAnalysisDraft({ ...DRAFT, key: 'sk-test' })).toEqual({
      ok: false,
      kind: 'auth',
    });
    expect(posts.sent).toHaveLength(1);
  });

  it('stores no mode for Anthropic or OpenAI', async () => {
    settings.connection = null;
    await connectAnalysis({ kind: 'openai', key: 'sk-test', model: 'gpt-6-luna' }, 'text');
    expect(settings.connection).toEqual({ kind: 'openai', model: 'gpt-6-luna', hasKey: true });
  });
});

describe('testAnalysisKey', () => {
  it('sends nothing and books nothing without consent or offline', async () => {
    native.value = true;
    settings.connection = ANTHROPIC;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'sk-test' };
    settings.consent = null;
    expect(await testAnalysisKey()).toEqual({ ok: false, kind: null });
    settings.consent = 1;
    network.online = false;
    expect(await testAnalysisKey()).toEqual({ ok: false, kind: 'offline' });
    expect(posts.sent).toEqual([]);
    expect(bookings()).toEqual([]);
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

describe('usage', () => {
  const ledger = () =>
    ledgerDb.sqlite
      ?.prepare(
        'SELECT day, provider_id, input_tokens, output_tokens, reserved_tokens, requests, articles FROM usage_ledger',
      )
      .all();

  it("books and settles a key test's one request, with no article", async () => {
    native.value = true;
    settings.connection = ANTHROPIC;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'sk-test' };
    // The native POST answers 401: an auth failure, certainly not billed, so the booking is released.
    expect(await testAnalysisKey()).toEqual({ ok: false, kind: 'auth' });
    expect(posts.sent).toHaveLength(1);
    expect(ledger()).toEqual([
      {
        day: localDay(Date.now()),
        provider_id: 'anthropic',
        input_tokens: 0,
        output_tokens: 0,
        reserved_tokens: 0,
        requests: 1,
        articles: 0,
      },
    ]);
  });

  it('books a key test before it is sent', async () => {
    native.value = true;
    settings.connection = ANTHROPIC;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'sk-test' };
    const bookedAtSend: unknown[] = [];
    posts.onSend = () => {
      bookedAtSend.push(ledgerDb.sqlite?.prepare('SELECT reserved_tokens FROM usage_ledger').get());
    };
    await testAnalysisKey();
    expect(bookedAtSend).toHaveLength(1);
    const [{ reserved_tokens: reserved }] = bookedAtSend as { reserved_tokens: number }[];
    // The two sample articles, each with an 8-character hex ref.
    expect(reserved).toBe(
      requestEstimate(
        SAMPLE_ARTICLES.map((article) => ({ ...article, ref: 'abcd1234' })),
        0,
      ),
    );
  });

  it("gives today's and this month's figures and whether the ledger has rows", async () => {
    const now = new Date(2026, 10, 28, 9, 0).getTime();
    expect(await analysisUsage(now)).toEqual({
      today: { articles: 0, tokens: 0, estimated: 0, requests: 0 },
      month: { articles: 0, tokens: 0, estimated: 0, requests: 0 },
      hasRows: false,
    });
    const insert = ledgerDb.sqlite?.prepare(
      'INSERT INTO usage_ledger (day, provider_id, input_tokens, output_tokens, reserved_tokens, requests, articles) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    insert?.run('2026-11-28', 'anthropic', 100, 20, 50, 2, 3);
    insert?.run('2026-11-02', 'openai', 10, 1, 0, 1, 1);
    insert?.run('2026-10-31', 'openai', 999, 9, 0, 1, 9);
    expect(await analysisUsage(now)).toEqual({
      today: { articles: 3, tokens: 170, estimated: 50, requests: 2 },
      month: { articles: 4, tokens: 181, estimated: 50, requests: 3 },
      hasRows: true,
    });
  });
});

describe('the daily cap', () => {
  const spend = (tokens: number) =>
    ledgerDb.sqlite
      ?.prepare(
        'INSERT INTO usage_ledger (day, provider_id, input_tokens, output_tokens, reserved_tokens, requests, articles) VALUES (?, ?, ?, ?, 0, 1, 0)',
      )
      .run(localDay(Date.now()), 'openai', tokens, 0);
  const ledger = () =>
    ledgerDb.sqlite
      ?.prepare('SELECT provider_id, reserved_tokens, requests FROM usage_ledger')
      .all();

  it('refuses a key test over the cap without a request or a booking', async () => {
    native.value = true;
    settings.connection = ANTHROPIC;
    settings.cap = 20_000;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'sk-test' };
    spend(19_990);
    expect(await testAnalysisKey()).toEqual({ ok: false, kind: 'cap' });
    expect(posts.sent).toEqual([]);
    expect(ledger()).toEqual([{ provider_id: 'openai', reserved_tokens: 0, requests: 1 }]);
  });

  it('lets a key test through while its booking fits', async () => {
    native.value = true;
    settings.connection = ANTHROPIC;
    settings.cap = 20_000;
    secret.entry = { origin: 'https://api.anthropic.com', key: 'sk-test' };
    spend(10_000);
    expect(await testAnalysisKey()).toEqual({ ok: false, kind: 'auth' });
    expect(posts.sent).toHaveLength(1);
  });

  it('reads no article while today has no room under the cap', async () => {
    settings.cap = 20_000;
    spend(20_000);
    await requestAnalysis();
    expect(reads.pending).toBe(0);
    settings.cap = 20_001;
    await requestAnalysis();
    expect(reads.pending).toBe(1);
  });

  it('stores the cap, then starts a run without waiting for it', async () => {
    settings.cap = 20_000;
    spend(20_000);
    await setDailyTokenCap(50_000);
    expect(writes.steps).toEqual(['cap:50000']);
    await requestAnalysis();
    expect(reads.pending).toBeGreaterThan(0);
  });

  it('throws when the cap write fails, starting no run', async () => {
    writes.failAt = 'cap:50000';
    await expect(setDailyTokenCap(50_000)).rejects.toThrow();
    expect(settings.cap).toBe(200_000);
  });
});
