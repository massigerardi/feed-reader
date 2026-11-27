import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedCandidate } from '../../src/core';
import { parseFeedBody } from '../../src/core/feed/parse';
import { createFeedRepo } from '../../src/data/repos/feeds';
import type { HttpPort, HttpResult } from '../../src/platform/httpPort';
import { type AddFeedDeps, addFeed, FEED_MAX_BYTES } from '../../src/services/feeds/addFeed';
import { FAVICON_MAX_BYTES } from '../../src/services/feeds/favicon';
import { readFixture } from '../core/feed/fixtures';
import { count, createMigratedDatabase } from '../data/testDatabase';

vi.mock('../../src/core/feed/parse', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/core/feed/parse')>();
  return { ...actual, parseFeedBody: vi.fn(actual.parseFeedBody) };
});

const NOW = 1_767_600_000_000;
const FEED_URL = 'https://fixtures.local/rss2-utf8-content.xml';
const FAVICON_URL = 'https://fixtures.local/favicon.ico';
const encode = (text: string) => new TextEncoder().encode(text);

function ok(url: string, body: Uint8Array, status = 200, contentType: string | null = null) {
  return { ok: true, status, url, contentType, body } as const;
}

// Serves fixed responses by URL; anything else is a network error. Records every call.
function fakeHttp(responses: Record<string, HttpResult>) {
  const calls: { url: string; maxBytes: number }[] = [];
  const http: HttpPort = {
    async get(url, { maxBytes }) {
      calls.push({ url, maxBytes });
      return responses[url] ?? { ok: false, error: 'network' };
    },
  };
  return { http, calls };
}

function fixture(name: string, url = `https://fixtures.local/${name}`): Record<string, HttpResult> {
  return { [url]: ok(url, readFixture(name), 200, 'application/xml') };
}

function rss(items: string): Uint8Array {
  return encode(
    `<?xml version="1.0"?><rss version="2.0"><channel><title>Test</title><link>https://fixtures.local/</link>${items}</channel></rss>`,
  );
}

// `found` is what the fake discovery returns for any page; it records the pages it gets.
async function setup(responses: Record<string, HttpResult>, found: FeedCandidate[] = []) {
  const { db, sqlite } = await createMigratedDatabase();
  const { http, calls } = fakeHttp(responses);
  const feeds = createFeedRepo(db);
  const discover = vi.fn(async (_page: unknown) => found);
  const deps: AddFeedDeps = { http, feeds, now: () => NOW, discover };
  return { sqlite, calls, feeds, deps, discover };
}

function expectEmpty(sqlite: Awaited<ReturnType<typeof setup>>['sqlite']) {
  expect(count(sqlite, 'feeds')).toBe(0);
  expect(count(sqlite, 'articles')).toBe(0);
  expect(count(sqlite, 'article_content')).toBe(0);
}

beforeEach(() => {
  vi.mocked(parseFeedBody).mockClear();
});

