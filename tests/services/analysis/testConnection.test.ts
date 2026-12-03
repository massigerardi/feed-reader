import { beforeEach, describe, expect, it } from 'vitest';
import {
  type AnalysisProvider,
  type BatchOutcome,
  CUSTOM_LIMITS,
  type JsonMode,
  type PromptArticle,
  requestEstimate,
} from '../../../src/core';
import { createUsageRepo, localDay, type UsageRepo } from '../../../src/data/repos/usage';
import {
  SAMPLE_ARTICLES,
  type TestDeps,
  testConnection,
} from '../../../src/services/analysis/testConnection';
import { createMigratedDatabase } from '../../data/testDatabase';

const NOW = new Date(2026, 10, 28, 9, 0).getTime();
const DAY = localDay(NOW);
const HEADROOM = 40;

// What the provider answers in each mode: every sent ref, none or only the first, or a failure.
type Answer = 'all' | 'none' | 'first' | Exclude<BatchOutcome, { ok: true }>['kind'];

let usage: UsageRepo;
let sqlite: Awaited<ReturnType<typeof createMigratedDatabase>>['sqlite'];
// Each request as the provider saw it, with the mode it was built for and the booking at send time.
let sent: { jsonMode: JsonMode; articles: readonly PromptArticle[]; reserved: number }[];
let refCount: number;

beforeEach(async () => {
  const database = await createMigratedDatabase();
  sqlite = database.sqlite;
  usage = createUsageRepo(database.db);
  sent = [];
  refCount = 0;
});

const reservedNow = () =>
  (sqlite.prepare('SELECT reserved_tokens FROM usage_ledger').get() as { reserved_tokens: number })
    .reserved_tokens;

const ledger = () =>
  sqlite
    .prepare(
      'SELECT day, provider_id, input_tokens, output_tokens, reserved_tokens, requests, articles FROM usage_ledger',
    )
    .all();

function fakeProvider(jsonMode: JsonMode, answer: Answer): AnalysisProvider {
  return {
    id: 'compatible',
    modelId: 'local',
    limits: CUSTOM_LIMITS,
    outputHeadroom: HEADROOM,
    async analyze(articles) {
      sent.push({ jsonMode, articles, reserved: reservedNow() });
      if (answer === 'all' || answer === 'none' || answer === 'first') {
        const refs = articles.map((article) => article.ref);
        const answered = answer === 'all' ? refs : answer === 'first' ? refs.slice(0, 1) : [];
        return {
          ok: true,
          results: answered.map((ref) => ({ ref, category: 'sport', lang: 'en', verdicts: [] })),
          missing: refs.filter((ref) => !answered.includes(ref)),
          rejected: 0,
          coerced: 0,
          usage: { input: 100, output: 20 },
        };
      }
      const billed = answer !== 'bad-request' && answer !== 'auth';
      return { ok: false, kind: answer, billed, usage: billed ? { input: 100, output: 0 } : null };
    },
  };
}

function deps(answers: Partial<Record<JsonMode, Answer>>, dailyCap = 200_000): TestDeps {
  return {
    providerFor: async (jsonMode) => fakeProvider(jsonMode, answers[jsonMode] ?? 'all'),
    usage,
    dailyCap: async () => dailyCap,
    newRef: () => {
      refCount += 1;
      return `ref${refCount}`;
    },
    now: () => NOW,
  };
}

const modes = () => sent.map((request) => request.jsonMode);

