import { describe, expect, it } from 'vitest';
import {
  type AnalysisProvider,
  type BatchOutcome,
  CLOUD_LIMITS,
  type PromptArticle,
  validateItems,
} from '../../../src/core';
import { createAnalysisRepo } from '../../../src/data/repos/analysis';
import { createFeedRepo, type NewArticle } from '../../../src/data/repos/feeds';
import { runAnalysis, type SavedCategory } from '../../../src/services/analysis/runAnalysis';
import { count, createMigratedDatabase } from '../../data/testDatabase';

const NOW = 1_800_000_000_000;

function article(title: string, publishedAt: number): NewArticle {
  return {
    identityKey: `guid:${title}`,
    guid: title,
    link: `https://alice:pw@example.com/${title}`,
    title,
    author: null,
    summary: `Summary of ${title}`,
    content: `<p>Content of ${title}</p>`,
    publishedAt,
    imageUrl: null,
  };
}

// The raw reply items for the articles a request received.
type Script = (articles: readonly PromptArticle[]) => unknown[];

// A provider whose raw reply comes from the script and goes through validateItems, as a real one
// does. Records each request, and the attempts stored when it was sent.
function scriptedProvider(script: Script, attemptsNow: () => unknown[], maxItems = 20) {
  const calls: { articles: readonly PromptArticle[]; attempts: unknown[] }[] = [];
  const provider: AnalysisProvider = {
    id: 'compatible',
    modelId: 'local-model',
    limits: { ...CLOUD_LIMITS, maxItems },
    outputHeadroom: 0,
    async analyze(articles): Promise<BatchOutcome> {
      calls.push({ articles, attempts: attemptsNow() });
      return {
        ok: true,
        ...validateItems(
          script(articles),
          articles.map((item) => item.ref),
        ),
        usage: { input: 100, output: 20 },
      };
    },
  };
  return { provider, calls };
}

// Saves a feed with these articles (newest is the last title), then runs analysis with the script.
async function run(
  titles: string[],
  script: Script,
  { country = null as string | null, maxItems = 20 } = {},
) {
  const { db, sqlite } = await createMigratedDatabase();
  await createFeedRepo(db).insertWithArticles(
    {
      url: 'https://example.com/feed',
      urlKey: 'example.com/feed',
      title: 'Example',
      siteUrl: null,
      favicon: null,
      sourceCountry: country,
    },
    titles.map((title, i) => article(title, 1000 + i)),
    500,
  );
  const attempts = () =>
    sqlite
      .prepare(
        'SELECT a.title, s.attempts FROM analysis_state s JOIN articles a ON a.id = s.article_id ORDER BY a.title',
      )
      .all();
  const { provider, calls } = scriptedProvider(script, attempts, maxItems);
  const saved: SavedCategory[][] = [];
  let next = 0;
  const result = await runAnalysis({
    provider,
    repo: createAnalysisRepo(db),
    now: () => NOW,
    newRef: () => `ref${(next++).toString(16)}`,
    onSaved: (rows) => saved.push(rows),
  });
  const categories = () =>
    Object.fromEntries(
      (
        sqlite
          .prepare(
            'SELECT a.title, c.category_key FROM article_classification c JOIN articles a ON a.id = c.article_id',
          )
          .all() as { title: string; category_key: string }[]
      ).map((row) => [row.title, row.category_key]),
    );
  return { sqlite, result, calls, saved, categories, attempts };
}

// Answers every article with the category its title names, in reverse order.
const byTitle: Script = (articles) =>
  articles.toReversed().map(({ ref, title }) => ({ ref, category: title, lang: 'en' }));

