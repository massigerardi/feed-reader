// Fetches an article's page and extracts its text with Readability, once (D-10), when
// the reader opens it or, for a feed set to always fetch the full article, ahead of reading. The
// outcome is cached in article_content as extracted or failed, so a page is never fetched twice
// and the text stays available offline. The request is a plain GET of the article link with only
// an Accept header: no spoofed client identity, no paywall-markup stripping, no archive or cache
// mirrors.
// Returns result kinds; the UI maps them to catalog strings.
import { decodeHtmlBody, isUsableExtraction } from '../../core';
import type { ArticleRepo } from '../../data/repos/articles';
import { ACCEPT_HTML, type HttpPort } from '../../platform/httpPort';

// Pages larger than this are not extracted.
export const PAGE_MAX_BYTES = 5 * 1024 * 1024;

export type ExtractResult =
  | { kind: 'extracted' }
  | { kind: 'failed' }
  // The article already has an extracted or failed row, and no retry was asked for.
  | { kind: 'cached' }
  // Nothing was fetched or saved, so the next open tries again.
  | { kind: 'offline' }
  | { kind: 'no-link' }
  | { kind: 'missing' };

export type ExtractArticleDeps = {
  articles: Pick<ArticleRepo, 'getArticle' | 'saveExtraction'>;
  http: HttpPort;
  isOnline: () => Promise<boolean>;
  // A detached parse of the page; nothing in it touches the live page.
  parseHtml: (html: string, url: string) => Document;
  readerable: (doc: Document) => boolean;
  readability: (doc: Document) => { content: string; textContent: string } | null;
  now: () => number;
};

// The extraction in flight for each article id.
const inFlight = new Map<number, Promise<ExtractResult>>();

// Single-flight per article: a call while one runs for the same id (even a retry) gets its result.
export function extractArticle(
  articleId: number,
  deps: ExtractArticleDeps,
  { retry = false }: { retry?: boolean } = {},
): Promise<ExtractResult> {
  const running = inFlight.get(articleId);
  if (running !== undefined) {
    return running;
  }
  const result = extract(articleId, deps, retry).finally(() => {
    inFlight.delete(articleId);
  });
  inFlight.set(articleId, result);
  return result;
}

// How many prefetched pages are fetched at once.
export const PREFETCH_CONCURRENCY = 2;

// Article ids waiting to be prefetched, oldest request first, and the workers draining them.
const prefetchQueue: { id: number; deps: ExtractArticleDeps }[] = [];
let prefetchWorkers = 0;

// Queues the articles' pages for extraction ahead of reading (D-10), through extractArticle without
// retry: an id that is cached, has no link or is being extracted makes no new request, and an
// on-open extraction of a queued id joins its run. Nothing is awaited or reported.
export function enqueuePrefetch(ids: number[], deps: ExtractArticleDeps): void {
  for (const id of ids) {
    prefetchQueue.push({ id, deps });
  }
  // A worker claims its first id synchronously, so each one started here has work.
  while (prefetchWorkers < PREFETCH_CONCURRENCY && prefetchQueue.length > 0) {
    prefetchWorkers++;
    void drainPrefetch();
  }
}

async function drainPrefetch(): Promise<void> {
  for (let next = prefetchQueue.shift(); next !== undefined; next = prefetchQueue.shift()) {
    try {
      await extractArticle(next.id, next.deps);
    } catch {
      // One article's failure never stops the others; it extracts on open as usual.
    }
  }
  prefetchWorkers--;
}

async function extract(
  articleId: number,
  deps: ExtractArticleDeps,
  retry: boolean,
): Promise<ExtractResult> {
  const article = await deps.articles.getArticle(articleId);
  if (article === undefined) {
    return { kind: 'missing' };
  }
  if (article.contentSource === 'extracted' || (article.contentSource === 'failed' && !retry)) {
    return { kind: 'cached' };
  }
  if (article.link === null) {
    return { kind: 'no-link' };
  }
  if (!(await deps.isOnline())) {
    return { kind: 'offline' };
  }

  const fail = async (): Promise<ExtractResult> => {
    await deps.articles.saveExtraction(articleId, {
      source: 'failed',
      html: null,
      extractedAt: deps.now(),
    });
    return { kind: 'failed' };
  };

  const response = await deps.http.get(article.link, {
    maxBytes: PAGE_MAX_BYTES,
    accept: ACCEPT_HTML,
  });
  if (!response.ok || response.status < 200 || response.status >= 300) {
    return fail();
  }
  const doc = deps.parseHtml(decodeHtmlBody(response.body, response.contentType), response.url);
  // Readability makes the page's URLs absolute against this base. It lives only in the detached
  // parse, never in the app's own page.
  const base = doc.createElement('base');
  base.setAttribute('href', response.url);
  doc.head.prepend(base);
  if (!deps.readerable(doc)) {
    return fail();
  }
  const result = deps.readability(doc);
  if (result === null || result.content.trim() === '' || !isUsableExtraction(result.textContent)) {
    return fail();
  }
  await deps.articles.saveExtraction(articleId, {
    source: 'extracted',
    html: result.content,
    extractedAt: deps.now(),
  });
  return { kind: 'extracted' };
}
