// Loads article images on request (D-01, D-03): a plain GET with only the Accept header, the bytes
// checked by their magic numbers and returned as a data: URI, and the outcome kept in the image
// cache so a loaded image renders offline and a failed one is not fetched again until retried.
import { sniffImageType } from '../../core';
import {
  IMAGE_CACHE_MAX_BYTES,
  type ImageCacheEntry,
  type ImageCacheRepo,
} from '../../data/repos/imageCache';
import { ACCEPT_IMAGE, type HttpPort } from '../../platform/httpPort';
import { bytesToBase64 } from '../bytes';
import { isSuccess } from '../feeds/fetchFeed';

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_CONCURRENCY = 4;

export type ImageCache = Pick<ImageCacheRepo, 'getMany' | 'put' | 'touch' | 'evictToFit'>;

export type LoadImageDeps = {
  http: HttpPort;
  cache: ImageCache;
  now: () => number;
};

// Requests in flight, across every caller, and the ones waiting for a slot.
let active = 0;
const waiting: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (active < IMAGE_CONCURRENCY) {
    active++;
    return;
  }
  await new Promise<void>((resolve) => waiting.push(resolve));
}

// Hands the slot to the next waiting request, if any.
function release(): void {
  const next = waiting.shift();
  if (next === undefined) {
    active--;
  } else {
    next();
  }
}

// One fetch per URL at a time: a second load of the same URL joins the first.
const inFlight = new Map<string, Promise<string | null>>();

// A failed cache write never loses an image that loaded; it is only fetched again next time.
async function store(cache: ImageCache, entry: Omit<ImageCacheEntry, 'kind'>): Promise<void> {
  try {
    await cache.put({ ...entry, kind: 'full' });
    if (entry.status === 'ok') {
      await cache.evictToFit(IMAGE_CACHE_MAX_BYTES);
    }
  } catch {
    // Nothing to show.
  }
}

async function fetchImage(url: string, deps: LoadImageDeps): Promise<string | null> {
  await acquire();
  let response: Awaited<ReturnType<HttpPort['get']>>;
  try {
    // No Referer and nothing that names the article: only the Accept header.
    response = await deps.http.get(url, { maxBytes: IMAGE_MAX_BYTES, accept: ACCEPT_IMAGE });
  } finally {
    release();
  }
  // A network error may pass, so it is not remembered.
  if (!response.ok && response.error === 'network') {
    return null;
  }
  const type = response.ok && isSuccess(response.status) ? sniffImageType(response.body) : null;
  if (!response.ok || type === null) {
    await store(deps.cache, { url, dataUri: null, bytes: 0, status: 'failed', now: deps.now() });
    return null;
  }
  const dataUri = `data:${type};base64,${bytesToBase64(response.body)}`;
  await store(deps.cache, {
    url,
    dataUri,
    bytes: dataUri.length,
    status: 'ok',
    now: deps.now(),
  });
  return dataUri;
}

// The image as a data: URI, or null when it is unavailable. A cached image makes no request; a
// cached failure makes none either unless retry is set.
export async function loadImage(
  url: string,
  deps: LoadImageDeps,
  { retry = false }: { retry?: boolean } = {},
): Promise<string | null> {
  const [cached] = await deps.cache.getMany([url], 'full');
  if (cached?.status === 'ok' && cached.dataUri !== null) {
    try {
      await deps.cache.touch([url], 'full', deps.now());
    } catch {
      // Only the eviction order is lost.
    }
    return cached.dataUri;
  }
  if (cached?.status === 'failed' && !retry) {
    return null;
  }
  let pending = inFlight.get(url);
  if (pending === undefined) {
    pending = fetchImage(url, deps).finally(() => inFlight.delete(url));
    inFlight.set(url, pending);
  }
  return pending;
}
