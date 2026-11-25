import { describe, expect, it } from 'vitest';
import {
  type CachedImage,
  IMAGE_CACHE_MAX_BYTES,
  type ImageCacheEntry,
} from '../../src/data/repos/imageCache';
import { ACCEPT_IMAGE, type HttpGetOptions, type HttpResult } from '../../src/platform/httpPort';
import {
  IMAGE_CONCURRENCY,
  IMAGE_MAX_BYTES,
  type LoadImageDeps,
  loadImage,
} from '../../src/services/images/loadImages';

const NOW = 1_767_600_000_000;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const PNG_URI = `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`;
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');

// Every test uses its own URLs: the single-flight map and the limiter are module state.
let next = 0;
const freshUrl = () => `https://img.example/${++next}.png`;

function ok(body: Uint8Array, status = 200): HttpResult {
  return { ok: true, status, url: 'https://img.example/final', contentType: null, body };
}

type CacheCall =
  | { op: 'put'; entry: ImageCacheEntry }
  | { op: 'touch'; urls: string[]; now: number }
  | { op: 'evictToFit'; maxBytes: number };

// Fake deps: an in-memory cache that records its writes, and an http whose responses can be held
// until released, which counts the requests in flight.
function setup({
  response = (): HttpResult => ok(PNG),
  cached = [] as CachedImage[],
  hold = false,
} = {}) {
  const requests: { url: string; options: HttpGetOptions }[] = [];
  const cacheCalls: CacheCall[] = [];
  const rows = new Map(cached.map((row) => [row.url, row]));
  const held: (() => void)[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const deps: LoadImageDeps = {
    http: {
      async get(url, options) {
        requests.push({ url, options });
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        if (hold) {
          await new Promise<void>((resolve) => held.push(resolve));
        }
        inFlight--;
        return response();
      },
    },
    cache: {
      async getMany(urls) {
        return urls.flatMap((url) => {
          const row = rows.get(url);
          return row === undefined ? [] : [row];
        });
      },
      async put(entry) {
        cacheCalls.push({ op: 'put', entry });
        rows.set(entry.url, { url: entry.url, status: entry.status, dataUri: entry.dataUri });
      },
      async touch(urls, _kind, now) {
        cacheCalls.push({ op: 'touch', urls, now });
      },
      async evictToFit(maxBytes) {
        cacheCalls.push({ op: 'evictToFit', maxBytes });
      },
    },
    now: () => NOW,
  };
  const releaseAll = () => {
    for (const release of held.splice(0)) {
      release();
    }
  };
  return {
    deps,
    requests,
    cacheCalls,
    releaseAll,
    held,
    maxInFlight: () => maxInFlight,
  };
}

// Lets pending promise callbacks run.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('loadImage', () => {
  it('asks with only the size cap and the image Accept header', async () => {
    const { deps, requests } = setup();
    const url = freshUrl();
    expect(await loadImage(url, deps)).toBe(PNG_URI);
    expect(requests).toEqual([
      { url, options: { maxBytes: IMAGE_MAX_BYTES, accept: ACCEPT_IMAGE } },
    ]);
    expect(Object.keys(requests[0].options).sort()).toEqual(['accept', 'maxBytes']);
  });

  it('gives null for a 404, a network error, a too-large body and SVG bytes', async () => {
    const cases: HttpResult[] = [
      ok(new Uint8Array(), 404),
      { ok: false, error: 'network' },
      { ok: false, error: 'too-large' },
      ok(SVG),
    ];
    for (const result of cases) {
      const { deps } = setup({ response: () => result });
      expect(await loadImage(freshUrl(), deps)).toBeNull();
    }
  });

  it('shares one request between concurrent loads of a URL, and fetches again after', async () => {
    const { deps, requests, releaseAll } = setup({
      hold: true,
      // Not cached, so a later load must fetch.
      response: () => ({ ok: false, error: 'network' }),
    });
    const url = freshUrl();
    const first = loadImage(url, deps);
    const second = loadImage(url, deps);
    await settle();
    expect(requests).toHaveLength(1);
    releaseAll();
    expect(await first).toBe(await second);

    const third = loadImage(url, deps);
    await settle();
    releaseAll();
    await third;
    expect(requests).toHaveLength(2);
  });

  it('resolves concurrent loads of a URL to the same data: URI', async () => {
    const { deps, requests, releaseAll } = setup({ hold: true });
    const url = freshUrl();
    const both = Promise.all([loadImage(url, deps), loadImage(url, deps)]);
    await settle();
    releaseAll();
    expect(await both).toEqual([PNG_URI, PNG_URI]);
    expect(requests).toHaveLength(1);
  });

  it('never has more than four requests in flight', async () => {
    const { deps, requests, releaseAll, held, maxInFlight } = setup({ hold: true });
    const urls = Array.from({ length: 10 }, freshUrl);
    const all = Promise.all(urls.map((url) => loadImage(url, deps)));
    await settle();
    expect(requests).toHaveLength(IMAGE_CONCURRENCY);
    while (held.length > 0) {
      releaseAll();
      await settle();
    }
    expect(await all).toEqual(urls.map(() => PNG_URI));
    expect(requests).toHaveLength(10);
    expect(maxInFlight()).toBe(4);
    expect(IMAGE_CONCURRENCY).toBe(4);
  });

  it('returns a cached image without a request and marks it used', async () => {
    const url = freshUrl();
    const { deps, requests, cacheCalls } = setup({
      cached: [{ url, status: 'ok', dataUri: PNG_URI }],
    });
    expect(await loadImage(url, deps)).toBe(PNG_URI);
    expect(requests).toEqual([]);
    expect(cacheCalls).toEqual([{ op: 'touch', urls: [url], now: NOW }]);
  });

  it('makes no request for a cached failure unless retried', async () => {
    const url = freshUrl();
    const { deps, requests } = setup({ cached: [{ url, status: 'failed', dataUri: null }] });
    expect(await loadImage(url, deps)).toBeNull();
    expect(requests).toEqual([]);
    expect(await loadImage(url, deps, { retry: true })).toBe(PNG_URI);
    expect(requests).toHaveLength(1);
  });

  it('stores an HTTP error, a too-large body and unsniffable bytes as failed', async () => {
    const cases: HttpResult[] = [
      ok(new Uint8Array(), 404),
      { ok: false, error: 'too-large' },
      ok(SVG),
    ];
    for (const result of cases) {
      const { deps, cacheCalls } = setup({ response: () => result });
      const url = freshUrl();
      await loadImage(url, deps);
      expect(cacheCalls).toEqual([
        {
          op: 'put',
          entry: { url, kind: 'full', dataUri: null, bytes: 0, status: 'failed', now: NOW },
        },
      ]);
    }
  });

  it('stores nothing for a network error', async () => {
    const { deps, cacheCalls } = setup({ response: () => ({ ok: false, error: 'network' }) });
    await loadImage(freshUrl(), deps);
    expect(cacheCalls).toEqual([]);
  });

  it('stores a loaded image with its data: URI length, then evicts to the cap', async () => {
    const { deps, cacheCalls } = setup();
    const url = freshUrl();
    await loadImage(url, deps);
    expect(cacheCalls).toEqual([
      {
        op: 'put',
        entry: {
          url,
          kind: 'full',
          dataUri: PNG_URI,
          bytes: PNG_URI.length,
          status: 'ok',
          now: NOW,
        },
      },
      { op: 'evictToFit', maxBytes: IMAGE_CACHE_MAX_BYTES },
    ]);
  });

  it('follows every successful put with an eviction', async () => {
    const { deps, cacheCalls } = setup();
    await Promise.all([freshUrl(), freshUrl(), freshUrl()].map((url) => loadImage(url, deps)));
    const ops = cacheCalls.map((call) => call.op);
    expect(ops.filter((op) => op === 'put')).toHaveLength(3);
    expect(ops.filter((op) => op === 'evictToFit')).toHaveLength(3);
    // Concurrent loads interleave, but no eviction comes before its put.
    ops.forEach((_, index) => {
      const before = ops.slice(0, index + 1);
      expect(before.filter((op) => op === 'evictToFit').length).toBeLessThanOrEqual(
        before.filter((op) => op === 'put').length,
      );
    });
  });

  it('still returns the image when the cache write fails', async () => {
    const { deps } = setup();
    deps.cache.put = async () => {
      throw new Error('disk full');
    };
    expect(await loadImage(freshUrl(), deps)).toBe(PNG_URI);
  });
});
