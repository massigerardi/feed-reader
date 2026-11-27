import { describe, expect, it, vi } from 'vitest';
import type { FeedCandidate } from '../../src/core';
import { createFeedRepo, type FeedRepo } from '../../src/data/repos/feeds';
import type { HttpPort, HttpResult } from '../../src/platform/httpPort';
import { type AddFeedDeps, addFeed } from '../../src/services/feeds/addFeed';
import { changeFeedUrl, renameFeed } from '../../src/services/feeds/updateFeed';
import { readFixture } from '../core/feed/fixtures';
import { count, createMigratedDatabase } from '../data/testDatabase';

const ADDED_AT = 1_767_600_000_000;
const CHANGED_AT = ADDED_AT + 3_600_000;
const FEED_URL = 'https://fixtures.local/rss2-utf8-content.xml';
const ATOM_URL = 'https://fixtures.local/atom-xml-base.xml';
const RDF_URL = 'https://fixtures.local/rdf-rss1.xml';
const SITE_URL = 'https://fixtures.local/site.html';
const encode = (text: string) => new TextEncoder().encode(text);

function ok(url: string, body: Uint8Array, status = 200, contentType: string | null = null) {
  return { ok: true, status, url, contentType, body } as const;
}

// Serves fixed responses by URL; anything else is a network error. Records every call.
function fakeHttp(responses: Record<string, HttpResult>) {
  const calls: string[] = [];
  const http: HttpPort = {
    async get(url) {
      calls.push(url);
      return responses[url] ?? { ok: false, error: 'network' };
    },
  };
  return { http, calls };
}

function fixture(name: string, url = `https://fixtures.local/${name}`): Record<string, HttpResult> {
  return { [url]: ok(url, readFixture(name), 200, 'application/xml') };
}

const page = {
  [SITE_URL]: ok(SITE_URL, encode('<!doctype html><html></html>'), 200, 'text/html'),
};

