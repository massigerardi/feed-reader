import { describe, expect, it } from 'vitest';
import {
  type ArticleView,
  createArticleRepo,
  type ReadingCursor,
  type ReadingListRow,
  type ReadingOrder,
} from '../../src/data/repos/articles';
import { createFeedRepo, type NewArticle } from '../../src/data/repos/feeds';
import { createMigratedDatabase, type LoggedQuery } from './testDatabase';

type TestDatabase = Awaited<ReturnType<typeof createMigratedDatabase>>;

function article(title: string, publishedAt: number | null): NewArticle {
  return {
    identityKey: `guid:${title}`,
    guid: title,
    link: null,
    title,
    author: null,
    summary: null,
    content: null,
    publishedAt,
    imageUrl: null,
  };
}

async function withFeed(items: NewArticle[], fetchedAt = 1000) {
  const test = await createMigratedDatabase();
  const feed = await createFeedRepo(test.db).insertWithArticles(
    {
      url: 'https://example.com/feed',
      urlKey: 'example.com/feed',
      title: 'Example',
      siteUrl: null,
      favicon: null,
    },
    items,
    fetchedAt,
  );
  return { ...test, feed, repo: createArticleRepo(test.db) };
}

function newFeed(title: string) {
  return {
    url: `https://example.com/${title}`,
    urlKey: `example.com/${title}`,
    title,
    siteUrl: null,
    favicon: null,
  };
}

// Feed A from withFeed, plus feed B with its own articles.
async function withTwoFeeds(a: NewArticle[], b: NewArticle[]) {
  const test = await withFeed(a);
  const feedB = await createFeedRepo(test.db).insertWithArticles(newFeed('B'), b, 1000);
  return { ...test, feedA: test.feed, feedB };
}

const ALL_VIEW: ArticleView = { kind: 'all' };
const SAVED_VIEW: ArticleView = { kind: 'saved' };

// The All view, read and unread articles alike: Unread only off.
const ALL = { view: ALL_VIEW, unreadOnly: false, since: 0 };
const SAVED_VIEW_FILTER = { view: SAVED_VIEW, unreadOnly: false, since: 0 };

async function titles(
  repo: ReturnType<typeof createArticleRepo>,
  order: ReadingOrder = 'newest',
): Promise<string[]> {
  return (await repo.listVisible({ order, cursor: null, limit: 100, ...ALL })).rows.map(
    (row) => row.title,
  );
}

// Reads every page, checking each holds at most `limit` rows.
async function allPages(
  repo: ReturnType<typeof createArticleRepo>,
  order: ReadingOrder,
  limit: number,
  filter: { view: ArticleView; unreadOnly: boolean; since: number } = ALL,
): Promise<ReadingListRow[]> {
  const rows: ReadingListRow[] = [];
  let cursor: ReadingCursor | null = null;
  do {
    const page = await repo.listVisible({ order, cursor, limit, ...filter });
    expect(page.rows.length).toBeLessThanOrEqual(limit);
    rows.push(...page.rows);
    cursor = page.next;
  } while (cursor !== null);
  return rows;
}

const byNumber = (a: number, b: number) => a - b;

function idOf(sqlite: TestDatabase['sqlite'], title: string): number {
  return (sqlite.prepare('SELECT id FROM articles WHERE title = ?').get(title) as { id: number })
    .id;
}

function setOverride(sqlite: TestDatabase['sqlite'], title: string, visibility: string) {
  sqlite
    .prepare(
      'INSERT INTO article_override (article_id, visibility, category_key, created_at) VALUES (?, ?, NULL, 1)',
    )
    .run(idOf(sqlite, title), visibility);
}

function addCriterion(
  sqlite: TestDatabase['sqlite'],
  id: number,
  { enabled = 1, deletedAt = null }: { enabled?: number; deletedAt?: number | null } = {},
) {
  sqlite
    .prepare(
      'INSERT INTO criteria (id, text, enabled, created_at, deleted_at) VALUES (?, ?, ?, 1, ?)',
    )
    .run(id, `criterion ${id}`, enabled, deletedAt);
}

function addVerdict(
  sqlite: TestDatabase['sqlite'],
  title: string,
  criterionId: number,
  matched: number,
) {
  sqlite
    .prepare(
      `INSERT INTO criterion_matches (article_id, criterion_id, matched, reason, provider_id, model_id, prompt_version, evaluated_at)
        VALUES (?, ?, ?, NULL, 'fake', 'fake', 1, 1)`,
    )
    .run(idOf(sqlite, title), criterionId, matched);
}

