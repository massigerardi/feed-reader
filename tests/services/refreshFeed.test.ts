import { describe, expect, it } from 'vitest';
import { createFeedRepo } from '../../src/data/repos/feeds';
import type { HttpPort, HttpResult } from '../../src/platform/httpPort';
import { addFeed, FEED_MAX_BYTES } from '../../src/services/feeds/addFeed';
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
      insertNewArticles: async () => {
        throw new Error('boom');
      },
    };
    expect(await refreshFeed(feedId, { ...deps, feeds })).toEqual({ kind: 'save-failed' });
    expect(count(sqlite, 'articles')).toBe(1);
  });

  it('leaves the feed row alone and fetches only the feed URL', async () => {
    const { sqlite, deps, calls, serve, feedId } = await setup(
      readFixture('rss2-utf8-content.xml'),
    );
    const feedRow = () => sqlite.prepare('SELECT * FROM feeds').all();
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
});
