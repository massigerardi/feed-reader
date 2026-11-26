// Loads article images on request (D-01, D-03): a plain GET with only the Accept header, the bytes
// checked by their magic numbers and returned as a data: URI, and the outcome kept in the image
// cache so a loaded image renders offline and a failed one is not fetched again until retried.
// A list thumbnail (kind thumb) is the image made small by makeThumbnail, cached apart from the
// reader's full image of the same URL.
import { sniffImageType } from '../../core';
import {
  IMAGE_CACHE_MAX_BYTES,
  type ImageCacheEntry,
  type ImageCacheRepo,
  type ImageKind,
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
  // The thumbnail of a loaded image's data: URI, as a data: URI, or null when it cannot be made.
  makeThumbnail: (dataUri: string) => Promise<string | null>;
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

// One fetch per URL and kind at a time: a second load of the same URL and kind joins the first.
const inFlight = new Map<string, Promise<string | null>>();

// A failed cache write never loses an image that loaded; it is only fetched again next time.
async function store(cache: ImageCache, entry: ImageCacheEntry): Promise<void> {
  try {
    await cache.put(entry);
    if (entry.status === 'ok') {
      await cache.evictToFit(IMAGE_CACHE_MAX_BYTES);
    }
  } catch {
    // Nothing to show.
  }
}

async function fetchImage(
  url: string,
  kind: ImageKind,
  deps: LoadImageDeps,
): Promise<string | null> {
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
  const image =
    response.ok && type !== null ? `data:${type};base64,${bytesToBase64(response.body)}` : null;
  const dataUri = kind === 'thumb' && image !== null ? await deps.makeThumbnail(image) : image;
  if (dataUri === null) {
    await store(deps.cache, {
      url,
      kind,
      dataUri: null,
      bytes: 0,
      status: 'failed',
      now: deps.now(),
    });
    return null;
  }
  await store(deps.cache, {
    url,
    kind,
    dataUri,
    bytes: dataUri.length,
    status: 'ok',
    now: deps.now(),
  });
  return dataUri;
}

// The image (or its thumbnail) as a data: URI, or null when it is unavailable. A cached image makes
// no request; a cached failure makes none either unless retry is set.
export async function loadImage(
  url: string,
  kind: ImageKind,
  deps: LoadImageDeps,
  { retry = false }: { retry?: boolean } = {},
): Promise<string | null> {
  const [cached] = await deps.cache.getMany([url], kind);
  if (cached?.status === 'ok' && cached.dataUri !== null) {
    try {
      await deps.cache.touch([url], kind, deps.now());
    } catch {
      // Only the eviction order is lost.
    }
    return cached.dataUri;
  }
  if (cached?.status === 'failed' && !retry) {
    return null;
  }
  const key = `${kind} ${url}`;
  let pending = inFlight.get(key);
  if (pending === undefined) {
    pending = fetchImage(url, kind, deps).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}
