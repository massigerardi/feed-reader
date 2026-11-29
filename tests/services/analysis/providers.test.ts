import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type BatchOutcome, CLOUD_LIMITS, CUSTOM_LIMITS, SYSTEM_PROMPT } from '../../../src/core';
import { createAnalysisRepo } from '../../../src/data/repos/analysis';
import { createFeedRepo } from '../../../src/data/repos/feeds';
import { createUsageRepo } from '../../../src/data/repos/usage';
import type { HttpPostOptions, HttpPostResult } from '../../../src/platform/httpPort';
import { classifyBatch, cloudProvider } from '../../../src/services/analysis/classifyBatch';
import { createLlmFetch } from '../../../src/services/analysis/llmFetch';
import type { ProviderConfig } from '../../../src/services/analysis/models';
import { runAnalysis } from '../../../src/services/analysis/runAnalysis';
import { createMigratedDatabase } from '../../data/testDatabase';

const KEY = 'sk-canary-7f3a9c';
// A daily cap no test reaches.
const NO_CAP = async () => Number.MAX_SAFE_INTEGER;

const NOW = 1_800_000_000_000;

const ANTHROPIC: ProviderConfig = { kind: 'anthropic', apiKey: KEY, model: 'claude-haiku-5-5' };
const OPENAI: ProviderConfig = { kind: 'openai', apiKey: KEY, model: 'gpt-6-luna' };
const COMPATIBLE: ProviderConfig = {
  kind: 'compatible',
  apiKey: null,
  model: 'local',
  baseURL: 'http://192.168.1.10:11434/v1',
};

type Kind = ProviderConfig['kind'];

// The user message and system prompt of a request body, by provider wire format.
function readRequest(kind: Kind, body: string): { system: string; user: string } {
  const json = JSON.parse(body);
  switch (kind) {
    case 'anthropic':
      return { system: json.system[0].text, user: json.messages[0].content[0].text };
    case 'openai': {
      // Reasoning models take the instructions as a developer message.
      const system = json.input.find(
        (m: { role: string }) => m.role === 'system' || m.role === 'developer',
      );
      const user = json.input.find((m: { role: string }) => m.role === 'user');
      return {
        system: typeof system.content === 'string' ? system.content : system.content[0].text,
        user: user.content[0].text,
      };
    }
    case 'compatible': {
      const user = json.messages.find((m: { role: string }) => m.role === 'user');
      return {
        system: json.messages.find((m: { role: string }) => m.role === 'system').content,
        user: typeof user.content === 'string' ? user.content : user.content[0].text,
      };
    }
  }
}

// A 200 reply carrying `text` as the model's answer, in the provider's wire format.
function reply(kind: Kind, text: string, finish = 'stop'): HttpPostResult {
  const body =
    kind === 'anthropic'
      ? {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          content: [{ type: 'text', text }],
          stop_reason: finish === 'stop' ? 'end_turn' : finish,
          stop_sequence: null,
          usage: { input_tokens: 120, output_tokens: 30 },
        }
      : kind === 'openai'
        ? {
            id: 'resp_1',
            object: 'response',
            created_at: 1_800_000_000,
            model: 'gpt-6-luna',
            status: 'completed',
            incomplete_details: null,
            output: [
              {
                type: 'message',
                id: 'msg_1',
                role: 'assistant',
                status: 'completed',
                content: [{ type: 'output_text', text, annotations: [] }],
              },
            ],
            usage: {
              input_tokens: 120,
              output_tokens: 30,
              input_tokens_details: { cached_tokens: 0 },
              output_tokens_details: { reasoning_tokens: 0 },
            },
          }
        : {
            id: 'chat_1',
            object: 'chat.completion',
            created: 1_800_000_000,
            model: 'local',
            choices: [
              { index: 0, message: { role: 'assistant', content: text }, finish_reason: finish },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
          };
  return {
    ok: true,
    status: 200,
    headers: { 'content-type': 'application/json' },
    text: JSON.stringify(body),
  };
}

// A post that answers every sent article as sport, and records each request.
function answeringPost(kind: Kind, wrap: (json: string) => string = (json) => json) {
  const requests: HttpPostOptions[] = [];
  const post = async (options: HttpPostOptions): Promise<HttpPostResult> => {
    requests.push(options);
    const { articles } = JSON.parse(readRequest(kind, options.body).user);
    const results = articles.map((a: { ref: string }) => ({
      ref: a.ref,
      category: 'sport',
      lang: 'en',
    }));
    return reply(kind, wrap(JSON.stringify({ results })));
  };
  return { post, requests };
}

const ORIGINS: Record<Kind, string> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com',
  compatible: 'http://192.168.1.10:11434',
};

