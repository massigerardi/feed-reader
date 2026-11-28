import { describe, expect, it, vi } from 'vitest';
import type { HttpPostOptions, HttpPostResult } from '../../../src/platform/httpPort';
import { createLlmFetch, LlmTransportError } from '../../../src/services/analysis/llmFetch';

const ORIGIN = 'https://api.example.com';
const KEY = 'sk-canary-91be';
const BODY = '{"prompt":"canary-article-title"}';

function ok(status = 200, headers: Record<string, string> = {}, text = '{"a":1}') {
  return vi.fn(
    async (_options: HttpPostOptions): Promise<HttpPostResult> => ({
      ok: true,
      status,
      headers,
      text,
    }),
  );
}

const init = (extra: RequestInit = {}): RequestInit => ({
  method: 'POST',
  headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
  body: BODY,
  ...extra,
});

// The error a call throws, checked to carry no URL, header value, body or native message.
async function thrown(promise: Promise<unknown>): Promise<LlmTransportError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(LlmTransportError);
  const text = `${String(error)} ${(error as Error).message} ${JSON.stringify(error)}`;
  expect(text).not.toMatch(/sk-canary|canary-article|native-canary|example\.com|https?:/);
  return error as LlmTransportError;
}

describe('createLlmFetch', () => {
  it('refuses another origin, scheme or port without posting', async () => {
    const post = ok();
    const llmFetch = createLlmFetch(ORIGIN, 60_000, post);
    for (const url of [
      'https://evil.example/v1/messages',
      'http://api.example.com/v1/messages',
      'https://api.example.com:8443/v1/messages',
      'https://api.example.com.evil.example/v1',
      'not a url',
    ]) {
      const error = await thrown(llmFetch(url, init()));
      expect(error).toMatchObject({ kind: 'blocked-url', sent: false });
    }
    expect(post).not.toHaveBeenCalled();
  });

  it('refuses any method but POST without posting', async () => {
    const post = ok();
    const llmFetch = createLlmFetch(ORIGIN, 60_000, post);
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const error = await thrown(llmFetch(`${ORIGIN}/v1`, init({ method })));
      expect(error).toMatchObject({ kind: 'blocked-url', sent: false });
    }
    expect(post).not.toHaveBeenCalled();
  });

  it('accepts the default port written out', async () => {
    const post = ok();
    await createLlmFetch(ORIGIN, 60_000, post)('https://api.example.com:443/v1', init());
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('honours an already-aborted signal', async () => {
    const post = ok();
    const controller = new AbortController();
    controller.abort();
    await expect(
      createLlmFetch(ORIGIN, 60_000, post)(`${ORIGIN}/v1`, init({ signal: controller.signal })),
    ).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
  });

  it("drops the SDK's user-agent and content-type and names the app instead", async () => {
    const post = ok();
    await createLlmFetch(
      ORIGIN,
      45_000,
      post,
    )(
      `${ORIGIN}/v1/messages`,
      init({
        headers: {
          'User-Agent': 'ai-sdk/7 Mozilla/5.0 (Linux; Android 16; Pixel 11)',
          'Content-Type': 'application/json',
          'x-api-key': KEY,
        },
      }),
    );
    expect(post).toHaveBeenCalledWith({
      url: `${ORIGIN}/v1/messages`,
      headers: { 'x-api-key': KEY, 'User-Agent': 'feed-reader' },
      body: BODY,
      readTimeoutMs: 45_000,
    });
  });

  it('requires a string body', async () => {
    const post = ok();
    await expect(
      createLlmFetch(ORIGIN, 60_000, post)(`${ORIGIN}/v1`, init({ body: new Uint8Array([1]) })),
    ).rejects.toThrow(TypeError);
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    ['network', false],
    ['network', true],
    ['timeout', true],
  ] as const)('maps a %s failure, sent %s', async (error, sent) => {
    const post = async (): Promise<HttpPostResult> => ({ ok: false, error, sent });
    const result = await thrown(createLlmFetch(ORIGIN, 60_000, post)(`${ORIGIN}/v1`, init()));
    expect(result).toMatchObject({ kind: error, sent });
  });

  it.each([300, 301, 302, 303, 304, 307, 308])('gives redirect for a %i', async (status) => {
    const post = ok(status, { location: 'https://native-canary.example/' }, 'native-canary');
    const error = await thrown(createLlmFetch(ORIGIN, 60_000, post)(`${ORIGIN}/v1`, init()));
    expect(error).toMatchObject({ kind: 'redirect', sent: true });
  });

  it.each([0, 101, 199, 600])('gives network for status %i', async (status) => {
    const error = await thrown(createLlmFetch(ORIGIN, 60_000, ok(status))(`${ORIGIN}/v1`, init()));
    expect(error).toMatchObject({ kind: 'network', sent: true });
  });

  it('returns the reply without length or encoding headers', async () => {
    const post = ok(
      400,
      {
        'Content-Type': 'application/json',
        'Content-Length': '999',
        'Content-Encoding': 'gzip',
        'Transfer-Encoding': 'chunked',
        'retry-after': '5',
      },
      '{"error":"bad"}',
    );
    const response = await createLlmFetch(ORIGIN, 60_000, post)(`${ORIGIN}/v1`, init());
    expect(response.status).toBe(400);
    expect(await response.text()).toBe('{"error":"bad"}');
    expect([...response.headers.keys()].sort()).toEqual(['content-type', 'retry-after']);
  });

  it('gives an empty body for a 204', async () => {
    const response = await createLlmFetch(ORIGIN, 60_000, ok(204, {}, ''))(`${ORIGIN}/v1`, init());
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
  });

  it('names only the kind in its message', () => {
    expect(new LlmTransportError('timeout', true).message).toBe('timeout');
  });
});
