import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
const native = vi.hoisted(() => ({ value: true }));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.value },
  CapacitorHttp: { request },
}));

// http.ts picks its adapter when it loads.
async function load(isNative: boolean) {
  native.value = isNative;
  vi.resetModules();
  return (await import('../../src/platform/http')).httpPost;
}

const OPTIONS = {
  url: 'https://api.example.com/v1/messages',
  headers: { 'x-api-key': 'sk-canary', 'User-Agent': 'feed-reader' },
  body: '{"model":"m"}',
  readTimeoutMs: 60_000,
};

beforeEach(() => {
  request.mockReset();
});

describe('native POST adapter', () => {
  it('posts the body as JSON text, follows no redirect and uses the given read timeout', async () => {
    const httpPost = await load(true);
    request.mockResolvedValue({ status: 200, data: '{"ok":true}', headers: { a: 'b' } });
    const result = await httpPost(OPTIONS);
    expect(request).toHaveBeenCalledWith({
      method: 'POST',
      url: OPTIONS.url,
      headers: {
        'x-api-key': 'sk-canary',
        'User-Agent': 'feed-reader',
        'Content-Type': 'application/json',
      },
      data: '{"model":"m"}',
      responseType: 'text',
      disableRedirects: true,
      connectTimeout: 15_000,
      readTimeout: 60_000,
    });
    expect(result).toEqual({ ok: true, status: 200, headers: { a: 'b' }, text: '{"ok":true}' });
  });

  it('gives JSON data that arrives parsed back as text', async () => {
    const httpPost = await load(true);
    request.mockResolvedValue({ status: 429, data: { error: { type: 'rate' } }, headers: {} });
    expect(await httpPost(OPTIONS)).toEqual({
      ok: true,
      status: 429,
      headers: {},
      text: '{"error":{"type":"rate"}}',
    });
  });

  it('hands a redirect back as it is', async () => {
    const httpPost = await load(true);
    request.mockResolvedValue({ status: 302, data: '', headers: { Location: 'https://x/' } });
    expect(await httpPost(OPTIONS)).toMatchObject({ ok: true, status: 302 });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['SocketTimeoutException', 'timeout', true],
    ['UnknownHostException', 'network', false],
    ['ConnectException', 'network', false],
    ['SSLHandshakeException', 'network', false],
    ['SocketException', 'network', true],
    [undefined, 'network', true],
  ])('maps a native %s to %s, sent %s', async (code, error, sent) => {
    const httpPost = await load(true);
    request.mockRejectedValue(
      Object.assign(new Error(`failed for ${OPTIONS.url} sk-canary`), { code }),
    );
    const result = await httpPost(OPTIONS);
    expect(result).toEqual({ ok: false, error, sent });
    expect(JSON.stringify(result)).not.toMatch(/sk-canary|https:/);
  });

  it('logs nothing', async () => {
    const httpPost = await load(true);
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    request.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'ConnectException' }));
    await httpPost(OPTIONS);
    request.mockResolvedValueOnce({ status: 200, data: '{}', headers: {} });
    await httpPost(OPTIONS);
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});

describe('browser POST adapter', () => {
  it('makes no request and reports it was never sent', async () => {
    const httpPost = await load(false);
    expect(await httpPost(OPTIONS)).toEqual({ ok: false, error: 'network', sent: false });
    expect(request).not.toHaveBeenCalled();
  });
});
