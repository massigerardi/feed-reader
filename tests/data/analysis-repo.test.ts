import { describe, expect, it } from 'vitest';
import {
  type AnalysisStamp,
  createAnalysisRepo,
  INTERRUPTED,
  MAX_ANALYSIS_AGE_MS,
  MAX_ATTEMPTS,
  REJECTED,
} from '../../src/data/repos/analysis';
import { createFeedRepo, type NewArticle, type NewFeed } from '../../src/data/repos/feeds';
import { count, createMigratedDatabase } from './testDatabase';

const NOW = 1_000_000;

const STAMP: AnalysisStamp = {
  providerId: 'compatible',
  modelId: 'local-model',
  promptVersion: 1,
  taxonomyVersion: 1,
  analyzedAt: NOW,
};

function article(title: string, publishedAt: number | null): NewArticle {
  return {
    identityKey: `guid:${title}`,
    guid: title,
    link: `https://example.com/${encodeURIComponent(title)}`,
    title,
    author: null,
    summary: null,
    content: null,
    publishedAt,
    imageUrl: null,
  };
}

function newFeed(name: string, sourceCountry: string | null = null): NewFeed {
  return {
    url: `https://example.com/${name}`,
    urlKey: `example.com/${name}`,
    title: name,
    siteUrl: null,
    favicon: null,
    sourceCountry,
  };
}

async function setup(items: NewArticle[], sourceCountry: string | null = null) {
  const test = await createMigratedDatabase();
  const feeds = createFeedRepo(test.db);
  const feed = await feeds.insertWithArticles(newFeed('A', sourceCountry), items, 500);
  const repo = createAnalysisRepo(test.db);
  const idOf = (title: string) =>
    (test.sqlite.prepare('SELECT id FROM articles WHERE title = ?').get(title) as { id: number })
      .id;
  return { ...test, feeds, feed, repo, idOf };
}

const titles = async (repo: ReturnType<typeof createAnalysisRepo>, now = NOW) =>
  (await repo.pending(100, now)).map((row) => row.title);

