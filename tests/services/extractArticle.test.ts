import { describe, expect, it, vi } from 'vitest';
import type { ContentSource, Extraction, ReaderArticle } from '../../src/data/repos/articles';
import { ACCEPT_HTML, type HttpGetOptions, type HttpResult } from '../../src/platform/httpPort';
import {
  type ExtractArticleDeps,
  enqueuePrefetch,
  extractArticle,
  PAGE_MAX_BYTES,
  PREFETCH_CONCURRENCY,
} from '../../src/services/reader/extractArticle';

const ID = 7;
const LINK = 'https://example.com/post';
const FINAL_URL = 'https://www.example.com/post';
const NOW = 1_767_600_000_000;
// 600+ characters of plain prose, a usable extraction.
const PROSE = 'The council met on Monday and approved the new park by a wide margin. '.repeat(9);
const PAGE = `<html><head><title>Post</title></head><body><article><p>${PROSE}</p></article></body></html>`;

type Row = { contentSource: ContentSource | null; contentHtml: string | null; link: string | null };

function ok(body: string, status = 200, contentType: string | null = 'text/html'): HttpResult {
  return { ok: true, status, url: FINAL_URL, contentType, body: new TextEncoder().encode(body) };
}

// Fake deps around one article row. Every call is recorded; the http response can be held.
function setup({
  row = { contentSource: null, contentHtml: null, link: LINK },
  online = true,
  response = ok(PAGE),
  readerable = true,
  readability = { content: `<p>${PROSE}</p>`, textContent: PROSE } as {
    content: string;
    textContent: string;
  } | null,
}: {
  row?: Row | null;
  online?: boolean;
  response?: HttpResult;
  readerable?: boolean;
  readability?: { content: string; textContent: string } | null;
} = {}) {
  const saves: { id: number; extraction: Extraction }[] = [];
  const requests: { url: string; options: HttpGetOptions }[] = [];
  const parsed: { html: string; url: string; base: string | null }[] = [];
  let release: (() => void) | null = null;
  let hold = false;
  const readabilityCalls = vi.fn(() => readability);
  const deps: ExtractArticleDeps = {
    articles: {
      async getArticle(id) {
        return row === null ? undefined : ({ id, ...row } as ReaderArticle);
      },
      async saveExtraction(id, extraction) {
        saves.push({ id, extraction });
      },
    },
    http: {
      async get(url, options) {
        requests.push({ url, options });
        if (hold) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return response;
      },
    },
    isOnline: async () => online,
    parseHtml: (html, url) => {
      const entry: (typeof parsed)[number] = { html, url, base: null };
      parsed.push(entry);
      return {
        createElement: () => ({
          setAttribute: (_name: string, value: string) => {
            entry.base = value;
          },
        }),
        head: { prepend: () => {} },
      } as unknown as Document;
    },
    readerable: () => readerable,
    readability: readabilityCalls,
    now: () => NOW,
  };
  return {
    deps,
    saves,
    requests,
    parsed,
    readabilityCalls,
    holdResponses: () => {
      hold = true;
    },
    releaseResponse: () => {
      hold = false;
      release?.();
    },
  };
}

const FAILED_SAVE = { id: ID, extraction: { source: 'failed', html: null, extractedAt: NOW } };

