import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webHttp } from '../../src/platform/httpWeb';

const FIXTURES_DIR = new URL('../../fixtures/feeds/', import.meta.url);

// Plays the dev server's /__fixtures/ route.
const fetchFixture = vi.fn(async (path: string) => {
  const name = decodeURIComponent(path.replace('/__fixtures/', ''));
  try {
    return new Response(readFileSync(new URL(name, FIXTURES_DIR)));
  } catch {
    return new Response(null, { status: 404 });
  }
});

beforeEach(() => {
  vi.stubGlobal('fetch', fetchFixture);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchFixture.mockClear();
});

const MAX = 5 * 1024 * 1024;

describe('web HTTP stand-in', () => {
  it('serves fixture bytes with a content type from the extension', async () => {
    const result = await webHttp.get('https://fixtures.local/rss2-utf8-content.xml', {
      maxBytes: MAX,
    });
    expect(fetchFixture).toHaveBeenCalledWith('/__fixtures/rss2-utf8-content.xml');
    expect(result).toEqual({
      ok: true,
      status: 200,
      url: 'https://fixtures.local/rss2-utf8-content.xml',
      contentType: 'application/xml',
      body: new Uint8Array(readFileSync(new URL('rss2-utf8-content.xml', FIXTURES_DIR))),
    });
  });

  it('infers HTML and ICO content types', async () => {
    const page = await webHttp.get('https://fixtures.local/not-a-feed.html', { maxBytes: MAX });
    const icon = await webHttp.get('https://fixtures.local/favicon.ico', { maxBytes: MAX });
    expect(page.ok && page.contentType).toBe('text/html');
    expect(icon.ok && icon.contentType).toBe('image/x-icon');
  });

  it('returns 404 for a missing fixture', async () => {
    expect(await webHttp.get('https://fixtures.local/missing.xml', { maxBytes: MAX })).toEqual({
      ok: true,
      status: 404,
      url: 'https://fixtures.local/missing.xml',
      contentType: null,
      body: new Uint8Array(),
    });
  });

  it('keeps the status of a fixture answered with a server error', async () => {
    fetchFixture.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(
      await webHttp.get('https://fixtures.local/rss2-utf8-content.xml', { maxBytes: MAX }),
    ).toEqual({
      ok: true,
      status: 503,
      url: 'https://fixtures.local/rss2-utf8-content.xml',
      contentType: null,
      body: new Uint8Array(),
    });
  });

  it('fails every other URL as a network error without fetching', async () => {
    for (const url of [
      'https://example.com/feed.xml',
      'http://fixtures.local/rss2-utf8-content.xml',
      'https://example.invalid/feed.xml',
    ]) {
      expect(await webHttp.get(url, { maxBytes: MAX })).toEqual({ ok: false, error: 'network' });
    }
    expect(fetchFixture).not.toHaveBeenCalled();
  });

  it('applies the size cap', async () => {
    const size = readFileSync(new URL('favicon.ico', FIXTURES_DIR)).length;
    const url = 'https://fixtures.local/favicon.ico';
    expect(await webHttp.get(url, { maxBytes: size - 1 })).toEqual({
      ok: false,
      error: 'too-large',
    });
    expect((await webHttp.get(url, { maxBytes: size })).ok).toBe(true);
  });
});