describe('analysis repository: pending', () => {
  it('lists unanalyzed articles newest first, with the feed country, under unique aliases', async () => {
    const { repo, queries } = await setup(
      [article('old', 100), article('new', 300), article('mid', 200)],
      'IT',
    );
    const rows = await repo.pending(100, NOW);
    expect(rows.map((row) => row.title)).toEqual(['new', 'mid', 'old']);
    expect(rows[0]).toEqual({
      id: expect.any(Number),
      attempts: 0,
      title: 'new',
      link: 'https://example.com/new',
      country: 'IT',
      lastError: null,
      sortKey: 300,
      linkSharedInFeed: false,
    });
    const query = queries.at(-1)?.query ?? '';
    for (const alias of [
      'pending_id',
      'pending_attempts',
      'pending_title',
      'pending_link',
      'pending_sort_key',
      'pending_link_shared',
    ]) {
      expect(query).toContain(`"${alias}"`);
    }
  });

  it('orders equal sort times by id descending, undated by their fetch time', async () => {
    const { repo, idOf } = await setup([
      article('first', 300),
      article('second', 300),
      article('undated', null),
    ]);
    const rows = await repo.pending(100, NOW);
    expect(rows.map((row) => row.title)).toEqual(['undated', 'second', 'first']);
    expect(idOf('second')).toBeGreaterThan(idOf('first'));
  });

  it('honours the limit', async () => {
    const { repo } = await setup([article('a', 1), article('b', 2), article('c', 3)]);
    expect((await repo.pending(2, NOW)).map((row) => row.title)).toEqual(['c', 'b']);
  });

  it('leaves out an article with a result, whatever its prompt or taxonomy version (D-23)', async () => {
    const { repo, idOf } = await setup([article('old prompt', 1), article('old taxonomy', 2)]);
    await repo.saveResults(
      [{ id: idOf('old prompt'), categoryKey: 'sport', detectedLang: 'en', sourceCountry: null }],
      { ...STAMP, promptVersion: 0 },
    );
    await repo.saveResults(
      [{ id: idOf('old taxonomy'), categoryKey: 'tech', detectedLang: 'en', sourceCountry: null }],
      { ...STAMP, taxonomyVersion: 0 },
    );
    expect(await titles(repo)).toEqual([]);
  });

  it('is due when next_attempt_at equals now, and waits while it is later', async () => {
    const { repo, sqlite, idOf } = await setup([article('due', 1), article('waiting', 2)]);
    sqlite
      .prepare(
        'INSERT INTO analysis_state (article_id, attempts, next_attempt_at) VALUES (?, 1, ?)',
      )
      .run(idOf('due'), NOW);
    sqlite
      .prepare(
        'INSERT INTO analysis_state (article_id, attempts, next_attempt_at) VALUES (?, 1, ?)',
      )
      .run(idOf('waiting'), NOW + 1);
    const rows = await repo.pending(100, NOW);
    expect(rows.map((row) => [row.title, row.attempts])).toEqual([['due', 1]]);
  });

  it(`stops after ${MAX_ATTEMPTS} attempts`, async () => {
    const { repo, idOf } = await setup([article('tried', 1), article('fresh', 2)]);
    expect(MAX_ATTEMPTS).toBe(3);
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      await repo.markStarted([idOf('tried')]);
    }
    expect((await repo.pending(100, NOW)).map((row) => [row.title, row.attempts])).toEqual([
      ['fresh', 0],
      ['tried', 2],
    ]);
    await repo.markStarted([idOf('tried')]);
    expect(await titles(repo)).toEqual(['fresh']);
  });

  it('leaves out a saved article of a removed feed (D-28)', async () => {
    const { repo, feeds, feed, sqlite, idOf } = await setup([
      article('kept', 1),
      article('gone', 2),
    ]);
    sqlite.prepare('UPDATE articles SET is_starred = 1 WHERE id = ?').run(idOf('kept'));
    expect(await feeds.removeFeed(feed.id, NOW)).toBe('removed');
    expect(count(sqlite, 'articles')).toBe(1);
    expect(await titles(repo)).toEqual([]);
  });

  it('reads the queue from idx_articles_sort_key, as a range from the age limit, without a temporary sort', async () => {
    const { repo, sqlite, queries } = await setup([article('a', 1), article('b', 2)]);
    await repo.pending(20, NOW);
    const { query, params } = queries.at(-1) ?? { query: '', params: [] };
    const plan = (
      sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[]
    )
      .map((row) => row.detail)
      .join('\n');
    expect(plan).toMatch(/SEARCH articles USING INDEX idx_articles_sort_key \(<expr>>\?\)/);
    expect(plan).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
    expect(query).not.toMatch(/prompt_version|taxonomy_version/);
  });
});

describe('analysis repository: markStarted', () => {
  it('counts one more attempt per call and clears the last error', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1)]);
    const id = idOf('a');
    await repo.markStarted([id]);
    sqlite.prepare("UPDATE analysis_state SET last_error = 'server' WHERE article_id = ?").run(id);
    await repo.markStarted([id]);
    expect(
      sqlite
        .prepare('SELECT attempts, last_error FROM analysis_state WHERE article_id = ?')
        .get(id),
    ).toEqual({ attempts: 2, last_error: null });
  });

  it('keeps the mark of an article rejected alone (D-31)', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1)]);
    const id = idOf('a');
    await repo.markStarted([id]);
    await repo.fail([{ id, error: REJECTED, nextAt: null }]);
    await repo.markStarted([id]);
    expect(
      sqlite
        .prepare('SELECT attempts, last_error FROM analysis_state WHERE article_id = ?')
        .get(id),
    ).toEqual({ attempts: 2, last_error: REJECTED });
  });

  it('skips an article deleted meanwhile', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1)]);
    await repo.markStarted([idOf('a'), 9999]);
    expect(count(sqlite, 'analysis_state')).toBe(1);
  });
});