describe('extractArticle', () => {
  it('returns missing for an unknown article', async () => {
    const { deps, requests, saves } = setup({ row: null });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'missing' });
    expect(requests).toEqual([]);
    expect(saves).toEqual([]);
  });

  it('returns cached for an extracted row, even with retry, without a request', async () => {
    const { deps, requests, saves } = setup({
      row: { contentSource: 'extracted', contentHtml: '<p>Page</p>', link: LINK },
    });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'cached' });
    expect(await extractArticle(ID, deps, { retry: true })).toEqual({ kind: 'cached' });
    expect(requests).toEqual([]);
    expect(saves).toEqual([]);
  });

  it('returns cached for a failed row without retry, and fetches again with retry', async () => {
    const { deps, requests, saves } = setup({
      row: { contentSource: 'failed', contentHtml: null, link: LINK },
    });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'cached' });
    expect(requests).toEqual([]);
    expect(await extractArticle(ID, deps, { retry: true })).toEqual({ kind: 'extracted' });
    expect(requests).toHaveLength(1);
    expect(saves.map((save) => save.extraction.source)).toEqual(['extracted']);
  });

  it('extracts an article with feed content', async () => {
    const { deps, requests } = setup({
      row: { contentSource: 'feed', contentHtml: '<p>Teaser. Read more</p>', link: LINK },
    });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'extracted' });
    expect(requests).toHaveLength(1);
  });

  it('returns no-link for an article without a link', async () => {
    const { deps, requests, saves } = setup({
      row: { contentSource: null, contentHtml: null, link: null },
    });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'no-link' });
    expect(requests).toEqual([]);
    expect(saves).toEqual([]);
  });

  it('makes no request and saves nothing while offline', async () => {
    const { deps, requests, saves } = setup({ online: false });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'offline' });
    expect(await extractArticle(ID, deps, { retry: true })).toEqual({ kind: 'offline' });
    expect(requests).toEqual([]);
    expect(saves).toEqual([]);
  });

  it('saves the page as extracted, at now, from a plain GET with the HTML Accept header', async () => {
    const { deps, requests, saves, parsed } = setup();
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'extracted' });
    expect(requests).toEqual([
      { url: LINK, options: { maxBytes: PAGE_MAX_BYTES, accept: ACCEPT_HTML } },
    ]);
    expect(PAGE_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect(parsed).toEqual([{ html: PAGE, url: FINAL_URL, base: FINAL_URL }]);
    expect(saves).toEqual([
      { id: ID, extraction: { source: 'extracted', html: `<p>${PROSE}</p>`, extractedAt: NOW } },
    ]);
  });

  it('decodes the page with its charset before parsing', async () => {
    // "Привет" in windows-1251.
    const body = new Uint8Array([
      ...new TextEncoder().encode('<p>'),
      0xcf,
      0xf0,
      0xe8,
      0xe2,
      0xe5,
      0xf2,
      ...new TextEncoder().encode('</p>'),
    ]);
    const { deps, parsed } = setup({
      response: {
        ok: true,
        status: 200,
        url: FINAL_URL,
        contentType: 'text/html; charset=windows-1251',
        body,
      },
    });
    await extractArticle(ID, deps);
    expect(parsed[0].html).toBe('<p>Привет</p>');
  });

  it.each([
    ['a network error', { ok: false, error: 'network' } as HttpResult],
    ['a page over the size limit', { ok: false, error: 'too-large' } as HttpResult],
    ['a 404', ok('', 404)],
    ['a 500', ok('', 500)],
    ['a redirect left as the response', ok('', 302)],
  ])('saves %s as failed', async (_name, response) => {
    const { deps, saves, parsed } = setup({ response });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'failed' });
    expect(saves).toEqual([FAILED_SAVE]);
    expect(parsed).toEqual([]);
  });

  it('saves a page readerable rejects as failed, without running Readability', async () => {
    const { deps, saves, readabilityCalls } = setup({ readerable: false });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'failed' });
    expect(saves).toEqual([FAILED_SAVE]);
    expect(readabilityCalls).not.toHaveBeenCalled();
  });

  it('saves a null Readability result as failed', async () => {
    const { deps, saves } = setup({ readability: null });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'failed' });
    expect(saves).toEqual([FAILED_SAVE]);
  });

  it('saves an empty Readability result as failed', async () => {
    const { deps, saves } = setup({ readability: { content: '  ', textContent: PROSE } });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'failed' });
    expect(saves).toEqual([FAILED_SAVE]);
  });

  it('saves a 499-character result as failed and keeps a 500-character one', async () => {
    const short = setup({ readability: { content: '<p>x</p>', textContent: 'a'.repeat(499) } });
    expect(await extractArticle(ID, short.deps)).toEqual({ kind: 'failed' });
    expect(short.saves).toEqual([FAILED_SAVE]);
    const enough = setup({ readability: { content: '<p>x</p>', textContent: 'a'.repeat(500) } });
    expect(await extractArticle(ID, enough.deps)).toEqual({ kind: 'extracted' });
  });

  it('saves a consent wall as failed', async () => {
    const wall = `We value your privacy. Accept all cookies to continue. ${PROSE}`;
    const { deps, saves } = setup({
      readability: { content: `<p>${wall}</p>`, textContent: wall },
    });
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'failed' });
    expect(saves).toEqual([FAILED_SAVE]);
  });

  it('shares one request between concurrent calls for an id, and fetches again after', async () => {
    const { deps, requests, saves, holdResponses, releaseResponse } = setup({
      row: { contentSource: 'failed', contentHtml: null, link: LINK },
    });
    holdResponses();
    const first = extractArticle(ID, deps, { retry: true });
    const second = extractArticle(ID, deps, { retry: true });
    const third = extractArticle(ID, deps);
    expect(second).toBe(first);
    expect(third).toBe(first);
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    releaseResponse();
    expect(await Promise.all([first, second, third])).toEqual([
      { kind: 'extracted' },
      { kind: 'extracted' },
      { kind: 'extracted' },
    ]);
    expect(requests).toHaveLength(1);
    expect(saves).toHaveLength(1);

    expect(await extractArticle(ID, deps, { retry: true })).toEqual({ kind: 'extracted' });
    expect(requests).toHaveLength(2);
  });

  it('keeps calls for different ids apart', async () => {
    const { deps, requests } = setup();
    const results = await Promise.all([extractArticle(1, deps), extractArticle(2, deps)]);
    expect(results).toEqual([{ kind: 'extracted' }, { kind: 'extracted' }]);
    expect(requests).toHaveLength(2);
  });

  it('frees the id after a call that throws', async () => {
    const { deps, requests } = setup();
    const getArticle = deps.articles.getArticle;
    deps.articles.getArticle = async () => {
      throw new Error('database closed');
    };
    await expect(extractArticle(ID, deps)).rejects.toThrow('database closed');
    deps.articles.getArticle = getArticle;
    expect(await extractArticle(ID, deps)).toEqual({ kind: 'extracted' });
    expect(requests).toHaveLength(1);
  });
});

