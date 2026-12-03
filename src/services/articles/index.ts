// Article lists for the UI, read page by page from the shared app database.
import {
  type ArticleRepo,
  type ArticleView,
  createArticleRepo,
  type NeighborDirection,
  type ReaderArticle,
  type ReadingCursor,
  type ReadingListPage,
  type ReadingOrder,
} from '../../data/repos/articles';
import { appDatabase } from '../database';

export type {
  ArticleView,
  NeighborDirection,
  ReaderArticle,
  ReadingCursor,
  ReadingListPage,
  ReadingListRow,
  ReadingOrder,
} from '../../data/repos/articles';
export {
  getReadingOrder,
  getUnreadOnly,
  setReadingOrder,
  setUnreadOnly,
} from '../../platform/preferences';

// Rows per reading-list page: a few screens of rows, so scrolling rarely waits for the next one.
export const READING_LIST_PAGE_SIZE = 50;

let repo: Promise<ArticleRepo> | null = null;

function articleRepo(): Promise<ArticleRepo> {
  repo ??= appDatabase().then(createArticleRepo);
  return repo;
}

// One page of the view's non-filtered articles, starting after the cursor (null for the first
// page). With unreadOnly, read articles are left out unless they were read at or after `since`, the
// time the list was loaded. The saved view lists every saved article and ignores both.
export async function listReadingList(
  {
    view,
    order,
    unreadOnly,
    since,
  }: { view: ArticleView; order: ReadingOrder; unreadOnly: boolean; since: number },
  cursor: ReadingCursor | null,
): Promise<ReadingListPage> {
  return (await articleRepo()).listVisible({
    view,
    order,
    cursor,
    limit: READING_LIST_PAGE_SIZE,
    unreadOnly,
    since,
  });
}

// The id of the article next to `from` in the list the context describes (the one the reader was
// opened from), or null at that end of it.
export async function findNeighbor(
  {
    view,
    order,
    unreadOnly,
    since,
  }: { view: ArticleView; order: ReadingOrder; unreadOnly: boolean; since: number },
  from: ReadingCursor,
  direction: NeighborDirection,
): Promise<number | null> {
  return (await articleRepo()).neighbor({ view, order, unreadOnly, since, from, direction });
}

// One article for the reader, whether or not the reading list shows it; undefined when unknown.
export async function getReaderArticle(id: number): Promise<ReaderArticle | undefined> {
  return (await articleRepo()).getArticle(id);
}

// Marks the article read as the reader opens it.
export async function openArticle(id: number): Promise<void> {
  await (await articleRepo()).setRead(id, true, Date.now());
}

export async function markArticleUnread(id: number): Promise<void> {
  await (await articleRepo()).setRead(id, false, Date.now());
}

// Marks the article read or unread, as a swipe on its row does.
export async function setArticleRead(id: number, read: boolean): Promise<void> {
  await (await articleRepo()).setRead(id, read, Date.now());
}

export async function setArticleSaved(id: number, saved: boolean): Promise<void> {
  await (await articleRepo()).setStarred(id, saved, Date.now());
}

// How many unread articles the view shows.
export async function countUnreadInView(view: ArticleView): Promise<number> {
  return (await articleRepo()).countUnread(view);
}

// How many articles each category lists, read or not, and how many of them are unread, by key.
export async function countByCategory(): Promise<Map<string, { total: number; unread: number }>> {
  return (await articleRepo()).categoryCounts();
}

// Marks every unread article in the view read. Returns their ids, for undoMarkAllRead.
export async function markAllReadInView(view: ArticleView): Promise<number[]> {
  return (await articleRepo()).markAllRead(view, Date.now());
}

// Marks exactly the articles a markAllReadInView changed unread again.
export async function undoMarkAllRead(ids: number[]): Promise<void> {
  await (await articleRepo()).markUnreadMany(ids);
}