describe('analysis repository: bounded failures', () => {
  const state = (sqlite: Awaited<ReturnType<typeof setup>>['sqlite']) =>
    sqlite
      .prepare(
        'SELECT a.title, s.attempts, s.last_error, s.next_attempt_at FROM analysis_state s JOIN articles a ON a.id = s.article_id ORDER BY a.title',
      )
      .all();

  it('fail keeps the counted attempt and records each error and due time', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1), article('b', 2)]);
    await repo.markStarted([idOf('a'), idOf('b')]);
    await repo.fail([
      { id: idOf('a'), error: 'timeout', nextAt: NOW + 300_000 },
      { id: idOf('b'), error: 'rejected', nextAt: NOW + 7_200_000 },
    ]);
    expect(state(sqlite)).toEqual([
      { title: 'a', attempts: 1, last_error: 'timeout', next_attempt_at: NOW + 300_000 },
      { title: 'b', attempts: 1, last_error: 'rejected', next_attempt_at: NOW + 7_200_000 },
    ]);
    expect(await titles(repo, NOW + 299_999)).toEqual([]);
    expect(await titles(repo, NOW + 300_000)).toEqual(['a']);
  });

  it('refund gives the attempt back, never below zero', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1), article('b', 2)]);
    await repo.markStarted([idOf('a'), idOf('b')]);
    await repo.markStarted([idOf('a')]);
    sqlite.prepare('UPDATE analysis_state SET attempts = 0 WHERE article_id = ?').run(idOf('b'));
    await repo.refund([
      { id: idOf('a'), error: 'network', nextAt: null },
      { id: idOf('b'), error: 'network', nextAt: null },
    ]);
    expect(state(sqlite)).toEqual([
      { title: 'a', attempts: 1, last_error: 'network', next_attempt_at: null },
      { title: 'b', attempts: 0, last_error: 'network', next_attempt_at: null },
    ]);
  });

  it('counts followed, unclassified articles with 3 attempts and an error as failed', async () => {
    const { repo, feeds, feed, sqlite, idOf } = await setup([
      article('failed', 1),
      article('retrying', 2),
      article('classified', 3),
      article('in flight', 4),
    ]);
    for (const title of ['failed', 'classified', 'in flight']) {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        await repo.markStarted([idOf(title)]);
      }
    }
    await repo.markStarted([idOf('retrying')]);
    await repo.fail(
      ['failed', 'retrying', 'classified'].map((title) => ({
        id: idOf(title),
        error: 'refused',
        nextAt: null,
      })),
    );
    await repo.saveResults(
      [{ id: idOf('classified'), categoryKey: 'sport', detectedLang: 'en', sourceCountry: null }],
      STAMP,
    );
    expect(await repo.countFailed()).toBe(1);
    sqlite.prepare('UPDATE articles SET is_starred = 1 WHERE id = ?').run(idOf('failed'));
    expect(await feeds.removeFeed(feed.id, NOW)).toBe('removed');
    expect(await repo.countFailed()).toBe(0);
  });

  it('does not count a third attempt with no error as failed until sweepStuck records it', async () => {
    const { repo, sqlite, idOf } = await setup([article('killed', 1), article('second', 2)]);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await repo.markStarted([idOf('killed')]);
    }
    await repo.markStarted([idOf('second')]);
    expect(await repo.countFailed()).toBe(0);
    expect(await titles(repo)).toEqual(['second']);
    expect(await repo.sweepStuck()).toEqual([idOf('killed')]);
    expect(await repo.countFailed()).toBe(1);
    expect(state(sqlite)).toEqual([
      { title: 'killed', attempts: 3, last_error: INTERRUPTED, next_attempt_at: null },
      { title: 'second', attempts: 1, last_error: null, next_attempt_at: null },
    ]);
    expect(await repo.sweepStuck()).toEqual([]);
  });

  it('nextDueAt gives the earliest future due time of a pending article', async () => {
    const { repo, idOf } = await setup([
      article('later', 1),
      article('sooner', 2),
      article('due', 3),
      article('spent', 4),
    ]);
    for (const title of ['later', 'sooner', 'due', 'spent']) {
      await repo.markStarted([idOf(title)]);
    }
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
      await repo.markStarted([idOf('spent')]);
    }
    await repo.fail([
      { id: idOf('later'), error: 'timeout', nextAt: NOW + 100 },
      { id: idOf('sooner'), error: 'timeout', nextAt: NOW + 50 },
      { id: idOf('due'), error: 'timeout', nextAt: NOW },
      { id: idOf('spent'), error: 'timeout', nextAt: NOW + 10 },
    ]);
    expect(await repo.nextDueAt(NOW)).toBe(NOW + 50);
    expect(await repo.countPending(NOW)).toBe(1);
    expect(await repo.nextDueAt(NOW + 100)).toBeNull();
  });

  it('clearWaits ends every wait and keeps the attempts (D-30)', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1)]);
    await repo.markStarted([idOf('a')]);
    await repo.fail([{ id: idOf('a'), error: 'timeout', nextAt: NOW + 100 }]);
    await repo.clearWaits();
    expect(state(sqlite)).toEqual([
      { title: 'a', attempts: 1, last_error: 'timeout', next_attempt_at: null },
    ]);
    expect(await titles(repo)).toEqual(['a']);
  });
});