const consoleCalls: unknown[][] = [];

beforeEach(() => {
  consoleCalls.length = 0;
  for (const method of [
    'log',
    'info',
    'warn',
    'error',
    'debug',
    'trace',
    'dir',
    'table',
  ] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      consoleCalls.push(args);
    });
  }
});

afterEach(() => {
  // No console method ever sees the key, whatever the test did.
  expect(JSON.stringify(consoleCalls.map((args) => args.map(String)))).not.toContain(KEY);
  vi.restoreAllMocks();
});

// One followed feed with one stored article, then a run through the provider.
async function classifyStored(provider: ReturnType<typeof cloudProvider>) {
  const { db, sqlite } = await createMigratedDatabase();
  await createFeedRepo(db).insertWithArticles(
    {
      url: 'https://example.com/feed',
      urlKey: 'example.com/feed',
      title: 'Example',
      siteUrl: null,
      favicon: null,
      sourceCountry: 'IT',
    },
    [
      {
        identityKey: 'guid:derby',
        guid: 'derby',
        link: 'https://alice:pw@example.com/derby',
        title: 'Il Milan vince il derby',
        author: null,
        summary: 'Secret summary',
        content: '<p>Secret content</p>',
        publishedAt: NOW - 60_000,
        imageUrl: null,
      },
    ],
    500,
  );
  const result = await runAnalysis({
    provider,
    repo: createAnalysisRepo(db),
    usage: createUsageRepo(db),
    dailyCap: NO_CAP,
    now: () => NOW,
    newRef: () => 'ref1',
    onSaved: () => {},
  });
  const rows = sqlite
    .prepare('SELECT category_key, provider_id, model_id FROM article_classification')
    .all();
  return { result, rows };
}

