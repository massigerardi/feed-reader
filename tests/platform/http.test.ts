import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  CapacitorHttp: { request },
}));

const { http } = await import('../../src/platform/http');
const { ACCEPT_HTML } = await import('../../src/platform/httpPort');

const MAX = 1000;
const base64 = (text: string) => Buffer.from(text).toString('base64');

function response(status: number, data: unknown, headers: Record<string, string> = {}, url = '') {
  return { status, data, headers, url };
}

beforeEach(() => {
  request.mockReset();
});

describe('native HTTP adapter', () => {
  it('requests bytes with timeouts and a feed Accept header', async () => {
    request.mockResolvedValue(response(200, base64('<rss/>'), {}, 'https://example.com/feed'));
    await http.get('https://example.com/feed', { maxBytes: MAX });
    expect(request).toHaveBeenCalledWith({
      method: 'GET',
      url: 'https://example.com/feed',
      headers: { Accept: expect.stringContaining('application/rss+xml') },
      responseType: 'arraybuffer',
      connectTimeout: 15_000,
      readTimeout: 15_000,
    });
  });

  it('sends only the given Accept header for an article page', async () => {
    request.mockResolvedValue(response(200, base64('<html/>'), {}, 'https://example.com/post'));
    await http.get('https://example.com/post', { maxBytes: MAX, accept: ACCEPT_HTML });
    expect(request).toHaveBeenCalledWith({
      method: 'GET',
      url: 'https://example.com/post',
      headers: { Accept: ACCEPT_HTML },
      responseType: 'arraybuffer',
      connectTimeout: 15_000,
      readTimeout: 15_000,
    });
    expect(Object.keys(request.mock.calls[0][0].headers)).toEqual(['Accept']);
  });

  it('keeps the page Accept header on every redirect hop', async () => {
    request
      .mockResolvedValueOnce(
        response(301, '', { Location: 'https://example.com/post' }, 'http://example.com/post'),
      )
      .mockResolvedValueOnce(response(200, base64('<html/>'), {}, 'https://example.com/post'));
    await http.get('http://example.com/post', { maxBytes: MAX, accept: ACCEPT_HTML });
    expect(request.mock.calls.map((call) => call[0].headers)).toEqual([
      { Accept: ACCEPT_HTML },
      { Accept: ACCEPT_HTML },
    ]);
  });

  it('decodes the base64 body and reports the final URL and content type', async () => {
    request.mockResolvedValue(
      response(
        200,
        `${base64('<rss>café</rss>').slice(0, 8)}\n${base64('<rss>café</rss>').slice(8)}`,
        { 'Content-Type': 'application/rss+xml; charset=utf-8' },
        'https://example.com/final',
      ),
    );
    const result = await http.get('https://example.com/feed', { maxBytes: MAX });
    expect(result).toEqual({
      ok: true,
      status: 200,
      url: 'https://example.com/final',
      contentType: 'application/rss+xml; charset=utf-8',
      body: new Uint8Array(Buffer.from('<rss>café</rss>')),
    });
  });

  it('reports a failed request as a network error', async () => {
    request.mockRejectedValue(new Error('UnknownHostException'));
    expect(await http.get('https://example.invalid/feed', { maxBytes: MAX })).toEqual({
      ok: false,
      error: 'network',
    });
  });

  it('rejects a body over maxBytes and accepts one of exactly maxBytes', async () => {
    request.mockResolvedValue(response(200, base64('a'.repeat(MAX + 1))));
    expect(await http.get('https://example.com/big', { maxBytes: MAX })).toEqual({
      ok: false,
      error: 'too-large',
    });
    request.mockResolvedValue(response(200, base64('a'.repeat(MAX))));
    const exact = await http.get('https://example.com/exact', { maxBytes: MAX });
    expect(exact.ok && exact.body.length).toBe(MAX);
  });

  it('returns an error status with an empty body, since error bodies arrive as text', async () => {
    request.mockResolvedValue(response(404, 'Not Found', {}, 'https://example.com/missing'));
    expect(await http.get('https://example.com/missing', { maxBytes: MAX })).toEqual({
      ok: true,
      status: 404,
      url: 'https://example.com/missing',
      contentType: null,
      body: new Uint8Array(),
    });
  });

  it('follows a redirect between http and https', async () => {
    request
      .mockResolvedValueOnce(
        response(301, '', { Location: 'https://example.com/feed' }, 'http://example.com/feed'),
      )
      .mockResolvedValueOnce(response(200, base64('<rss/>'), {}, 'https://example.com/feed'));
    const result = await http.get('http://example.com/feed', { maxBytes: MAX });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][0].url).toBe('https://example.com/feed');
    expect(result).toMatchObject({ ok: true, status: 200, url: 'https://example.com/feed' });
  });

  it('refuses a redirect from https down to http as a network error', async () => {
    request.mockResolvedValue(
      response(301, '', { Location: 'http://example.com/feed' }, 'https://example.com/feed'),
    );
    expect(await http.get('https://example.com/feed', { maxBytes: MAX })).toEqual({
      ok: false,
      error: 'network',
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each(['file:///etc/hosts', 'content://com.example/feed', 'javascript:alert(1)'])(
    'does not follow a redirect to %s',
    async (location) => {
      request.mockResolvedValue(
        response(302, '', { Location: location }, 'https://example.com/feed'),
      );
      const result = await http.get('https://example.com/feed', { maxBytes: MAX });
      expect(request).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        ok: true,
        status: 302,
        url: 'https://example.com/feed',
        contentType: null,
        body: new Uint8Array(),
      });
    },
  );

  it('reports a body that is not valid base64 as a network error', async () => {
    request.mockResolvedValue(response(200, 'not*base64!', {}, 'https://example.com/feed'));
    expect(await http.get('https://example.com/feed', { maxBytes: MAX })).toEqual({
      ok: false,
      error: 'network',
    });
  });

  it('stops following redirects after five hops', async () => {
    request.mockResolvedValue(response(302, '', { location: '/loop' }, 'https://example.com/loop'));
    const result = await http.get('https://example.com/loop', { maxBytes: MAX });
    expect(request).toHaveBeenCalledTimes(6);
    expect(result).toMatchObject({ ok: true, status: 302 });
  });
});