// Follows Example Daily (FEED_URL) and the RDF feed, then serves `responses` for the URL change.
// `found` is what the fake discovery returns for any page. Calls made while adding are cleared.
async function setup(responses: Record<string, HttpResult> = {}, found: FeedCandidate[] = []) {
  const { db, sqlite } = await createMigratedDatabase();
  const served: Record<string, HttpResult> = {
    ...fixture('rss2-utf8-content.xml'),
    ...fixture('rdf-rss1.xml'),
  };
  const { http, calls } = fakeHttp(served);
  const feeds = createFeedRepo(db);
  const adding = { http, feeds, now: () => ADDED_AT, discover: async () => [] };
  const daily = await addFeed(FEED_URL, adding);
  const rdf = await addFeed(RDF_URL, adding);
  if (daily.kind !== 'added' || rdf.kind !== 'added') {
    throw new Error('The feeds were not added');
  }
  Object.assign(served, responses);
  calls.length = 0;
  const discover = vi.fn(async (_page: unknown) => found);
  const deps: AddFeedDeps = { http, feeds, now: () => CHANGED_AT, discover };
  const feedRow = () => sqlite.prepare('SELECT * FROM feeds WHERE id = ?').get(daily.feed.id);
  const articles = () =>
    sqlite.prepare('SELECT * FROM articles WHERE feed_id = ? ORDER BY id').all(daily.feed.id);
  return {
    sqlite,
    calls,
    deps,
    discover,
    feeds,
    daily: daily.feed,
    rdf: rdf.feed,
    feedRow,
    articles,
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

// Runs the change and checks it left the feed and its articles exactly as they were.
async function expectUnchangedAfter(test: Setup, change: () => Promise<unknown>) {
  const before = { feed: test.feedRow(), articles: test.articles() };
  const result = await change();
  expect({ feed: test.feedRow(), articles: test.articles() }).toEqual(before);
  return result;
}

describe('renameFeed', () => {
  it('stores the trimmed name', async () => {
    const { deps, feeds, daily } = await setup();
    await renameFeed(daily.id, '  My News  ', deps);
    expect((await feeds.findById(daily.id))?.customTitle).toBe('My News');
  });

  it.each(['', '   '])('stores null for %j, so the feed title shows again', async (name) => {
    const { deps, feeds, daily } = await setup();
    await renameFeed(daily.id, 'My News', deps);
    await renameFeed(daily.id, name, deps);
    expect(await feeds.findById(daily.id)).toMatchObject({
      customTitle: null,
      title: 'Example Daily',
    });
  });
});

describe('changeFeedUrl', () => {
  it.each(['', '   ', 'not a url', 'ftp://fixtures.local/feed.xml'])(
    'returns invalid-url for %j without fetching',
    async (input) => {
      const test = await setup();
      expect(
        await expectUnchangedAfter(test, () => changeFeedUrl(test.daily.id, input, test.deps)),
      ).toEqual({ kind: 'invalid-url' });
      expect(test.calls).toEqual([]);
    },
  );

  it.each([
    FEED_URL,
    'http://FIXTURES.local/rss2-utf8-content.xml/',
    'fixtures.local/rss2-utf8-content.xml#top',
  ])('returns unchanged for %s, the same key, without fetching', async (input) => {
    const test = await setup();
    expect(
      await expectUnchangedAfter(test, () => changeFeedUrl(test.daily.id, input, test.deps)),
    ).toEqual({ kind: 'unchanged' });
    expect(test.calls).toEqual([]);
  });

  it("returns already-following with the other feed's id, without fetching", async () => {
    const test = await setup();
    expect(
      await expectUnchangedAfter(test, () => changeFeedUrl(test.daily.id, RDF_URL, test.deps)),
    ).toEqual({ kind: 'already-following', feedId: test.rdf.id });
    expect(test.calls).toEqual([]);
  });

  it('points the feed at a valid feed URL, adds its new articles and records the fetch', async () => {
    const test = await setup(fixture('atom-xml-base.xml'));
    const before = { feed: test.feedRow() as object, articles: test.articles() };

    expect(await changeFeedUrl(test.daily.id, ATOM_URL, test.deps)).toEqual({ kind: 'updated' });
    expect(test.calls).toEqual([ATOM_URL]);
    // Only the URL, its key, the language (the Atom feed's) and the health change: the title, site,
    // favicon and source country stay.
    expect(before.feed).toMatchObject({ language: 'en-us' });
    expect(test.feedRow()).toEqual({
      ...before.feed,
      url: ATOM_URL,
      url_key: 'fixtures.local/atom-xml-base.xml',
      language: 'en-GB',
      last_fetched_at: CHANGED_AT,
      last_error: null,
      last_error_status: null,
      last_new_article_at: CHANGED_AT,
    });
    // The existing articles are untouched; the new URL's are added after them.
    const after = test.articles() as { title: string; fetched_at: number }[];
    expect(after.slice(0, before.articles.length)).toEqual(before.articles);
    expect(after.slice(before.articles.length).map((row) => [row.title, row.fetched_at])).toEqual([
      ['Hello world & friends', CHANGED_AT],
      ['Updated only', CHANGED_AT],
    ]);
  });

  it("replaces the language with the new feed's and keeps a chosen country", async () => {
    const italian = 'https://fixtures.local/rss2-italian-country.xml';
    const test = await setup(fixture('rss2-italian-country.xml'));
    await test.feeds.setSourceCountry(test.daily.id, null);
    expect(await changeFeedUrl(test.daily.id, italian, test.deps)).toEqual({ kind: 'updated' });
    expect(test.feedRow()).toMatchObject({
      language: 'it-IT',
      source_country: null,
      source_country_chosen: 1,
    });
  });

  it('adds none of the articles the feed already has', async () => {
    // The same items under another URL.
    const moved = 'https://fixtures.local/moved.xml';
    const test = await setup({ [moved]: ok(moved, readFixture('rss2-utf8-content.xml')) });
    const before = test.articles();
    expect(await changeFeedUrl(test.daily.id, moved, test.deps)).toEqual({ kind: 'updated' });
    expect(test.articles()).toEqual(before);
    expect(test.feedRow()).toMatchObject({ url: moved, last_new_article_at: ADDED_AT });
  });

  it('can change the URL back after a change', async () => {
    const test = await setup(fixture('atom-xml-base.xml'));
    await changeFeedUrl(test.daily.id, ATOM_URL, test.deps);
    expect(await changeFeedUrl(test.daily.id, FEED_URL, test.deps)).toEqual({ kind: 'updated' });
    expect(test.feedRow()).toMatchObject({
      url: FEED_URL,
      url_key: 'fixtures.local/rss2-utf8-content.xml',
    });
  });

  describe('a web page', () => {
    const rdfCandidate: FeedCandidate = { url: RDF_URL, title: 'RDF', type: 'rdf' };
    const atomCandidate: FeedCandidate = { url: ATOM_URL, title: null, type: 'atom' };

    it('returns candidates with the site host for two or more feeds', async () => {
      const test = await setup(page, [atomCandidate, rdfCandidate]);
      expect(
        await expectUnchangedAfter(test, () => changeFeedUrl(test.daily.id, SITE_URL, test.deps)),
      ).toEqual({
        kind: 'candidates',
        site: 'fixtures.local',
        feeds: [atomCandidate, rdfCandidate],
      });
      expect(test.calls).toEqual([SITE_URL]);
    });

    it('uses the only feed as if its URL had been typed', async () => {
      const test = await setup({ ...page, ...fixture('atom-xml-base.xml') }, [atomCandidate]);
      expect(await changeFeedUrl(test.daily.id, SITE_URL, test.deps)).toEqual({ kind: 'updated' });
      expect(test.calls).toEqual([SITE_URL, ATOM_URL]);
      expect(test.discover).toHaveBeenCalledOnce();
      expect(test.feedRow()).toMatchObject({ url: ATOM_URL });
    });

    it("returns already-following when the only feed is another followed feed's", async () => {
      const test = await setup(page, [rdfCandidate]);
      expect(
        await expectUnchangedAfter(test, () => changeFeedUrl(test.daily.id, SITE_URL, test.deps)),
      ).toEqual({ kind: 'already-following', feedId: test.rdf.id });
    });

    it('returns no-feed-found when the page has none', async () => {
      const test = await setup(page);
      expect(
        await expectUnchangedAfter(test, () => changeFeedUrl(test.daily.id, SITE_URL, test.deps)),
      ).toEqual({ kind: 'no-feed-found' });
      expect(test.discover).toHaveBeenCalledOnce();
    });

    it('returns no-feed-found for a page with discover: false, without discovering', async () => {
      const test = await setup(page, [atomCandidate]);
      expect(
        await expectUnchangedAfter(test, () =>
          changeFeedUrl(test.daily.id, SITE_URL, test.deps, { discover: false }),
        ),
      ).toEqual({ kind: 'no-feed-found' });
      expect(test.discover).not.toHaveBeenCalled();
    });
  });

  it.each<[string, HttpResult | undefined, unknown]>([
    ['network', undefined, { kind: 'network' }],
    ['too-large', { ok: false, error: 'too-large' }, { kind: 'too-large' }],
    ['404', ok(ATOM_URL, encode('gone'), 404), { kind: 'not-found' }],
    ['503', ok(ATOM_URL, new Uint8Array(), 503), { kind: 'http-error', status: 503 }],
    [
      'a body that is not a feed',
      ok(ATOM_URL, encode('<?xml version="1.0"?><note>hi</note>')),
      { kind: 'unparseable' },
    ],
  ])(
    'returns the fetch error for %s and leaves the feed as it was',
    async (_, response, expected) => {
      const test = await setup(response === undefined ? {} : { [ATOM_URL]: response });
      expect(
        await expectUnchangedAfter(test, () => changeFeedUrl(test.daily.id, ATOM_URL, test.deps)),
      ).toEqual(expected);
    },
  );

  it('returns save-failed and leaves the feed as it was when the URL write fails', async () => {
    const test = await setup(fixture('atom-xml-base.xml'));
    const feeds: FeedRepo = {
      ...test.deps.feeds,
      updateFeedUrl: async () => {
        throw new Error('boom');
      },
    };
    expect(
      await expectUnchangedAfter(test, () =>
        changeFeedUrl(test.daily.id, ATOM_URL, { ...test.deps, feeds }),
      ),
    ).toEqual({ kind: 'save-failed' });
  });

  it('returns save-failed for a removed feed and changes nothing', async () => {
    const test = await setup(fixture('atom-xml-base.xml'));
    await test.feeds.removeFeed(test.daily.id, CHANGED_AT);
    expect(await changeFeedUrl(test.daily.id, ATOM_URL, test.deps)).toEqual({
      kind: 'save-failed',
    });
    expect(test.calls).toEqual([]);
    expect(count(test.sqlite, 'feeds')).toBe(1);
  });

  it('keeps the new URL and records save-failed when its articles cannot be saved', async () => {
    const test = await setup(fixture('atom-xml-base.xml'));
    const before = test.articles();
    test.sqlite.exec(
      "CREATE TRIGGER fail_articles BEFORE INSERT ON articles BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    expect(await changeFeedUrl(test.daily.id, ATOM_URL, test.deps)).toEqual({ kind: 'updated' });
    expect(test.articles()).toEqual(before);
    expect(test.feedRow()).toMatchObject({
      url: ATOM_URL,
      last_fetched_at: CHANGED_AT,
      last_error: 'save-failed',
    });
  });
});