describe('analysis repository: saveResults', () => {
  it('stores one stamped row per article with the sent country and clears its state', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1), article('b', 2)], 'IT');
    await repo.markStarted([idOf('a'), idOf('b')]);
    const saved = await repo.saveResults(
      [
        { id: idOf('a'), categoryKey: 'sport', detectedLang: 'it', sourceCountry: 'IT' },
        { id: idOf('b'), categoryKey: 'other', detectedLang: null, sourceCountry: null },
      ],
      STAMP,
    );
    expect(saved).toEqual([idOf('a'), idOf('b')]);
    expect(
      sqlite
        .prepare(
          'SELECT article_id, category_key, confidence, detected_lang, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at, source_country FROM article_classification ORDER BY article_id',
        )
        .all(),
    ).toEqual([
      {
        article_id: idOf('a'),
        category_key: 'sport',
        confidence: null,
        detected_lang: 'it',
        provider_id: 'compatible',
        model_id: 'local-model',
        prompt_version: 1,
        taxonomy_version: 1,
        analyzed_at: NOW,
        source_country: 'IT',
      },
      {
        article_id: idOf('b'),
        category_key: 'other',
        confidence: null,
        detected_lang: null,
        provider_id: 'compatible',
        model_id: 'local-model',
        prompt_version: 1,
        taxonomy_version: 1,
        analyzed_at: NOW,
        source_country: null,
      },
    ]);
    expect(count(sqlite, 'analysis_state')).toBe(0);
  });

  it('skips deleted ids and keeps one row per article', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1)]);
    const row = { id: idOf('a'), categoryKey: 'sport', detectedLang: 'en', sourceCountry: null };
    expect(await repo.saveResults([row, { ...row, id: 9999 }], STAMP)).toEqual([idOf('a')]);
    await repo.saveResults([{ ...row, categoryKey: 'tech' }], STAMP);
    expect(count(sqlite, 'article_classification')).toBe(1);
    expect(sqlite.prepare('SELECT category_key FROM article_classification').get()).toEqual({
      category_key: 'tech',
    });
  });
});

// An article with this link (null for none).
function linked(title: string, link: string | null, publishedAt = 1): NewArticle {
  return { ...article(title, publishedAt), link };
}

