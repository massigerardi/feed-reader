import { describe, expect, it } from 'vitest';
import { createFeedRepo } from '../../src/data/repos/feeds';
import type { HttpPort, HttpResult } from '../../src/platform/httpPort';
import { addFeed, FEED_MAX_BYTES } from '../../src/services/feeds/addFeed';
import { FAVICON_MAX_BYTES } from '../../src/services/feeds/favicon';
import { type RefreshFeedDeps, refreshFeed } from '../../src/services/feeds/refreshFeed';
import { readFixture } from '../core/feed/fixtures';
import { count, createMigratedDatabase } from '../data/testDatabase';

const ADDED_AT = 1_767_600_000_000;
const REFRESHED_AT = ADDED_AT + 3_600_000;
const FEED_URL = 'https://fixtures.local/rss2-utf8-content.xml';
const encode = (text: string) => new TextEncoder().encode(text);

function ok(url: string, body: Uint8Array, status = 200, contentType: string | null = null) {
  return { ok: true, status, url, contentType, body } as const;
}

// Serves the current response for each URL; anything else is a network error. Records every call.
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

function rss(items: string): Uint8Array {
  return encode(
    `<?xml version="1.0"?><rss version="2.0"><channel><title>Test</title><link>https://fixtures.local/</link>${items}</channel></rss>`,
  );
}

// Adds the feed at FEED_URL from `body`, then serves `responses` (and the same feed body, unless
// replaced) for the refreshes. Calls made while adding are cleared.
async function setup(body: Uint8Array) {
  const { db, sqlite } = await createMigratedDatabase();
  const responses: Record<string, HttpResult> = { [FEED_URL]: ok(FEED_URL, body) };
  const { http, calls } = fakeHttp(responses);
  const feeds = createFeedRepo(db);
  const added = await addFeed(FEED_URL, {
    http,
    feeds,
    now: () => ADDED_AT,
    discover: async () => [],
  });
  if (added.kind !== 'added') {
    throw new Error(`The feed was not added: ${added.kind}`);
  }
  calls.length = 0;
  const deps: RefreshFeedDeps = { http, feeds, now: () => REFRESHED_AT };
  const serve = (response: HttpResult) => {
    responses[FEED_URL] = response;
  };
  return { sqlite, calls, feeds, deps, serve, feedId: added.feed.id };
}

type Sqlite = Awaited<ReturnType<typeof setup>>['sqlite'];

function articles(sqlite: Sqlite) {
  return sqlite.prepare('SELECT identity_key, title FROM articles ORDER BY id').all();
}

