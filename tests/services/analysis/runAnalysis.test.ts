import { describe, expect, it } from 'vitest';
import {
  type AnalysisProvider,
  type BatchOutcome,
  CLOUD_LIMITS,
  type FailureKind,
  type PromptArticle,
  validateItems,
} from '../../../src/core';
import { createAnalysisRepo } from '../../../src/data/repos/analysis';
import { createFeedRepo, type NewArticle } from '../../../src/data/repos/feeds';
import {
  NO_STREAKS,
  REJECTED,
  type RunResult,
  type RunStreaks,
  runAnalysis,
  type SavedCategory,
} from '../../../src/services/analysis/runAnalysis';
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
    expect(result).toEqual({ kind: 'done', streaks: NO_STREAKS });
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
    // a waits 5 minutes for its next attempt, so the run ends there.
    expect(result).toMatchObject({ kind: 'done' });
    expect(attempts()).toEqual([{ title: 'a', attempts: 1 }]);
  });

  it('stores nothing for an empty results list and leaves every article waiting', async () => {
    const { categories, attempts, result, calls } = await run(['a', 'b', 'c'], () => []);
    expect(result).toMatchObject({ kind: 'done', streaks: { barren: 1 } });
    expect(calls).toHaveLength(1);
    expect(categories()).toEqual({});
    expect(attempts()).toEqual([
      { title: 'a', attempts: 1 },
      { title: 'b', attempts: 1 },
      { title: 'c', attempts: 1 },
    ]);
  });

  it('stores nothing for a batch of 4 with 2 invalid categories, leaving all 4 waiting', async () => {
    const { categories, attempts, result } = await run(['a', 'b', 'c', 'd'], ([d, c, b, a]) => [
      { ref: a.ref, category: 'sport', lang: 'en' },
      { ref: b.ref, category: 'tech', lang: 'en' },
      { ref: c.ref, category: 'nonsense', lang: 'en' },
      { ref: d.ref, category: 'rubbish', lang: 'en' },
    ]);
    expect(result).toMatchObject({ kind: 'done', streaks: { barren: 1 } });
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
    expect(result).toEqual({ kind: 'done', streaks: NO_STREAKS });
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
    expect(result).toEqual({ kind: 'done', streaks: NO_STREAKS });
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

// A provider whose outcome for each request comes from `answer`, with a clock the test moves.
async function retrying(
  titles: string[],
  answer: (articles: readonly PromptArticle[], call: number) => BatchOutcome,
  { maxItems = 20 } = {},
) {
  const { db, sqlite } = await createMigratedDatabase();
  await createFeedRepo(db).insertWithArticles(
    {
      url: 'https://example.com/feed',
      urlKey: 'example.com/feed',
      title: 'Example',
      siteUrl: null,
      favicon: null,
    },
    titles.map((title, i) => article(title, 1000 + i)),
    500,
  );
  const repo = createAnalysisRepo(db);
  const clock = { now: NOW };
  const calls: string[][] = [];
  const provider: AnalysisProvider = {
    id: 'compatible',
    modelId: 'local-model',
    limits: { ...CLOUD_LIMITS, maxItems },
    outputHeadroom: 0,
    async analyze(articles) {
      calls.push(articles.map((item) => item.title));
      return answer(articles, calls.length);
    },
  };
  let next = 0;
  const once = (streaks: RunStreaks = NO_STREAKS): Promise<RunResult> =>
    runAnalysis({
      provider,
      repo,
      now: () => clock.now,
      newRef: () => `ref${(next++).toString(16)}`,
      onSaved: () => {},
      streaks,
    });
  const sends = (title: string) => calls.filter((call) => call.includes(title)).length;
  const state = () =>
    sqlite
      .prepare(
        'SELECT a.title, s.attempts, s.last_error FROM analysis_state s JOIN articles a ON a.id = s.article_id ORDER BY a.title',
      )
      .all();
  const categorized = () =>
    (
      sqlite
        .prepare(
          'SELECT a.title FROM article_classification c JOIN articles a ON a.id = c.article_id ORDER BY a.title',
        )
        .all() as { title: string }[]
    ).map((row) => row.title);
  return { repo, clock, calls, once, sends, state, categorized };
}

const HOURS_3 = 3 * 60 * 60_000;

const fails = (kind: FailureKind, billed: boolean, retryAfterMs?: number): BatchOutcome => ({
  ok: false,
  kind,
  usage: null,
  billed,
  retryAfterMs,
});

// Answers every article with the category its title names.
const answers = (articles: readonly PromptArticle[]): BatchOutcome => ({
  ok: true,
  ...validateItems(
    articles.map(({ ref, title }) => ({ ref, category: title, lang: 'en' })),
    articles.map((item) => item.ref),
  ),
  usage: { input: 10, output: 10 },
});

// Answers as `answers` does, unless the request holds `title`, which fails it as `kind`.
const failsWith =
  (title: string, kind: FailureKind, billed: boolean) =>
  (articles: readonly PromptArticle[]): BatchOutcome =>
    articles.some((item) => item.title === title) ? fails(kind, billed) : answers(articles);

describe('runAnalysis: bounded retries', () => {
  it('sends each article at most 3 times against an always-billed failure', async () => {
    const titles = ['sport', 'tech', 'health'];
    const { once, clock, sends, repo } = await retrying(titles, () => fails('timeout', true));
    for (let i = 0; i < 20; i += 1) {
      // A fresh streak each time: the pauses are cleared between runs.
      await once();
      clock.now += HOURS_3;
    }
    expect(titles.map(sends)).toEqual([3, 3, 3]);
    expect(await repo.countFailed()).toBe(3);
  });

  it('never consumes an attempt against an always-unbilled failure', async () => {
    const { once, clock, calls, state } = await retrying(['sport', 'tech'], () =>
      fails('server', false),
    );
    for (let i = 0; i < 20; i += 1) {
      expect(await once()).toMatchObject({ kind: 'hold' });
      clock.now += HOURS_3;
    }
    expect(calls).toHaveLength(20);
    expect(state()).toEqual([
      { title: 'sport', attempts: 0, last_error: 'server' },
      { title: 'tech', attempts: 0, last_error: 'server' },
    ]);
  });

  it('waits 5 minutes, then 2 hours, and a wait that ends now is due', async () => {
    const { once, clock, calls } = await retrying(['sport'], () => fails('refused', true));
    await once();
    clock.now += 5 * 60_000 - 1;
    await once();
    expect(calls).toHaveLength(1);
    clock.now += 1;
    await once();
    expect(calls).toHaveLength(2);
    clock.now += 2 * 60 * 60_000;
    await once();
    expect(calls).toHaveLength(3);
  });

  it('holds 1, 5, 30 and 120 minutes, or the longer retry-after; a stored result starts over', async () => {
    let failing = true;
    const { once, clock } = await retrying(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      (articles) => (failing ? fails('rate-limit', false) : answers(articles)),
      { maxItems: 1 },
    );
    let streaks = NO_STREAKS;
    const holds: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const result = await once(streaks);
      if (result.kind !== 'hold') {
        throw new Error(result.kind);
      }
      holds.push((result.until - clock.now) / 60_000);
      streaks = result.streaks;
    }
    expect(holds).toEqual([1, 5, 30, 120, 120]);
    failing = false;
    const done = await once(streaks);
    expect(done).toEqual({ kind: 'done', streaks: NO_STREAKS });

    const { once: again, clock: later } = await retrying(['a'], () =>
      fails('rate-limit', false, 10 * 60_000),
    );
    const held = await again();
    expect(held).toMatchObject({ kind: 'hold', until: later.now + 10 * 60_000 });
  });

  it('isolates an article the provider rejects: the others are categorized, it fails after 3 attempts', async () => {
    const titles = ['sport', 'tech', 'health', 'science'];
    const { once, clock, categorized, state, sends } = await retrying(
      titles,
      failsWith('tech', 'bad-request', false),
    );
    const results: RunResult['kind'][] = [];
    let streaks = NO_STREAKS;
    for (let i = 0; i < 5; i += 1) {
      const result = await once(streaks);
      results.push(result.kind);
      streaks = result.streaks;
      clock.now += HOURS_3;
    }
    expect(results).not.toContain('paused');
    expect(categorized()).toEqual(['health', 'science', 'sport']);
    expect(state()).toEqual([{ title: 'tech', attempts: 3, last_error: REJECTED }]);
    // The refunded batch, then three counted single requests.
    expect(sends('tech')).toBe(4);
  });

  it('remembers an article rejected alone through other failures, so it never counts again', async () => {
    const outcomes: BatchOutcome[] = [
      fails('bad-request', false),
      fails('network', false),
      fails('refused', true),
      fails('bad-request', false),
    ];
    const { once, clock, state, calls } = await retrying(['sport'], () => {
      const next = outcomes.shift();
      if (next === undefined) {
        throw new Error('sent too often');
      }
      return next;
    });
    let streaks = NO_STREAKS;
    const kinds: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const result = await once(streaks);
      kinds.push(result.kind);
      streaks = result.streaks;
      clock.now += HOURS_3;
      // Each kept mark is still there before the next attempt.
      expect(state()).toEqual([
        { title: 'sport', attempts: expect.any(Number), last_error: REJECTED },
      ]);
    }
    expect(calls).toHaveLength(4);
    expect(kinds).toEqual(['done', 'hold', 'done', 'done']);
    expect(streaks.rejectedInRow).toBe(1);
  });

  it('pauses after one batch and two single requests when the provider rejects everything', async () => {
    const { once, calls, state } = await retrying(['a', 'b', 'c'], () =>
      fails('bad-request', false),
    );
    expect(await once()).toMatchObject({ kind: 'paused', reason: 'bad-request' });
    expect(calls).toEqual([['c', 'b', 'a'], ['c'], ['b']]);
    expect(state()).toEqual([
      { title: 'a', attempts: 0, last_error: 'isolate' },
      { title: 'b', attempts: 1, last_error: REJECTED },
      { title: 'c', attempts: 1, last_error: REJECTED },
    ]);
  });

  it('pauses unusable after three barren replies from different batches', async () => {
    const { once, calls } = await retrying(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      (articles) => ({
        ok: true,
        ...validateItems(
          [],
          articles.map((item) => item.ref),
        ),
        usage: null,
      }),
      { maxItems: 2 },
    );
    expect(await once()).toMatchObject({ kind: 'paused', reason: 'unusable' });
    expect(calls).toEqual([
      ['f', 'e'],
      ['d', 'c'],
      ['b', 'a'],
    ]);
  });

  it('starts the barren streak over after a stored result', async () => {
    const { once } = await retrying(
      ['a', 'b', 'c', 'd'],
      (articles, call) =>
        call === 3
          ? answers(articles)
          : {
              ok: true,
              ...validateItems(
                [],
                articles.map((item) => item.ref),
              ),
              usage: null,
            },
      { maxItems: 1 },
    );
    expect(await once()).toMatchObject({ kind: 'done', streaks: { barren: 1, barrenIds: [1] } });
  });

  it('fails a lone refused article after 3 attempts without pausing', async () => {
    const { once, clock, sends, repo } = await retrying(['sport'], () => fails('refused', true));
    let streaks = NO_STREAKS;
    for (let i = 0; i < 6; i += 1) {
      const result = await once(streaks);
      expect(result.kind).toBe('done');
      streaks = result.streaks;
      clock.now += HOURS_3;
    }
    expect(sends('sport')).toBe(3);
    expect(await repo.countFailed()).toBe(1);
  });

  it('marks failed an article whose committed third attempt never settled', async () => {
    const { once, repo, calls, state } = await retrying(['sport'], answers);
    const [{ id }] = await repo.pending(1, NOW);
    for (let i = 0; i < 3; i += 1) {
      await repo.markStarted([id]);
    }
    expect(await once()).toMatchObject({ kind: 'done' });
    expect(calls).toEqual([]);
    expect(state()).toEqual([{ title: 'sport', attempts: 3, last_error: 'interrupted' }]);
    expect(await repo.countFailed()).toBe(1);
  });

  it('settles and saves the reply in flight, then stops before the next batch', async () => {
    const { db } = await createMigratedDatabase();
    await createFeedRepo(db).insertWithArticles(
      { url: 'https://e.com/f', urlKey: 'e.com/f', title: 'E', siteUrl: null, favicon: null },
      [article('sport', 1), article('tech', 2)],
      500,
    );
    let current = true;
    const saved: SavedCategory[] = [];
    const provider: AnalysisProvider = {
      id: 'compatible',
      modelId: 'm',
      limits: { ...CLOUD_LIMITS, maxItems: 1 },
      outputHeadroom: 0,
      async analyze(articles) {
        current = false;
        return answers(articles);
      },
    };
    const result = await runAnalysis({
      provider,
      repo: createAnalysisRepo(db),
      now: () => NOW,
      newRef: () => 'r',
      onSaved: (rows) => saved.push(...rows),
      shouldContinue: () => current,
    });
    expect(result.kind).toBe('stopped');
    expect(saved).toEqual([{ id: expect.any(Number), categoryKey: 'tech' }]);
  });
});