// Feeds A and B with these countries and articles, A's first.
async function twoFeeds(
  a: { country?: string | null; items: NewArticle[] },
  b: { country?: string | null; items: NewArticle[] },
) {
  const test = await createMigratedDatabase();
  const feeds = createFeedRepo(test.db);
  const feedA = await feeds.insertWithArticles(newFeed('A', a.country ?? null), a.items, 500);
  const feedB = await feeds.insertWithArticles(newFeed('B', b.country ?? null), b.items, 500);
  const repo = createAnalysisRepo(test.db);
  const idOf = (title: string) =>
    (test.sqlite.prepare('SELECT id FROM articles WHERE title = ?').get(title) as { id: number })
      .id;
  const classify = (title: string, stamp: Partial<AnalysisStamp> = {}, sourceCountry = null) =>
    repo.saveResults(
      [{ id: idOf(title), categoryKey: 'sport', detectedLang: 'it', sourceCountry }],
      { ...STAMP, ...stamp },
    );
  const categorized = () =>
    (
      test.sqlite
        .prepare(
          'SELECT a.title FROM article_classification c JOIN articles a ON a.id = c.article_id ORDER BY a.title',
        )
        .all() as { title: string }[]
    ).map((row) => row.title);
  return { ...test, feeds, feedA, feedB, repo, idOf, classify, categorized };
}

const CURRENT = { promptVersion: 1, taxonomyVersion: 1 };
const SHARED = 'https://example.com/shared';

function planOf(
  sqlite: Awaited<ReturnType<typeof twoFeeds>>['sqlite'],
  { query, params }: { query: string; params: unknown[] },
): string {
  return (sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[])
    .map((row) => row.detail)
    .join('\n');
}

describe('analysis repository: pending links', () => {
  it('marks an article whose link another article of its feed has', async () => {
    const { repo } = await twoFeeds(
      {
        items: [
          linked('twin 1', SHARED, 1),
          linked('twin 2', SHARED, 2),
          linked('no link 1', null, 3),
          linked('no link 2', null, 4),
        ],
      },
      { items: [linked('elsewhere', SHARED, 5)] },
    );
    const rows = await repo.pending(100, NOW);
    expect(Object.fromEntries(rows.map((row) => [row.title, row.linkSharedInFeed]))).toEqual({
      'twin 1': true,
      'twin 2': true,
      'no link 1': false,
      'no link 2': false,
      elsewhere: false,
    });
    expect(rows.map((row) => row.sortKey)).toEqual([5, 4, 3, 2, 1]);
  });
});

