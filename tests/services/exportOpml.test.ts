import { describe, expect, it, vi } from 'vitest';
import { createFeedRepo, type NewFeed } from '../../src/data/repos/feeds';
import { exportOpml } from '../../src/services/opml/exportOpml';
import { createMigratedDatabase } from '../data/testDatabase';

// 9:05 local time on 3 February 2026, so month and day need zero-padding.
const EXPORTED_AT = new Date(2026, 1, 3, 9, 5).getTime();

const feed = (url: string, title: string, siteUrl: string | null): NewFeed => ({
  url,
  urlKey: url.replace(/^https?:\/\/(?:[^@/]*@)?/, ''),
  title,
  siteUrl,
  favicon: null,
});

async function setup() {
  const { sqlite, db } = await createMigratedDatabase();
  const feeds = createFeedRepo(db);
  const list = vi.spyOn(feeds, 'list');
  return { sqlite, feeds, list, deps: { feeds, now: () => EXPORTED_AT } };
}

describe('exportOpml', () => {
  it('names the file after the local date, zero-padded', async () => {
    const { feeds, deps } = await setup();
    await feeds.insertWithArticles(feed('https://a.example/feed', 'A', null), [], 1);
    expect((await exportOpml(deps)).fileName).toBe('feed-reader-feeds-2026-02-03.opml');
  });

  it('exports followed feeds under their display name, reading the list once', async () => {
    const { feeds, list, deps } = await setup();
    const renamed = await feeds.insertWithArticles(
      feed('https://a.example/feed', 'Original A', 'https://a.example/'),
      [],
      1,
    );
    await feeds.setCustomTitle(renamed.id, 'My A');
    await feeds.insertWithArticles(feed('https://b.example/rss', 'Plain B', null), [], 1);
    const removed = await feeds.insertWithArticles(
      feed('https://gone.example/feed', 'Gone', null),
      [],
      1,
    );
    await feeds.removeFeed(removed.id, 2);
    list.mockClear();

    const { text } = await exportOpml(deps);
    expect(list).toHaveBeenCalledTimes(1);
    expect(text).toContain(
      '<outline text="My A" type="rss" xmlUrl="https://a.example/feed" htmlUrl="https://a.example/" title="My A"/>',
    );
    expect(text).toContain('xmlUrl="https://b.example/rss"');
    expect(text).not.toContain('Original A');
    expect(text).not.toContain('gone.example');
    expect(text).not.toContain('Gone');
  });

  it('exports a feed with userinfo without it and leaves the stored row unchanged', async () => {
    const { sqlite, feeds, deps } = await setup();
    await feeds.insertWithArticles(
      feed('https://alice:s3cret@example.com/feed.xml', 'Private', 'https://bob:pw@example.com/'),
      [],
      1,
    );
    const rows = () => sqlite.prepare('SELECT * FROM feeds').all();
    const before = rows();

    const { text } = await exportOpml(deps);
    expect(text).toContain('xmlUrl="https://example.com/feed.xml"');
    expect(text).toContain('htmlUrl="https://example.com/"');
    for (const secret of ['alice', 's3cret', 'bob', 'pw@', '@']) {
      expect(text).not.toContain(secret);
    }
    expect(rows()).toEqual(before);
    expect(before).toMatchObject([
      { url: 'https://alice:s3cret@example.com/feed.xml', site_url: 'https://bob:pw@example.com/' },
    ]);
  });
});
