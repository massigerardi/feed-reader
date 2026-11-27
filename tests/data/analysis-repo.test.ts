import { describe, expect, it } from 'vitest';
import {
  type AnalysisStamp,
  createAnalysisRepo,
  MAX_ATTEMPTS,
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
    });
    const query = queries.at(-1)?.query ?? '';
    for (const alias of ['pending_id', 'pending_attempts', 'pending_title', 'pending_link']) {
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

  it('reads the queue from idx_articles_sort_key without a temporary sort', async () => {
    const { repo, sqlite, queries } = await setup([article('a', 1), article('b', 2)]);
    await repo.pending(20, NOW);
    const { query, params } = queries.at(-1) ?? { query: '', params: [] };
    const plan = (
      sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[]
    )
      .map((row) => row.detail)
      .join('\n');
    expect(plan).toMatch(/SCAN articles USING INDEX idx_articles_sort_key\b/);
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

  it('skips an article deleted meanwhile', async () => {
    const { repo, sqlite, idOf } = await setup([article('a', 1)]);
    await repo.markStarted([idOf('a'), 9999]);
    expect(count(sqlite, 'analysis_state')).toBe(1);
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
