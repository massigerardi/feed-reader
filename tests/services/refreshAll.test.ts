import { describe, expect, it } from 'vitest';
import { createFeedRepo, type FeedRepo } from '../../src/data/repos/feeds';
import type { HttpPort, HttpResult } from '../../src/platform/httpPort';
import {
  REFRESH_CONCURRENCY,
  type RefreshAllDeps,
  refreshAll,
  singleFlight,
} from '../../src/services/feeds/refreshAll';
import { count, createMigratedDatabase } from '../data/testDatabase';

const ADDED_AT = 1_767_600_000_000;
const REFRESHED_AT = ADDED_AT + 3_600_000;
const encode = (text: string) => new TextEncoder().encode(text);
const feedUrl = (n: number) => `https://fixtures.local/feed-${n}.xml`;

function rss(title: string, guids: string[]): Uint8Array {
  const items = guids
    .map((guid) => `<item><title>${guid}</title><guid>${guid}</guid></item>`)
    .join('');
  return encode(
    `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title><link>https://fixtures.local/</link>${items}</channel></rss>`,
  );
}

function ok(url: string, body: Uint8Array): HttpResult {
  return { ok: true, status: 200, url, contentType: 'application/xml', body };
}

// Serves the current response for each URL; anything else is a network error. Each `get` waits
// for `gate(url)` before it answers, and every call and the peak number in flight are recorded.
function fakeHttp(responses: Record<string, HttpResult>) {
  const calls: string[] = [];
  let inFlight = 0;
  const stats = { maxInFlight: 0 };
  let gate: (url: string) => Promise<void> = async () => {};
  const http: HttpPort = {
    async get(url) {
      calls.push(url);
      inFlight++;
      stats.maxInFlight = Math.max(stats.maxInFlight, inFlight);
      try {
        await gate(url);
        return responses[url] ?? { ok: false, error: 'network' };
      } finally {
        inFlight--;
      }
    },
  };
  return {
    http,
    calls,
    stats,
    setGate: (next: (url: string) => Promise<void>) => {
      gate = next;
    },
  };
}

// Saves `n` feeds, each with one known article, and serves each with one new article on top.
async function setup(n: number) {
  const { db, sqlite } = await createMigratedDatabase();
  const feeds = createFeedRepo(db);
  const responses: Record<string, HttpResult> = {};
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const url = feedUrl(i);
    const feed = await feeds.insertWithArticles(
      { url, urlKey: url, title: `Feed ${i}`, siteUrl: null, favicon: null },
      [
        {
          identityKey: `guid:${i}-old`,
          guid: `${i}-old`,
          link: null,
          title: `${i}-old`,
          author: null,
          summary: null,
          content: null,
          publishedAt: null,
          imageUrl: null,
        },
      ],
      ADDED_AT,
    );
    ids.push(feed.id);
    responses[url] = ok(url, rss(`Feed ${i}`, [`${i}-old`, `${i}-new`]));
  }
  const fake = fakeHttp(responses);
  const deps: RefreshAllDeps = {
    http: fake.http,
    feeds,
    now: () => REFRESHED_AT,
    isOnline: async () => true,
  };
  return { sqlite, feeds, responses, deps, ids, ...fake };
}

// Resolves the pending requests in a fixed shuffled order, one per macrotask.
function shuffledGate(order: number[]) {
  const waiting = new Map<string, () => void>();
  let turn = 0;
  const release = () => {
    while (turn < order.length) {
      const resolve = waiting.get(feedUrl(order[turn]));
      if (resolve === undefined) {
        // Not requested yet: try again once more requests have started.
        setTimeout(release, 1);
        return;
      }
      waiting.delete(feedUrl(order[turn]));
      turn++;
      resolve();
      setTimeout(release, 1);
      return;
    }
  };
  setTimeout(release, 1);
  return (url: string) =>
    new Promise<void>((resolve) => {
      waiting.set(url, resolve);
    });
}

