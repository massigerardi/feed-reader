import { describe, expect, it, vi } from 'vitest';
import { COMMON_FEED_PATHS, type FeedCandidate } from '../../src/core';
import type { HttpPort, HttpResult } from '../../src/platform/httpPort';
import { discoverFeeds } from '../../src/services/feeds/discoverFeeds';
import { FEED_MAX_BYTES } from '../../src/services/feeds/fetchFeed';

const PAGE_URL = 'https://ex.com/blog/home.html';
const encode = (text: string) => new TextEncoder().encode(text);
const html = encode('<!doctype html><html><head><title>Home</title></head></html>');
const page = { body: html, url: PAGE_URL, contentType: 'text/html' };
const probeUrls = COMMON_FEED_PATHS.map((path) => `https://ex.com${path}`);

function ok(url: string, body: Uint8Array, status = 200) {
  return { ok: true, status, url, contentType: null, body } as const;
}

function rss(title: string): Uint8Array {
  return encode(
    `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title><item><title>A</title></item></channel></rss>`,
  );
}

// Serves fixed responses by URL and 404s everything else, one tick later. Records every call and
// the most requests in flight at once.
function fakeHttp(responses: Record<string, HttpResult>) {
  const calls: string[] = [];
  let inFlight = 0;
  const stats = { maxInFlight: 0 };
  const http: HttpPort = {
    async get(url, { maxBytes }) {
      expect(maxBytes).toBe(FEED_MAX_BYTES);
      calls.push(url);
      inFlight++;
      stats.maxInFlight = Math.max(stats.maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return responses[url] ?? ok(url, new Uint8Array(), 404);
    },
  };
  return { http, calls, stats };
}

describe('discoverFeeds', () => {
  it('returns the page links, deduped, without probing', async () => {
    const links: FeedCandidate[] = [
      { url: 'https://ex.com/rss.xml', title: 'RSS', type: 'rss' },
      { url: 'https://EX.com/rss.xml/', title: 'Again', type: 'rss' },
      { url: 'https://ex.com/atom.xml', title: null, type: 'atom' },
    ];
    const { http, calls } = fakeHttp({});
    const extractLinks = vi.fn(() => links);

    expect(await discoverFeeds(page, { http, extractLinks })).toEqual([links[0], links[2]]);
    expect(extractLinks).toHaveBeenCalledExactlyOnceWith(
      '<!doctype html><html><head><title>Home</title></head></html>',
      PAGE_URL,
    );
    expect(calls).toEqual([]);
  });

  it('decodes the page with its content-type charset', async () => {
    const { http } = fakeHttp({});
    const extractLinks = vi.fn((): FeedCandidate[] => []);
    await discoverFeeds(
      {
        body: new Uint8Array([0x63, 0x61, 0x66, 0xe9]),
        url: PAGE_URL,
        contentType: 'text/html; charset=iso-8859-1',
      },
      { http, extractLinks },
    );
    expect(extractLinks).toHaveBeenCalledWith('café', PAGE_URL);
  });

  it('probes the common paths on the page origin when the page has no links', async () => {
    const { http, calls } = fakeHttp({
      'https://ex.com/rss.xml': ok('https://ex.com/rss.xml', rss('Ex News')),
    });

    expect(await discoverFeeds(page, { http, extractLinks: () => [] })).toEqual([
      { url: 'https://ex.com/rss.xml', title: 'Ex News', type: 'rss' },
    ]);
    expect([...calls].sort()).toEqual([...probeUrls].sort());
  });

  it('gives no candidates when all six probes 404', async () => {
    const { http, calls } = fakeHttp({});
    expect(await discoverFeeds(page, { http, extractLinks: () => [] })).toEqual([]);
    expect(calls).toHaveLength(6);
  });

  it('ignores probes that fail, are pages or do not parse', async () => {
    const { http } = fakeHttp({
      'https://ex.com/feed': { ok: false, error: 'network' },
      'https://ex.com/rss': ok('https://ex.com/rss', html),
      'https://ex.com/feed.xml': ok('https://ex.com/feed.xml', encode('<note/>')),
      'https://ex.com/rss.xml': ok('https://ex.com/rss.xml', new Uint8Array(), 500),
      'https://ex.com/atom.xml': { ok: false, error: 'too-large' },
    });
    expect(await discoverFeeds(page, { http, extractLinks: () => [] })).toEqual([]);
  });

  it('returns found feeds in COMMON_FEED_PATHS order with their format, deduped', async () => {
    const atom = encode(
      '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Ex Atom</title></feed>',
    );
    const { http } = fakeHttp({
      'https://ex.com/index.xml': ok('https://ex.com/index.xml', rss('Index')),
      'https://ex.com/atom.xml': ok('https://ex.com/atom.xml', atom),
      'https://ex.com/feed': ok('https://ex.com/feed', rss('Feed')),
      'https://ex.com/feed.xml': ok('https://ex.com/feed.xml', rss('Feed XML')),
    });
    const found = await discoverFeeds(page, { http, extractLinks: () => [] });
    expect(found).toEqual([
      { url: 'https://ex.com/feed', title: 'Feed', type: 'rss' },
      { url: 'https://ex.com/feed.xml', title: 'Feed XML', type: 'rss' },
      { url: 'https://ex.com/atom.xml', title: 'Ex Atom', type: 'atom' },
      { url: 'https://ex.com/index.xml', title: 'Index', type: 'rss' },
    ]);
  });

  it('probes the origin of the final page URL, keeping its port', async () => {
    const { http, calls } = fakeHttp({});
    await discoverFeeds(
      { ...page, url: 'http://news.ex.com:8080/a/b/?q=1' },
      { http, extractLinks: () => [] },
    );
    expect(calls.every((url) => url.startsWith('http://news.ex.com:8080/'))).toBe(true);
    expect([...calls].sort()).toEqual(
      COMMON_FEED_PATHS.map((path) => `http://news.ex.com:8080${path}`).sort(),
    );
  });

  it('keeps at most 2 probes in flight', async () => {
    const { http, calls, stats } = fakeHttp({});
    await discoverFeeds(page, { http, extractLinks: () => [] });
    expect(calls).toHaveLength(6);
    expect(stats.maxInFlight).toBe(2);
  });
});
