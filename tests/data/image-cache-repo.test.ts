import { describe, expect, it } from 'vitest';
import {
  createImageCacheRepo,
  type ImageCacheEntry,
  type ImageKind,
} from '../../src/data/repos/imageCache';
import { count, createMigratedDatabase } from './testDatabase';

const URL_A = 'https://img.example/a.png';
const URL_B = 'https://img.example/b.png';

function entry(overrides: Partial<ImageCacheEntry> = {}): ImageCacheEntry {
  return {
    url: URL_A,
    kind: 'full',
    dataUri: 'data:image/png;base64,AAAA',
    bytes: 26,
    status: 'ok',
    now: 1000,
    ...overrides,
  };
}

async function setup() {
  const test = await createMigratedDatabase();
  const repo = createImageCacheRepo(test.db);
  const row = (url: string, kind: ImageKind = 'full') =>
    test.sqlite.prepare('SELECT * FROM image_cache WHERE url = ? AND kind = ?').get(url, kind) as
      | Record<string, unknown>
      | undefined;
  const urls = () =>
    (
      test.sqlite.prepare('SELECT url FROM image_cache ORDER BY url').all() as { url: string }[]
    ).map((r) => r.url);
  return { ...test, repo, row, urls };
}

describe('image cache repository', () => {
  it('round-trips put and getMany, for the kind asked', async () => {
    const { repo, row } = await setup();
    await repo.put(entry());
    await repo.put(entry({ url: URL_B, dataUri: null, bytes: 0, status: 'failed' }));
    await repo.put(entry({ kind: 'thumb', dataUri: 'data:image/png;base64,BB' }));

    const found = await repo.getMany([URL_A, URL_B, 'https://img.example/none.png'], 'full');
    expect(found.sort((a, b) => a.url.localeCompare(b.url))).toEqual([
      { url: URL_A, status: 'ok', dataUri: 'data:image/png;base64,AAAA' },
      { url: URL_B, status: 'failed', dataUri: null },
    ]);
    expect(row(URL_A)).toEqual({
      url: URL_A,
      kind: 'full',
      data_uri: 'data:image/png;base64,AAAA',
      bytes: 26,
      status: 'ok',
      fetched_at: 1000,
      last_used_at: 1000,
    });
    expect(await repo.getMany([URL_A], 'thumb')).toEqual([
      { url: URL_A, status: 'ok', dataUri: 'data:image/png;base64,BB' },
    ]);
  });

  it('updates a row in place on a second put', async () => {
    const { repo, row, sqlite } = await setup();
    await repo.put(entry({ dataUri: null, bytes: 0, status: 'failed' }));
    await repo.put(entry({ now: 2000 }));
    expect(count(sqlite, 'image_cache')).toBe(1);
    expect(row(URL_A)).toMatchObject({
      status: 'ok',
      data_uri: 'data:image/png;base64,AAAA',
      bytes: 26,
      fetched_at: 2000,
      last_used_at: 2000,
    });
  });

  it('moves last_used_at on touch, for those URLs and kind only', async () => {
    const { repo, row } = await setup();
    await repo.put(entry());
    await repo.put(entry({ url: URL_B }));
    await repo.put(entry({ kind: 'thumb' }));
    await repo.touch([URL_A], 'full', 5000);
    expect(row(URL_A)).toMatchObject({ fetched_at: 1000, last_used_at: 5000 });
    expect(row(URL_B)).toMatchObject({ last_used_at: 1000 });
    expect(row(URL_A, 'thumb')).toMatchObject({ last_used_at: 1000 });
  });

  it('evicts least recently used rows first until the total fits', async () => {
    const { repo, urls } = await setup();
    // 60 bytes in all, used at 1 to 6 in order; then a is touched, so it is the most recent.
    for (const [index, name] of ['a', 'b', 'c', 'd', 'e', 'f'].entries()) {
      await repo.put(entry({ url: `https://img.example/${name}`, bytes: 10, now: index + 1 }));
    }
    await repo.touch(['https://img.example/a'], 'full', 100);

    await repo.evictToFit(50);
    // b (2) was the least recently used; a was touched last.
    expect(urls()).toEqual(['a', 'c', 'd', 'e', 'f'].map((name) => `https://img.example/${name}`));

    await repo.evictToFit(25);
    expect(urls()).toEqual(['https://img.example/a', 'https://img.example/f']);
  });

  it('leaves the cache alone when it already fits', async () => {
    const { repo, sqlite } = await setup();
    await repo.put(entry({ bytes: 40 }));
    await repo.put(entry({ url: URL_B, bytes: 10 }));
    await repo.evictToFit(50);
    expect(count(sqlite, 'image_cache')).toBe(2);
  });

  it('reads and touches every row for more URLs than one IN chunk', async () => {
    const { repo, sqlite } = await setup();
    const many = Array.from({ length: 1205 }, (_, i) => `https://img.example/${i}.png`);
    for (const url of many) {
      await repo.put(entry({ url }));
    }
    const found = await repo.getMany(many, 'full');
    expect(found).toHaveLength(1205);
    expect(new Set(found.map((image) => image.url))).toEqual(new Set(many));
    await repo.touch(many, 'full', 9000);
    expect(
      sqlite.prepare('SELECT count(*) AS n FROM image_cache WHERE last_used_at = 9000').get(),
    ).toEqual({ n: 1205 });
  });
});