describe('refreshAll', () => {
  it('fetches every feed once, never more than 4 at a time, whatever order they finish in', async () => {
    const inOrder = await setup(7);
    const expected = await refreshAll(inOrder.deps);
    expect(expected).toEqual({ kind: 'done', feeds: 7, newArticles: 7, failedFeeds: 0 });

    const shuffled = await setup(7);
    // Only feeds already in flight can finish, so release them in an order the pool allows.
    shuffled.setGate(shuffledGate([2, 0, 3, 5, 1, 6, 4]));
    const result = await refreshAll(shuffled.deps);

    expect(REFRESH_CONCURRENCY).toBe(4);
    expect(shuffled.stats.maxInFlight).toBeLessThanOrEqual(REFRESH_CONCURRENCY);
    expect(shuffled.stats.maxInFlight).toBe(REFRESH_CONCURRENCY);
    expect([...shuffled.calls].sort()).toEqual(
      Array.from({ length: 7 }, (_, i) => feedUrl(i)).sort(),
    );
    expect(result).toEqual(expected);
    expect(count(shuffled.sqlite, 'articles')).toBe(14);
  });

  it('saves new articles as pending: no classification or analysis-state rows', async () => {
    const { sqlite, deps } = await setup(3);
    expect(await refreshAll(deps)).toEqual({
      kind: 'done',
      feeds: 3,
      newArticles: 3,
      failedFeeds: 0,
    });
    expect(count(sqlite, 'articles')).toBe(6);
    expect(count(sqlite, 'article_classification')).toBe(0);
    expect(count(sqlite, 'analysis_state')).toBe(0);
  });

  it('returns offline and makes no request when offline', async () => {
    const { sqlite, deps, calls } = await setup(2);
    expect(await refreshAll({ ...deps, isOnline: async () => false })).toEqual({
      kind: 'offline',
    });
    expect(calls).toEqual([]);
    expect(count(sqlite, 'articles')).toBe(2);
  });

  it('gives zero totals when there are no feeds', async () => {
    const { deps, calls } = await setup(0);
    expect(await refreshAll(deps)).toEqual({
      kind: 'done',
      feeds: 0,
      newArticles: 0,
      failedFeeds: 0,
    });
    expect(calls).toEqual([]);
  });

  it('counts a failed feed and still saves the others', async () => {
    const { sqlite, deps, responses } = await setup(2);
    responses[feedUrl(0)] = { ok: false, error: 'network' };
    expect(await refreshAll(deps)).toEqual({
      kind: 'done',
      feeds: 2,
      newArticles: 1,
      failedFeeds: 1,
    });
    expect(count(sqlite, 'articles')).toBe(3);
  });

  it("records each feed's own health: a failure leaves the other feed's row a success", async () => {
    const { sqlite, deps, responses, ids } = await setup(2);
    responses[feedUrl(0)] = {
      ok: true,
      status: 500,
      url: feedUrl(0),
      contentType: null,
      body: encode(''),
    };
    await refreshAll(deps);
    expect(
      sqlite
        .prepare(
          'SELECT id, last_fetched_at, last_error, last_error_status, last_new_article_at FROM feeds ORDER BY id',
        )
        .all(),
    ).toEqual([
      {
        id: ids[0],
        last_fetched_at: REFRESHED_AT,
        last_error: 'http-error',
        last_error_status: 500,
        last_new_article_at: ADDED_AT,
      },
      {
        id: ids[1],
        last_fetched_at: REFRESHED_AT,
        last_error: null,
        last_error_status: null,
        last_new_article_at: REFRESHED_AT,
      },
    ]);
  });

  it('counts every kind of failure', async () => {
    const { deps, responses } = await setup(4);
    responses[feedUrl(0)] = { ok: false, error: 'too-large' };
    responses[feedUrl(1)] = {
      ok: true,
      status: 500,
      url: feedUrl(1),
      contentType: null,
      body: encode(''),
    };
    responses[feedUrl(2)] = ok(feedUrl(2), encode('<?xml version="1.0"?><note>hi</note>'));
    expect(await refreshAll(deps)).toEqual({
      kind: 'done',
      feeds: 4,
      newArticles: 1,
      failedFeeds: 3,
    });
  });

  it('counts a feed removed during the run in neither total', async () => {
    const { deps, ids } = await setup(3);
    // The list still has the feed, but it is gone by the time its refresh looks it up.
    const feeds: FeedRepo = {
      ...deps.feeds,
      findById: async (id) => (id === ids[1] ? undefined : deps.feeds.findById(id)),
    };
    expect(await refreshAll({ ...deps, feeds })).toEqual({
      kind: 'done',
      feeds: 3,
      newArticles: 2,
      failedFeeds: 0,
    });
  });

  it('counts a feed removed while it is fetched in neither total, and adds nothing to it', async () => {
    const { deps, ids, sqlite, setGate } = await setup(3);
    setGate(async (url) => {
      if (url === feedUrl(1)) {
        await deps.feeds.removeFeed(ids[1], REFRESHED_AT);
      }
    });
    expect(await refreshAll(deps)).toEqual({
      kind: 'done',
      feeds: 3,
      newArticles: 2,
      failedFeeds: 0,
    });
    expect(sqlite.prepare('SELECT feed_id FROM articles WHERE feed_id = ?').all(ids[1])).toEqual(
      [],
    );
  });
});

describe('singleFlight', () => {
  it('joins a second call made while a refresh is in flight', async () => {
    const { deps, calls, setGate } = await setup(5);
    let open = () => {};
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    setGate(() => opened);
    const refreshAllFeeds = singleFlight(() => refreshAll(deps));

    const first = refreshAllFeeds();
    const second = refreshAllFeeds();
    expect(second).toBe(first);
    open();
    const results = await Promise.all([first, second]);

    const expected = { kind: 'done', feeds: 5, newArticles: 5, failedFeeds: 0 };
    expect(results).toEqual([expected, expected]);
    expect([...calls].sort()).toEqual(Array.from({ length: 5 }, (_, i) => feedUrl(i)).sort());
  });

  it('starts a new refresh once the previous one has ended, even when it failed', async () => {
    let runs = 0;
    const run = singleFlight(async () => {
      runs++;
      if (runs === 1) {
        throw new Error('boom');
      }
      return runs;
    });
    await expect(run()).rejects.toThrow('boom');
    expect(await run()).toBe(2);
    expect(await run()).toBe(3);
  });
});