describe.each([
  ['anthropic', ANTHROPIC],
  ['openai', OPENAI],
  ['compatible', COMPATIBLE],
] as const)('%s through cloudProvider', (kind, config) => {
  it('classifies a stored article over a native POST to the pinned origin', async () => {
    const { post, requests } = answeringPost(kind);
    const provider = cloudProvider(config, post);
    expect(provider).toMatchObject({
      id: kind,
      modelId: config.model,
      limits: kind === 'compatible' ? CUSTOM_LIMITS : CLOUD_LIMITS,
      outputHeadroom: kind === 'compatible' ? 4_000 : 0,
    });
    const { result, rows } = await classifyStored(provider);
    expect(result.kind).toBe('done');
    expect(rows).toEqual([{ category_key: 'sport', provider_id: kind, model_id: config.model }]);
    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect(new URL(request.url).origin).toBe(ORIGINS[kind]);
    expect(request.readTimeoutMs).toBe(kind === 'compatible' ? 180_000 : 60_000);
    expect(request.headers['User-Agent']).toBe('feed-reader');
    expect(Object.keys(request.headers).map((name) => name.toLowerCase())).not.toContain(
      'content-type',
    );

    const { system, user } = readRequest(kind, request.body);
    expect(system).toBe(SYSTEM_PROMPT);
    // Only the ref, the title, the link without userinfo and the feed's country.
    expect(JSON.parse(user)).toEqual({
      articles: [
        {
          ref: 'ref1',
          country: 'IT',
          title: 'Il Milan vince il derby',
          link: 'https://example.com/derby',
        },
      ],
    });
    expect(request.body).not.toContain('Secret');
    expect(request.body).not.toContain('Example');
  });

  it('puts the key only in the auth header', async () => {
    const { post, requests } = answeringPost(kind);
    const outcome = await cloudProvider(config, post).analyze([{ ref: 'r1', title: 'Cup final' }]);
    expect(outcome.ok).toBe(true);
    const [request] = requests;
    expect(request.url).not.toContain(KEY);
    expect(request.body).not.toContain(KEY);
    const withKey = Object.entries(request.headers).filter(([, value]) => value.includes(KEY));
    const names = Object.keys(request.headers).map((name) => name.toLowerCase());
    if (kind === 'anthropic') {
      expect(withKey).toEqual([['x-api-key', KEY]]);
    } else if (kind === 'openai') {
      expect(withKey).toEqual([['authorization', `Bearer ${KEY}`]]);
    } else {
      expect(withKey).toEqual([]);
      expect(names).not.toContain('authorization');
      expect(names).not.toContain('x-api-key');
    }
  });

  it('makes exactly one request on a 429', async () => {
    const requests: HttpPostOptions[] = [];
    const outcome = await cloudProvider(config, async (options) => {
      requests.push(options);
      return { ok: true, status: 429, headers: { 'retry-after': '30' }, text: '{}' };
    }).analyze([{ ref: 'r1', title: 'Cup final' }]);
    expect(requests).toHaveLength(1);
    expect(outcome).toEqual({
      ok: false,
      kind: 'rate-limit',
      usage: null,
      billed: false,
      retryAfterMs: 30_000,
    });
  });
});

describe('request options', () => {
  it('sends store: false and no reasoning on the default OpenAI model', async () => {
    const { post, requests } = answeringPost('openai');
    await cloudProvider(OPENAI, post).analyze([{ ref: 'r1', title: 'Cup final' }]);
    const body = JSON.parse(requests[0].body);
    expect(body.store).toBe(false);
    expect(body.reasoning).toEqual({ effort: 'none' });
    expect(body.temperature).toBe(0);
    expect(body.max_output_tokens).toBe(260);
  });

  it('sends store: false on another OpenAI model too, with the headroom', async () => {
    const { post, requests } = answeringPost('openai');
    await cloudProvider({ ...OPENAI, model: 'gpt-6' }, post).analyze([
      { ref: 'r1', title: 'Cup final' },
    ]);
    const body = JSON.parse(requests[0].body);
    expect(body.store).toBe(false);
    expect(body.reasoning).toBeUndefined();
    expect(body.temperature).toBeUndefined();
    expect(body.max_output_tokens).toBe(4_260);
  });

  it('disables thinking with low effort on the default Anthropic model only', async () => {
    const { post, requests } = answeringPost('anthropic');
    await cloudProvider(ANTHROPIC, post).analyze([{ ref: 'r1', title: 'Cup final' }]);
    await cloudProvider({ ...ANTHROPIC, model: 'claude-sonnet-5-5' }, post).analyze([
      { ref: 'r1', title: 'Cup final' },
    ]);
    const [first, second] = requests.map((request) => JSON.parse(request.body));
    expect(first.thinking).toEqual({ type: 'disabled' });
    expect(first.output_config.effort).toBe('low');
    expect(first.max_tokens).toBe(260);
    expect(second.thinking).toBeUndefined();
    expect(second.output_config.effort).toBeUndefined();
    expect(second.max_tokens).toBe(4_260);
  });

  it('asks a compatible server for a JSON schema at temperature 0 by default', async () => {
    const { post, requests } = answeringPost('compatible');
    await cloudProvider(COMPATIBLE, post).analyze([{ ref: 'r1', title: 'Cup final' }]);
    const body = JSON.parse(requests[0].body);
    expect(body.response_format.type).toBe('json_schema');
    expect(body.temperature).toBe(0);
    expect(body.max_tokens).toBe(4_260);
    expect(body.tools).toBeUndefined();
    expect(body.stream).toBeFalsy();
  });

  it('sends a compatible key as a bearer token', async () => {
    const { post, requests } = answeringPost('compatible');
    await cloudProvider({ ...COMPATIBLE, apiKey: KEY }, post).analyze([
      { ref: 'r1', title: 'Cup final' },
    ]);
    expect(requests[0].headers.authorization).toBe(`Bearer ${KEY}`);
  });
});