describe('article repository', () => {
  it('lists newest first or oldest first, with the feed title', async () => {
    const { repo } = await withFeed([article('B', 200), article('A', 100), article('C', 300)]);
    expect(await titles(repo, 'newest')).toEqual(['C', 'B', 'A']);
    expect(await titles(repo, 'oldest')).toEqual(['A', 'B', 'C']);
    const [first] = (await repo.listVisible({ order: 'newest', cursor: null, limit: 1, ...ALL }))
      .rows;
    expect(first).toEqual({
      id: expect.any(Number),
      title: 'C',
      publishedAt: 300,
      feedTitle: 'Example',
      sortKey: 300,
      isRead: false,
      isStarred: false,
      feedFavicon: null,
      imageUrl: null,
      categoryKey: null,
    });
  });

  it("returns each row's stored category key, or null, under a unique alias", async () => {
    const { repo, sqlite, queries } = await withFeed([
      article('Sport', 200),
      article('Plain', 100),
    ]);
    const id = (
      sqlite.prepare("SELECT id FROM articles WHERE title = 'Sport'").get() as { id: number }
    ).id;
    sqlite
      .prepare(
        "INSERT INTO article_classification (article_id, category_key, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at) VALUES (?, 'sport', 'p', 'm', 1, 1, 0)",
      )
      .run(id);
    const { rows } = await repo.listVisible({ order: 'newest', cursor: null, limit: 10, ...ALL });
    expect(rows.map((row) => [row.title, row.categoryKey])).toEqual([
      ['Sport', 'sport'],
      ['Plain', null],
    ]);
    expect(queries.at(-1)?.query).toContain('"category_key"');
    // Saved and a feed's list carry it too.
    sqlite.prepare('UPDATE articles SET is_starred = 1 WHERE id = ?').run(id);
    const saved = await repo.listVisible({
      order: 'newest',
      cursor: null,
      limit: 10,
      ...SAVED_VIEW_FILTER,
    });
    expect(saved.rows.map((row) => row.categoryKey)).toEqual(['sport']);
  });

  it("returns each row's image URL and its feed's favicon", async () => {
    const test = await createMigratedDatabase();
    await createFeedRepo(test.db).insertWithArticles(
      {
        url: 'https://example.com/feed',
        urlKey: 'example.com/feed',
        title: 'Example',
        siteUrl: null,
        favicon: 'data:image/png;base64,AAAA',
      },
      [
        { ...article('Pictured', 200), imageUrl: 'https://example.com/a.jpg' },
        article('Plain', 100),
      ],
      1000,
    );
    const { rows } = await createArticleRepo(test.db).listVisible({
      order: 'newest',
      cursor: null,
      limit: 10,
      ...ALL,
    });
    expect(
      rows.map(({ title, imageUrl, feedFavicon }) => ({ title, imageUrl, feedFavicon })),
    ).toEqual([
      {
        title: 'Pictured',
        imageUrl: 'https://example.com/a.jpg',
        feedFavicon: 'data:image/png;base64,AAAA',
      },
      { title: 'Plain', imageUrl: null, feedFavicon: 'data:image/png;base64,AAAA' },
    ]);
  });

  it('sorts an undated article by its fetch time and keeps its publish time null', async () => {
    const { db, repo, feed } = await withFeed([article('Old', 100), article('New', 3000)], 1000);
    await createFeedRepo(db).insertNewArticles(feed.id, [article('Undated', null)], 2000);
    expect(await titles(repo, 'newest')).toEqual(['New', 'Undated', 'Old']);
    expect(await titles(repo, 'oldest')).toEqual(['Old', 'Undated', 'New']);
    const undated = (await repo.listVisible({ order: 'newest', cursor: null, limit: 2, ...ALL }))
      .rows[1];
    expect(undated).toMatchObject({ title: 'Undated', publishedAt: null, sortKey: 2000 });
  });

  it('pages by keyset with no duplicates or gaps, including rows sharing a sort key', async () => {
    // 25 articles over 8 distinct timestamps, so ties span page boundaries.
    const items = Array.from({ length: 25 }, (_, i) => article(`T${i}`, Math.floor(i / 3) * 10));
    const { repo, queries } = await withFeed(items);
    const everything = (
      await repo.listVisible({ order: 'newest', cursor: null, limit: 100, ...ALL })
    ).rows;
    expect(everything).toHaveLength(25);

    for (const order of ['newest', 'oldest'] as const) {
      const expected = (await repo.listVisible({ order, cursor: null, limit: 100, ...ALL })).rows;
      queries.length = 0;
      const paged = await allPages(repo, order, 4);
      expect(paged).toEqual(expected);
      expect(new Set(paged.map((row) => row.id)).size).toBe(25);
      // Seven pages: six full ones and a last one of one row.
      expect(queries).toHaveLength(7);
      for (const { query } of queries) {
        expect(query).toMatch(/\blimit \?$/i);
        expect(query).not.toMatch(/\boffset\b/i);
      }
    }
    expect((await allPages(repo, 'oldest', 4)).map((row) => row.id)).toEqual(
      everything.map((row) => row.id).reverse(),
    );
  });

  it('returns no next cursor on a short last page', async () => {
    const { repo } = await withFeed([article('A', 1), article('B', 2)]);
    expect(
      (await repo.listVisible({ order: 'newest', cursor: null, limit: 3, ...ALL })).next,
    ).toBeNull();
    const full = await repo.listVisible({ order: 'newest', cursor: null, limit: 2, ...ALL });
    expect(full.next).toEqual({ sortKey: 1, id: full.rows[1].id });
    expect(
      (await repo.listVisible({ order: 'newest', cursor: full.next, limit: 2, ...ALL })).rows,
    ).toEqual([]);
  });

  it('gives every selected column its own name, as the SQLite plugin keys rows by name', async () => {
    const { repo, sqlite, queries } = await withFeed([article('A', 1)]);
    await repo.listVisible({ order: 'newest', cursor: null, limit: 1, ...ALL });
    const names = sqlite
      .prepare(queries[queries.length - 1].query)
      .columns()
      .map((column) => column.name);
    expect(new Set(names).size).toBe(names.length);
  });

  describe('visibility', () => {
    it('shows pending articles, which have no classification row', async () => {
      const { repo, sqlite } = await withFeed([article('Pending', 1)]);
      expect(sqlite.prepare('SELECT count(*) AS n FROM article_classification').get()).toEqual({
        n: 0,
      });
      expect(await titles(repo)).toEqual(['Pending']);
    });

    it('hides an article with a force_hide override', async () => {
      const { repo, sqlite } = await withFeed([article('Hidden', 1), article('Shown', 2)]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      expect(await titles(repo)).toEqual(['Shown']);
    });

    it('hides an article matching an enabled criterion', async () => {
      const { repo, sqlite } = await withFeed([article('Sport', 1), article('News', 2)]);
      addCriterion(sqlite, 1);
      addVerdict(sqlite, 'Sport', 1, 1);
      addVerdict(sqlite, 'News', 1, 0);
      expect(await titles(repo)).toEqual(['News']);
    });

    it('shows an article whose only match is a disabled or deleted criterion', async () => {
      const { repo, sqlite } = await withFeed([article('Disabled', 1), article('Deleted', 2)]);
      addCriterion(sqlite, 1, { enabled: 0 });
      addCriterion(sqlite, 2, { deletedAt: 5 });
      addVerdict(sqlite, 'Disabled', 1, 1);
      addVerdict(sqlite, 'Deleted', 2, 1);
      expect(await titles(repo)).toEqual(['Deleted', 'Disabled']);
    });

    it('shows an article whose verdicts are all matched = 0', async () => {
      const { repo, sqlite } = await withFeed([article('Clean', 1)]);
      addCriterion(sqlite, 1);
      addCriterion(sqlite, 2);
      addVerdict(sqlite, 'Clean', 1, 0);
      addVerdict(sqlite, 'Clean', 2, 0);
      expect(await titles(repo)).toEqual(['Clean']);
    });

    it('shows a force_show article even when it matches an enabled criterion', async () => {
      const { repo, sqlite } = await withFeed([article('Kept', 1), article('Filtered', 2)]);
      addCriterion(sqlite, 1);
      addVerdict(sqlite, 'Kept', 1, 1);
      addVerdict(sqlite, 'Filtered', 1, 1);
      setOverride(sqlite, 'Kept', 'force_show');
      expect(await titles(repo)).toEqual(['Kept']);
    });

    it('pages past hidden articles without gaps', async () => {
      const items = Array.from({ length: 10 }, (_, i) => article(`A${i}`, i));
      const { repo, sqlite } = await withFeed(items);
      addCriterion(sqlite, 1);
      for (const title of ['A2', 'A3', 'A7']) {
        addVerdict(sqlite, title, 1, 1);
      }
      expect((await allPages(repo, 'oldest', 2)).map((row) => row.title)).toEqual([
        'A0',
        'A1',
        'A4',
        'A5',
        'A6',
        'A8',
        'A9',
      ]);
    });
  });

  describe('setRead', () => {
    function readState(sqlite: TestDatabase['sqlite'], title: string) {
      return sqlite.prepare('SELECT is_read, read_at FROM articles WHERE title = ?').get(title) as {
        is_read: number;
        read_at: number | null;
      };
    }

    it('lists isRead as a boolean, false for new articles and true once read', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2)]);
      const before = (await repo.listVisible({ order: 'oldest', cursor: null, limit: 10, ...ALL }))
        .rows;
      expect(before.map((row) => row.isRead)).toEqual([false, false]);
      await repo.setRead(idOf(sqlite, 'A'), true, 5000);
      const after = (await repo.listVisible({ order: 'oldest', cursor: null, limit: 10, ...ALL }))
        .rows;
      expect(after.map((row) => row.isRead)).toEqual([true, false]);
    });

    it('sets read_at when read and keeps it on a second read', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1)]);
      await repo.setRead(idOf(sqlite, 'A'), true, 5000);
      expect(readState(sqlite, 'A')).toEqual({ is_read: 1, read_at: 5000 });
      await repo.setRead(idOf(sqlite, 'A'), true, 9000);
      expect(readState(sqlite, 'A')).toEqual({ is_read: 1, read_at: 5000 });
    });

    it('clears is_read and read_at when unread, and leaves an unread article alone', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2)]);
      await repo.setRead(idOf(sqlite, 'A'), true, 5000);
      await repo.setRead(idOf(sqlite, 'A'), false, 6000);
      expect(readState(sqlite, 'A')).toEqual({ is_read: 0, read_at: null });

      const changes = () =>
        (sqlite.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
      const total = changes();
      await repo.setRead(idOf(sqlite, 'B'), false, 7000);
      expect(changes()).toBe(total);
      expect(readState(sqlite, 'B')).toEqual({ is_read: 0, read_at: null });
    });

    it('touches only the given article', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2), article('C', 3)]);
      await repo.setRead(idOf(sqlite, 'B'), true, 5000);
      expect(readState(sqlite, 'A')).toEqual({ is_read: 0, read_at: null });
      expect(readState(sqlite, 'B')).toEqual({ is_read: 1, read_at: 5000 });
      expect(readState(sqlite, 'C')).toEqual({ is_read: 0, read_at: null });
    });

    it('keeps a read article read when the feed is fetched again', async () => {
      const { db, repo, sqlite, feed } = await withFeed([article('A', 1)]);
      await repo.setRead(idOf(sqlite, 'A'), true, 5000);
      await createFeedRepo(db).insertNewArticles(
        feed.id,
        [article('A', 1), article('New', 2)],
        6000,
      );
      expect(readState(sqlite, 'A')).toEqual({ is_read: 1, read_at: 5000 });
      expect(readState(sqlite, 'New')).toEqual({ is_read: 0, read_at: null });
    });
  });

  describe('unread only', () => {
    // Read at 100, before the list was loaded at 1000.
    const SINCE = 1000;
    const UNREAD_ONLY = { view: ALL_VIEW, unreadOnly: true, since: SINCE };

    async function unreadOnlyTitles(repo: ReturnType<typeof createArticleRepo>) {
      return (
        await repo.listVisible({ order: 'oldest', cursor: null, limit: 100, ...UNREAD_ONLY })
      ).rows.map((row) => row.title);
    }

    it('omits articles read before since', async () => {
      const { repo, sqlite } = await withFeed([article('Old', 1), article('Unread', 2)]);
      await repo.setRead(idOf(sqlite, 'Old'), true, SINCE - 900);
      expect(await unreadOnlyTitles(repo)).toEqual(['Unread']);
    });

    it('keeps articles read at or after since, dimmed as read', async () => {
      const { repo, sqlite } = await withFeed([article('AtSince', 1), article('After', 2)]);
      await repo.setRead(idOf(sqlite, 'AtSince'), true, SINCE);
      await repo.setRead(idOf(sqlite, 'After'), true, SINCE + 500);
      const { rows } = await repo.listVisible({
        order: 'oldest',
        cursor: null,
        limit: 100,
        ...UNREAD_ONLY,
      });
      expect(rows.map((row) => [row.title, row.isRead])).toEqual([
        ['AtSince', true],
        ['After', true],
      ]);
    });

    it('keeps unread articles, including ones read and marked unread again', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2)]);
      await repo.setRead(idOf(sqlite, 'B'), true, SINCE - 900);
      await repo.setRead(idOf(sqlite, 'B'), false, SINCE - 800);
      expect(await unreadOnlyTitles(repo)).toEqual(['A', 'B']);
    });

    it('hides a read article from before the read_at column, which has no read_at', async () => {
      const { repo, sqlite } = await withFeed([article('Legacy', 1), article('A', 2)]);
      sqlite
        .prepare('UPDATE articles SET is_read = 1, read_at = NULL WHERE title = ?')
        .run('Legacy');
      expect(await unreadOnlyTitles(repo)).toEqual(['A']);
    });

    it('still excludes filtered articles', async () => {
      const { repo, sqlite } = await withFeed([
        article('Hidden', 1),
        article('HiddenRecent', 2),
        article('Shown', 3),
      ]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      setOverride(sqlite, 'HiddenRecent', 'force_hide');
      await repo.setRead(idOf(sqlite, 'HiddenRecent'), true, SINCE + 1);
      expect(await unreadOnlyTitles(repo)).toEqual(['Shown']);
    });

    it.each(['newest', 'oldest'] as const)(
      'pages the %s-first order by keyset with no duplicates or gaps',
      async (order) => {
        // Pairs share a sort key, so the id tie-break is exercised too.
        const items = Array.from({ length: 20 }, (_, i) => article(`U${i}`, Math.floor(i / 2)));
        const { repo, sqlite } = await withFeed(items);
        for (const i of [0, 3, 4, 9, 10, 15, 19]) {
          await repo.setRead(idOf(sqlite, `U${i}`), true, SINCE - 1);
        }
        for (const i of [5, 12]) {
          await repo.setRead(idOf(sqlite, `U${i}`), true, SINCE + 1);
        }
        const expected = (
          await repo.listVisible({ order, cursor: null, limit: 100, ...UNREAD_ONLY })
        ).rows;
        expect(expected).toHaveLength(13);
        const paged = await allPages(repo, order, 4, UNREAD_ONLY);
        expect(paged.map((row) => row.id)).toEqual(expected.map((row) => row.id));
        expect(new Set(paged.map((row) => row.id)).size).toBe(13);
        // At least 3 pages of 4 rows.
        expect(Math.ceil(paged.length / 4)).toBeGreaterThanOrEqual(3);
      },
    );

    it('lists read and unread articles alike when off', async () => {
      const { repo, sqlite } = await withFeed([article('Read', 1), article('Unread', 2)]);
      await repo.setRead(idOf(sqlite, 'Read'), true, SINCE - 900);
      const { rows } = await repo.listVisible({
        view: ALL_VIEW,
        order: 'oldest',
        cursor: null,
        limit: 100,
        unreadOnly: false,
        since: SINCE,
      });
      expect(rows.map((row) => [row.title, row.isRead])).toEqual([
        ['Read', true],
        ['Unread', false],
      ]);
    });
  });

  describe('setStarred', () => {
    function savedState(sqlite: TestDatabase['sqlite'], title: string) {
      return sqlite
        .prepare('SELECT is_starred, starred_at FROM articles WHERE title = ?')
        .get(title) as { is_starred: number; starred_at: number | null };
    }

    function readState(sqlite: TestDatabase['sqlite'], title: string) {
      return sqlite.prepare('SELECT is_read, read_at FROM articles WHERE title = ?').get(title) as {
        is_read: number;
        read_at: number | null;
      };
    }

    const changes = (sqlite: TestDatabase['sqlite']) =>
      (sqlite.prepare('SELECT total_changes() AS n').get() as { n: number }).n;

    it('sets is_starred and starred_at when saved, and keeps starred_at on a second save', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1)]);
      expect(savedState(sqlite, 'A')).toEqual({ is_starred: 0, starred_at: null });
      await repo.setStarred(idOf(sqlite, 'A'), true, 5000);
      expect(savedState(sqlite, 'A')).toEqual({ is_starred: 1, starred_at: 5000 });
      const total = changes(sqlite);
      await repo.setStarred(idOf(sqlite, 'A'), true, 9000);
      expect(changes(sqlite)).toBe(total);
      expect(savedState(sqlite, 'A')).toEqual({ is_starred: 1, starred_at: 5000 });
    });

    it('clears is_starred and starred_at when unsaved, and leaves an unsaved article alone', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2)]);
      await repo.setStarred(idOf(sqlite, 'A'), true, 5000);
      await repo.setStarred(idOf(sqlite, 'A'), false, 6000);
      expect(savedState(sqlite, 'A')).toEqual({ is_starred: 0, starred_at: null });

      const total = changes(sqlite);
      await repo.setStarred(idOf(sqlite, 'B'), false, 7000);
      expect(changes(sqlite)).toBe(total);
      expect(savedState(sqlite, 'B')).toEqual({ is_starred: 0, starred_at: null });
    });

    it('writes one UPDATE guarded by the current state', async () => {
      const { repo, sqlite, queries } = await withFeed([article('A', 1)]);
      queries.length = 0;
      await repo.setStarred(idOf(sqlite, 'A'), true, 5000);
      expect(queries).toHaveLength(1);
      expect(queries[0].query).toMatch(/^update "articles" set .* where .*"is_starred" <> \?/i);
    });

    it('touches only the given article and never its read state', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2), article('C', 3)]);
      await repo.setRead(idOf(sqlite, 'B'), true, 4000);
      await repo.setStarred(idOf(sqlite, 'B'), true, 5000);
      await repo.setStarred(idOf(sqlite, 'C'), true, 5000);
      await repo.setStarred(idOf(sqlite, 'C'), false, 6000);
      expect(savedState(sqlite, 'A')).toEqual({ is_starred: 0, starred_at: null });
      expect(savedState(sqlite, 'B')).toEqual({ is_starred: 1, starred_at: 5000 });
      expect(readState(sqlite, 'A')).toEqual({ is_read: 0, read_at: null });
      expect(readState(sqlite, 'B')).toEqual({ is_read: 1, read_at: 4000 });
      expect(readState(sqlite, 'C')).toEqual({ is_read: 0, read_at: null });
    });

    it('keeps a saved article saved when the feed is fetched again', async () => {
      const { db, repo, sqlite, feed } = await withFeed([article('A', 1)]);
      await repo.setStarred(idOf(sqlite, 'A'), true, 5000);
      await createFeedRepo(db).insertNewArticles(
        feed.id,
        [article('A', 1), article('New', 2)],
        6000,
      );
      expect(savedState(sqlite, 'A')).toEqual({ is_starred: 1, starred_at: 5000 });
      expect(savedState(sqlite, 'New')).toEqual({ is_starred: 0, starred_at: null });
    });
  });

  describe('feed view', () => {
    it.each(['newest', 'oldest'] as const)(
      "lists only the feed's articles %s first, keyset-paged across pages",
      async (order) => {
        // Interleaved sort keys, so a page of feed B spans rows of feed A, plus a shared sort key.
        const { repo, feedA, feedB } = await withTwoFeeds(
          Array.from({ length: 6 }, (_, i) => article(`A${i}`, i * 2)),
          [...Array.from({ length: 6 }, (_, i) => article(`B${i}`, i * 2 + 1)), article('B6', 5)],
        );
        const filter = {
          view: { kind: 'feed', feedId: feedB.id } as const,
          unreadOnly: false,
          since: 0,
        };
        const rows = await allPages(repo, order, 2, filter);
        const expected = ['B0', 'B1', 'B2', 'B6', 'B3', 'B4', 'B5'];
        // B2 and B6 share sort key 5; the id breaks the tie (B6 was inserted last).
        expect(rows.map((row) => row.title)).toEqual(
          order === 'oldest' ? expected : expected.toReversed(),
        );
        expect(new Set(rows.map((row) => row.feedTitle))).toEqual(new Set(['B']));
        const feedARows = await allPages(repo, order, 4, {
          ...filter,
          view: { kind: 'feed', feedId: feedA.id },
        });
        expect(feedARows.map((row) => row.title).toSorted()).toEqual([
          'A0',
          'A1',
          'A2',
          'A3',
          'A4',
          'A5',
        ]);
      },
    );
  });

  describe('saved view', () => {
    const SAVED = { view: SAVED_VIEW, unreadOnly: false, since: 0 };

    async function savedTitles(
      repo: ReturnType<typeof createArticleRepo>,
      order: ReadingOrder = 'oldest',
    ) {
      return (await repo.listVisible({ order, cursor: null, limit: 100, ...SAVED })).rows.map(
        (row) => row.title,
      );
    }

    async function save(
      repo: ReturnType<typeof createArticleRepo>,
      sqlite: TestDatabase['sqlite'],
      titles: string[],
    ) {
      for (const title of titles) {
        await repo.setStarred(idOf(sqlite, title), true, 5000);
      }
    }

    it('lists only saved articles, newest or oldest first', async () => {
      const { repo, sqlite } = await withFeed([
        article('A', 1),
        article('B', 2),
        article('C', 3),
        article('D', 4),
      ]);
      expect(await savedTitles(repo)).toEqual([]);
      await save(repo, sqlite, ['B', 'D']);
      expect(await savedTitles(repo, 'oldest')).toEqual(['B', 'D']);
      expect(await savedTitles(repo, 'newest')).toEqual(['D', 'B']);
    });

    it('lists filtered saved articles: a force_hide override or a matched criterion', async () => {
      const { repo, sqlite } = await withFeed([
        article('Hidden', 1),
        article('Matched', 2),
        article('Plain', 3),
      ]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      addCriterion(sqlite, 1);
      addVerdict(sqlite, 'Matched', 1, 1);
      await save(repo, sqlite, ['Hidden', 'Matched', 'Plain']);
      expect(await savedTitles(repo)).toEqual(['Hidden', 'Matched', 'Plain']);
      expect(await titles(repo, 'oldest')).toEqual(['Plain']);
    });

    it('ignores unreadOnly and since', async () => {
      const { repo, sqlite } = await withFeed([article('Read', 1), article('Unread', 2)]);
      await repo.setRead(idOf(sqlite, 'Read'), true, 100);
      await save(repo, sqlite, ['Read', 'Unread']);
      const { rows } = await repo.listVisible({
        view: SAVED_VIEW,
        order: 'oldest',
        cursor: null,
        limit: 100,
        unreadOnly: true,
        since: 1000,
      });
      expect(rows.map((row) => [row.title, row.isRead])).toEqual([
        ['Read', true],
        ['Unread', false],
      ]);
    });

    it('writes is_starred = 1 as a literal, not a bound parameter', async () => {
      const { repo, queries } = await withFeed([article('A', 1)]);
      queries.length = 0;
      await repo.listVisible({ order: 'newest', cursor: null, limit: 10, ...SAVED });
      expect(queries[0].query).toMatch(/"articles"\."is_starred" = 1\b/);
      // Only the limit is bound.
      expect(queries[0].params).toEqual([10]);
    });

    it.each(['newest', 'oldest'] as const)(
      'pages the %s-first order by keyset with no duplicates or gaps',
      async (order) => {
        // Pairs share a sort key, so the id tie-break is exercised too.
        const items = Array.from({ length: 30 }, (_, i) => article(`S${i}`, Math.floor(i / 2)));
        const { repo, sqlite } = await withFeed(items);
        const saved = items.filter((_, i) => i % 3 !== 1).map((item) => item.title);
        await save(repo, sqlite, saved);
        const expected = (await repo.listVisible({ order, cursor: null, limit: 100, ...SAVED }))
          .rows;
        expect(expected).toHaveLength(saved.length);
        const paged = await allPages(repo, order, 4, SAVED);
        expect(paged.map((row) => row.id)).toEqual(expected.map((row) => row.id));
        expect(new Set(paged.map((row) => row.id)).size).toBe(saved.length);
        expect(paged.map((row) => row.title).toSorted()).toEqual(saved.toSorted());
        expect(paged.every((row) => row.isStarred)).toBe(true);
      },
    );

    it('leaves the All view as it was, saved and unsaved articles alike', async () => {
      const { repo, sqlite, queries } = await withFeed([
        article('A', 1),
        article('B', 2),
        article('Hidden', 3),
      ]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      const before = (await repo.listVisible({ order: 'newest', cursor: null, limit: 100, ...ALL }))
        .rows;
      const beforeQuery = queries.at(-1);
      await save(repo, sqlite, ['B', 'Hidden']);
      const after = (await repo.listVisible({ order: 'newest', cursor: null, limit: 100, ...ALL }))
        .rows;
      expect(after.map((row) => row.title)).toEqual(['B', 'A']);
      expect(after).toEqual(before.map((row) => ({ ...row, isStarred: row.title === 'B' })));
      expect(queries.at(-1)).toEqual(beforeQuery);
      expect(beforeQuery?.query).not.toMatch(/"is_starred" = 1/);
    });

    it('returns isStarred as a boolean from listVisible and getArticle', async () => {
      const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2)]);
      await save(repo, sqlite, ['B']);
      const { rows } = await repo.listVisible({
        order: 'oldest',
        cursor: null,
        limit: 10,
        ...ALL,
      });
      expect(rows.map((row) => row.isStarred)).toEqual([false, true]);
      expect((await repo.getArticle(idOf(sqlite, 'A')))?.isStarred).toBe(false);
      expect((await repo.getArticle(idOf(sqlite, 'B')))?.isStarred).toBe(true);
    });
  });

  describe('mark all as read', () => {
    function readState(sqlite: TestDatabase['sqlite'], title: string) {
      return sqlite.prepare('SELECT is_read, read_at FROM articles WHERE title = ?').get(title) as {
        is_read: number;
        read_at: number | null;
      };
    }

    it('marks exactly the unread articles of the All view and returns their ids', async () => {
      const { repo, sqlite } = await withFeed([
        article('A', 1),
        article('B', 2),
        article('C', 3),
        article('Old', 4),
      ]);
      await repo.setRead(idOf(sqlite, 'Old'), true, 100);
      const ids = await repo.markAllRead({ kind: 'all' }, 5000);
      expect(ids.toSorted(byNumber)).toEqual(
        ['A', 'B', 'C'].map((title) => idOf(sqlite, title)).toSorted(byNumber),
      );
      for (const title of ['A', 'B', 'C']) {
        expect(readState(sqlite, title)).toEqual({ is_read: 1, read_at: 5000 });
      }
      expect(readState(sqlite, 'Old')).toEqual({ is_read: 1, read_at: 100 });
    });

    it('marks and counts only the given feed in a feed view', async () => {
      const { repo, sqlite, feedA, feedB } = await withTwoFeeds(
        [article('A1', 1), article('A2', 2)],
        [article('B1', 3), article('B2', 4), article('B3', 5)],
      );
      expect(await repo.countUnread({ kind: 'feed', feedId: feedA.id })).toBe(2);
      expect(await repo.countUnread({ kind: 'feed', feedId: feedB.id })).toBe(3);
      expect(await repo.countUnread({ kind: 'all' })).toBe(5);

      const ids = await repo.markAllRead({ kind: 'feed', feedId: feedA.id }, 5000);
      expect(ids.toSorted(byNumber)).toEqual(
        [idOf(sqlite, 'A1'), idOf(sqlite, 'A2')].toSorted(byNumber),
      );
      expect(await repo.countUnread({ kind: 'feed', feedId: feedA.id })).toBe(0);
      for (const title of ['B1', 'B2', 'B3']) {
        expect(readState(sqlite, title)).toEqual({ is_read: 0, read_at: null });
      }
      expect(await repo.countUnread({ kind: 'all' })).toBe(3);
    });

    it('neither counts nor marks filtered articles', async () => {
      const { repo, sqlite } = await withFeed([
        article('Hidden', 1),
        article('Matched', 2),
        article('Kept', 3),
        article('Plain', 4),
      ]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      addCriterion(sqlite, 1);
      addVerdict(sqlite, 'Matched', 1, 1);
      addVerdict(sqlite, 'Kept', 1, 1);
      setOverride(sqlite, 'Kept', 'force_show');

      expect(await repo.countUnread({ kind: 'all' })).toBe(2);
      const ids = await repo.markAllRead({ kind: 'all' }, 5000);
      expect(ids.toSorted(byNumber)).toEqual(
        [idOf(sqlite, 'Kept'), idOf(sqlite, 'Plain')].toSorted(byNumber),
      );
      expect(readState(sqlite, 'Hidden')).toEqual({ is_read: 0, read_at: null });
      expect(readState(sqlite, 'Matched')).toEqual({ is_read: 0, read_at: null });
    });

    it('undoes exactly the articles it marked', async () => {
      const { db, repo, sqlite, feed } = await withFeed([
        article('A', 1),
        article('B', 2),
        article('C', 3),
        article('Unrelated', 4),
      ]);
      // Filtered, so mark-all leaves it out and it stays unread until read on its own.
      setOverride(sqlite, 'Unrelated', 'force_hide');
      const before = await repo.countUnread({ kind: 'all' });
      const ids = await repo.markAllRead({ kind: 'all' }, 5000);
      expect(ids).toHaveLength(before);
      expect(before).toBe(3);
      expect(await repo.countUnread({ kind: 'all' })).toBe(0);

      // After the action: a returned article is read again on its own, an unrelated one is read,
      // and a new article arrives.
      await repo.setRead(idOf(sqlite, 'A'), true, 6000);
      await repo.setRead(idOf(sqlite, 'Unrelated'), true, 6500);
      await createFeedRepo(db).insertNewArticles(feed.id, [article('Later', 5)], 7000);

      await repo.markUnreadMany(ids);
      for (const title of ['A', 'B', 'C']) {
        expect(readState(sqlite, title)).toEqual({ is_read: 0, read_at: null });
      }
      expect(readState(sqlite, 'Unrelated')).toEqual({ is_read: 1, read_at: 6500 });
      expect(readState(sqlite, 'Later')).toEqual({ is_read: 0, read_at: null });
    });

    it('marks and undoes thousands of articles in chunks of at most 500 ids', async () => {
      const items = Array.from({ length: 1201 }, (_, i) => article(`M${i}`, i));
      const { repo, sqlite, queries } = await withFeed(items);
      queries.length = 0;
      const ids = await repo.markAllRead({ kind: 'all' }, 5000);
      expect(ids).toHaveLength(1201);
      expect(await repo.countUnread({ kind: 'all' })).toBe(0);
      const updates = queries.filter(({ query }) => /^update/i.test(query));
      expect(updates).toHaveLength(3);
      for (const { params } of updates) {
        expect(params.length).toBeLessThanOrEqual(502);
      }
      expect(queries.map(({ query }) => query.toLowerCase())).toEqual(
        expect.arrayContaining(['begin', 'commit']),
      );

      queries.length = 0;
      await repo.markUnreadMany(ids);
      expect(queries.filter(({ query }) => /^update/i.test(query))).toHaveLength(3);
      expect(queries[0].query.toLowerCase()).toBe('begin');
      expect(queries.at(-1)?.query.toLowerCase()).toBe('commit');
      expect(sqlite.prepare('SELECT count(*) AS n FROM articles WHERE is_read = 1').get()).toEqual({
        n: 0,
      });
    });

    it('does nothing for an empty undo', async () => {
      const { repo, queries } = await withFeed([article('A', 1)]);
      queries.length = 0;
      await repo.markUnreadMany([]);
      expect(queries).toEqual([]);
    });

    it('does not overlap its transaction with a refresh insert', async () => {
      const { db, repo, sqlite, feed } = await withFeed([article('A', 1), article('B', 2)]);
      const results = await Promise.allSettled([
        createFeedRepo(db).insertNewArticles(feed.id, [article('C', 3), article('D', 4)], 2000),
        repo.markAllRead({ kind: 'all' }, 5000),
        createFeedRepo(db).insertNewArticles(feed.id, [article('E', 5)], 3000),
        repo.markUnreadMany([idOf(sqlite, 'A')]),
      ]);
      expect(results.map((result) => result.status)).toEqual([
        'fulfilled',
        'fulfilled',
        'fulfilled',
        'fulfilled',
      ]);
      // Queued in call order: the first insert lands before mark-all, the second after it.
      expect((results[1] as PromiseFulfilledResult<number[]>).value).toHaveLength(4);
      expect(readState(sqlite, 'A')).toEqual({ is_read: 0, read_at: null });
      expect(readState(sqlite, 'D')).toEqual({ is_read: 1, read_at: 5000 });
      expect(readState(sqlite, 'E')).toEqual({ is_read: 0, read_at: null });
    });
  });

  describe('unreadCountsByFeed', () => {
    // Each count must add up to the reading list's own unread count.
    async function expectSumMatches(repo: ReturnType<typeof createArticleRepo>) {
      const counts = await repo.unreadCountsByFeed();
      const sum = [...counts.values()].reduce((total, n) => total + n, 0);
      expect(sum).toBe(await repo.countUnread({ kind: 'all' }));
    }

    it('counts only unread articles, per feed, without mixing feeds', async () => {
      const {
        db,
        repo,
        sqlite,
        feed: feedA,
      } = await withFeed([article('A1', 1), article('A2', 2), article('A3', 3)]);
      const feeds = createFeedRepo(db);
      const feedB = await feeds.insertWithArticles(
        newFeed('B'),
        [article('B1', 4), article('B2', 5), article('B3', 6), article('B4', 7)],
        1000,
      );
      const readOnly = await feeds.insertWithArticles(
        newFeed('ReadOnly'),
        [article('R1', 8)],
        1000,
      );
      const empty = await feeds.insertWithArticles(newFeed('Empty'), [], 1000);
      await repo.setRead(idOf(sqlite, 'A3'), true, 100);
      await repo.setRead(idOf(sqlite, 'R1'), true, 100);

      const counts = await repo.unreadCountsByFeed();
      expect(counts.get(feedA.id)).toBe(2);
      expect(counts.get(feedB.id)).toBe(4);
      expect(counts.has(readOnly.id)).toBe(false);
      expect(counts.has(empty.id)).toBe(false);
      expect(counts.size).toBe(2);
      await expectSumMatches(repo);
    });

    it('counts only articles the reading list shows', async () => {
      const { repo, sqlite, feed } = await withFeed([
        article('Hidden', 1),
        article('Matched', 2),
        article('Kept', 3),
        article('Disabled', 4),
        article('Deleted', 5),
        article('NoMatch', 6),
        article('Plain', 7),
      ]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      addCriterion(sqlite, 1);
      addCriterion(sqlite, 2, { enabled: 0 });
      addCriterion(sqlite, 3, { deletedAt: 10 });
      addVerdict(sqlite, 'Matched', 1, 1);
      addVerdict(sqlite, 'Kept', 1, 1);
      setOverride(sqlite, 'Kept', 'force_show');
      addVerdict(sqlite, 'Disabled', 2, 1);
      addVerdict(sqlite, 'Deleted', 3, 1);
      addVerdict(sqlite, 'NoMatch', 1, 0);

      // Kept, Disabled, Deleted, NoMatch and Plain.
      expect(await repo.unreadCountsByFeed()).toEqual(new Map([[feed.id, 5]]));
      await expectSumMatches(repo);
    });

    it('counts every unread article exactly, never capped', async () => {
      const items = Array.from({ length: 2000 }, (_, i) => article(`M${i}`, i));
      const { repo, feed } = await withFeed(items);
      expect(await repo.unreadCountsByFeed()).toEqual(new Map([[feed.id, 2000]]));
      await expectSumMatches(repo);
    });

    it('is empty without feeds', async () => {
      const { db } = await createMigratedDatabase();
      expect(await createArticleRepo(db).unreadCountsByFeed()).toEqual(new Map());
    });

    it('selects every column under its own name', async () => {
      const { repo, queries } = await withFeed([article('A', 1)]);
      queries.length = 0;
      await repo.unreadCountsByFeed();
      expect(queries).toHaveLength(1);
      expect(queries[0].query).toMatch(/"count_feed_id"/);
      expect(queries[0].query).toMatch(/"unread_count"/);
      expect(queries[0].query).toMatch(/group by/i);
    });
  });

  describe('removed feeds', () => {
    // Feed A (A1, A2) is removed with A1 saved, so it is a tombstone; feed B (B1, B2) is followed.
    async function withRemovedFeed() {
      const test = await withTwoFeeds(
        [article('A1', 1), article('A2', 3)],
        [article('B1', 2), article('B2', 4)],
      );
      test.sqlite
        .prepare('UPDATE feeds SET favicon = ?, custom_title = ? WHERE id = ?')
        .run('data:image/png;base64,AA', 'My Example', test.feedA.id);
      await test.repo.setStarred(idOf(test.sqlite, 'A1'), true, 5000);
      await createFeedRepo(test.db).removeFeed(test.feedA.id, 6000);
      return test;
    }

    it('leaves the tombstone out of All, the feed view and their unread counts', async () => {
      const { repo, feedA, feedB } = await withRemovedFeed();
      const feedAView: ArticleView = { kind: 'feed', feedId: feedA.id };
      expect(await titles(repo)).toEqual(['B2', 'B1']);
      expect(
        (
          await repo.listVisible({
            view: feedAView,
            order: 'newest',
            cursor: null,
            limit: 10,
            unreadOnly: false,
            since: 0,
          })
        ).rows,
      ).toEqual([]);
      expect(await repo.countUnread(ALL_VIEW)).toBe(2);
      expect(await repo.countUnread(feedAView)).toBe(0);
      expect(await repo.unreadCountsByFeed()).toEqual(new Map([[feedB.id, 2]]));
    });

    it('never marks the tombstone articles read with Mark all as read', async () => {
      const { repo, sqlite, feedA } = await withRemovedFeed();
      expect(await repo.markAllRead(ALL_VIEW, 7000)).toHaveLength(2);
      expect(await repo.markAllRead({ kind: 'feed', feedId: feedA.id }, 7000)).toEqual([]);
      expect(
        sqlite.prepare('SELECT is_read FROM articles WHERE id = ?').get(idOf(sqlite, 'A1')),
      ).toEqual({ is_read: 0 });
    });

    it('skips the tombstone articles in All when walking with Next and Previous', async () => {
      const { repo, sqlite } = await withRemovedFeed();
      const from = await repo.getArticle(idOf(sqlite, 'B1'));
      if (from === undefined) {
        throw new Error('No anchor');
      }
      const next = await repo.neighbor({
        ...ALL,
        order: 'oldest',
        from: { sortKey: from.sortKey, id: from.id },
        direction: 'next',
      });
      const prev = await repo.neighbor({
        ...ALL,
        order: 'oldest',
        from: { sortKey: from.sortKey, id: from.id },
        direction: 'prev',
      });
      expect(next).toBe(idOf(sqlite, 'B2'));
      expect(prev).toBeNull();
    });

    it('keeps the saved article in Saved and the reader, with the display name and favicon', async () => {
      const { repo, sqlite, feedA } = await withRemovedFeed();
      const saved = await repo.listVisible({
        ...SAVED_VIEW_FILTER,
        order: 'newest',
        cursor: null,
        limit: 10,
      });
      expect(saved.rows.map((row) => [row.title, row.feedTitle])).toEqual([['A1', 'My Example']]);
      expect(await repo.getArticle(idOf(sqlite, 'A1'))).toMatchObject({
        title: 'A1',
        feedId: feedA.id,
        feedTitle: 'My Example',
        feedFavicon: 'data:image/png;base64,AA',
      });
    });
  });

  describe('display name', () => {
    it("is the feed's custom title when set, else its own title, in lists and the reader", async () => {
      const { db, repo, sqlite, feed } = await withFeed([article('A', 1)]);
      const feeds = createFeedRepo(db);
      await feeds.setCustomTitle(feed.id, 'Renamed Feed');
      const rows = await repo.listVisible({ ...ALL, order: 'newest', cursor: null, limit: 10 });
      expect(rows.rows.map((row) => row.feedTitle)).toEqual(['Renamed Feed']);
      expect((await repo.getArticle(idOf(sqlite, 'A')))?.feedTitle).toBe('Renamed Feed');

      await feeds.setCustomTitle(feed.id, null);
      const again = await repo.listVisible({ ...ALL, order: 'newest', cursor: null, limit: 10 });
      expect(again.rows.map((row) => row.feedTitle)).toEqual(['Example']);
      expect((await repo.getArticle(idOf(sqlite, 'A')))?.feedTitle).toBe('Example');
    });
  });

  describe('getArticle', () => {
    it('returns the article with its feed and feed content', async () => {
      const { repo, sqlite, feed } = await withFeed([
        {
          ...article('Full', 100),
          link: 'https://example.com/full',
          author: 'Ada',
          summary: '<p>Summary</p>',
          content: '<p>Content</p>',
        },
      ]);
      sqlite
        .prepare('UPDATE feeds SET favicon = ? WHERE id = ?')
        .run('data:image/png;base64,AA', feed.id);
      expect(await repo.getArticle(idOf(sqlite, 'Full'))).toEqual({
        id: idOf(sqlite, 'Full'),
        feedId: feed.id,
        title: 'Full',
        link: 'https://example.com/full',
        author: 'Ada',
        summary: '<p>Summary</p>',
        publishedAt: 100,
        fetchedAt: 1000,
        sortKey: 100,
        feedTitle: 'Example',
        feedUrl: 'https://example.com/feed',
        feedFavicon: 'data:image/png;base64,AA',
        contentHtml: '<p>Content</p>',
        contentSource: 'feed',
        extractedAt: null,
        isStarred: false,
        categoryKey: null,
        analysisAttempts: 0,
        analysisError: null,
      });
    });

    it('returns null content for an article without feed content', async () => {
      const { repo, sqlite } = await withFeed([article('Bare', null)]);
      expect(await repo.getArticle(idOf(sqlite, 'Bare'))).toMatchObject({
        title: 'Bare',
        link: null,
        author: null,
        summary: null,
        publishedAt: null,
        sortKey: 1000,
        feedFavicon: null,
        contentHtml: null,
        contentSource: null,
        extractedAt: null,
      });
    });

    it('returns a filtered article too', async () => {
      const { repo, sqlite } = await withFeed([article('Hidden', 1)]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      expect(await repo.getArticle(idOf(sqlite, 'Hidden'))).toMatchObject({ title: 'Hidden' });
    });

    it('returns undefined for an unknown id', async () => {
      const { repo } = await withFeed([article('A', 1)]);
      expect(await repo.getArticle(999_999)).toBeUndefined();
    });

    it('gives every selected column its own name', async () => {
      const { repo, sqlite, queries } = await withFeed([article('A', 1)]);
      await repo.getArticle(idOf(sqlite, 'A'));
      const names = sqlite
        .prepare(queries[queries.length - 1].query)
        .columns()
        .map((column) => column.name);
      expect(new Set(names).size).toBe(names.length);
    });
  });

  describe('saveExtraction', () => {
    function contentRow(sqlite: TestDatabase['sqlite'], title: string) {
      return sqlite
        .prepare(
          'SELECT source, html, extracted_at FROM article_content WHERE article_id = (SELECT id FROM articles WHERE title = ?)',
        )
        .get(title);
    }

    function withContent() {
      return withFeed([{ ...article('Fed', 1), content: '<p>Teaser</p>' }, article('Bare', 2)]);
    }

    it('inserts an extracted row for an article without feed content', async () => {
      const { repo, sqlite } = await withContent();
      const id = idOf(sqlite, 'Bare');
      await repo.saveExtraction(id, { source: 'extracted', html: '<p>Page</p>', extractedAt: 500 });
      expect(contentRow(sqlite, 'Bare')).toEqual({
        source: 'extracted',
        html: '<p>Page</p>',
        extracted_at: 500,
      });
      expect(await repo.getArticle(id)).toMatchObject({
        contentHtml: '<p>Page</p>',
        contentSource: 'extracted',
        extractedAt: 500,
      });
    });

    it('replaces feed content with the extracted page', async () => {
      const { repo, sqlite } = await withContent();
      await repo.saveExtraction(idOf(sqlite, 'Fed'), {
        source: 'extracted',
        html: '<p>Page</p>',
        extractedAt: 500,
      });
      expect(contentRow(sqlite, 'Fed')).toEqual({
        source: 'extracted',
        html: '<p>Page</p>',
        extracted_at: 500,
      });
    });

    it('keeps the feed html when a failure is saved with null html', async () => {
      const { repo, sqlite } = await withContent();
      const id = idOf(sqlite, 'Fed');
      await repo.saveExtraction(id, { source: 'failed', html: null, extractedAt: 700 });
      expect(contentRow(sqlite, 'Fed')).toEqual({
        source: 'failed',
        html: '<p>Teaser</p>',
        extracted_at: 700,
      });
      expect(await repo.getArticle(id)).toMatchObject({
        contentHtml: '<p>Teaser</p>',
        contentSource: 'failed',
        extractedAt: 700,
      });
    });

    it('inserts a failed row with null html for an article without feed content', async () => {
      const { repo, sqlite } = await withContent();
      await repo.saveExtraction(idOf(sqlite, 'Bare'), {
        source: 'failed',
        html: null,
        extractedAt: 700,
      });
      expect(contentRow(sqlite, 'Bare')).toEqual({
        source: 'failed',
        html: null,
        extracted_at: 700,
      });
    });

    it('turns a failed row into an extracted one on a later success', async () => {
      const { repo, sqlite } = await withContent();
      const id = idOf(sqlite, 'Fed');
      await repo.saveExtraction(id, { source: 'failed', html: null, extractedAt: 700 });
      await repo.saveExtraction(id, { source: 'extracted', html: '<p>Page</p>', extractedAt: 900 });
      expect(contentRow(sqlite, 'Fed')).toEqual({
        source: 'extracted',
        html: '<p>Page</p>',
        extracted_at: 900,
      });
    });

    it('runs as one statement and leaves the article row alone', async () => {
      const { repo, sqlite, queries } = await withContent();
      const id = idOf(sqlite, 'Fed');
      const before = sqlite.prepare('SELECT * FROM articles WHERE id = ?').get(id);
      const start = queries.length;
      await repo.saveExtraction(id, { source: 'failed', html: null, extractedAt: 700 });
      expect(queries.slice(start).map((query) => query.query)).toEqual([
        expect.stringMatching(
          /^insert into "article_content" .* on conflict \("article_content"\."article_id"\) do update set /,
        ),
      ]);
      expect(sqlite.prepare('SELECT * FROM articles WHERE id = ?').get(id)).toEqual(before);
    });
  });

  describe('neighbor', () => {
    type Filter = { view: ArticleView; unreadOnly: boolean; since: number };
    const SAVED = { view: SAVED_VIEW, unreadOnly: false, since: 0 };

    // The title next to `title` in the direction, or null at the end.
    async function neighborOf(
      repo: ReturnType<typeof createArticleRepo>,
      sqlite: TestDatabase['sqlite'],
      title: string,
      order: ReadingOrder,
      direction: 'next' | 'prev',
      filter: Filter = ALL,
    ): Promise<string | null> {
      const from = await repo.getArticle(idOf(sqlite, title));
      if (from === undefined) {
        throw new Error(`No article "${title}"`);
      }
      const id = await repo.neighbor({
        ...filter,
        order,
        from: { sortKey: from.sortKey, id: from.id },
        direction,
      });
      return id === null ? null : ((await repo.getArticle(id))?.title ?? null);
    }

    // Walks the whole list with next from its first row, then back with prev from its last.
    async function walk(
      repo: ReturnType<typeof createArticleRepo>,
      sqlite: TestDatabase['sqlite'],
      order: ReadingOrder,
      filter: Filter = ALL,
    ) {
      const listed = (
        await repo.listVisible({ order, cursor: null, limit: 100, ...filter })
      ).rows.map((row) => row.title);
      const forward = [listed[0]];
      for (
        let next = await neighborOf(repo, sqlite, listed[0], order, 'next', filter);
        next !== null;
        next = await neighborOf(repo, sqlite, next, order, 'next', filter)
      ) {
        forward.push(next);
      }
      const backward = [listed.at(-1) as string];
      for (
        let prev = await neighborOf(repo, sqlite, backward[0], order, 'prev', filter);
        prev !== null;
        prev = await neighborOf(repo, sqlite, prev, order, 'prev', filter)
      ) {
        backward.push(prev);
      }
      return { listed, forward, backward };
    }

    it.each(['newest', 'oldest'] as const)(
      'walks the %s-first list with next and back with prev',
      async (order) => {
        const { repo, sqlite } = await withFeed([
          article('B', 200),
          article('A', 100),
          article('C', 300),
        ]);
        const { listed, forward, backward } = await walk(repo, sqlite, order);
        expect(listed).toEqual(order === 'newest' ? ['C', 'B', 'A'] : ['A', 'B', 'C']);
        expect(forward).toEqual(listed);
        expect(backward).toEqual(listed.toReversed());
        expect(await neighborOf(repo, sqlite, 'B', order, 'next')).toBe(
          order === 'newest' ? 'A' : 'C',
        );
        expect(await neighborOf(repo, sqlite, 'B', order, 'prev')).toBe(
          order === 'newest' ? 'C' : 'A',
        );
      },
    );

    it.each(['newest', 'oldest'] as const)(
      'breaks %s-first ties on the sort key by id, and next then prev returns to the start',
      async (order) => {
        // Triples share a sort key.
        const items = Array.from({ length: 9 }, (_, i) => article(`T${i}`, Math.floor(i / 3)));
        const { repo, sqlite } = await withFeed(items);
        const { listed, forward, backward } = await walk(repo, sqlite, order);
        expect(listed).toHaveLength(9);
        expect(forward).toEqual(listed);
        expect(backward).toEqual(listed.toReversed());
        for (const title of listed.slice(1, -1)) {
          const next = await neighborOf(repo, sqlite, title, order, 'next');
          expect(next).not.toBeNull();
          expect(await neighborOf(repo, sqlite, next as string, order, 'prev')).toBe(title);
        }
      },
    );

    it.each(['newest', 'oldest'] as const)(
      'returns null for prev of the first row and next of the last row, %s first',
      async (order) => {
        const { repo, sqlite } = await withFeed([article('A', 1), article('B', 2)]);
        const [first, last] = order === 'newest' ? ['B', 'A'] : ['A', 'B'];
        expect(await neighborOf(repo, sqlite, first, order, 'prev')).toBeNull();
        expect(await neighborOf(repo, sqlite, last, order, 'next')).toBeNull();
        expect(await neighborOf(repo, sqlite, first, order, 'next')).toBe(last);
      },
    );

    it('with Unread only, skips rows read before since and keeps rows read at or after it', async () => {
      const SINCE = 1000;
      const UNREAD_ONLY = { view: ALL_VIEW, unreadOnly: true, since: SINCE };
      const { repo, sqlite } = await withFeed([
        article('A', 1),
        article('Before', 2),
        article('AtSince', 3),
        article('After', 4),
        article('E', 5),
      ]);
      await repo.setRead(idOf(sqlite, 'Before'), true, SINCE - 1);
      await repo.setRead(idOf(sqlite, 'AtSince'), true, SINCE);
      await repo.setRead(idOf(sqlite, 'After'), true, SINCE + 1);
      const { listed, forward, backward } = await walk(repo, sqlite, 'oldest', UNREAD_ONLY);
      expect(listed).toEqual(['A', 'AtSince', 'After', 'E']);
      expect(forward).toEqual(listed);
      expect(backward).toEqual(listed.toReversed());
      expect(await neighborOf(repo, sqlite, 'A', 'oldest', 'next', UNREAD_ONLY)).toBe('AtSince');
      expect(await neighborOf(repo, sqlite, 'A', 'oldest', 'next')).toBe('Before');
    });

    it('skips filtered articles in All but includes them in Saved, which skips unsaved rows', async () => {
      const { repo, sqlite } = await withFeed([
        article('A', 1),
        article('Hidden', 2),
        article('Matched', 3),
        article('Unsaved', 4),
        article('E', 5),
      ]);
      setOverride(sqlite, 'Hidden', 'force_hide');
      addCriterion(sqlite, 1);
      addVerdict(sqlite, 'Matched', 1, 1);
      for (const title of ['A', 'Hidden', 'Matched', 'E']) {
        await repo.setStarred(idOf(sqlite, title), true, 5000);
      }
      expect(await neighborOf(repo, sqlite, 'A', 'oldest', 'next')).toBe('Unsaved');
      expect(await neighborOf(repo, sqlite, 'Unsaved', 'oldest', 'prev')).toBe('A');
      const saved = await walk(repo, sqlite, 'oldest', SAVED);
      expect(saved.listed).toEqual(['A', 'Hidden', 'Matched', 'E']);
      expect(saved.forward).toEqual(saved.listed);
      expect(saved.backward).toEqual(saved.listed.toReversed());
    });

    it('finds the neighbours of an anchor that is not in the view', async () => {
      const { repo, sqlite } = await withFeed([
        article('A', 1),
        article('Unsaved', 2),
        article('C', 3),
        article('Hidden', 4),
        article('E', 5),
      ]);
      for (const title of ['A', 'C']) {
        await repo.setStarred(idOf(sqlite, title), true, 5000);
      }
      setOverride(sqlite, 'Hidden', 'force_hide');
      expect(await neighborOf(repo, sqlite, 'Unsaved', 'newest', 'next', SAVED)).toBe('A');
      expect(await neighborOf(repo, sqlite, 'Unsaved', 'newest', 'prev', SAVED)).toBe('C');
      expect(await neighborOf(repo, sqlite, 'Hidden', 'oldest', 'next')).toBe('E');
      expect(await neighborOf(repo, sqlite, 'Hidden', 'oldest', 'prev')).toBe('C');
    });

    it('asks for one row', async () => {
      const { repo, sqlite, queries } = await withFeed([article('A', 1), article('B', 2)]);
      queries.length = 0;
      await neighborOf(repo, sqlite, 'A', 'newest', 'prev');
      const neighborQuery = queries.find(({ query }) => /order by/i.test(query));
      expect(neighborQuery?.query).toMatch(/\blimit \?$/i);
      expect(neighborQuery?.params.at(-1)).toBe(1);
    });
  });

  // The plan of the neighbour query from P4 in an 8-article feed where P1, P2, P4, P6 and P7 are
  // saved. Selecting only the id, it may read the index alone (a covering index).
  async function neighborPlan(
    view: ArticleView,
    order: ReadingOrder,
    direction: 'next' | 'prev',
    unreadOnly: boolean,
  ): Promise<string> {
    const items = Array.from({ length: 8 }, (_, i) => article(`P${i}`, i));
    const { repo, sqlite, queries } = await withFeed(items);
    for (const i of [1, 2, 4, 6, 7]) {
      await repo.setStarred(idOf(sqlite, `P${i}`), true, 5000);
    }
    const from = await repo.getArticle(idOf(sqlite, 'P4'));
    if (from === undefined) {
      throw new Error('No anchor');
    }
    queries.length = 0;
    await repo.neighbor({
      view,
      order,
      unreadOnly,
      since: 1000,
      from: { sortKey: from.sortKey, id: from.id },
      direction,
    });
    const [{ query, params }] = queries;
    return (sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[])
      .map((row) => row.detail)
      .join('\n');
  }

  it.each([
    ['newest', 'next', false],
    ['newest', 'prev', false],
    ['oldest', 'next', true],
    ['oldest', 'prev', true],
  ] as const)(
    'finds the %s-first %s neighbour (unread only: %s) in idx_articles_sort_key without a temporary sort',
    async (order, direction, unreadOnly) => {
      const text = await neighborPlan(ALL_VIEW, order, direction, unreadOnly);
      expect(text).toMatch(
        /SEARCH articles USING (?:COVERING )?INDEX idx_articles_sort_key \(<expr>[<>]\?\)/,
      );
      expect(text).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
    },
  );

  it.each([
    ['newest', 'next'],
    ['newest', 'prev'],
    ['oldest', 'next'],
    ['oldest', 'prev'],
  ] as const)(
    'finds the saved view %s-first %s neighbour in idx_articles_starred_sort_key without a temporary sort',
    async (order, direction) => {
      const text = await neighborPlan(SAVED_VIEW, order, direction, false);
      expect(text).toMatch(
        /SEARCH articles USING (?:COVERING )?INDEX idx_articles_starred_sort_key \(<expr>[<>]\?\)/,
      );
      expect(text).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
    },
  );

  it.each([
    ['newest', false],
    ['oldest', false],
    ['newest', true],
    ['oldest', true],
  ] as const)(
    'reads the %s-first order (unread only: %s) from idx_articles_sort_key without a temporary sort',
    async (order, unreadOnly) => {
      const items = Array.from({ length: 5 }, (_, i) => article(`P${i}`, i));
      const { repo, sqlite, queries } = await withFeed(items);
      const filter = { view: ALL_VIEW, unreadOnly, since: 1000 };
      const first = await repo.listVisible({ order, cursor: null, limit: 2, ...filter });
      expect(first.next).not.toBeNull();
      await repo.listVisible({ order, cursor: first.next, limit: 2, ...filter });
      const plan = ({ query, params }: LoggedQuery) =>
        (sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[])
          .map((row) => row.detail)
          .join('\n');
      const [firstPage, nextPage] = queries.slice(-2).map(plan);
      expect(firstPage).toMatch(/SCAN articles USING INDEX idx_articles_sort_key\b/);
      // The removed-feed check is a primary-key lookup per row, not another scan or sort.
      for (const text of [firstPage, nextPage]) {
        expect(text).toMatch(/SEARCH removed_feeds USING INTEGER PRIMARY KEY \(rowid=\?\)/);
      }
      // A later page seeks into the index at the cursor instead of scanning from the start.
      expect(nextPage).toMatch(
        /SEARCH articles USING INDEX idx_articles_sort_key \(<expr>[<>]\?\)/,
      );
      for (const text of [firstPage, nextPage]) {
        expect(text).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
      }
    },
  );

  it.each(['newest', 'oldest'] as const)(
    'reads the saved view %s first from idx_articles_starred_sort_key without a temporary sort',
    async (order) => {
      const items = Array.from({ length: 8 }, (_, i) => article(`P${i}`, i));
      const { repo, sqlite, queries } = await withFeed(items);
      for (const i of [1, 2, 4, 6, 7]) {
        await repo.setStarred(idOf(sqlite, `P${i}`), true, 5000);
      }
      const filter = { view: SAVED_VIEW, unreadOnly: false, since: 0 };
      const first = await repo.listVisible({ order, cursor: null, limit: 2, ...filter });
      expect(first.next).not.toBeNull();
      await repo.listVisible({ order, cursor: first.next, limit: 2, ...filter });
      const plan = ({ query, params }: LoggedQuery) =>
        (sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[])
          .map((row) => row.detail)
          .join('\n');
      const [firstPage, nextPage] = queries.slice(-2).map(plan);
      expect(firstPage).toMatch(/SCAN articles USING INDEX idx_articles_starred_sort_key\b/);
      expect(nextPage).toMatch(
        /SEARCH articles USING INDEX idx_articles_starred_sort_key \(<expr>[<>]\?\)/,
      );
      for (const text of [firstPage, nextPage]) {
        expect(text).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
      }
    },
  );

  // Two feeds with interleaved articles; the feed view lists feed B's.
  async function withFeedPlanData() {
    const test = await withTwoFeeds(
      Array.from({ length: 8 }, (_, i) => article(`A${i}`, i * 2)),
      Array.from({ length: 8 }, (_, i) => article(`P${i}`, i * 2 + 1)),
    );
    const plan = ({ query, params }: LoggedQuery) =>
      (test.sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[])
        .map((row) => row.detail)
        .join('\n');
    return { ...test, view: { kind: 'feed', feedId: test.feedB.id } as const, plan };
  }

  it.each([
    ['newest', false],
    ['oldest', false],
    ['newest', true],
    ['oldest', true],
  ] as const)(
    'reads the feed view %s first (unread only: %s) from idx_articles_feed_sort_key without a temporary sort',
    async (order, unreadOnly) => {
      const { repo, queries, view, plan } = await withFeedPlanData();
      const filter = { view, unreadOnly, since: 1000 };
      const first = await repo.listVisible({ order, cursor: null, limit: 2, ...filter });
      expect(first.next).not.toBeNull();
      await repo.listVisible({ order, cursor: first.next, limit: 2, ...filter });
      const [firstPage, nextPage] = queries.slice(-2).map(plan);
      expect(firstPage).toMatch(
        /SEARCH articles USING INDEX idx_articles_feed_sort_key \(feed_id=\?\)/,
      );
      // A later page seeks into the feed's part of the index at the cursor.
      expect(nextPage).toMatch(
        /SEARCH articles USING INDEX idx_articles_feed_sort_key \(feed_id=\? AND <expr>[<>]\?\)/,
      );
      for (const text of [firstPage, nextPage]) {
        expect(text).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
      }
    },
  );

  it.each([
    ['newest', 'next', false],
    ['newest', 'prev', false],
    ['oldest', 'next', false],
    ['oldest', 'prev', false],
    ['newest', 'next', true],
    ['newest', 'prev', true],
    ['oldest', 'next', true],
    ['oldest', 'prev', true],
  ] as const)(
    'finds the feed view %s-first %s neighbour (unread only: %s) in idx_articles_feed_sort_key without a temporary sort',
    async (order, direction, unreadOnly) => {
      const { repo, sqlite, queries, view, plan } = await withFeedPlanData();
      const from = await repo.getArticle(idOf(sqlite, 'P4'));
      if (from === undefined) {
        throw new Error('No anchor');
      }
      queries.length = 0;
      await repo.neighbor({
        view,
        order,
        unreadOnly,
        since: 1000,
        from: { sortKey: from.sortKey, id: from.id },
        direction,
      });
      const text = plan(queries[0]);
      expect(text).toMatch(
        /SEARCH articles USING (?:COVERING )?INDEX idx_articles_feed_sort_key \(feed_id=\? AND <expr>[<>]\?\)/,
      );
      expect(text).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
    },
  );

  describe('category view', () => {
    const SPORT: ArticleView = { kind: 'category', category: 'sport' };
    const SPORT_FILTER = { view: SPORT, unreadOnly: false, since: 0 };

    function classify(sqlite: TestDatabase['sqlite'], title: string, categoryKey: string | null) {
      sqlite
        .prepare(
          'INSERT INTO article_classification (article_id, category_key, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at) VALUES (?, ?, ?, ?, 1, 1, 0)',
        )
        .run(idOf(sqlite, title), categoryKey, 'p', 'm');
    }

    // Feed A: A0..A5 at even sort keys; feed B: B0..B5 at odd ones. Every third article is
    // politics, the rest sport, except A5 and B5, which have no category.
    async function withCategories() {
      const test = await withTwoFeeds(
        Array.from({ length: 6 }, (_, i) => article(`A${i}`, i * 2)),
        Array.from({ length: 6 }, (_, i) => article(`B${i}`, i * 2 + 1)),
      );
      for (const prefix of ['A', 'B']) {
        for (let i = 0; i < 5; i++) {
          classify(test.sqlite, `${prefix}${i}`, i % 3 === 0 ? 'politics' : 'sport');
        }
      }
      return test;
    }
    const SPORT_TITLES = ['A1', 'B1', 'A2', 'B2', 'A4', 'B4'];

    it.each(['newest', 'oldest'] as const)(
      "lists only the category's articles %s first, keyset-paged across pages",
      async (order) => {
        const { repo } = await withCategories();
        const rows = await allPages(repo, order, 2, SPORT_FILTER);
        expect(rows.map((row) => row.title)).toEqual(
          order === 'oldest' ? SPORT_TITLES : SPORT_TITLES.toReversed(),
        );
        expect(new Set(rows.map((row) => row.categoryKey))).toEqual(new Set(['sport']));
      },
    );

    it('binds the category key as a parameter', async () => {
      const { repo, queries } = await withCategories();
      queries.length = 0;
      await repo.listVisible({ order: 'newest', cursor: null, limit: 10, ...SPORT_FILTER });
      expect(queries[0].query).not.toContain("'sport'");
      expect(queries[0].params).toContain('sport');
      expect(queries[0].query).toMatch(/exists/i);
    });

    it('applies Unread only and since like All', async () => {
      const { repo, sqlite } = await withCategories();
      await repo.setRead(idOf(sqlite, 'A1'), true, 100);
      await repo.setRead(idOf(sqlite, 'B1'), true, 3000);
      const rows = await allPages(repo, 'oldest', 10, {
        view: SPORT,
        unreadOnly: true,
        since: 2000,
      });
      expect(rows.map((row) => row.title)).toEqual(['B1', 'A2', 'B2', 'A4', 'B4']);
    });

    it('leaves out filtered articles and articles of removed feeds', async () => {
      const { db, repo, sqlite, feedB } = await withCategories();
      setOverride(sqlite, 'A2', 'force_hide');
      await createFeedRepo(db).removeFeed(feedB.id, 6000);
      const rows = await allPages(repo, 'oldest', 10, SPORT_FILTER);
      expect(rows.map((row) => row.title)).toEqual(['A1', 'A4']);
      expect(await repo.countUnread(SPORT)).toBe(2);
    });

    it.each(['newest', 'oldest'] as const)(
      'walks the %s-first category with next and back with prev',
      async (order) => {
        const { repo, sqlite } = await withCategories();
        const expected = order === 'oldest' ? SPORT_TITLES : SPORT_TITLES.toReversed();
        const titleOf = async (id: number | null) =>
          id === null ? null : ((await repo.getArticle(id))?.title ?? null);
        const step = async (title: string, direction: 'next' | 'prev') => {
          const from = await repo.getArticle(idOf(sqlite, title));
          if (from === undefined) {
            throw new Error(`No article "${title}"`);
          }
          return titleOf(
            await repo.neighbor({
              ...SPORT_FILTER,
              order,
              from: { sortKey: from.sortKey, id: from.id },
              direction,
            }),
          );
        };
        const forward = [expected[0]];
        for (let next = await step(expected[0], 'next'); next !== null; ) {
          forward.push(next);
          next = await step(next, 'next');
        }
        expect(forward).toEqual(expected);
        expect(await step(expected[0], 'prev')).toBeNull();
        expect(await step(expected[2], 'prev')).toBe(expected[1]);
      },
    );

    it('marks and undoes only the category with Mark all as read', async () => {
      const { repo, sqlite } = await withCategories();
      expect(await repo.countUnread(SPORT)).toBe(6);
      const ids = await repo.markAllRead(SPORT, 5000);
      expect(ids.toSorted(byNumber)).toEqual(
        SPORT_TITLES.map((title) => idOf(sqlite, title)).toSorted(byNumber),
      );
      expect(await repo.countUnread(SPORT)).toBe(0);
      // Politics and the uncategorized articles stay unread.
      expect(await repo.countUnread(ALL_VIEW)).toBe(6);
      await repo.markUnreadMany(ids);
      expect(await repo.countUnread(SPORT)).toBe(6);
      expect(await repo.countUnread(ALL_VIEW)).toBe(12);
    });

    describe('categoryCounts', () => {
      it('counts every article and the unread ones per category, without uncategorized ones', async () => {
        const { repo, sqlite } = await withCategories();
        classify(sqlite, 'A5', null);
        await repo.setRead(idOf(sqlite, 'A1'), true, 100);
        await repo.setRead(idOf(sqlite, 'A0'), true, 100);
        const counts = await repo.categoryCounts();
        expect(counts).toEqual(
          new Map([
            ['politics', { total: 4, unread: 3 }],
            ['sport', { total: 6, unread: 5 }],
          ]),
        );
      });

      it('leaves out filtered articles and articles of removed feeds', async () => {
        const { db, repo, sqlite, feedB } = await withCategories();
        setOverride(sqlite, 'A2', 'force_hide');
        addCriterion(sqlite, 1);
        addVerdict(sqlite, 'A0', 1, 1);
        await createFeedRepo(db).removeFeed(feedB.id, 6000);
        expect(await repo.categoryCounts()).toEqual(
          new Map([
            ['politics', { total: 1, unread: 1 }],
            ['sport', { total: 2, unread: 2 }],
          ]),
        );
      });

      it('is empty without classified articles', async () => {
        const { repo } = await withFeed([article('A', 1)]);
        expect(await repo.categoryCounts()).toEqual(new Map());
      });

      it('selects every column under its own name in one grouped query', async () => {
        const { repo, queries } = await withCategories();
        queries.length = 0;
        await repo.categoryCounts();
        expect(queries).toHaveLength(1);
        expect(queries[0].query).toMatch(/"count_category_key"/);
        expect(queries[0].query).toMatch(/"category_total"/);
        expect(queries[0].query).toMatch(/"category_unread"/);
        expect(queries[0].query).toMatch(/group by/i);
      });
    });

    it.each([
      ['newest', false],
      ['oldest', false],
      ['newest', true],
      ['oldest', true],
    ] as const)(
      'reads the category view %s first (unread only: %s) without a temporary sort',
      async (order, unreadOnly) => {
        const { repo, sqlite, queries } = await withCategories();
        const filter = { view: SPORT, unreadOnly, since: 1000 };
        const first = await repo.listVisible({ order, cursor: null, limit: 2, ...filter });
        expect(first.next).not.toBeNull();
        await repo.listVisible({ order, cursor: first.next, limit: 2, ...filter });
        const plan = ({ query, params }: LoggedQuery) =>
          (sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params) as { detail: string }[])
            .map((row) => row.detail)
            .join('\n');
        const [firstPage, nextPage] = queries.slice(-2).map(plan);
        expect(firstPage).toMatch(/SCAN articles USING INDEX idx_articles_sort_key\b/);
        expect(nextPage).toMatch(
          /SEARCH articles USING INDEX idx_articles_sort_key \(<expr>[<>]\?\)/,
        );
        for (const text of [firstPage, nextPage]) {
          // The category check is a primary-key lookup per row.
          expect(text).toMatch(/SEARCH view_classification (?:EXISTS )?USING INTEGER PRIMARY KEY/);
          expect(text).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
        }
      },
    );
  });
});