describe('analysis repository: reuseByLink', () => {
  it('copies a stored result with the same link and country from another feed', async () => {
    const { repo, sqlite, idOf } = await twoFeeds(
      { country: 'IT', items: [linked('donor', SHARED)] },
      { country: 'IT', items: [linked('recipient', SHARED)] },
    );
    await repo.saveResults(
      [{ id: idOf('donor'), categoryKey: 'sport', detectedLang: 'it', sourceCountry: 'IT' }],
      { ...STAMP, analyzedAt: NOW - 5 },
    );
    await repo.markStarted([idOf('recipient')]);
    expect(await repo.reuseByLink(CURRENT)).toEqual([
      { id: idOf('recipient'), categoryKey: 'sport' },
    ]);
    expect(count(sqlite, 'analysis_state')).toBe(0);
    expect(
      sqlite
        .prepare(
          'SELECT category_key, confidence, detected_lang, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at, source_country FROM article_classification WHERE article_id = ?',
        )
        .get(idOf('recipient')),
    ).toEqual({
      category_key: 'sport',
      confidence: null,
      detected_lang: 'it',
      provider_id: 'compatible',
      model_id: 'local-model',
      prompt_version: 1,
      taxonomy_version: 1,
      analyzed_at: NOW - 5,
      source_country: 'IT',
    });
    expect(await repo.pending(100, NOW)).toEqual([]);
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
  });

  it('matches no country with no country', async () => {
    const { repo, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { items: [linked('recipient', SHARED)] },
    );
    await classify('donor');
    expect(await repo.reuseByLink(CURRENT)).toHaveLength(1);
    expect(categorized()).toEqual(['donor', 'recipient']);
  });

  it('copies nothing across a different country', async () => {
    const { repo, idOf, categorized } = await twoFeeds(
      { country: 'IT', items: [linked('donor', SHARED)] },
      { country: 'FR', items: [linked('recipient', SHARED)] },
    );
    await repo.saveResults(
      [{ id: idOf('donor'), categoryKey: 'sport', detectedLang: 'it', sourceCountry: 'IT' }],
      STAMP,
    );
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor']);
  });

  it('copies nothing between a country and no country', async () => {
    const { repo, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { country: 'IT', items: [linked('recipient', SHARED)] },
    );
    // The donor was sent with no country; the recipient's feed has one.
    await classify('donor');
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor']);
  });

  it.each([
    ['prompt', { promptVersion: 0 }],
    ['taxonomy', { taxonomyVersion: 0 }],
  ])('copies nothing from a donor with an older %s version', async (_, stamp) => {
    const { repo, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { items: [linked('recipient', SHARED)] },
    );
    await classify('donor', stamp);
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor']);
  });

  it('copies nothing for a null link', async () => {
    const { repo, classify, categorized } = await twoFeeds(
      { items: [linked('donor', null)] },
      { items: [linked('recipient', null)] },
    );
    await classify('donor');
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor']);
  });

  it("copies nothing when the link appears twice in the recipient's feed", async () => {
    const { repo, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { items: [linked('recipient', SHARED, 1), linked('same page', SHARED, 2)] },
    );
    await classify('donor');
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor']);
  });

  it("copies nothing when the link appears twice in the donor's feed", async () => {
    const { repo, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED, 1), linked('same page', SHARED, 2)] },
      { items: [linked('recipient', SHARED)] },
    );
    await classify('donor');
    await classify('same page');
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor', 'same page']);
  });

  it('copies nothing to an article of a removed feed', async () => {
    const { repo, feeds, feedB, sqlite, idOf, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { items: [linked('recipient', SHARED)] },
    );
    await classify('donor');
    sqlite.prepare('UPDATE articles SET is_starred = 1 WHERE id = ?').run(idOf('recipient'));
    expect(await feeds.removeFeed(feedB.id, NOW)).toBe('removed');
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor']);
  });

  it('copies from a saved article of a removed feed', async () => {
    const { repo, feeds, feedA, sqlite, idOf, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { items: [linked('recipient', SHARED)] },
    );
    await classify('donor');
    sqlite.prepare('UPDATE articles SET is_starred = 1 WHERE id = ?').run(idOf('donor'));
    expect(await feeds.removeFeed(feedA.id, NOW)).toBe('removed');
    expect(await repo.reuseByLink(CURRENT)).toHaveLength(1);
    expect(categorized()).toEqual(['donor', 'recipient']);
  });

  it(`copies nothing to an article with ${MAX_ATTEMPTS} attempts`, async () => {
    const { repo, idOf, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { items: [linked('recipient', SHARED)] },
    );
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await repo.markStarted([idOf('recipient')]);
    }
    await classify('donor');
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(categorized()).toEqual(['donor']);
  });

  it('copies to at most 500 articles per call', async () => {
    const links = Array.from({ length: 501 }, (_, i) => `https://example.com/story/${i}`);
    const { repo, sqlite } = await twoFeeds(
      { items: links.map((link, i) => linked(`donor ${i}`, link)) },
      { items: links.map((link, i) => linked(`recipient ${i}`, link)) },
    );
    const donors = (
      sqlite.prepare("SELECT id FROM articles WHERE title LIKE 'donor %'").all() as {
        id: number;
      }[]
    ).map(({ id }) => ({ id, categoryKey: 'tech', detectedLang: 'en', sourceCountry: null }));
    await repo.saveResults(donors, STAMP);
    expect(await repo.reuseByLink(CURRENT)).toHaveLength(500);
    expect(await repo.reuseByLink(CURRENT)).toHaveLength(1);
    expect(await repo.reuseByLink(CURRENT)).toEqual([]);
    expect(count(sqlite, 'article_classification')).toBe(1002);
  });

  it('finds donors through idx_articles_link', async () => {
    const { repo, sqlite, classify, queries } = await twoFeeds(
      { items: [linked('donor', SHARED)] },
      { items: [linked('recipient', SHARED)] },
    );
    await classify('donor');
    const before = queries.length;
    await repo.reuseByLink(CURRENT);
    const select = queries.slice(before).find(({ query }) => query.includes('reuse_donor_id'));
    expect(select).toBeDefined();
    expect(planOf(sqlite, select ?? { query: '', params: [] })).toMatch(/idx_articles_link\b/);
  });
});

