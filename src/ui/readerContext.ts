// The list the reader was opened from, which its Next and Previous walk (D-07): the view, its sort
// order, Unread only and when the list was loaded. Held in memory only; a reload or a deep link
// starts the reader without one.
import type { ArticleView, ReadingOrder } from '../services/articles';

export type ReaderContext = {
  view: ArticleView;
  order: ReadingOrder;
  unreadOnly: boolean;
  since: number;
};

// Whether two views list the same articles: the same kind and, for feeds, the same feed, for
// categories the same category.
export function isSameView(a: ArticleView, b: ArticleView): boolean {
  if (a.kind === 'feed' && b.kind === 'feed') {
    return a.feedId === b.feedId;
  }
  if (a.kind === 'category' && b.kind === 'category') {
    return a.category === b.category;
  }
  return a.kind === b.kind;
}

let current: ReaderContext | null = null;

export function setReaderContext(context: ReaderContext): void {
  current = context;
}

export function getReaderContext(): ReaderContext | null {
  return current;
}