describe('runAnalysis', () => {
  it('sends ref, title and link only, newest first, and maps a reordered reply by ref', async () => {
    const { result, calls, categories, saved, sqlite } = await run(
      ['sport', 'politics', 'tech'],
      byTitle,
    );
    expect(result).toEqual({ kind: 'done' });
    expect(calls).toHaveLength(1);
    expect(calls[0].articles).toEqual([
      { ref: 'ref0', title: 'tech', link: 'https://example.com/tech' },
      { ref: 'ref1', title: 'politics', link: 'https://example.com/politics' },
      { ref: 'ref2', title: 'sport', link: 'https://example.com/sport' },
    ]);
    expect(categories()).toEqual({ sport: 'sport', politics: 'politics', tech: 'tech' });
    expect(saved.flat().map((row) => row.categoryKey)).toEqual(['tech', 'politics', 'sport']);
    expect(count(sqlite, 'analysis_state')).toBe(0);
  });

  it('commits the attempt before the request is sent', async () => {
    const { calls } = await run(['sport', 'tech'], byTitle);
    expect(calls[0].attempts).toEqual([
      { title: 'sport', attempts: 1 },
      { title: 'tech', attempts: 1 },
    ]);
  });

  it('sends the feed country and stamps it on the result', async () => {
    const { calls, sqlite } = await run(['sport'], byTitle, { country: 'IT' });
    expect(calls[0].articles).toEqual([
      { ref: 'ref0', country: 'IT', title: 'sport', link: 'https://example.com/sport' },
    ]);
    expect(
      sqlite
        .prepare(
          'SELECT category_key, source_country, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at FROM article_classification',
        )
        .all(),
    ).toEqual([
      {
        category_key: 'sport',
        source_country: 'IT',
        provider_id: 'compatible',
        model_id: 'local-model',
        prompt_version: 1,
        taxonomy_version: 1,
        analyzed_at: NOW,
      },
    ]);
  });

  it('stores an unknown or absent category as other, and a padded upper-case key as that key', async () => {
    const { categories } = await run(['a', 'b', 'c'], ([c, b, a]) => [
      { ref: a.ref, category: 'gossip', lang: 'en' },
      { ref: b.ref, lang: 'en' },
      { ref: c.ref, category: '  SPORT ', lang: 'en' },
    ]);
    expect(categories()).toEqual({ a: 'other', b: 'other', c: 'sport' });
  });

  it('stores nothing for a ref answered twice and ignores an unsent ref', async () => {
    const { categories, attempts, result } = await run(['a', 'b'], (articles) =>
      articles.flatMap(({ ref, title }) =>
        title === 'a'
          ? [
              { ref, category: 'sport', lang: 'en' },
              { ref, category: 'tech', lang: 'en' },
            ]
          : [
              { ref, category: 'politics', lang: 'en' },
              { ref: 'unsent', category: 'health', lang: 'en' },
            ],
      ),
    );
    expect(categories()).toEqual({ b: 'politics' });
    // Only a was left: its second run saved nothing again, so the run stopped there.
    expect(result).toEqual({ kind: 'stalled' });
    expect(attempts()).toEqual([{ title: 'a', attempts: 2 }]);
  });

  it('stores nothing for an empty results list and leaves every article pending', async () => {
    const { categories, attempts, result, calls } = await run(['a', 'b', 'c'], () => []);
    expect(result).toEqual({ kind: 'stalled' });
    expect(calls).toHaveLength(1);
    expect(categories()).toEqual({});
    expect(attempts()).toEqual([
      { title: 'a', attempts: 1 },
      { title: 'b', attempts: 1 },
      { title: 'c', attempts: 1 },
    ]);
  });

  it('stores nothing for a batch of 4 with 2 invalid categories, leaving all 4 pending', async () => {
    const { categories, attempts, result } = await run(['a', 'b', 'c', 'd'], ([d, c, b, a]) => [
      { ref: a.ref, category: 'sport', lang: 'en' },
      { ref: b.ref, category: 'tech', lang: 'en' },
      { ref: c.ref, category: 'nonsense', lang: 'en' },
      { ref: d.ref, category: 'rubbish', lang: 'en' },
    ]);
    expect(result).toEqual({ kind: 'failed', failure: 'invalid-output' });
    expect(categories()).toEqual({});
    expect(attempts()).toHaveLength(4);
  });

  it('stores three keys and one other for a batch of 4 with 1 invalid category', async () => {
    const { categories, result } = await run(['a', 'b', 'c', 'd'], ([d, c, b, a]) => [
      { ref: a.ref, category: 'sport', lang: 'en' },
      { ref: b.ref, category: 'tech', lang: 'en' },
      { ref: c.ref, category: 'health', lang: 'en' },
      { ref: d.ref, category: 'rubbish', lang: 'en' },
    ]);
    expect(result).toEqual({ kind: 'done' });
    expect(categories()).toEqual({ a: 'sport', b: 'tech', c: 'health', d: 'other' });
  });

  it('passes a batch of 3 through, whatever its invalid categories', async () => {
    const { categories } = await run(['a', 'b', 'c'], (articles) =>
      articles.map(({ ref }) => ({ ref, category: 'rubbish', lang: 'en' })),
    );
    expect(categories()).toEqual({ a: 'other', b: 'other', c: 'other' });
  });

  it('runs batch after batch until nothing is pending, one row per article', async () => {
    const titles = ['sport', 'tech', 'health', 'science', 'culture'];
    const { calls, sqlite, result } = await run(titles, byTitle, { maxItems: 2 });
    expect(result).toEqual({ kind: 'done' });
    expect(calls.map((call) => call.articles.map((item) => item.title))).toEqual([
      ['culture', 'science'],
      ['health', 'tech'],
      ['sport'],
    ]);
    expect(count(sqlite, 'article_classification')).toBe(5);
    expect(
      sqlite
        .prepare(
          'SELECT article_id, count(*) AS n FROM article_classification GROUP BY article_id HAVING n > 1',
        )
        .all(),
    ).toEqual([]);
  });

  it('gives every article of a batch its own ref', async () => {
    const { db } = await createMigratedDatabase();
    await createFeedRepo(db).insertWithArticles(
      { url: 'https://e.com/f', urlKey: 'e.com/f', title: 'E', siteUrl: null, favicon: null },
      [article('a', 1), article('b', 2), article('c', 3)],
      500,
    );
    const { provider, calls } = scriptedProvider(byTitle, () => []);
    const refs = ['same', 'same', 'other', 'same', 'third'];
    await runAnalysis({
      provider,
      repo: createAnalysisRepo(db),
      now: () => NOW,
      newRef: () => refs.shift() ?? 'spare',
      onSaved: () => {},
    });
    expect(calls[0].articles.map((item) => item.ref)).toEqual(['same', 'other', 'third']);
  });
});
