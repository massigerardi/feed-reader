// Reader images and list thumbnails, wired to the http adapter and the image cache on the shared app
// database. Images are fetched only from here, and only when the user asks for them or turned Load
// images automatically on.
import {
  type CachedImage,
  createImageCacheRepo,
  type ImageCacheRepo,
} from '../../data/repos/imageCache';
import { http } from '../../platform/http';
import { appDatabase } from '../database';
import { type LoadImageDeps, loadImage } from './loadImages';
import { makeThumbnail } from './thumbnail';

export type { CachedImage } from '../../data/repos/imageCache';

let repo: Promise<ImageCacheRepo> | null = null;

function imageCacheRepo(): Promise<ImageCacheRepo> {
  repo ??= appDatabase().then(createImageCacheRepo);
  return repo;
}

async function loadDeps(): Promise<LoadImageDeps> {
  return { http, cache: await imageCacheRepo(), now: Date.now, makeThumbnail };
}

// Each URL's data: URI, or null when it is unavailable. With retry, cached failures are fetched
// again.
export async function loadArticleImages(
  urls: string[],
  { retry = false }: { retry?: boolean } = {},
): Promise<Map<string, string | null>> {
  const deps = await loadDeps();
  const results = await Promise.all(
    urls.map(
      async (url) =>
        [url, await loadImage(url, 'full', deps, { retry }).catch(() => null)] as const,
    ),
  );
  return new Map(results);
}

// The list thumbnail of an article image as a data: URI, or null when it is unavailable. Cached
// thumbnails, loaded or failed, make no request.
export async function loadThumbnail(url: string): Promise<string | null> {
  return loadImage(url, 'thumb', await loadDeps());
}

// The cached outcome of each URL that has one, from the database alone: never a request. Images
// found loaded are marked used now, so eviction keeps them longest.
export async function cachedArticleImages(urls: string[]): Promise<Map<string, CachedImage>> {
  const cache = await imageCacheRepo();
  const rows = await cache.getMany(urls, 'full');
  const loaded = rows.filter((row) => row.status === 'ok').map((row) => row.url);
  try {
    await cache.touch(loaded, 'full', Date.now());
  } catch {
    // Only the eviction order is lost.
  }
  return new Map(rows.map((row) => [row.url, row]));
}