describe('the samples', () => {
  it('are two hand-written English articles on example.com, a cup and an election', () => {
    expect(SAMPLE_ARTICLES).toHaveLength(2);
    expect(SAMPLE_ARTICLES[0].title.toLowerCase()).toContain('cup');
    expect(SAMPLE_ARTICLES[1].title.toLowerCase()).toContain('election');
    for (const article of SAMPLE_ARTICLES) {
      expect(article.link).toMatch(/^https:\/\/example\.com\//);
    }
  });

  it('get fresh refs on every request', async () => {
    await testConnection('compatible', deps({ json_schema: 'none', json_object: 'none' }));
    expect(sent.map((request) => request.articles)).toEqual([
      SAMPLE_ARTICLES.map((article, i) => ({ ...article, ref: `ref${i + 1}` })),
      SAMPLE_ARTICLES.map((article, i) => ({ ...article, ref: `ref${i + 3}` })),
      SAMPLE_ARTICLES.map((article, i) => ({ ...article, ref: `ref${i + 5}` })),
    ]);
  });
});

describe('the pass rule', () => {
  it('passes a named provider when both refs come back, with no mode', async () => {
    expect(await testConnection('anthropic', deps({}))).toEqual({ ok: true });
    expect(sent).toHaveLength(1);
  });

  it('passes a compatible server with the mode that worked', async () => {
    expect(await testConnection('compatible', deps({}))).toEqual({
      ok: true,
      jsonMode: 'json_schema',
    });
  });

  it('counts a reply that misses either ref as unusable', async () => {
    for (const answer of ['none', 'first'] as const) {
      expect(await testConnection('openai', deps({ json_schema: answer }))).toEqual({
        ok: false,
        kind: 'unusable',
      });
    }
  });
});

describe('the failure mapping', () => {
  it('maps invalid output and a truncated reply to unusable, and passes the rest through', async () => {
    for (const [answer, kind] of [
      ['invalid-output', 'unusable'],
      ['truncated', 'unusable'],
      ['auth', 'auth'],
      ['quota', 'quota'],
      ['rate-limit', 'rate-limit'],
      ['bad-request', 'bad-request'],
      ['redirect', 'redirect'],
      ['network', 'network'],
      ['timeout', 'timeout'],
      ['server', 'server'],
      ['refused', 'refused'],
      ['unknown', 'unknown'],
    ] as const) {
      expect(await testConnection('anthropic', deps({ json_schema: answer }))).toEqual({
        ok: false,
        kind,
      });
    }
  });

  it('gives a null kind with no request or booking when no provider can be built', async () => {
    const result = await testConnection('compatible', {
      ...deps({}),
      providerFor: async () => null,
    });
    expect(result).toEqual({ ok: false, kind: null });
    expect(ledger()).toEqual([]);
  });
});

describe('the ladder', () => {
  it('tries json_schema, then json_object, then text after rejected requests', async () => {
    const result = await testConnection(
      'compatible',
      deps({ json_schema: 'bad-request', json_object: 'bad-request' }),
    );
    expect(result).toEqual({ ok: true, jsonMode: 'text' });
    expect(modes()).toEqual(['json_schema', 'json_object', 'text']);
  });

  it('moves on after invalid output or a missing ref, and gives the last failure', async () => {
    const result = await testConnection(
      'compatible',
      deps({ json_schema: 'invalid-output', json_object: 'first', text: 'none' }),
    );
    expect(result).toEqual({ ok: false, kind: 'unusable' });
    expect(modes()).toEqual(['json_schema', 'json_object', 'text']);
  });

  it('ends with the last attempt after three rejected requests', async () => {
    const result = await testConnection(
      'compatible',
      deps({ json_schema: 'bad-request', json_object: 'bad-request', text: 'bad-request' }),
    );
    expect(result).toEqual({ ok: false, kind: 'bad-request' });
    expect(sent).toHaveLength(3);
  });

  it('stops at any other failure, a truncated reply too', async () => {
    for (const answer of ['auth', 'truncated', 'timeout', 'server', 'refused'] as const) {
      sent = [];
      await testConnection('compatible', deps({ json_schema: answer }));
      expect(modes()).toEqual(['json_schema']);
    }
  });

  it('gives a named provider exactly one attempt, whatever it fails with', async () => {
    for (const answer of ['bad-request', 'invalid-output', 'none'] as const) {
      sent = [];
      await testConnection('openai', deps({ json_schema: answer }));
      expect(sent).toHaveLength(1);
    }
  });
});

describe('the bookings', () => {
  const estimate = requestEstimate(
    SAMPLE_ARTICLES.map((article) => ({ ...article, ref: 'ref1' })),
    HEADROOM,
  );

  it('reserves every attempt before it is sent and settles it with no article', async () => {
    await testConnection('compatible', deps({ json_schema: 'bad-request', json_object: 'none' }));
    // The first was unbilled and released; the other two reported their usage.
    expect(sent.map((request) => request.reserved)).toEqual([estimate, estimate, estimate]);
    expect(ledger()).toEqual([
      {
        day: DAY,
        provider_id: 'compatible',
        input_tokens: 200,
        output_tokens: 40,
        reserved_tokens: 0,
        requests: 3,
        articles: 0,
      },
    ]);
  });

  it('keeps the estimate of a billed failure with no usage', async () => {
    await testConnection('anthropic', {
      ...deps({}),
      providerFor: async () => ({
        ...fakeProvider('json_schema', 'all'),
        analyze: async () => ({ ok: false, kind: 'timeout', billed: true, usage: null }),
      }),
    });
    expect(ledger()).toMatchObject([{ reserved_tokens: estimate, requests: 1, articles: 0 }]);
  });

  it('returns cap with no request when the booking does not fit', async () => {
    expect(await testConnection('anthropic', deps({}, estimate - 1))).toEqual({
      ok: false,
      kind: 'cap',
    });
    expect(sent).toEqual([]);
    expect(ledger()).toEqual([]);
  });

  it('stops the ladder at a refused booking', async () => {
    // Room for exactly one attempt: the first reply's usage leaves no room for the second.
    const result = await testConnection(
      'compatible',
      deps({ json_schema: 'invalid-output' }, estimate + 50),
    );
    expect(result).toEqual({ ok: false, kind: 'cap' });
    expect(modes()).toEqual(['json_schema']);
    expect(ledger()).toMatchObject([{ input_tokens: 100, reserved_tokens: 0, requests: 1 }]);
  });
});