// Fake deps around several article rows, keyed by id, whose page requests resolve only when
// released, one by one or all at once. Tracks how many requests are in flight at most.
function prefetchSetup(rows: Record<number, Row>) {
  const base = setup();
  const requested: string[] = [];
  const pending: (() => void)[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const deps: ExtractArticleDeps = {
    ...base.deps,
    articles: {
      async getArticle(id) {
        return rows[id] === undefined ? undefined : ({ id, ...rows[id] } as ReaderArticle);
      },
      saveExtraction: base.deps.articles.saveExtraction,
    },
    http: {
      async get(url) {
        requested.push(url);
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise<void>((resolve) => pending.push(resolve));
        inFlight--;
        return ok(PAGE);
      },
    },
  };
  return {
    deps,
    saves: base.saves,
    requested,
    maxInFlight: () => maxInFlight,
    // Releases the oldest held response, once one is held.
    releaseNext: async () => {
      await vi.waitFor(() => expect(pending.length).toBeGreaterThan(0));
      pending.shift()?.();
    },
  };
}

const fresh = (n: number): Row => ({
  contentSource: null,
  contentHtml: null,
  link: `https://example.com/${n}`,
});

describe('enqueuePrefetch', () => {
  it('extracts every id, never more than PREFETCH_CONCURRENCY pages at a time', async () => {
    const ids = [1, 2, 3, 4, 5];
    const { deps, saves, requested, maxInFlight, releaseNext } = prefetchSetup(
      Object.fromEntries(ids.map((id) => [id, fresh(id)])),
    );
    expect(PREFETCH_CONCURRENCY).toBe(2);
    enqueuePrefetch(ids, deps);
    await vi.waitFor(() => expect(requested).toHaveLength(2));
    for (const _ of ids) {
      await releaseNext();
    }
    await vi.waitFor(() => expect(saves).toHaveLength(5));
    expect(maxInFlight()).toBe(2);
    expect(requested).toEqual(ids.map((id) => `https://example.com/${id}`));
    expect(saves.map((save) => [save.id, save.extraction.source])).toEqual(
      ids.map((id) => [id, 'extracted']),
    );
  });

  it('makes no request for extracted, failed or link-less articles', async () => {
    const { deps, saves, requested, releaseNext } = prefetchSetup({
      1: { contentSource: 'extracted', contentHtml: '<p>Page</p>', link: LINK },
      2: { contentSource: 'failed', contentHtml: null, link: LINK },
      3: { contentSource: null, contentHtml: null, link: null },
      4: fresh(4),
    });
    enqueuePrefetch([1, 2, 3, 4], deps);
    await releaseNext();
    await vi.waitFor(() => expect(saves).toHaveLength(1));
    expect(requested).toEqual(['https://example.com/4']);
    expect(saves[0].id).toBe(4);
  });

  it('keeps going after an id whose extraction throws', async () => {
    const { deps, saves, releaseNext } = prefetchSetup({ 2: fresh(2) });
    const getArticle = deps.articles.getArticle;
    deps.articles.getArticle = async (id) => {
      if (id === 1) {
        throw new Error('database closed');
      }
      return getArticle(id);
    };
    enqueuePrefetch([1, 2], deps);
    await releaseNext();
    await vi.waitFor(() => expect(saves.map((save) => save.id)).toEqual([2]));
  });

  it('lets an on-open extraction join the prefetch of the same id', async () => {
    const { deps, saves, requested, releaseNext } = prefetchSetup({ [ID]: fresh(ID) });
    enqueuePrefetch([ID], deps);
    await vi.waitFor(() => expect(requested).toHaveLength(1));
    const opened = extractArticle(ID, deps);
    await releaseNext();
    expect(await opened).toEqual({ kind: 'extracted' });
    expect(requested).toHaveLength(1);
    expect(saves).toHaveLength(1);
  });
});