describe('compatible replies', () => {
  it('parses a fenced reply', async () => {
    const { post } = answeringPost('compatible', (json) => `\`\`\`json\n${json}\n\`\`\``);
    const outcome = await cloudProvider(COMPATIBLE, post).analyze([
      { ref: 'r1', title: 'Cup final' },
    ]);
    expect(outcome).toMatchObject({
      ok: true,
      results: [{ ref: 'r1', category: 'sport', lang: 'en' }],
      missing: [],
      usage: { input: 120, output: 30 },
    });
  });

  it('parses the outermost object of a text-mode reply, sending no response format', async () => {
    const { post, requests } = answeringPost(
      'compatible',
      (json) => `Here you go: ${json} Hope it helps.`,
    );
    const outcome = await cloudProvider({ ...COMPATIBLE, jsonMode: 'text' }, post).analyze([
      { ref: 'r1', title: 'Cup final' },
    ]);
    expect(JSON.parse(requests[0].body).response_format).toBeUndefined();
    expect(outcome).toMatchObject({ ok: true, results: [{ ref: 'r1', category: 'sport' }] });
  });

  it('counts unsent refs as rejected and unknown categories as coerced', async () => {
    const post = async (): Promise<HttpPostResult> =>
      reply(
        'compatible',
        JSON.stringify({
          results: [
            { ref: 'r1', category: 'gossip', lang: 'en' },
            { ref: 'zz', category: 'sport', lang: 'en' },
          ],
        }),
      );
    const outcome = await cloudProvider(COMPATIBLE, post).analyze([
      { ref: 'r1', title: 'A' },
      { ref: 'r2', title: 'B' },
    ]);
    expect(outcome).toMatchObject({
      ok: true,
      results: [{ ref: 'r1', category: 'other' }],
      missing: ['r2'],
      rejected: 1,
      coerced: 1,
    });
  });
});

const ARTICLES = [{ ref: 'r1', title: 'Cup final' }];

function status(code: number, text = '{}', headers: Record<string, string> = {}) {
  return async (): Promise<HttpPostResult> => ({ ok: true, status: code, headers, text });
}

async function outcomeOf(
  post: (options: HttpPostOptions) => Promise<HttpPostResult>,
  config: ProviderConfig = OPENAI,
): Promise<BatchOutcome> {
  return cloudProvider(config, post).analyze(ARTICLES);
}