describe('analysis repository: pendingTwins', () => {
  it('leaves out classified articles and a link repeated within a feed', async () => {
    const { repo, classify } = await twoFeeds(
      {
        country: 'IT',
        items: [linked('newest', SHARED, 9), linked('other link', 'https://example.com/o', 8)],
      },
      {
        country: 'IT',
        items: [linked('waiting', SHARED, 1), linked('classified', SHARED, 2)],
      },
    );
    // Feed B has the link twice, so neither of its articles is a twin.
    expect(await repo.pendingTwins([{ link: SHARED, country: 'IT' }], NOW)).toEqual([
      expect.objectContaining({ title: 'newest', linkSharedInFeed: false }),
    ]);
    // Once one of them is classified, the other's link is still repeated in its feed.
    await classify('classified');
    expect(await repo.pendingTwins([{ link: SHARED, country: 'IT' }], NOW)).toEqual([
      expect.objectContaining({ title: 'newest' }),
    ]);
  });

  it('ignores due time, and leaves out other countries, removed feeds and spent articles', async () => {
    const { repo, feeds, sqlite, idOf } = await twoFeeds(
      { country: 'IT', items: [linked('newest', SHARED, 9)] },
      { country: 'IT', items: [linked('waiting', SHARED, 1)] },
    );
    await feeds.insertWithArticles(newFeed('C', 'FR'), [linked('french', SHARED, 3)], 500);
    const gone = await feeds.insertWithArticles(newFeed('D', 'IT'), [linked('gone', SHARED)], 500);
    await feeds.insertWithArticles(newFeed('E', 'IT'), [linked('spent', SHARED)], 500);
    sqlite.prepare('UPDATE articles SET is_starred = 1 WHERE id = ?').run(idOf('gone'));
    expect(await feeds.removeFeed(gone.id, NOW)).toBe('removed');
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await repo.markStarted([idOf('spent')]);
    }
    const waiting = idOf('waiting');
    await repo.markStarted([waiting]);
    await repo.fail([{ id: waiting, error: 'timeout', nextAt: NOW + 1_000_000 }]);
    const twins = await repo.pendingTwins([{ link: SHARED, country: 'IT' }], NOW);
    expect(twins.map((row) => [row.title, row.attempts]).sort()).toEqual([
      ['newest', 0],
      ['waiting', 1],
    ]);
    expect(
      (await repo.pendingTwins([{ link: SHARED, country: 'FR' }], NOW)).map((row) => row.title),
    ).toEqual(['french']);
    expect(await repo.pendingTwins([{ link: SHARED, country: null }], NOW)).toEqual([]);
    expect(await repo.pendingTwins([], NOW)).toEqual([]);
  });

  it('looks the links up through idx_articles_link', async () => {
    const { repo, sqlite, queries } = await twoFeeds(
      { items: [linked('a', SHARED)] },
      { items: [linked('b', SHARED)] },
    );
    await repo.pendingTwins([{ link: SHARED, country: null }], NOW);
    const plan = planOf(sqlite, queries.at(-1) ?? { query: '', params: [] });
    expect(plan).toMatch(/SEARCH articles USING INDEX idx_articles_link \(link=\?\)/);
  });
});

