import { describe, expect, it } from 'vitest';
import { createFeedRepo, type NewArticle, type NewFeed } from '../../src/data/repos/feeds';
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
});