describe('refreshFeed', () => {
  it('adds nothing when the same feed is fetched five times', async () => {
    const { sqlite, deps, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
    const articlesAfterAdd = count(sqlite, 'articles');
    const contentAfterAdd = count(sqlite, 'article_content');
    expect(articlesAfterAdd).toBe(2);
    expect(contentAfterAdd).toBe(1);

    for (let i = 0; i < 5; i++) {
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 0 });
      expect(count(sqlite, 'articles')).toBe(articlesAfterAdd);
      expect(count(sqlite, 'article_content')).toBe(contentAfterAdd);
    }
  });

  it('adds only the new articles, fetched at the refresh time', async () => {
    const a = '<item><title>A</title><guid>a</guid></item>';
    const b = '<item><title>B</title><guid>b</guid></item>';
    const c = '<item><title>C</title><guid>c</guid></item>';
    const { sqlite, deps, serve, feedId } = await setup(rss(a + b));
    serve(ok(FEED_URL, rss(a + b + c)));

    expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 1 });
    expect(
      sqlite.prepare('SELECT identity_key, fetched_at FROM articles ORDER BY id').all(),
    ).toEqual([
      { identity_key: 'guid:a', fetched_at: ADDED_AT },
      { identity_key: 'guid:b', fetched_at: ADDED_AT },
      { identity_key: 'guid:c', fetched_at: REFRESHED_AT },
    ]);
  });

  describe('identity follows guid, then link, then title and date', () => {
    it.each([
      [
        'keeps an item with a guid whose link and title change',
        '<item><title>Old</title><link>https://a/1</link><guid>g</guid></item>',
        '<item><title>New</title><link>https://a/2</link><guid>g</guid></item>',
        0,
      ],
      [
        'keeps an item without a guid whose title changes but whose link stays',
        '<item><title>Old</title><link>https://a/1</link></item>',
        '<item><title>New</title><link>https://a/1</link></item>',
        0,
      ],
      [
        'keeps an item without guid or link with the same title and date',
        '<item><title>Same</title><pubDate>Mon, 05 Jan 2026 08:30:00 GMT</pubDate></item>',
        '<item><title>Same</title><pubDate>Mon, 05 Jan 2026 08:30:00 GMT</pubDate></item>',
        0,
      ],
      [
        'adds an item without guid or link with the same title and another date',
        '<item><title>Same</title><pubDate>Mon, 05 Jan 2026 08:30:00 GMT</pubDate></item>',
        '<item><title>Same</title><pubDate>Tue, 06 Jan 2026 08:30:00 GMT</pubDate></item>',
        1,
      ],
      [
        'adds an item that gains a different guid',
        '<item><title>Same</title><link>https://a/1</link></item>',
        '<item><title>Same</title><link>https://a/1</link><guid>g</guid></item>',
        1,
      ],
    ])('%s', async (_, first, second, added) => {
      const { sqlite, deps, serve, feedId } = await setup(rss(first));
      const before = articles(sqlite);
      serve(ok(FEED_URL, rss(second)));

      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added });
      expect(count(sqlite, 'articles')).toBe(1 + added);
      // The stored row of the known article is never rewritten.
      expect(articles(sqlite).slice(0, 1)).toEqual(before);
    });
  });

  it('returns feed-missing without fetching for an unknown feed id', async () => {
    const { sqlite, deps, calls, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
    expect(await refreshFeed(feedId + 1, deps)).toEqual({ kind: 'feed-missing' });
    expect(calls).toEqual([]);
    expect(count(sqlite, 'articles')).toBe(2);
  });

  it('returns feed-missing without fetching for a removed feed', async () => {
    const { sqlite, deps, calls, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
    sqlite.prepare('UPDATE articles SET is_starred = 1').run();
    expect(await deps.feeds.removeFeed(feedId, REFRESHED_AT)).toBe('removed');
    const before = sqlite.prepare('SELECT * FROM feeds').all();
    expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'feed-missing' });
    expect(calls).toEqual([]);
    expect(count(sqlite, 'articles')).toBe(2);
    expect(sqlite.prepare('SELECT * FROM feeds').all()).toEqual(before);
  });

  it('returns feed-missing, adding and recording nothing, when the feed is removed during the fetch', async () => {
    const { sqlite, deps, feedId } = await setup(rss('<item><title>A</title></item>'));
    sqlite.prepare('UPDATE articles SET is_starred = 1').run();
    const served = rss('<item><title>A</title></item><item><title>B</title></item>');
    // The removal lands while the new feed body is on its way.
    const http = {
      async get() {
        await deps.feeds.removeFeed(feedId, REFRESHED_AT);
        return ok(FEED_URL, served);
      },
    };
    const before = sqlite.prepare('SELECT * FROM feeds').all();
    expect(await refreshFeed(feedId, { ...deps, http })).toEqual({ kind: 'feed-missing' });
    expect(sqlite.prepare('SELECT title FROM articles').all()).toEqual([{ title: 'A' }]);
    expect(sqlite.prepare('SELECT * FROM feeds').all()).toEqual(
      (before as object[]).map((row) => ({
        ...row,
        removed_at: REFRESHED_AT,
        url_key: `#removed:${feedId}`,
      })),
    );
  });

  it.each<[string, HttpResult, unknown]>([
    ['network', { ok: false, error: 'network' }, { kind: 'network' }],
    ['too-large', { ok: false, error: 'too-large' }, { kind: 'too-large' }],
    ['404', ok(FEED_URL, encode('gone'), 404), { kind: 'not-found' }],
    ['500', ok(FEED_URL, new Uint8Array(), 500), { kind: 'http-error', status: 500 }],
    ['an HTML page', ok(FEED_URL, readFixture('not-a-feed.html')), { kind: 'html-page' }],
    [
      'a body that is not a feed',
      ok(FEED_URL, encode('<?xml version="1.0"?><note>hi</note>')),
      { kind: 'unparseable' },
    ],
  ])('changes nothing when the fetch gives %s', async (_, response, expected) => {
    const { sqlite, deps, serve, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
    serve(response);
    expect(await refreshFeed(feedId, deps)).toEqual(expected);
    expect(count(sqlite, 'articles')).toBe(2);
    expect(count(sqlite, 'article_content')).toBe(1);
  });

  it('returns save-failed and changes nothing when the repository throws', async () => {
    const { sqlite, deps, serve, feedId } = await setup(rss('<item><title>A</title></item>'));
    serve(ok(FEED_URL, rss('<item><title>A</title></item><item><title>B</title></item>')));
    const feeds = {
      ...deps.feeds,
      insertNewArticleIds: async () => {
        throw new Error('boom');
      },
    };
    expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({ kind: 'save-failed' });
    expect(count(sqlite, 'articles')).toBe(1);
  });

  it('changes only the health columns of the feed row and fetches only the feed URL', async () => {
    const { sqlite, deps, calls, serve, feedId } = await setup(
      readFixture('rss2-utf8-content.xml'),
    );
    const feedRow = () =>
      sqlite
        .prepare(
          'SELECT id, url, url_key, title, site_url, favicon, created_at FROM feeds WHERE id = ?',
        )
        .get(feedId);
    const before = feedRow();
    serve(
      ok(
        FEED_URL,
        encode(
          '<rss version="2.0"><channel><title>Renamed</title><link>https://elsewhere.example/</link><item><title>New</title><guid>new</guid></item></channel></rss>',
        ),
      ),
    );

    expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 1 });
    expect(feedRow()).toEqual(before);
    expect(calls).toEqual([{ url: FEED_URL, maxBytes: FEED_MAX_BYTES }]);
  });

  describe('prefetch', () => {
    const known = '<item><title>Known</title><guid>known</guid></item>';
    const item = (guid: string, date?: string) =>
      `<item><title>${guid}</title><guid>${guid}</guid>${date === undefined ? '' : `<pubDate>${date}</pubDate>`}</item>`;
    const MONDAY = 'Mon, 05 Jan 2026 08:30:00 GMT';
    const TUESDAY = 'Tue, 06 Jan 2026 08:30:00 GMT';

    // A feed with one known article, set to always fetch the full article unless `fullArticle` is
    // false, then serving `items` after it. Records every prefetch call.
    async function withPrefetch(items: string, fullArticle = true) {
      const test = await setup(rss(known));
      if (fullArticle) {
        await test.feeds.setFullArticle(test.feedId, true);
      }
      test.serve(ok(FEED_URL, rss(known + items)));
      const prefetched: number[][] = [];
      const deps: RefreshFeedDeps = { ...test.deps, prefetch: (ids) => prefetched.push(ids) };
      return { ...test, deps, prefetched };
    }

    function idOf(sqlite: Sqlite, guid: string): number {
      return (
        sqlite.prepare('SELECT id FROM articles WHERE identity_key = ?').get(`guid:${guid}`) as {
          id: number;
        }
      ).id;
    }

    it('hands the new ids of a full-article feed to prefetch once, newest first', async () => {
      const { sqlite, deps, feedId, prefetched } = await withPrefetch(
        item('old', MONDAY) + item('new', TUESDAY),
      );
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 2 });
      expect(prefetched).toEqual([[idOf(sqlite, 'new'), idOf(sqlite, 'old')]]);
    });

    it('puts undated items last, and keeps the feed order for equal dates', async () => {
      const { sqlite, deps, feedId, prefetched } = await withPrefetch(
        item('undated') + item('first', MONDAY) + item('second', MONDAY) + item('newest', TUESDAY),
      );
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 4 });
      expect(prefetched).toEqual([
        ['newest', 'first', 'second', 'undated'].map((guid) => idOf(sqlite, guid)),
      ]);
    });

    it('never prefetches for a feed that is not set to always fetch the full article', async () => {
      const { deps, feedId, prefetched } = await withPrefetch(
        item('old', MONDAY) + item('new', TUESDAY),
        false,
      );
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 2 });
      expect(prefetched).toEqual([]);
    });

    it('never prefetches when nothing is new', async () => {
      const { deps, feedId, prefetched } = await withPrefetch('');
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 0 });
      expect(prefetched).toEqual([]);
    });

    it('never prefetches when the refresh fails', async () => {
      const { deps, serve, feedId, prefetched } = await withPrefetch(item('new', TUESDAY));
      const feeds = {
        ...deps.feeds,
        insertNewArticleIds: async () => {
          throw new Error('boom');
        },
      };
      expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({ kind: 'save-failed' });
      serve({ ok: false, error: 'network' });
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'network' });
      expect(prefetched).toEqual([]);
    });

    it('does not wait for prefetch', async () => {
      const { deps, feedId } = await withPrefetch(item('new', TUESDAY));
      const pending = { ...deps, prefetch: () => new Promise<void>(() => {}) };
      expect(await refreshFeed(feedId, pending)).toEqual({ kind: 'refreshed', added: 1 });
    });
  });

  describe('health', () => {
    function health(sqlite: Sqlite, feedId: number) {
      return sqlite
        .prepare(
          'SELECT last_fetched_at, last_error, last_error_status, last_new_article_at FROM feeds WHERE id = ?',
        )
        .get(feedId);
    }

    it.each<[string, HttpResult, string]>([
      ['a network error', { ok: false, error: 'network' }, 'network'],
      ['a 404', ok(FEED_URL, encode('gone'), 404), 'not-found'],
      ['too-large', { ok: false, error: 'too-large' }, 'too-large'],
      ['an HTML page', ok(FEED_URL, readFixture('not-a-feed.html')), 'html-page'],
      [
        'a body that is not a feed',
        ok(FEED_URL, encode('<?xml version="1.0"?><note>hi</note>')),
        'unparseable',
      ],
    ])('records %s as its code, with no status', async (_, response, code) => {
      const { sqlite, deps, serve, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
      serve(response);
      await refreshFeed(feedId, deps);
      expect(health(sqlite, feedId)).toEqual({
        last_fetched_at: REFRESHED_AT,
        last_error: code,
        last_error_status: null,
        last_new_article_at: ADDED_AT,
      });
    });

    it('records an HTTP 500 as http-error with its status', async () => {
      const { sqlite, deps, serve, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
      serve(ok(FEED_URL, encode('<p>Internal error: database down</p>'), 500));
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'http-error', status: 500 });
      expect(health(sqlite, feedId)).toEqual({
        last_fetched_at: REFRESHED_AT,
        last_error: 'http-error',
        last_error_status: 500,
        last_new_article_at: ADDED_AT,
      });
    });

    it('records save-failed when the articles cannot be saved', async () => {
      const { sqlite, deps, serve, feedId } = await setup(rss('<item><title>A</title></item>'));
      serve(ok(FEED_URL, rss('<item><title>A</title></item><item><title>B</title></item>')));
      const feeds = {
        ...deps.feeds,
        insertNewArticleIds: async () => {
          throw new Error('boom');
        },
      };
      expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({ kind: 'save-failed' });
      expect(health(sqlite, feedId)).toMatchObject({
        last_error: 'save-failed',
        last_error_status: null,
      });
    });

    it('clears the error and moves last_new_article_at on a success with new items', async () => {
      const a = '<item><title>A</title><guid>a</guid></item>';
      const b = '<item><title>B</title><guid>b</guid></item>';
      const { sqlite, deps, serve, feedId } = await setup(rss(a));
      serve({ ok: false, error: 'network' });
      await refreshFeed(feedId, deps);
      serve(ok(FEED_URL, rss(a + b)));
      const later = REFRESHED_AT + 60_000;

      expect(await refreshFeed(feedId, { ...deps, now: () => later })).toEqual({
        kind: 'refreshed',
        added: 1,
      });
      expect(health(sqlite, feedId)).toEqual({
        last_fetched_at: later,
        last_error: null,
        last_error_status: null,
        last_new_article_at: later,
      });
    });

    it('keeps last_new_article_at on a success with no new items', async () => {
      const { sqlite, deps, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 0 });
      expect(health(sqlite, feedId)).toEqual({
        last_fetched_at: REFRESHED_AT,
        last_error: null,
        last_error_status: null,
        last_new_article_at: ADDED_AT,
      });
    });

    it('records nothing for an unknown feed id', async () => {
      const { sqlite, deps, feedId } = await setup(readFixture('rss2-utf8-content.xml'));
      const before = sqlite.prepare('SELECT * FROM feeds').all();
      expect(await refreshFeed(feedId + 1, deps)).toEqual({ kind: 'feed-missing' });
      expect(sqlite.prepare('SELECT * FROM feeds').all()).toEqual(before);
    });

    it('keeps its result when the health write fails', async () => {
      const { sqlite, deps, serve, feedId } = await setup(rss('<item><title>A</title></item>'));
      serve(ok(FEED_URL, rss('<item><title>A</title></item><item><title>B</title></item>')));
      const feeds = {
        ...deps.feeds,
        recordFetchResult: async () => {
          throw new Error('boom');
        },
      };
      expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({
        kind: 'refreshed',
        added: 1,
      });
      expect(count(sqlite, 'articles')).toBe(2);

      serve({ ok: false, error: 'network' });
      expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({ kind: 'network' });
    });
  });

  describe('the favicon of an imported feed', () => {
    const FAVICON_URL = 'https://fixtures.local/favicon.ico';
    const FAVICON = `data:image/x-icon;base64,${Buffer.from(readFixture('favicon.ico')).toString('base64')}`;

    // Imports FEED_URL the way an OPML import saves it (unfetched, no favicon, no site URL) and
    // serves the rss2-utf8-content fixture for it, and the favicon unless left out.
    async function imported({ favicon = true } = {}) {
      const { db, sqlite } = await createMigratedDatabase();
      const responses: Record<string, HttpResult> = {
        [FEED_URL]: ok(FEED_URL, readFixture('rss2-utf8-content.xml')),
        ...(favicon && { [FAVICON_URL]: ok(FAVICON_URL, readFixture('favicon.ico')) }),
      };
      const { http, calls } = fakeHttp(responses);
      const feeds = createFeedRepo(db);
      await feeds.insertFeeds(
        [
          {
            url: FEED_URL,
            urlKey: 'fixtures.local/rss2-utf8-content.xml',
            title: 'Imported',
            siteUrl: null,
            favicon: null,
          },
        ],
        ADDED_AT,
      );
      const [feed] = await feeds.list();
      const deps: RefreshFeedDeps = { http, feeds, now: () => REFRESHED_AT };
      const row = () =>
        sqlite
          .prepare('SELECT title, favicon, site_url FROM feeds WHERE id = ?')
          .get(feed.id) as Record<string, unknown>;
      return { calls, feeds, deps, row, feedId: feed.id };
    }

    it('fills the favicon and site URL on the first successful refresh, once', async () => {
      const { calls, deps, row, feedId } = await imported();
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 2 });
      expect(row()).toEqual({
        title: 'Imported',
        favicon: FAVICON,
        site_url: 'https://fixtures.local/',
      });
      expect(row().favicon).toMatch(/^data:image\//);
      expect(calls).toEqual([
        { url: FEED_URL, maxBytes: FEED_MAX_BYTES },
        { url: FAVICON_URL, maxBytes: FAVICON_MAX_BYTES },
      ]);

      calls.length = 0;
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 0 });
      expect(calls).toEqual([{ url: FEED_URL, maxBytes: FEED_MAX_BYTES }]);
    });

    it('makes no favicon request for a feed that already has one', async () => {
      const { db } = await createMigratedDatabase();
      const { http, calls } = fakeHttp({
        [FEED_URL]: ok(FEED_URL, readFixture('rss2-utf8-content.xml')),
      });
      const feeds = createFeedRepo(db);
      const feed = await feeds.insertWithArticles(
        {
          url: FEED_URL,
          urlKey: 'fixtures.local/rss2-utf8-content.xml',
          title: 'Added',
          siteUrl: null,
          favicon: FAVICON,
        },
        [],
        ADDED_AT,
      );
      expect(feed.lastNewArticleAt).toBeNull();
      expect(await refreshFeed(feed.id, { http, feeds, now: () => REFRESHED_AT })).toEqual({
        kind: 'refreshed',
        added: 2,
      });
      expect(calls).toEqual([{ url: FEED_URL, maxBytes: FEED_MAX_BYTES }]);
    });

    it('keeps the result refreshed when the favicon fetch fails, and tries again while the feed is empty', async () => {
      const { calls, deps, row, feedId } = await imported({ favicon: false });
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 2 });
      expect(row()).toMatchObject({ favicon: null, site_url: 'https://fixtures.local/' });
      expect(calls.map((call) => call.url)).toEqual([FEED_URL, FAVICON_URL]);
    });

    it('keeps the result refreshed when the metadata write fails', async () => {
      const { deps, row, feedId } = await imported();
      const feeds = {
        ...deps.feeds,
        fillMissingMetadata: async () => {
          throw new Error('boom');
        },
      };
      expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({
        kind: 'refreshed',
        added: 2,
      });
      expect(row()).toMatchObject({ favicon: null });
    });

    it('makes no favicon request when the refresh fails', async () => {
      const { deps, row, feedId } = await imported();
      const { http, calls } = fakeHttp({
        [FAVICON_URL]: ok(FAVICON_URL, readFixture('favicon.ico')),
      });
      expect(await refreshFeed(feedId, { ...deps, http })).toEqual({ kind: 'network' });
      expect(row()).toMatchObject({ favicon: null, site_url: null });
      expect(calls.map((call) => call.url)).toEqual([FEED_URL]);
    });
  });

  describe('the language', () => {
    const withLanguage = (language: string) =>
      encode(
        `<rss version="2.0"><channel><title>Test</title><link>https://fixtures.local/</link><language>${language}</language><item><title>A</title><guid>a</guid></item></channel></rss>`,
      );
    const languageOf = (sqlite: Sqlite, feedId: number) =>
      sqlite
        .prepare('SELECT language, source_country, source_country_chosen FROM feeds WHERE id = ?')
        .get(feedId);

    it('fills a missing language after one refresh, for a feed already in use', async () => {
      const { sqlite, deps, serve, feedId } = await setup(rss('<item><title>A</title></item>'));
      expect(languageOf(sqlite, feedId)).toMatchObject({ language: null });
      // Added with an article, so the imported-feed favicon fill does not run.
      expect((await deps.feeds.findById(feedId))?.lastNewArticleAt).not.toBeNull();
      serve(ok(FEED_URL, withLanguage('it-IT')));
      expect(await refreshFeed(feedId, deps)).toEqual({ kind: 'refreshed', added: 1 });
      expect(languageOf(sqlite, feedId)).toMatchObject({ language: 'it-IT' });
    });

    it('keeps a stored language', async () => {
      const { sqlite, deps, serve, feedId } = await setup(withLanguage('en-gb'));
      serve(ok(FEED_URL, withLanguage('fr')));
      await refreshFeed(feedId, deps);
      expect(languageOf(sqlite, feedId)).toMatchObject({ language: 'en-gb' });
    });

    it('keeps the result refreshed when the language write fails', async () => {
      const { deps, serve, feedId } = await setup(rss('<item><title>A</title></item>'));
      serve(ok(FEED_URL, withLanguage('it')));
      const feeds = {
        ...deps.feeds,
        fillLanguage: async () => {
          throw new Error('boom');
        },
      };
      expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({
        kind: 'refreshed',
        added: 1,
      });
    });

    it('never changes a chosen country, including no country', async () => {
      const { sqlite, deps, serve, feedId } = await setup(rss('<item><title>A</title></item>'));
      await deps.feeds.setSourceCountry(feedId, null);
      serve(ok(FEED_URL, withLanguage('it-IT')));
      await refreshFeed(feedId, deps);
      expect(languageOf(sqlite, feedId)).toEqual({
        language: 'it-IT',
        source_country: null,
        source_country_chosen: 1,
      });
    });
  });
});