describe('analysis repository: the 72-hour age limit', () => {
  // Published at T, so at LIMIT_NOW it is exactly MAX_ANALYSIS_AGE_MS old.
  const T = 10_000_000;
  const LIMIT_NOW = T + MAX_ANALYSIS_AGE_MS;

  it('is 72 hours', () => {
    expect(MAX_ANALYSIS_AGE_MS).toBe(72 * 60 * 60 * 1000);
  });

  it('keeps an article exactly 72 hours old pending, and leaves out one 1 ms older', async () => {
    const { repo } = await setup([article('stale', T - 1), article('edge', T)]);
    expect(await titles(repo, LIMIT_NOW)).toEqual(['edge']);
    expect(await repo.countPending(LIMIT_NOW)).toBe(1);
    expect(await titles(repo, LIMIT_NOW + 1)).toEqual([]);
    expect(await repo.countPending(LIMIT_NOW + 1)).toBe(0);
  });

  it('ages an undated article from its fetch time', async () => {
    // insertWithArticles fetches at 500.
    const { repo } = await setup([article('undated', null)]);
    expect(await titles(repo, 500 + MAX_ANALYSIS_AGE_MS)).toEqual(['undated']);
    expect(await titles(repo, 501 + MAX_ANALYSIS_AGE_MS)).toEqual([]);
  });

  it('keeps an article with a future date pending', async () => {
    const { repo } = await setup([article('future', LIMIT_NOW + 1_000_000)]);
    expect(await titles(repo, LIMIT_NOW)).toEqual(['future']);
    expect(await repo.countPending(LIMIT_NOW)).toBe(1);
  });

  it('arms no retry for an article too old at now', async () => {
    const { repo, idOf } = await setup([article('stale', T - 1), article('edge', T)]);
    await repo.markStarted([idOf('stale'), idOf('edge')]);
    await repo.fail([
      { id: idOf('stale'), error: 'timeout', nextAt: LIMIT_NOW + 10 },
      { id: idOf('edge'), error: 'timeout', nextAt: LIMIT_NOW + 50 },
    ]);
    expect(await repo.nextDueAt(LIMIT_NOW)).toBe(LIMIT_NOW + 50);
    expect(await repo.nextDueAt(LIMIT_NOW + 1)).toBeNull();
  });

  it('gives no twin too old at now', async () => {
    const { repo } = await twoFeeds(
      { items: [linked('edge', SHARED, T)] },
      { items: [linked('stale', SHARED, T - 1)] },
    );
    const twins = async (now: number) =>
      (await repo.pendingTwins([{ link: SHARED, country: null }], now)).map((row) => row.title);
    expect(await twins(LIMIT_NOW)).toEqual(['edge']);
    expect(await twins(LIMIT_NOW + 1)).toEqual([]);
    expect(await twins(T)).toEqual(['edge', 'stale']);
  });

  it('still copies a stored result by link to a too-old article, and keeps its state rows', async () => {
    const { repo, sqlite, idOf, classify, categorized } = await twoFeeds(
      { items: [linked('donor', SHARED, LIMIT_NOW)] },
      { items: [linked('old', SHARED, T - 1), linked('old failed', 'https://example.com/f', 1)] },
    );
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await repo.markStarted([idOf('old failed')]);
    }
    await repo.fail([{ id: idOf('old failed'), error: 'refused', nextAt: null }]);
    await classify('donor');
    expect(await titles(repo, LIMIT_NOW)).toEqual([]);
    expect(await repo.reuseByLink(CURRENT)).toEqual([{ id: idOf('old'), categoryKey: 'sport' }]);
    expect(categorized()).toEqual(['donor', 'old']);
    // A too-old article that failed stays failed, its attempt row as it was.
    expect(await repo.countFailed()).toBe(1);
    expect(
      sqlite
        .prepare('SELECT attempts, last_error FROM analysis_state WHERE article_id = ?')
        .get(idOf('old failed')),
    ).toEqual({ attempts: 3, last_error: 'refused' });
  });
});
