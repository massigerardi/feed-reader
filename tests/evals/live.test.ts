import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configsFromEnv, DEFAULT_MAX_TOKENS, maxTokensFromEnv } from '../../evals/liveConfig';
import { nodeHttpPost, type PostRecord, recordingPost } from '../../evals/nodeHttpPost';
import type { HttpPostPort } from '../../src/platform/httpPort';

describe('configsFromEnv', () => {
  it('reads only EVAL_ variables and ignores un-prefixed provider keys', () => {
    expect(
      configsFromEnv({
        ANTHROPIC_API_KEY: 'sk-ambient',
        OPENAI_API_KEY: 'sk-ambient',
        OPENAI_BASE_URL: 'http://localhost:1234/v1',
      }),
    ).toEqual([]);
  });

  it('gives each named provider its default model, and a compatible server its checked base URL', () => {
    expect(
      configsFromEnv({
        EVAL_ANTHROPIC_KEY: 'sk-a',
        EVAL_OPENAI_KEY: 'sk-o',
        EVAL_COMPAT_BASE_URL: 'http://localhost:1234/v1/',
        EVAL_COMPAT_MODEL: 'local-model',
      }),
    ).toEqual([
      { kind: 'anthropic', apiKey: 'sk-a', model: 'claude-haiku-5-5' },
      { kind: 'openai', apiKey: 'sk-o', model: 'gpt-6-luna' },
      {
        kind: 'compatible',
        apiKey: null,
        model: 'local-model',
        baseURL: 'http://localhost:1234/v1',
      },
    ]);
  });

  it('passes the optional compatible key, and skips a server the base URL policy refuses', () => {
    expect(
      configsFromEnv({
        EVAL_COMPAT_BASE_URL: 'https://llm.example/v1',
        EVAL_COMPAT_MODEL: 'm',
        EVAL_COMPAT_KEY: 'k',
      }),
    ).toEqual([{ kind: 'compatible', apiKey: 'k', model: 'm', baseURL: 'https://llm.example/v1' }]);
    for (const url of ['http://llm.example/v1', 'https://user:pw@llm.example/v1', 'ftp://x']) {
      expect(configsFromEnv({ EVAL_COMPAT_BASE_URL: url, EVAL_COMPAT_MODEL: 'm' })).toEqual([]);
    }
    expect(configsFromEnv({ EVAL_COMPAT_BASE_URL: 'https://llm.example/v1' })).toEqual([]);
  });

  it('skips blank keys', () => {
    expect(configsFromEnv({ EVAL_ANTHROPIC_KEY: '  ', EVAL_OPENAI_KEY: '' })).toEqual([]);
  });
});

describe('maxTokensFromEnv', () => {
  it('reads EVAL_MAX_TOKENS as digits, else 1,500,000', () => {
    expect(DEFAULT_MAX_TOKENS).toBe(1_500_000);
    expect(maxTokensFromEnv({})).toBe(DEFAULT_MAX_TOKENS);
    expect(maxTokensFromEnv({ EVAL_MAX_TOKENS: '20000' })).toBe(20_000);
    expect(maxTokensFromEnv({ EVAL_MAX_TOKENS: '1e9' })).toBe(DEFAULT_MAX_TOKENS);
  });
});

describe('recordingPost', () => {
  it('records the URL, JSON body, status, reply and latency, and never a header', async () => {
    const CANARY = 'sk-canary-5d1f0c';
    const inner: HttpPostPort = async () => ({
      ok: true,
      status: 200,
      headers: { 'x-echo': CANARY },
      text: '{"ok":true}',
    });
    const sink: PostRecord[] = [];
    const post = recordingPost(inner, (entry) => sink.push(entry));
    const result = await post({
      url: 'https://api.example/v1/messages',
      headers: { 'x-api-key': CANARY, authorization: `Bearer ${CANARY}` },
      body: '{"model":"m"}',
      readTimeoutMs: 1_000,
    });
    expect(result).toMatchObject({ ok: true, status: 200 });
    expect(sink).toEqual([
      {
        url: 'https://api.example/v1/messages',
        body: { model: 'm' },
        status: 200,
        error: null,
        text: '{"ok":true}',
        latencyMs: expect.any(Number),
      },
    ]);
    expect(JSON.stringify(sink)).not.toContain(CANARY);
  });

  it('records a failure by its code', async () => {
    const sink: PostRecord[] = [];
    const post = recordingPost(
      async () => ({ ok: false, error: 'timeout', sent: true }),
      (entry) => sink.push(entry),
    );
    await post({ url: 'https://api.example/', headers: {}, body: 'not json', readTimeoutMs: 1 });
    expect(sink[0]).toMatchObject({ body: 'not json', status: null, error: 'timeout', text: null });
  });
});

describe('nodeHttpPost', () => {
  let server: Server;
  let base: string;
  let seen: { headers: IncomingHttpHeaders; body: string }[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        seen.push({ headers: req.headers, body });
        if (req.url === '/redirect') {
          res.writeHead(307, { location: '/elsewhere' }).end();
        } else if (req.url === '/slow') {
          setTimeout(() => res.writeHead(200).end('late'), 500);
        } else {
          res.writeHead(200, { 'content-type': 'application/json' }).end('{"reply":1}');
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const options = (path: string, readTimeoutMs = 2_000) => ({
    url: `${base}${path}`,
    headers: { 'content-type': 'text/plain', 'x-api-key': 'k' },
    body: '{"a":1}',
    readTimeoutMs,
  });

  it('posts the body as JSON and returns status, headers and text', async () => {
    seen = [];
    expect(await nodeHttpPost(options('/ok'))).toMatchObject({
      ok: true,
      status: 200,
      headers: { 'content-type': 'application/json' },
      text: '{"reply":1}',
    });
    expect(seen).toEqual([
      {
        headers: expect.objectContaining({ 'content-type': 'application/json', 'x-api-key': 'k' }),
        body: '{"a":1}',
      },
    ]);
  });

  it('follows no redirect and returns the 3xx as its status', async () => {
    seen = [];
    expect(await nodeHttpPost(options('/redirect'))).toMatchObject({ ok: true, status: 307 });
    expect(seen).toHaveLength(1);
  });

  it('aborts at readTimeoutMs as a sent timeout', async () => {
    expect(await nodeHttpPost(options('/slow', 50))).toEqual({
      ok: false,
      error: 'timeout',
      sent: true,
    });
  });

  it('gives a refused connection as a network error that was never sent', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const { port } = closed.address() as AddressInfo;
    await new Promise((resolve) => closed.close(resolve));
    expect(await nodeHttpPost({ ...options(''), url: `http://127.0.0.1:${port}/` })).toEqual({
      ok: false,
      error: 'network',
      sent: false,
    });
  });

  it('gives any other failure as a network error that may have been sent, without throwing', async () => {
    expect(await nodeHttpPost({ ...options(''), url: 'not a url' })).toEqual({
      ok: false,
      error: 'network',
      sent: true,
    });
  });
});
