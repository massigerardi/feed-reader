import { describe, expect, it } from 'vitest';
import { createFeedRepo, type NewArticle, type NewFeed } from '../../src/data/repos/feeds';
import { applySuggestedCountries } from '../../src/services/feeds/sourceCountries';
import { count, createMigratedDatabase } from './testDatabase';

function newFeed(title: string, urlKey = `example.com/${title}`): NewFeed {
  return { url: `https://${urlKey}`, urlKey, title, siteUrl: null, favicon: null };
}

function article(identityKey: string, content: string | null = null): NewArticle {
  return {
    identityKey,
    guid: null,
    link: null,
    title: identityKey,
    author: null,
    summary: null,
    content,
    publishedAt: null,
    imageUrl: null,
  };
}

describe('feed repository', () => {
  it('lists feeds by title, ignoring case', async () => {
    const { db } = await createMigratedDatabase();
    const repo = createFeedRepo(db);
    await repo.insertWithArticles(newFeed('beta'), [], 1);
    await repo.insertWithArticles(newFeed('Gamma'), [], 2);
    await repo.insertWithArticles(newFeed('Alpha'), [], 3);
    expect((await repo.list()).map((feed) => feed.title)).toEqual(['Alpha', 'beta', 'Gamma']);
  });

  it('finds a feed by its id', async () => {
    const { db } = await createMigratedDatabase();
    const repo = createFeedRepo(db);
    const saved = await repo.insertWithArticles(newFeed('One'), [], 1);
    expect(await repo.findById(saved.id)).toEqual(saved);
    expect(await repo.findById(saved.id + 1)).toBeUndefined();
  });

  it('finds a feed by its URL key', async () => {
    const { db } = await createMigratedDatabase();
    const repo = createFeedRepo(db);
    const saved = await repo.insertWithArticles(newFeed('One', 'example.com/one'), [], 1);
    expect(await repo.findByUrlKey('example.com/one')).toEqual(saved);
    expect(await repo.findByUrlKey('example.com/two')).toBeUndefined();
  });

  it('saves the feed, its articles and their content together', async () => {
    const { db, sqlite } = await createMigratedDatabase();
    const repo = createFeedRepo(db);
    const saved = await repo.insertWithArticles(
      newFeed('One'),
      [article('guid:a', '<p>A</p>'), article('guid:b')],
      42,
    );
    expect(saved).toMatchObject({ title: 'One', createdAt: 42 });
    expect(count(sqlite, 'articles')).toBe(2);
    expect(sqlite.prepare('SELECT source, html FROM article_content').all()).toEqual([
      { source: 'feed', html: '<p>A</p>' },
    ]);
  });

  it('keeps the first of several items with the same identity key', async () => {
    const { db, sqlite } = await createMigratedDatabase();
    const repo = createFeedRepo(db);
    await repo.insertWithArticles(
      newFeed('One'),
      [
        { ...article('guid:a', '<p>first</p>'), title: 'First' },
        { ...article('guid:a', '<p>second</p>'), title: 'Second' },
      ],
      1,
    );
    expect(sqlite.prepare('SELECT title FROM articles').all()).toEqual([{ title: 'First' }]);
    expect(sqlite.prepare('SELECT html FROM article_content').all()).toEqual([
      { html: '<p>first</p>' },
    ]);
  });

  it('saves feeds with more items than one INSERT holds', async () => {
    const { db, sqlite } = await createMigratedDatabase();
    const repo = createFeedRepo(db);
    const items = Array.from({ length: 120 }, (_, i) => article(`guid:${i}`, `<p>${i}</p>`));
    await repo.insertWithArticles(newFeed('Big'), items, 1);
    expect(count(sqlite, 'articles')).toBe(120);
    expect(count(sqlite, 'article_content')).toBe(120);
  });

  it('saves nothing when an article insert fails', async () => {
    const { db, sqlite } = await createMigratedDatabase();
    sqlite.exec(
      "CREATE TRIGGER fail_articles BEFORE INSERT ON articles BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    const repo = createFeedRepo(db);
    await expect(repo.insertWithArticles(newFeed('One'), [article('guid:a')], 1)).rejects.toThrow();
    expect(count(sqlite, 'feeds')).toBe(0);
    expect(count(sqlite, 'articles')).toBe(0);
  });

  it('rejects a second feed with the same URL key', async () => {
    const { db, sqlite } = await createMigratedDatabase();
    const repo = createFeedRepo(db);
    await repo.insertWithArticles(newFeed('One', 'example.com/feed'), [], 1);
    await expect(
      repo.insertWithArticles(newFeed('Two', 'example.com/feed'), [article('guid:a')], 2),
    ).rejects.toThrow();
    expect(count(sqlite, 'feeds')).toBe(1);
    expect(count(sqlite, 'articles')).toBe(0);
  });

  describe('health', () => {
    type Sqlite = Awaited<ReturnType<typeof createMigratedDatabase>>['sqlite'];

    function health(sqlite: Sqlite, id: number) {
      return sqlite
        .prepare(
          'SELECT last_fetched_at, last_error, last_error_status, last_new_article_at FROM feeds WHERE id = ?',
        )
        .get(id);
    }

    it('records a new feed as fetched, and as having new articles only when it added some', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const withItems = await repo.insertWithArticles(newFeed('One'), [article('guid:a')], 10);
      const empty = await repo.insertWithArticles(newFeed('Two'), [], 20);
      expect(health(sqlite, withItems.id)).toEqual({
        last_fetched_at: 10,
        last_error: null,
        last_error_status: null,
        last_new_article_at: 10,
      });
      expect(withItems).toMatchObject({ lastFetchedAt: 10, lastNewArticleAt: 10 });
      expect(health(sqlite, empty.id)).toEqual({
        last_fetched_at: 20,
        last_error: null,
        last_error_status: null,
        last_new_article_at: null,
      });
      expect(empty).toMatchObject({ lastFetchedAt: 20, lastNewArticleAt: null });
    });

    it('records a failure with its code and status and keeps last_new_article_at', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(newFeed('One'), [article('guid:a')], 10);
      await repo.recordFetchResult(feed.id, { ok: false, error: 'http-error', status: 500 }, 20);
      expect(health(sqlite, feed.id)).toEqual({
        last_fetched_at: 20,
        last_error: 'http-error',
        last_error_status: 500,
        last_new_article_at: 10,
      });
      await repo.recordFetchResult(feed.id, { ok: false, error: 'network', status: null }, 30);
      expect(health(sqlite, feed.id)).toEqual({
        last_fetched_at: 30,
        last_error: 'network',
        last_error_status: null,
        last_new_article_at: 10,
      });
    });

    it('clears the error on success and moves last_new_article_at only when articles were added', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(newFeed('One'), [article('guid:a')], 10);
      await repo.recordFetchResult(feed.id, { ok: false, error: 'http-error', status: 503 }, 20);

      await repo.recordFetchResult(feed.id, { ok: true, added: 0 }, 30);
      expect(health(sqlite, feed.id)).toEqual({
        last_fetched_at: 30,
        last_error: null,
        last_error_status: null,
        last_new_article_at: 10,
      });

      await repo.recordFetchResult(feed.id, { ok: true, added: 2 }, 40);
      expect(health(sqlite, feed.id)).toEqual({
        last_fetched_at: 40,
        last_error: null,
        last_error_status: null,
        last_new_article_at: 40,
      });
    });

    it("writes one UPDATE of that feed's row, leaving other feeds and articles unchanged", async () => {
      const { db, sqlite, queries } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const a = await repo.insertWithArticles(newFeed('A'), [article('guid:a')], 10);
      const b = await repo.insertWithArticles(newFeed('B'), [article('guid:b')], 10);
      const feedB = () => sqlite.prepare('SELECT * FROM feeds WHERE id = ?').get(b.id);
      const allArticles = () => sqlite.prepare('SELECT * FROM articles ORDER BY id').all();
      const before = { feedB: feedB(), articles: allArticles() };
      queries.length = 0;

      await repo.recordFetchResult(a.id, { ok: false, error: 'not-found', status: null }, 20);

      expect(queries).toHaveLength(1);
      expect(queries[0].query).toMatch(/^update "feeds" set .* where "feeds"\."id" = \?$/);
      expect(health(sqlite, a.id)).toMatchObject({ last_error: 'not-found' });
      expect({ feedB: feedB(), articles: allArticles() }).toEqual(before);
    });
  });

  describe('insertNewArticles', () => {
    type Sqlite = Awaited<ReturnType<typeof createMigratedDatabase>>['sqlite'];

    function rows(sqlite: Sqlite, query: string, ...params: unknown[]) {
      return sqlite.prepare(query).all(...params);
    }

    function articleId(sqlite: Sqlite, identityKey: string): number {
      return (
        sqlite.prepare('SELECT id FROM articles WHERE identity_key = ?').get(identityKey) as {
          id: number;
        }
      ).id;
    }

    it('adds only new articles and leaves known ones and their analysis state untouched', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(
        newFeed('One'),
        [
          {
            ...article('guid:a', '<p>A</p>'),
            summary: 'A summary',
            link: 'https://a',
            publishedAt: 5,
          },
          article('guid:b'),
        ],
        10,
      );
      const a = articleId(sqlite, 'guid:a');
      const b = articleId(sqlite, 'guid:b');
      sqlite.exec(`
        INSERT INTO article_classification (article_id, category_key, confidence, detected_lang, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at)
          VALUES (${a}, 'politics', 0.9, 'en', 'openai', 'gpt', 1, 1, 11),
                 (${b}, 'society', 0.8, 'en', 'openai', 'gpt', 1, 1, 11);
        INSERT INTO analysis_state (article_id, attempts, next_attempt_at, last_error, skipped_reason)
          VALUES (${a}, 2, 99, 'busy', NULL);
        INSERT INTO article_override (article_id, visibility, category_key, created_at)
          VALUES (${a}, 'force_show', 'sport', 12);
        INSERT INTO criteria (id, text, enabled, created_at) VALUES (1, 'no sport', 1, 13);
        INSERT INTO criterion_matches (article_id, criterion_id, matched, reason, provider_id, model_id, prompt_version, evaluated_at)
          VALUES (${a}, 1, 0, 'Not sport', 'openai', 'gpt', 1, 14);
      `);
      const snapshot = () => ({
        articleA: rows(sqlite, 'SELECT * FROM articles WHERE id = ?', a),
        contentA: rows(sqlite, 'SELECT * FROM article_content WHERE article_id = ?', a),
        classification: rows(sqlite, 'SELECT * FROM article_classification'),
        state: rows(sqlite, 'SELECT * FROM analysis_state'),
        override: rows(sqlite, 'SELECT * FROM article_override'),
        matches: rows(sqlite, 'SELECT * FROM criterion_matches'),
      });
      const before = snapshot();

      const added = await repo.insertNewArticles(
        feed.id,
        [
          {
            ...article('guid:a', '<p>A changed</p>'),
            title: 'A changed',
            summary: 'A summary changed',
          },
          article('guid:b'),
          article('guid:c'),
        ],
        20,
      );

      expect(added).toBe(1);
      expect(snapshot()).toEqual(before);
      expect(before.articleA).toHaveLength(1);
      expect(before.contentA).toHaveLength(1);
      expect(articleId(sqlite, 'guid:a')).toBe(a);
      expect(articleId(sqlite, 'guid:b')).toBe(b);
      expect(rows(sqlite, 'SELECT identity_key, fetched_at FROM articles ORDER BY id')).toEqual([
        { identity_key: 'guid:a', fetched_at: 10 },
        { identity_key: 'guid:b', fetched_at: 10 },
        { identity_key: 'guid:c', fetched_at: 20 },
      ]);
      // Pending is a missing classification row: C is the only article later analysis would pick.
      expect(
        rows(
          sqlite,
          `SELECT a.identity_key FROM articles a
            LEFT JOIN article_classification c ON c.article_id = a.id
            WHERE c.article_id IS NULL`,
        ),
      ).toEqual([{ identity_key: 'guid:c' }]);
      const c = articleId(sqlite, 'guid:c');
      expect(rows(sqlite, 'SELECT * FROM article_classification WHERE article_id = ?', c)).toEqual(
        [],
      );
      expect(rows(sqlite, 'SELECT * FROM analysis_state WHERE article_id = ?', c)).toEqual([]);
    });

    it('saves content only for new articles that have it', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(
        newFeed('One'),
        [article('guid:a', '<p>A</p>'), article('guid:b')],
        1,
      );
      const added = await repo.insertNewArticles(
        feed.id,
        [
          article('guid:a', '<p>A again</p>'),
          article('guid:b', '<p>B now has content</p>'),
          article('guid:c', '<p>C</p>'),
          article('guid:d'),
        ],
        2,
      );
      expect(added).toBe(2);
      expect(
        rows(
          sqlite,
          'SELECT a.identity_key, c.html FROM article_content c JOIN articles a ON a.id = c.article_id ORDER BY a.id',
        ),
      ).toEqual([
        { identity_key: 'guid:a', html: '<p>A</p>' },
        { identity_key: 'guid:c', html: '<p>C</p>' },
      ]);
    });

    it('adds nothing when every item is known, and keeps the first of duplicate new items', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(newFeed('One'), [article('guid:a')], 1);
      expect(await repo.insertNewArticles(feed.id, [article('guid:a')], 2)).toBe(0);
      expect(
        await repo.insertNewArticles(
          feed.id,
          [
            { ...article('guid:n'), title: 'First' },
            { ...article('guid:n'), title: 'Second' },
          ],
          3,
        ),
      ).toBe(1);
      expect(rows(sqlite, 'SELECT identity_key, title FROM articles ORDER BY id')).toEqual([
        { identity_key: 'guid:a', title: 'guid:a' },
        { identity_key: 'guid:n', title: 'First' },
      ]);
    });

    it('scopes identity to the feed', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      await repo.insertWithArticles(newFeed('One'), [article('guid:a')], 1);
      const two = await repo.insertWithArticles(newFeed('Two'), [], 1);
      expect(await repo.insertNewArticles(two.id, [article('guid:a')], 2)).toBe(1);
      expect(count(sqlite, 'articles')).toBe(2);
    });

    it('saves overlapping calls one after another, and a failed one does not stop the next', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const ids = [];
      for (const title of ['One', 'Two', 'Three']) {
        ids.push((await repo.insertWithArticles(newFeed(title), [], 1)).id);
      }
      const results = await Promise.allSettled([
        repo.insertNewArticles(ids[0], [article('guid:a'), article('guid:b', '<p>B</p>')], 2),
        // A second feed with One's URL key breaks the unique constraint.
        repo.insertWithArticles(newFeed('One'), [article('guid:x')], 2),
        repo.insertWithArticles(newFeed('Four'), [article('guid:c')], 2),
        repo.insertNewArticles(ids[1], [article('guid:d')], 2),
        repo.insertNewArticles(ids[2], [article('guid:e'), article('guid:f')], 2),
      ]);
      expect(results.map((result) => result.status)).toEqual([
        'fulfilled',
        'rejected',
        'fulfilled',
        'fulfilled',
        'fulfilled',
      ]);
      expect(count(sqlite, 'feeds')).toBe(4);
      expect(count(sqlite, 'articles')).toBe(6);
      expect(count(sqlite, 'article_content')).toBe(1);
    });

    it('adds nothing when an insert fails', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(newFeed('One'), [article('guid:a')], 1);
      sqlite.exec(
        "CREATE TRIGGER fail_content BEFORE INSERT ON article_content BEGIN SELECT RAISE(ABORT, 'boom'); END",
      );
      await expect(
        repo.insertNewArticles(feed.id, [article('guid:b'), article('guid:c', '<p>C</p>')], 2),
      ).rejects.toThrow();
      expect(count(sqlite, 'articles')).toBe(1);
    });
  });

  describe('feed settings', () => {
    type Sqlite = Awaited<ReturnType<typeof createMigratedDatabase>>['sqlite'];

    function feedRow(sqlite: Sqlite, id: number) {
      return sqlite
        .prepare('SELECT id, url, url_key, title, custom_title, removed_at FROM feeds WHERE id = ?')
        .get(id);
    }

    function identityKeys(sqlite: Sqlite): string[] {
      return (
        sqlite.prepare('SELECT identity_key FROM articles ORDER BY id').all() as {
          identity_key: string;
        }[]
      ).map((row) => row.identity_key);
    }

    function save(sqlite: Sqlite, identityKey: string) {
      sqlite
        .prepare('UPDATE articles SET is_starred = 1, starred_at = 5 WHERE identity_key = ?')
        .run(identityKey);
    }

    function unsave(sqlite: Sqlite, identityKey: string) {
      sqlite
        .prepare('UPDATE articles SET is_starred = 0, starred_at = NULL WHERE identity_key = ?')
        .run(identityKey);
    }

    // Feed One with articles a (content) and b (content, classified), saved ones as given.
    async function withFeed(saved: string[] = []) {
      const test = await createMigratedDatabase();
      const repo = createFeedRepo(test.db);
      const feed = await repo.insertWithArticles(
        newFeed('One', 'example.com/one'),
        [article('guid:a', '<p>A</p>'), article('guid:b', '<p>B</p>')],
        1,
      );
      const b = test.sqlite
        .prepare("SELECT id FROM articles WHERE identity_key = 'guid:b'")
        .get() as {
        id: number;
      };
      test.sqlite.exec(`
        INSERT INTO article_classification (article_id, category_key, confidence, detected_lang, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at)
          VALUES (${b.id}, 'politics', 0.9, 'en', 'openai', 'gpt', 1, 1, 2);
        INSERT INTO analysis_state (article_id, attempts) VALUES (${b.id}, 1);
      `);
      for (const key of saved) {
        save(test.sqlite, key);
      }
      return { ...test, repo, feed };
    }

    describe('removeFeed', () => {
      it('deletes a feed with no saved articles, with its articles, content and analysis rows', async () => {
        const { sqlite, repo, feed } = await withFeed();
        expect(await repo.removeFeed(feed.id, 50)).toBe('removed');
        expect(count(sqlite, 'feeds')).toBe(0);
        expect(count(sqlite, 'articles')).toBe(0);
        expect(count(sqlite, 'article_content')).toBe(0);
        expect(count(sqlite, 'article_classification')).toBe(0);
        expect(count(sqlite, 'analysis_state')).toBe(0);
      });

      it('keeps saved articles under a tombstone that no finder returns', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        expect(await repo.removeFeed(feed.id, 50)).toBe('removed');
        expect(identityKeys(sqlite)).toEqual(['guid:a']);
        expect(
          sqlite
            .prepare(
              'SELECT a.identity_key FROM article_content c JOIN articles a ON a.id = c.article_id',
            )
            .all(),
        ).toEqual([{ identity_key: 'guid:a' }]);
        expect(count(sqlite, 'article_classification')).toBe(0);
        expect(feedRow(sqlite, feed.id)).toEqual({
          id: feed.id,
          url: 'https://example.com/one',
          url_key: `#removed:${feed.id}`,
          title: 'One',
          custom_title: null,
          removed_at: 50,
        });
        expect(await repo.list()).toEqual([]);
        expect(await repo.findById(feed.id)).toBeUndefined();
        expect(await repo.findByUrlKey('example.com/one')).toBeUndefined();
        expect(await repo.findByUrlKey(`#removed:${feed.id}`)).toBeUndefined();
      });

      it('lets the same URL be added again as a new feed after a removal', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        await repo.removeFeed(feed.id, 50);
        const again = await repo.insertWithArticles(
          newFeed('One', 'example.com/one'),
          [article('guid:a'), article('guid:c')],
          60,
        );
        expect(again.id).not.toBe(feed.id);
        expect(await repo.findByUrlKey('example.com/one')).toEqual(again);
        expect(count(sqlite, 'feeds')).toBe(2);
        // The saved article stays with the tombstone; the new feed has its own copy.
        expect(identityKeys(sqlite)).toEqual(['guid:a', 'guid:a', 'guid:c']);
      });

      it("returns 'missing' for a removed or unknown feed and deletes nothing more", async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        expect(await repo.removeFeed(feed.id, 50)).toBe('removed');
        unsave(sqlite, 'guid:a');
        expect(await repo.removeFeed(feed.id, 60)).toBe('missing');
        expect(await repo.removeFeed(feed.id + 1, 60)).toBe('missing');
        expect(identityKeys(sqlite)).toEqual(['guid:a']);
        expect(feedRow(sqlite, feed.id)).toMatchObject({ removed_at: 50 });
      });

      it('leaves the feed and all its articles when the tombstone write fails', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        sqlite.exec(
          "CREATE TRIGGER fail_tombstone BEFORE UPDATE OF removed_at ON feeds BEGIN SELECT RAISE(ABORT, 'boom'); END",
        );
        await expect(repo.removeFeed(feed.id, 50)).rejects.toThrow();
        expect(identityKeys(sqlite)).toEqual(['guid:a', 'guid:b']);
        expect(count(sqlite, 'article_content')).toBe(2);
        expect(count(sqlite, 'article_classification')).toBe(1);
        expect(feedRow(sqlite, feed.id)).toMatchObject({
          url_key: 'example.com/one',
          removed_at: null,
        });
        expect(await repo.findById(feed.id)).toBeDefined();
      });

      it('leaves the feed and all its articles when the feed delete fails', async () => {
        const { sqlite, repo, feed } = await withFeed();
        sqlite.exec(
          "CREATE TRIGGER fail_feed_delete BEFORE DELETE ON feeds BEGIN SELECT RAISE(ABORT, 'boom'); END",
        );
        await expect(repo.removeFeed(feed.id, 50)).rejects.toThrow();
        expect(identityKeys(sqlite)).toEqual(['guid:a', 'guid:b']);
        expect(count(sqlite, 'article_content')).toBe(2);
        expect(count(sqlite, 'feeds')).toBe(1);
      });

      it('touches no other feed', async () => {
        const { sqlite, repo, feed } = await withFeed();
        const other = await repo.insertWithArticles(newFeed('Two'), [article('guid:z')], 1);
        await repo.removeFeed(feed.id, 50);
        expect(identityKeys(sqlite)).toEqual(['guid:z']);
        expect(await repo.list()).toEqual([other]);
      });
    });

    describe('pruneRemovedFeeds', () => {
      it('deletes an article unsaved after its feed was removed, then the empty tombstone', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a', 'guid:b']);
        const other = await repo.insertWithArticles(newFeed('Two'), [article('guid:z')], 1);
        await repo.removeFeed(feed.id, 50);
        unsave(sqlite, 'guid:a');

        await repo.pruneRemovedFeeds();
        expect(identityKeys(sqlite)).toEqual(['guid:b', 'guid:z']);
        expect(feedRow(sqlite, feed.id)).toMatchObject({ removed_at: 50 });

        unsave(sqlite, 'guid:b');
        await repo.pruneRemovedFeeds();
        expect(identityKeys(sqlite)).toEqual(['guid:z']);
        expect(feedRow(sqlite, feed.id)).toBeUndefined();
        expect(count(sqlite, 'article_classification')).toBe(0);
        expect(await repo.list()).toEqual([other]);
      });

      it('leaves followed feeds alone, unsaved articles too', async () => {
        const { sqlite, repo } = await withFeed();
        await repo.pruneRemovedFeeds();
        expect(identityKeys(sqlite)).toEqual(['guid:a', 'guid:b']);
        expect(count(sqlite, 'feeds')).toBe(1);
      });
    });

    describe('a removed feed and insertNewArticles', () => {
      it('inserts nothing and returns null for a removed or deleted feed', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        await repo.removeFeed(feed.id, 50);
        expect(await repo.insertNewArticles(feed.id, [article('guid:new')], 60)).toBeNull();
        expect(await repo.insertNewArticles(feed.id + 1, [article('guid:new')], 60)).toBeNull();
        expect(identityKeys(sqlite)).toEqual(['guid:a']);
      });
    });

    describe('insertNewArticleIds', () => {
      it('returns the fresh ids in insertion order, [] when nothing is new, null for a removed feed', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        const items = [
          article('guid:c', '<p>C</p>'),
          article('guid:a'),
          article('guid:d'),
          article('guid:c'),
        ];
        const ids = await repo.insertNewArticleIds(feed.id, items, 60);
        const byKey = (key: string) =>
          (
            sqlite.prepare('SELECT id FROM articles WHERE identity_key = ?').get(key) as {
              id: number;
            }
          ).id;
        expect(ids).toEqual([byKey('guid:c'), byKey('guid:d')]);
        expect(await repo.insertNewArticleIds(feed.id, items, 61)).toEqual([]);
        expect(identityKeys(sqlite)).toEqual(['guid:a', 'guid:b', 'guid:c', 'guid:d']);
        await repo.removeFeed(feed.id, 70);
        expect(await repo.insertNewArticleIds(feed.id, [article('guid:new')], 80)).toBeNull();
        expect(identityKeys(sqlite)).toEqual(['guid:a']);
      });

      it('stores image_url and never changes it for a known article', async () => {
        const { sqlite, repo, feed } = await withFeed();
        const imageUrls = () =>
          sqlite.prepare('SELECT identity_key, image_url FROM articles ORDER BY id').all();
        await repo.insertNewArticleIds(
          feed.id,
          [{ ...article('guid:pic'), imageUrl: 'https://ex.com/a.jpg' }, article('guid:none')],
          60,
        );
        expect(imageUrls()).toContainEqual({
          identity_key: 'guid:pic',
          image_url: 'https://ex.com/a.jpg',
        });
        expect(imageUrls()).toContainEqual({ identity_key: 'guid:none', image_url: null });
        await repo.insertNewArticleIds(
          feed.id,
          [
            { ...article('guid:pic'), imageUrl: 'https://ex.com/b.jpg' },
            { ...article('guid:none'), imageUrl: 'https://ex.com/c.jpg' },
          ],
          61,
        );
        expect(imageUrls()).toContainEqual({
          identity_key: 'guid:pic',
          image_url: 'https://ex.com/a.jpg',
        });
        expect(imageUrls()).toContainEqual({ identity_key: 'guid:none', image_url: null });
      });
    });

    describe('setFullArticle', () => {
      it('is off for a new feed, and changes only full_article', async () => {
        const { sqlite, repo, feed } = await withFeed();
        expect(feed.fullArticle).toBe(false);
        const before = sqlite.prepare('SELECT * FROM feeds WHERE id = ?').get(feed.id) as object;
        await repo.setFullArticle(feed.id, true);
        expect((await repo.findById(feed.id))?.fullArticle).toBe(true);
        expect(sqlite.prepare('SELECT * FROM feeds WHERE id = ?').get(feed.id)).toEqual({
          ...before,
          full_article: 1,
        });
        await repo.setFullArticle(feed.id, false);
        expect(sqlite.prepare('SELECT * FROM feeds WHERE id = ?').get(feed.id)).toEqual(before);
        expect(identityKeys(sqlite)).toEqual(['guid:a', 'guid:b']);
      });

      it('changes nothing for a removed feed', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        await repo.removeFeed(feed.id, 50);
        await repo.setFullArticle(feed.id, true);
        expect(sqlite.prepare('SELECT full_article FROM feeds WHERE id = ?').get(feed.id)).toEqual({
          full_article: 0,
        });
      });
    });

    describe('setCustomTitle', () => {
      it('stores the name and clears it with null, changing nothing else', async () => {
        const { sqlite, repo, feed } = await withFeed();
        await repo.setCustomTitle(feed.id, 'My News');
        expect(feedRow(sqlite, feed.id)).toMatchObject({ title: 'One', custom_title: 'My News' });
        expect(await repo.findById(feed.id)).toEqual({ ...feed, customTitle: 'My News' });
        await repo.setCustomTitle(feed.id, null);
        expect(await repo.findById(feed.id)).toEqual(feed);
      });

      it('lists feeds by display name', async () => {
        const { repo, feed } = await withFeed();
        await repo.insertWithArticles(newFeed('Middle'), [], 1);
        await repo.setCustomTitle(feed.id, 'zebra');
        expect((await repo.list()).map((row) => row.customTitle ?? row.title)).toEqual([
          'Middle',
          'zebra',
        ]);
      });
    });

    describe('updateFeedUrl', () => {
      it('changes only the URL, its key and the language', async () => {
        const { sqlite, repo, feed } = await withFeed();
        await repo.fillLanguage(feed.id, 'en');
        const before = sqlite.prepare('SELECT * FROM feeds WHERE id = ?').get(feed.id) as object;
        await repo.updateFeedUrl(feed.id, {
          url: 'https://example.org/new',
          urlKey: 'example.org/new',
          language: 'fr',
        });
        expect(sqlite.prepare('SELECT * FROM feeds WHERE id = ?').get(feed.id)).toEqual({
          ...before,
          url: 'https://example.org/new',
          url_key: 'example.org/new',
          language: 'fr',
        });
        expect(identityKeys(sqlite)).toEqual(['guid:a', 'guid:b']);
        await repo.updateFeedUrl(feed.id, {
          url: 'https://example.net/new',
          urlKey: 'example.net/new',
          language: null,
        });
        expect((await repo.findById(feed.id))?.language).toBeNull();
      });
    });

    describe('language and source country', () => {
      const countryRow = (sqlite: Sqlite, id: number) =>
        sqlite
          .prepare('SELECT language, source_country, source_country_chosen FROM feeds WHERE id = ?')
          .get(id);

      it('stores the language and suggested country of an added or imported feed, unchosen', async () => {
        const { db, sqlite } = await createMigratedDatabase();
        const repo = createFeedRepo(db);
        const added = await repo.insertWithArticles(
          { ...newFeed('Added'), language: 'it-IT', sourceCountry: 'IT' },
          [],
          1,
        );
        expect(added).toMatchObject({
          language: 'it-IT',
          sourceCountry: 'IT',
          sourceCountryChosen: false,
        });
        await repo.insertFeeds([{ ...newFeed('Imported'), sourceCountry: 'DE' }], 1);
        const imported = (await repo.list()).find((feed) => feed.title === 'Imported');
        expect(imported).toMatchObject({
          language: null,
          sourceCountry: 'DE',
          sourceCountryChosen: false,
        });
        const plain = await repo.insertWithArticles(newFeed('Plain'), [], 1);
        expect(countryRow(sqlite, plain.id)).toEqual({
          language: null,
          source_country: null,
          source_country_chosen: 0,
        });
      });

      it('fills a NULL language only, of a followed feed only', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        await repo.fillLanguage(feed.id, 'en-gb');
        await repo.fillLanguage(feed.id, 'fr');
        expect(countryRow(sqlite, feed.id)).toMatchObject({ language: 'en-gb' });
        await repo.removeFeed(feed.id, 5);
        sqlite.prepare('UPDATE feeds SET language = NULL WHERE id = ?').run(feed.id);
        await repo.fillLanguage(feed.id, 'fr');
        expect(countryRow(sqlite, feed.id)).toMatchObject({ language: null });
      });

      it('stores a suggestion only while the user has not chosen', async () => {
        const { sqlite, repo, feed } = await withFeed();
        await repo.setSuggestedCountry(feed.id, 'IT');
        expect(countryRow(sqlite, feed.id)).toMatchObject({
          source_country: 'IT',
          source_country_chosen: 0,
        });
        await repo.setSourceCountry(feed.id, null);
        await repo.setSuggestedCountry(feed.id, 'FR');
        expect(countryRow(sqlite, feed.id)).toMatchObject({
          source_country: null,
          source_country_chosen: 1,
        });
      });

      it('sets a chosen country without touching articles or results (D-09)', async () => {
        const { sqlite, repo, feed } = await withFeed();
        const articlesBefore = sqlite.prepare('SELECT * FROM articles ORDER BY id').all();
        const resultsBefore = sqlite.prepare('SELECT * FROM article_classification').all();
        const stateBefore = sqlite.prepare('SELECT * FROM analysis_state').all();
        await repo.setSourceCountry(feed.id, 'GB');
        expect(await repo.findById(feed.id)).toMatchObject({
          sourceCountry: 'GB',
          sourceCountryChosen: true,
        });
        expect(sqlite.prepare('SELECT * FROM articles ORDER BY id').all()).toEqual(articlesBefore);
        expect(sqlite.prepare('SELECT * FROM article_classification').all()).toEqual(resultsBefore);
        expect(sqlite.prepare('SELECT * FROM analysis_state').all()).toEqual(stateBefore);
      });

      it('changes nothing for a removed feed', async () => {
        const { sqlite, repo, feed } = await withFeed(['guid:a']);
        await repo.removeFeed(feed.id, 5);
        await repo.setSourceCountry(feed.id, 'GB');
        await repo.setSuggestedCountry(feed.id, 'GB');
        expect(countryRow(sqlite, feed.id)).toMatchObject({
          source_country: null,
          source_country_chosen: 0,
        });
      });
    });

    describe('applySuggestedCountries', () => {
      it('updates only unchosen feeds, and is idempotent', async () => {
        const { db, sqlite, queries } = await createMigratedDatabase();
        const repo = createFeedRepo(db);
        const italian = await repo.insertWithArticles(
          { ...newFeed('Italian', 'example.com/it'), language: 'it' },
          [],
          1,
        );
        const chosenNone = await repo.insertWithArticles(
          { ...newFeed('Chosen', 'example.de/feed'), language: 'de-DE' },
          [],
          1,
        );
        const chosenFr = await repo.insertWithArticles(newFeed('French', 'example.fr/feed'), [], 1);
        const international = await repo.insertWithArticles(
          { ...newFeed('World', 'example.com/world'), sourceCountry: 'US' },
          [],
          1,
        );
        await repo.setSourceCountry(chosenNone.id, null);
        await repo.setSourceCountry(chosenFr.id, 'ES');

        await applySuggestedCountries(repo);
        const countries = () =>
          sqlite.prepare('SELECT id, source_country, source_country_chosen FROM feeds').all();
        expect(countries()).toEqual([
          { id: italian.id, source_country: 'IT', source_country_chosen: 0 },
          { id: chosenNone.id, source_country: null, source_country_chosen: 1 },
          { id: chosenFr.id, source_country: 'ES', source_country_chosen: 1 },
          { id: international.id, source_country: null, source_country_chosen: 0 },
        ]);

        const writes = queries.length;
        await applySuggestedCountries(repo);
        expect(queries.slice(writes).filter((query) => /^update/i.test(query.query))).toEqual([]);
        const after = countries();
        await applySuggestedCountries(repo);
        expect(countries()).toEqual(after);
      });
    });
  });

  describe('insertFeeds', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => newFeed(`feed-${i}`));

    it('saves every feed unfetched, created at now, in chunks, and returns the count', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      expect(await repo.insertFeeds(many(120), 7)).toBe(120);
      expect(count(sqlite, 'feeds')).toBe(120);
      expect(
        sqlite
          .prepare(
            'SELECT count(*) AS n FROM feeds WHERE created_at = 7 AND last_fetched_at IS NULL AND last_new_article_at IS NULL',
          )
          .get(),
      ).toEqual({ n: 120 });
      expect(count(sqlite, 'articles')).toBe(0);
    });

    it('stores a null favicon even when the input has one', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      await repo.insertFeeds(
        [
          {
            ...newFeed('One'),
            siteUrl: 'https://example.com/',
            favicon: 'data:image/png;base64,AA==',
          },
        ],
        1,
      );
      expect(sqlite.prepare('SELECT favicon, site_url FROM feeds').all()).toEqual([
        { favicon: null, site_url: 'https://example.com/' },
      ]);
    });

    it('saves no feed when a later chunk fails', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      await repo.insertWithArticles(newFeed('Existing'), [], 1);
      sqlite.exec(
        "CREATE TRIGGER fail_feed_60 BEFORE INSERT ON feeds WHEN NEW.url_key = 'example.com/feed-60' BEGIN SELECT RAISE(ABORT, 'boom'); END",
      );
      await expect(repo.insertFeeds(many(120), 2)).rejects.toThrow();
      expect((await repo.list()).map((feed) => feed.title)).toEqual(['Existing']);
    });

    it('saves nothing for an empty list', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      expect(await createFeedRepo(db).insertFeeds([], 1)).toBe(0);
      expect(count(sqlite, 'feeds')).toBe(0);
    });
  });

  describe('fillMissingMetadata', () => {
    const row = (
      sqlite: Awaited<ReturnType<typeof createMigratedDatabase>>['sqlite'],
      id: number,
    ) => sqlite.prepare('SELECT favicon, site_url FROM feeds WHERE id = ?').get(id);

    it('fills favicon and site_url where they are NULL', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(newFeed('One'), [], 1);
      await repo.fillMissingMetadata(feed.id, {
        favicon: 'data:image/png;base64,AA==',
        siteUrl: 'https://example.com/',
      });
      expect(row(sqlite, feed.id)).toEqual({
        favicon: 'data:image/png;base64,AA==',
        site_url: 'https://example.com/',
      });
    });

    it('never overwrites a stored value, and leaves NULL when given null', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const both = await repo.insertWithArticles(
        {
          ...newFeed('Both'),
          favicon: 'data:image/png;base64,OLD=',
          siteUrl: 'https://old.example/',
        },
        [],
        1,
      );
      const siteOnly = await repo.insertWithArticles(
        { ...newFeed('Site'), siteUrl: 'https://old.example/' },
        [],
        1,
      );
      const neither = await repo.insertWithArticles(newFeed('Neither'), [], 1);
      const fill = { favicon: 'data:image/png;base64,NEW=', siteUrl: 'https://new.example/' };
      await repo.fillMissingMetadata(both.id, fill);
      await repo.fillMissingMetadata(siteOnly.id, fill);
      await repo.fillMissingMetadata(neither.id, { favicon: null, siteUrl: null });
      expect(row(sqlite, both.id)).toEqual({
        favicon: 'data:image/png;base64,OLD=',
        site_url: 'https://old.example/',
      });
      expect(row(sqlite, siteOnly.id)).toEqual({
        favicon: 'data:image/png;base64,NEW=',
        site_url: 'https://old.example/',
      });
      expect(row(sqlite, neither.id)).toEqual({ favicon: null, site_url: null });
    });

    it('changes only those two columns, of that feed only', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(newFeed('One'), [], 1);
      await repo.insertWithArticles(newFeed('Two'), [], 1);
      const before = sqlite.prepare('SELECT * FROM feeds ORDER BY id').all() as object[];
      await repo.fillMissingMetadata(feed.id, {
        favicon: 'data:image/png;base64,AA==',
        siteUrl: 'https://example.com/',
      });
      expect(sqlite.prepare('SELECT * FROM feeds ORDER BY id').all()).toEqual([
        { ...before[0], favicon: 'data:image/png;base64,AA==', site_url: 'https://example.com/' },
        before[1],
      ]);
    });

    it('changes nothing for a removed feed', async () => {
      const { db, sqlite } = await createMigratedDatabase();
      const repo = createFeedRepo(db);
      const feed = await repo.insertWithArticles(newFeed('One'), [article('guid:a')], 1);
      sqlite.prepare('UPDATE articles SET is_starred = 1').run();
      await repo.removeFeed(feed.id, 2);
      await repo.fillMissingMetadata(feed.id, {
        favicon: 'data:image/png;base64,AA==',
        siteUrl: 'https://example.com/',
      });
      expect(row(sqlite, feed.id)).toEqual({ favicon: null, site_url: null });
    });
  });
});
