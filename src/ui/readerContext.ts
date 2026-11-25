// The list the reader was opened from, which its Next and Previous walk (D-07): the view, its sort
// order, Unread only and when the list was loaded. Held in memory only; a reload or a deep link
// starts the reader without one.
import type { ArticleView, ReadingOrder } from '../services/articles';
import type { ReaderTab } from './tabBar';

export type ReaderContext = {
  view: ArticleView;
  order: ReadingOrder;
  unreadOnly: boolean;
  since: number;
};

// The view each reader route belongs to.
export const READER_TAB_VIEWS: Record<ReaderTab, ArticleView> = {
  list: { kind: 'all' },
  saved: { kind: 'saved' },
};

let current: ReaderContext | null = null;

export function setReaderContext(context: ReaderContext): void {
  current = context;
}

export function getReaderContext(): ReaderContext | null {
  return current;
}
