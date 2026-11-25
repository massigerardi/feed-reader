// Full-text extraction for the reader, wired to the platform adapters and the shared app database.
// Article pages are fetched only from here: when the reader opens an article, on Try again, or when a
// refresh prefetches the new articles of a feed set to Always fetch full article.
import { isProbablyReaderable, Readability } from '@mozilla/readability';
import { type ArticleRepo, createArticleRepo } from '../../data/repos/articles';
import { http } from '../../platform/http';
import { isOnline } from '../../platform/network';
import { appDatabase } from '../database';
import {
  type ExtractArticleDeps,
  type ExtractResult,
  enqueuePrefetch,
  extractArticle,
} from './extractArticle';

export { isOnline } from '../../platform/network';
export type { ExtractResult } from './extractArticle';
export {
  type ExtractionState,
  type ReaderBody,
  type ReaderNotice,
  resolveReaderBody,
} from './readerBody';

// Readability's default is 500 too; it is stated because the quality check relies on it.
const CHAR_THRESHOLD = 500;

let repo: Promise<ArticleRepo> | null = null;

function articleRepo(): Promise<ArticleRepo> {
  repo ??= appDatabase().then(createArticleRepo);
  return repo;
}

async function extractDeps(): Promise<ExtractArticleDeps> {
  return {
    articles: await articleRepo(),
    http,
    isOnline,
    parseHtml: (html) => new DOMParser().parseFromString(html, 'text/html'),
    readerable: (doc) => isProbablyReaderable(doc),
    readability: (doc) => {
      const result = new Readability(doc, { charThreshold: CHAR_THRESHOLD }).parse();
      return result?.content
        ? { content: result.content, textContent: result.textContent ?? '' }
        : null;
    },
    now: Date.now,
  };
}

// Extracts the article's page unless it is cached; with retry, a cached failure is tried again.
export async function extractArticleById(
  id: number,
  { retry = false }: { retry?: boolean } = {},
): Promise<ExtractResult> {
  return extractArticle(id, await extractDeps(), { retry });
}

// Queues the articles' pages for extraction ahead of reading, at most PREFETCH_CONCURRENCY at a time.
// Nothing is awaited: when the database cannot be opened, the articles extract on open instead.
export function enqueuePrefetchById(ids: number[]): void {
  extractDeps().then(
    (deps) => enqueuePrefetch(ids, deps),
    () => {},
  );
}
