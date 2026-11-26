import { describe, expect, it } from 'vitest';
import { createFeedRepo } from '../../src/data/repos/feeds';
import { importOpml } from '../../src/services/opml/importOpml';
import { readFixture } from '../core/feed/fixtures';
import { count, createMigratedDatabase } from '../data/testDatabase';

const IMPORTED_AT = 1_767_600_000_000;
const NESTED = readFixture('subscriptions-nested.opml');

async function setup() {
  const { db, sqlite } = await createMigratedDatabase();
  const feeds = createFeedRepo(db);
  return { sqlite, feeds, deps: { feeds, now: () => IMPORTED_AT } };
}

describe('importOpml', () => {
  it('adds the feeds of a nested file once each, unfetched and without favicons', async () => {
    const { sqlite, deps } = await setup();
    expect(await importOpml(NESTED, deps)).toEqual({
      kind: 'imported',
      added: 3,
      duplicates: 1,
      invalid: 2,
    });
    expect(
      sqlite
        .prepare(
          'SELECT url, url_key, title, site_url, favicon, created_at, last_fetched_at FROM feeds ORDER BY id',
        )
        .all(),
    ).toEqual([
      {
        url: 'https://fixtures.local/rss2-utf8-content.xml',
        url_key: 'fixtures.local/rss2-utf8-content.xml',
        title: 'UTF-8 content',
        site_url: 'https://fixtures.local/',
        favicon: null,
        created_at: IMPORTED_AT,
        last_fetched_at: null,
      },
      {
        url: 'https://fixtures.local/atom-xml-base.xml',
        url_key: 'fixtures.local/atom-xml-base.xml',
        title: 'Atom with xml:base',
        site_url: null,
        favicon: null,
        created_at: IMPORTED_AT,
        last_fetched_at: null,
      },
      {
        url: 'https://fixtures.local/rdf-rss1.xml',
        url_key: 'fixtures.local/rdf-rss1.xml',
        title: 'RSS 1.0',
        site_url: 'https://fixtures.local/',
        favicon: null,
        created_at: IMPORTED_AT,
        last_fetched_at: null,
      },
    ]);
    expect(count(sqlite, 'articles')).toBe(0);
  });

  it('counts every feed as a duplicate on a second import', async () => {
    const { sqlite, deps } = await setup();
    await importOpml(NESTED, deps);
    expect(await importOpml(NESTED, deps)).toEqual({
      kind: 'imported',
      added: 0,
      duplicates: 4,
      invalid: 2,
    });
    expect(count(sqlite, 'feeds')).toBe(3);
  });

  it('counts a feed followed under a differently written URL as a duplicate', async () => {
    const { sqlite, feeds, deps } = await setup();
    await feeds.insertWithArticles(
      {
        url: 'http://Fixtures.Local/rdf-rss1.xml/',
        urlKey: 'fixtures.local/rdf-rss1.xml',
        title: 'Followed',
        siteUrl: null,
        favicon: null,
      },
      [],
      1,
    );
    expect(await importOpml(NESTED, deps)).toEqual({
      kind: 'imported',
      added: 2,
      duplicates: 2,
      invalid: 2,
    });
    expect(count(sqlite, 'feeds')).toBe(3);
  });

  it("uses the URL's host as the title of a feed without one", async () => {
    const { feeds, deps } = await setup();
    const body = new TextEncoder().encode(
      '<opml version="2.0"><body><outline xmlUrl="https://news.example.org/rss"/></body></opml>',
    );
    expect(await importOpml(body, deps)).toMatchObject({ kind: 'imported', added: 1 });
    expect((await feeds.list()).map((feed) => feed.title)).toEqual(['news.example.org']);
  });

  it.each([
    ['not-opml.opml', 'unreadable'],
    ['subscriptions-empty.opml', 'empty'],
  ])('returns the parse error of %s and saves nothing', async (name, kind) => {
    const { sqlite, deps } = await setup();
    expect(await importOpml(readFixture(name), deps)).toEqual({ kind });
    expect(count(sqlite, 'feeds')).toBe(0);
  });

  it('returns too-large for a file over 2 MB', async () => {
    const { deps } = await setup();
    expect(await importOpml(new Uint8Array(2 * 1024 * 1024 + 1), deps)).toEqual({
      kind: 'too-large',
    });
  });

  it('rethrows an insert failure and leaves the feed list unchanged', async () => {
    const { sqlite, feeds, deps } = await setup();
    await feeds.insertWithArticles(
      {
        url: 'https://example.com/feed',
        urlKey: 'example.com/feed',
        title: 'Existing',
        siteUrl: null,
        favicon: null,
      },
      [],
      1,
    );
    sqlite.exec(
      "CREATE TRIGGER fail_rdf BEFORE INSERT ON feeds WHEN NEW.url_key = 'fixtures.local/rdf-rss1.xml' BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    await expect(importOpml(NESTED, deps)).rejects.toThrow();
    expect((await feeds.list()).map((feed) => feed.title)).toEqual(['Existing']);
  });
});