describe('failure mapping', () => {
  it.each([
    [401, 'auth', false],
    [403, 'auth', false],
    [402, 'quota', false],
    [529, 'rate-limit', false],
    [500, 'server', true],
    [502, 'server', true],
    [503, 'server', true],
    [400, 'bad-request', false],
    [404, 'bad-request', false],
    [413, 'bad-request', false],
    [422, 'bad-request', false],
  ] as const)('maps %i to %s, billed %s', async (code, kind, billed) => {
    for (const config of [ANTHROPIC, OPENAI, COMPATIBLE]) {
      expect(await outcomeOf(status(code), config)).toEqual({
        ok: false,
        kind,
        usage: null,
        billed,
      });
    }
  });

  it('maps a 429 with the no-credit marker to quota, not billed', async () => {
    for (const text of [
      '{"error":{"code":"insufficient_quota","message":"You exceeded your quota"}}',
      '{"type":"error","error":{"message":"Your credit balance is too low"}}',
    ]) {
      expect(await outcomeOf(status(429, text))).toEqual({
        ok: false,
        kind: 'quota',
        usage: null,
        billed: false,
      });
    }
  });

  it('maps another 429 to rate-limit with its retry-after, not billed', async () => {
    expect(await outcomeOf(status(429, '{}', { 'retry-after': '120' }))).toEqual({
      ok: false,
      kind: 'rate-limit',
      usage: null,
      billed: false,
      retryAfterMs: 120_000,
    });
    expect(await outcomeOf(status(429))).toEqual({
      ok: false,
      kind: 'rate-limit',
      usage: null,
      billed: false,
    });
  });

  it.each([
    ['network', false],
    ['network', true],
    ['timeout', false],
    ['timeout', true],
  ] as const)(
    'maps a transport %s with sent %s to the same kind, billed as sent',
    async (error, sent) => {
      expect(await outcomeOf(async () => ({ ok: false, error, sent }))).toEqual({
        ok: false,
        kind: error,
        usage: null,
        billed: sent,
      });
    },
  );

  it.each([301, 302, 307, 308])('maps a %i to redirect, not billed', async (code) => {
    expect(await outcomeOf(status(code, '', { location: 'https://evil.example/' }))).toEqual({
      ok: false,
      kind: 'redirect',
      usage: null,
      billed: false,
    });
  });

  it('maps a request to another origin to bad-request, not billed, without posting', async () => {
    const post = vi.fn(status(200));
    const provider = createOpenAICompatible({
      name: 'custom',
      baseURL: 'https://elsewhere.example/v1',
      fetch: createLlmFetch('https://api.example.com', 60_000, post),
    });
    const outcome = await classifyBatch(
      { model: provider.chatModel('m'), outputHeadroom: 0 },
      ARTICLES,
      'json_schema',
    );
    expect(outcome).toEqual({ ok: false, kind: 'bad-request', usage: null, billed: false });
    expect(post).not.toHaveBeenCalled();
  });

  it('maps a length finish to truncated, billed', async () => {
    expect(
      await outcomeOf(async () => reply('compatible', '{"results":[', 'length'), COMPATIBLE),
    ).toEqual({ ok: false, kind: 'truncated', usage: { input: 120, output: 30 }, billed: true });
    expect(
      await outcomeOf(async () => reply('anthropic', '{"results":[', 'max_tokens'), ANTHROPIC),
    ).toMatchObject({ ok: false, kind: 'truncated', billed: true });
  });

  it('maps a content-filter finish to refused, billed', async () => {
    expect(
      await outcomeOf(async () => reply('compatible', 'No.', 'content_filter'), COMPATIBLE),
    ).toEqual({ ok: false, kind: 'refused', usage: { input: 120, output: 30 }, billed: true });
  });

  it.each([
    ['empty', ''],
    ['non-JSON', 'I cannot classify these articles.'],
    ['not an envelope', '{"items":[]}'],
  ])('maps %s text to invalid-output, billed', async (_name, text) => {
    for (const config of [ANTHROPIC, OPENAI, COMPATIBLE]) {
      const kind = config.kind;
      expect(await outcomeOf(async () => reply(kind, text), config)).toMatchObject({
        ok: false,
        kind: 'invalid-output',
        billed: true,
      });
    }
    expect(
      await outcomeOf(async () => reply('compatible', text), { ...COMPATIBLE, jsonMode: 'text' }),
    ).toMatchObject({ ok: false, kind: 'invalid-output', billed: true });
  });

  it('maps anything else to unknown, billed', async () => {
    expect(
      await outcomeOf(async () => {
        throw new Error(`unexpected ${KEY}`);
      }),
    ).toEqual({ ok: false, kind: 'unknown', usage: null, billed: true });
  });

  it('never returns provider text or the key', async () => {
    const text = `{"error":{"message":"bad key ${KEY} from https://api.openai.com/v1/responses"}}`;
    for (const code of [400, 401, 429, 500]) {
      const outcome = await outcomeOf(status(code, text, { 'x-echo': KEY }));
      expect(JSON.stringify(outcome)).not.toMatch(/bad key|sk-canary|https:/);
    }
  });
});
