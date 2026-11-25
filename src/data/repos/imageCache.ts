// The image cache: article images as data: URIs, so loaded images render offline. The total of
// their data: URI lengths is kept under a cap by evicting the least recently used rows.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { AppDatabase } from '../database';
import { imageCache } from '../schema';
import { serialized } from '../writeQueue';

// The cap on the total bytes of the cached data: URIs.
export const IMAGE_CACHE_MAX_BYTES = 50 * 1024 * 1024;

export type ImageKind = 'full' | 'thumb';

export type ImageStatus = 'ok' | 'failed';

// One cached image: an ok row has its data: URI, a failed one has none.
export type CachedImage = { url: string; status: ImageStatus; dataUri: string | null };

export type ImageCacheEntry = {
  url: string;
  kind: ImageKind;
  dataUri: string | null;
  bytes: number;
  status: ImageStatus;
  now: number;
};

// URLs per statement, so the bound parameters stay under SQLite's historical limit of 999.
const URLS_PER_STATEMENT = 500;

function urlChunks(urls: string[]): string[][] {
  const result: string[][] = [];
  for (let i = 0; i < urls.length; i += URLS_PER_STATEMENT) {
    result.push(urls.slice(i, i + URLS_PER_STATEMENT));
  }
  return result;
}

export function createImageCacheRepo(db: AppDatabase) {
  return {
    // The cached rows of these URLs; a URL never fetched (or evicted) is absent.
    async getMany(urls: string[], kind: ImageKind): Promise<CachedImage[]> {
      const result: CachedImage[] = [];
      for (const chunk of urlChunks(urls)) {
        const rows = await db
          .select({
            url: imageCache.url,
            status: imageCache.status,
            dataUri: imageCache.dataUri,
          })
          .from(imageCache)
          .where(and(eq(imageCache.kind, kind), inArray(imageCache.url, chunk)));
        result.push(...rows);
      }
      return result;
    },

    // Stores the outcome of fetching an image, replacing the row a retry had.
    put({ url, kind, dataUri, bytes, status, now }: ImageCacheEntry): Promise<void> {
      return serialized(db, async () => {
        await db
          .insert(imageCache)
          .values({ url, kind, dataUri, bytes, status, fetchedAt: now, lastUsedAt: now })
          .onConflictDoUpdate({
            target: [imageCache.url, imageCache.kind],
            set: { dataUri, bytes, status, fetchedAt: now, lastUsedAt: now },
          });
      });
    },

    // Marks the images used now, so eviction keeps them longest.
    async touch(urls: string[], kind: ImageKind, now: number): Promise<void> {
      if (urls.length === 0) {
        return;
      }
      await serialized(db, () =>
        db.transaction(async (tx) => {
          for (const chunk of urlChunks(urls)) {
            await tx
              .update(imageCache)
              .set({ lastUsedAt: now })
              .where(and(eq(imageCache.kind, kind), inArray(imageCache.url, chunk)));
          }
        }),
      );
    },

    // Deletes the least recently used rows, oldest first, until the total bytes are at most
    // maxBytes. One transaction on the write queue.
    evictToFit(maxBytes: number): Promise<void> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          const row = await tx
            .select({
              total: sql<number>`COALESCE(SUM(${imageCache.bytes}), 0)`.as('total_bytes'),
            })
            .from(imageCache)
            .get();
          let total = row?.total ?? 0;
          if (total <= maxBytes) {
            return;
          }
          const oldest = await tx
            .select({ url: imageCache.url, kind: imageCache.kind, bytes: imageCache.bytes })
            .from(imageCache)
            .orderBy(asc(imageCache.lastUsedAt), asc(imageCache.url), asc(imageCache.kind));
          for (const image of oldest) {
            if (total <= maxBytes) {
              break;
            }
            await tx
              .delete(imageCache)
              .where(and(eq(imageCache.url, image.url), eq(imageCache.kind, image.kind)));
            total -= image.bytes;
          }
        }),
      );
    },
  };
}

export type ImageCacheRepo = ReturnType<typeof createImageCacheRepo>;