describe('addFeed', () => {
  it('adds a valid feed with its title, favicon and articles in one operation', async () => {
    const { sqlite, deps, calls } = await setup({
      ...fixture('rss2-utf8-content.xml'),
      ...fixture('favicon.ico'),
    });
    const result = await addFeed('  https://fixtures.local/rss2-utf8-content.xml ', deps);

    expect(result).toMatchObject({
      kind: 'added',
      feed: {
        url: FEED_URL,
        urlKey: 'fixtures.local/rss2-utf8-content.xml',
        title: 'Example Daily',
        siteUrl: 'https://fixtures.local/',
        createdAt: NOW,
      },
    });
    const favicon = result.kind === 'added' ? result.feed.favicon : null;
    expect(favicon).toBe(
      `data:image/x-icon;base64,${Buffer.from(readFixture('favicon.ico')).toString('base64')}`,
    );
    expect(calls).toEqual([
      { url: FEED_URL, maxBytes: FEED_MAX_BYTES },
      { url: FAVICON_URL, maxBytes: FAVICON_MAX_BYTES },
    ]);

    const feedId = result.kind === 'added' ? result.feed.id : -1;
    expect(count(sqlite, 'feeds')).toBe(1);
    expect(
      sqlite
        .prepare(
          'SELECT feed_id, identity_key, guid, link, title, author, summary, published_at, fetched_at FROM articles ORDER BY id',
        )
        .all(),
    ).toEqual([
      {
        feed_id: feedId,
        identity_key: 'guid:https://fixtures.local/news/park',
        guid: 'https://fixtures.local/news/park',
        link: 'https://fixtures.local/news/park',
        title: 'City council approves new park',
        author: 'Maria Rossi',
        summary: 'The council voted for a park by the river.',
        published_at: Date.UTC(2026, 0, 5, 8, 30),
        fetched_at: NOW,
      },
      {
        feed_id: feedId,
        identity_key: 'guid:https://fixtures.local/news/cup',
        guid: 'https://fixtures.local/news/cup',
        link: 'https://fixtures.local/news/cup',
        title: 'Local team wins the cup',
        author: 'Luca Bianchi',
        summary: 'A late goal decided the final.',
        published_at: Date.UTC(2026, 0, 5, 10),
        fetched_at: NOW,
      },
    ]);
    // Only the first item has content:encoded; it is stored raw, unchanged.
    expect(
      sqlite
        .prepare(
          'SELECT a.identity_key, c.source, c.html FROM article_content c JOIN articles a ON a.id = c.article_id',
        )
        .all(),
    ).toEqual([
      {
        identity_key: 'guid:https://fixtures.local/news/park',
        source: 'feed',
        html: '<p>The council voted <strong>7 to 2</strong> for a park by the river.</p><img src="/img/park.jpg">',
      },
    ]);
  });

  it('stores the feed language and the suggested source country, unchosen', async () => {
    const { deps } = await setup({
      ...fixture('rss2-italian-country.xml'),
      ...fixture('rss2-utf8-content.xml'),
    });
    const italian = await addFeed('https://fixtures.local/rss2-italian-country.xml', deps);
    expect(italian).toMatchObject({
      kind: 'added',
      feed: { language: 'it-IT', sourceCountry: 'IT', sourceCountryChosen: false },
    });
    // en-us is a software default and fixtures.local has no country ending: no country.
    const daily = await addFeed(FEED_URL, deps);
    expect(daily).toMatchObject({
      kind: 'added',
      feed: { language: 'en-us', sourceCountry: null, sourceCountryChosen: false },
    });
  });

  it('returns invalid-url without fetching', async () => {
    const { sqlite, deps, calls } = await setup({});
    expect(await addFeed('not a url', deps)).toEqual({ kind: 'invalid-url' });
    expect(await addFeed('   ', deps)).toEqual({ kind: 'invalid-url' });
    expect(calls).toEqual([]);
    expectEmpty(sqlite);
  });

  it('returns already-following for the same feed URL, without fetching', async () => {
    const { deps, calls } = await setup({
      ...fixture('rss2-utf8-content.xml'),
      ...fixture('favicon.ico'),
    });
    const added = await addFeed(FEED_URL, deps);
    const feedId = added.kind === 'added' ? added.feed.id : -1;
    calls.length = 0;

    for (const input of [
      'http://FIXTURES.local/rss2-utf8-content.xml/',
      'fixtures.local/rss2-utf8-content.xml',
      'https://fixtures.local/rss2-utf8-content.xml#top',
    ]) {
      expect(await addFeed(input, deps)).toEqual({ kind: 'already-following', feedId });
    }
    expect(calls).toEqual([]);
  });

  it('returns network when the feed cannot be fetched', async () => {
    const { sqlite, deps } = await setup({});
    expect(await addFeed('https://example.invalid/feed.xml', deps)).toEqual({ kind: 'network' });
    expectEmpty(sqlite);
  });

  it('returns too-large for a feed over the cap and never parses it', async () => {
    const { sqlite, deps } = await setup({ [FEED_URL]: { ok: false, error: 'too-large' } });
    expect(await addFeed(FEED_URL, deps)).toEqual({ kind: 'too-large' });
    expect(parseFeedBody).not.toHaveBeenCalled();
    expectEmpty(sqlite);
  });

  it.each([404, 410])('returns not-found for status %i', async (status) => {
    const { sqlite, deps } = await setup({ [FEED_URL]: ok(FEED_URL, encode('gone'), status) });
    expect(await addFeed(FEED_URL, deps)).toEqual({ kind: 'not-found' });
    expectEmpty(sqlite);
  });

  it.each([500, 403, 304])('returns http-error with status %i', async (status) => {
    const { sqlite, deps } = await setup({ [FEED_URL]: ok(FEED_URL, new Uint8Array(), status) });
    expect(await addFeed(FEED_URL, deps)).toEqual({ kind: 'http-error', status });
    expect(parseFeedBody).not.toHaveBeenCalled();
    expectEmpty(sqlite);
  });

  describe('a web page', () => {
    const SITE_URL = 'https://fixtures.local/site.html';
    const ATOM_URL = 'https://fixtures.local/atom-xml-base.xml';
    const page = {
      [SITE_URL]: ok(SITE_URL, encode('<!doctype html><html></html>'), 200, 'text/html'),
    };
    const rssCandidate: FeedCandidate = { url: FEED_URL, title: 'Example RSS', type: 'rss' };
    const atomCandidate: FeedCandidate = { url: ATOM_URL, title: null, type: 'atom' };

    it('gives the page to discovery and returns no-feed-found when it finds nothing', async () => {
      const { sqlite, deps, discover } = await setup(page);
      expect(await addFeed(SITE_URL, deps)).toEqual({ kind: 'no-feed-found' });
      expect(discover).toHaveBeenCalledExactlyOnceWith({
        body: expect.any(Uint8Array),
        url: SITE_URL,
        contentType: 'text/html',
      });
      expectEmpty(sqlite);
    });

    it('adds the only candidate as if its URL had been typed', async () => {
      const { sqlite, deps, calls, discover } = await setup(
        { ...page, ...fixture('rss2-utf8-content.xml'), ...fixture('favicon.ico') },
        [rssCandidate],
      );
      const result = await addFeed(SITE_URL, deps);

      expect(result).toMatchObject({
        kind: 'added',
        feed: {
          url: FEED_URL,
          urlKey: 'fixtures.local/rss2-utf8-content.xml',
          title: 'Example Daily',
        },
      });
      expect(calls.map((call) => call.url)).toEqual([SITE_URL, FEED_URL, FAVICON_URL]);
      expect(discover).toHaveBeenCalledOnce();
      expect(sqlite.prepare('SELECT url FROM feeds').all()).toEqual([{ url: FEED_URL }]);
    });

    it('returns already-following for the only candidate when it is followed', async () => {
      const { deps } = await setup(
        { ...page, ...fixture('rss2-utf8-content.xml'), ...fixture('favicon.ico') },
        [rssCandidate],
      );
      const added = await addFeed(FEED_URL, deps);
      const feedId = added.kind === 'added' ? added.feed.id : -1;
      expect(await addFeed(SITE_URL, deps)).toEqual({ kind: 'already-following', feedId });
    });

    it("returns the only candidate's own error", async () => {
      const { sqlite, deps } = await setup(page, [rssCandidate]);
      expect(await addFeed(SITE_URL, deps)).toEqual({ kind: 'network' });
      expectEmpty(sqlite);
    });

    it('returns candidates with the site host and saves nothing for two or more', async () => {
      const finalUrl = 'https://www.example.com/home';
      const { sqlite, deps, calls } = await setup(
        { [SITE_URL]: ok(finalUrl, encode('<!doctype html><html></html>')) },
        [rssCandidate, atomCandidate],
      );
      expect(await addFeed(SITE_URL, deps)).toEqual({
        kind: 'candidates',
        site: 'www.example.com',
        feeds: [rssCandidate, atomCandidate],
      });
      expect(calls.map((call) => call.url)).toEqual([SITE_URL]);
      expectEmpty(sqlite);
    });

    it('never discovers with discover: false, and a candidate that is a page gives no-feed-found', async () => {
      const { sqlite, deps, discover } = await setup(page, [rssCandidate]);
      expect(await addFeed(SITE_URL, deps, { discover: false })).toEqual({
        kind: 'no-feed-found',
      });
      expect(discover).not.toHaveBeenCalled();
      expectEmpty(sqlite);
    });

    it('returns no-feed-found when a single candidate is itself a page, without discovering again', async () => {
      const candidate: FeedCandidate = {
        url: 'https://fixtures.local/other.html',
        title: null,
        type: 'rss',
      };
      const { deps, discover, calls } = await setup(
        { ...page, [candidate.url]: ok(candidate.url, encode('<!doctype html><html></html>')) },
        [candidate],
      );
      expect(await addFeed(SITE_URL, deps)).toEqual({ kind: 'no-feed-found' });
      expect(discover).toHaveBeenCalledOnce();
      expect(calls.map((call) => call.url)).toEqual([SITE_URL, candidate.url]);
    });

    it('returns not-found for not-a-feed.html, whose only link is missing', async () => {
      const url = 'https://fixtures.local/not-a-feed.html';
      const missing = 'https://fixtures.local/feed.xml';
      const { sqlite, deps } = await setup(
        {
          [url]: ok(url, readFixture('not-a-feed.html')),
          [missing]: ok(missing, new Uint8Array(), 404),
        },
        [{ url: missing, title: null, type: 'rss' }],
      );
      expect(await addFeed(url, deps)).toEqual({ kind: 'not-found' });
      expectEmpty(sqlite);
    });
  });

  it('returns unparseable for a body that is not a feed', async () => {
    const { sqlite, deps } = await setup({
      [FEED_URL]: ok(FEED_URL, encode('<?xml version="1.0"?><note>hi</note>')),
    });
    expect(await addFeed(FEED_URL, deps)).toEqual({ kind: 'unparseable' });
    expectEmpty(sqlite);
  });

  it('returns save-failed and saves nothing when an article insert fails', async () => {
    const { sqlite, deps } = await setup(fixture('rss2-utf8-content.xml'));
    sqlite.exec(
      "CREATE TRIGGER fail_articles BEFORE INSERT ON articles BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    expect(await addFeed(FEED_URL, deps)).toEqual({ kind: 'save-failed' });
    expectEmpty(sqlite);
  });

  it('parses with the final URL and content type after redirects', async () => {
    const finalUrl = 'https://fixtures.local/moved/feed.xml';
    const { deps } = await setup({
      [FEED_URL]: ok(finalUrl, rss('<item><title>A</title><link>a.html</link></item>')),
    });
    const result = await addFeed(FEED_URL, deps);
    expect(parseFeedBody).toHaveBeenCalledWith({
      body: expect.any(Uint8Array),
      url: finalUrl,
      contentType: null,
    });
    // The saved URL is the one the user entered.
    expect(result).toMatchObject({ kind: 'added', feed: { url: FEED_URL } });
  });

  it('uses the hostname when the feed has no title', async () => {
    const { deps } = await setup({
      [FEED_URL]: ok(
        FEED_URL,
        encode('<rss version="2.0"><channel><item><title>A</title></item></channel></rss>'),
      ),
    });
    expect(await addFeed(FEED_URL, deps)).toMatchObject({
      kind: 'added',
      feed: { title: 'fixtures.local', siteUrl: null },
    });
  });

  it('fetches the favicon from the feed URL origin when there is no site URL', async () => {
    const url = 'https://feeds.example.com/news/rss.xml';
    const { deps, calls } = await setup({
      [url]: ok(url, encode('<rss version="2.0"><channel><title>T</title></channel></rss>')),
    });
    await addFeed(url, deps);
    expect(calls[1]).toEqual({
      url: 'https://feeds.example.com/favicon.ico',
      maxBytes: FAVICON_MAX_BYTES,
    });
  });

  it('stores one article for two items with the same guid', async () => {
    const { sqlite, deps } = await setup({
      [FEED_URL]: ok(
        FEED_URL,
        rss(
          '<item><title>First</title><guid>same</guid></item><item><title>Second</title><guid>same</guid></item>',
        ),
      ),
    });
    expect((await addFeed(FEED_URL, deps)).kind).toBe('added');
    expect(sqlite.prepare('SELECT identity_key, title FROM articles').all()).toEqual([
      { identity_key: 'guid:same', title: 'First' },
    ]);
  });

  it('never uses the guid as a link', async () => {
    const { sqlite, deps } = await setup({
      [FEED_URL]: ok(
        FEED_URL,
        rss(
          '<item><title>Hostile</title><guid isPermaLink="false">javascript:alert(1)</guid></item>',
        ),
      ),
    });
    expect((await addFeed(FEED_URL, deps)).kind).toBe('added');
    expect(sqlite.prepare('SELECT identity_key, guid, link FROM articles').all()).toEqual([
      {
        identity_key: 'guid:javascript:alert(1)',
        guid: 'javascript:alert(1)',
        link: null,
      },
    ]);
  });

  describe('favicon', () => {
    const svg = encode('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>');
    const html = encode('<!doctype html><html><body>Not found</body></html>');

    it.each<[string, HttpResult]>([
      ['returns 404', ok(FAVICON_URL, html, 404)],
      ['is HTML', ok(FAVICON_URL, html)],
      ['is SVG', ok(FAVICON_URL, svg, 200, 'image/svg+xml')],
      ['is over 100 KB', { ok: false, error: 'too-large' }],
      ['is unreachable', { ok: false, error: 'network' }],
    ])('saves the feed with a null favicon when the favicon %s', async (_, response) => {
      const { sqlite, deps } = await setup({
        ...fixture('rss2-utf8-content.xml'),
        [FAVICON_URL]: response,
      });
      expect(await addFeed(FEED_URL, deps)).toMatchObject({
        kind: 'added',
        feed: { title: 'Example Daily', favicon: null },
      });
      expect(count(sqlite, 'feeds')).toBe(1);
      expect(count(sqlite, 'articles')).toBe(2);
    });

    it('accepts a PNG favicon sent as application/octet-stream', async () => {
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
      const { deps } = await setup({
        ...fixture('rss2-utf8-content.xml'),
        [FAVICON_URL]: ok(FAVICON_URL, png, 200, 'application/octet-stream'),
      });
      expect(await addFeed(FEED_URL, deps)).toMatchObject({
        kind: 'added',
        feed: { favicon: 'data:image/png;base64,iVBORw0KGgoAAAAA' },
      });
    });
  });
});
