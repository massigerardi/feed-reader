// The reading list as TanStack Query queries: the sort order, Unread only, and the list itself
// paged by cursor for those. Invalidate READING_LIST_QUERY_KEY after articles are added.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  type ArticleView,
  countUnreadInView,
  getReadingOrder,
  getUnreadOnly,
  listReadingList,
  type ReadingCursor,
  type ReadingOrder,
} from '../services/articles';

export const READING_LIST_QUERY_KEY = ['readingList'];
export const READING_ORDER_QUERY_KEY = ['readingOrder'];
export const UNREAD_ONLY_QUERY_KEY = ['unreadOnly'];
// Outside READING_LIST_QUERY_KEY, so the in-place row patches never touch the count.
export const UNREAD_COUNT_QUERY_KEY = ['unreadCount'];

export function useReadingOrder() {
  return useQuery({ queryKey: READING_ORDER_QUERY_KEY, queryFn: getReadingOrder });
}

export function useUnreadOnly() {
  return useQuery({ queryKey: UNREAD_ONLY_QUERY_KEY, queryFn: getUnreadOnly });
}

// The view's part of a list's key: nothing for All, its own prefix for Saved and for each feed, so
// no list shares another's cache.
function viewKey(view: ArticleView): (string | number)[] {
  switch (view.kind) {
    case 'all':
      return [];
    case 'saved':
      return ['saved'];
    case 'feed':
      return ['feed', view.feedId];
  }
}

// The view's list in the given order. With unreadOnly, `since` (when the list was loaded) is part
// of the key, so a new cutoff loads the list again; while it loads, the rows for the previous
// cutoff of the same view and order stay on screen. Without it, the cutoff plays no part and the
// key never changes with it. The saved view always has `since` in its key, so a new load time loads
// it again; it has no Unread only.
export function useReadingList(
  view: ArticleView,
  order: ReadingOrder,
  unreadOnly: boolean,
  since: number,
) {
  const saved = view.kind === 'saved';
  const withSince = saved || unreadOnly;
  const base = [...READING_LIST_QUERY_KEY, ...viewKey(view), order];
  const queryKey = withSince ? [...base, since] : base;
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) =>
      listReadingList({ view, order, unreadOnly: unreadOnly && !saved, since }, pageParam),
    initialPageParam: null as ReadingCursor | null,
    getNextPageParam: (page) => page.next,
    placeholderData: (previous, previousQuery) =>
      withSince &&
      previousQuery?.queryKey.length === queryKey.length &&
      base.every((part, i) => previousQuery.queryKey[i] === part)
        ? previous
        : undefined,
  });
}

// How many unread articles the view shows. Refetch it when it must be current, such as when the
// menu that uses it opens.
export function useUnreadCount(view: ArticleView) {
  return useQuery({
    queryKey: [...UNREAD_COUNT_QUERY_KEY, view],
    queryFn: () => countUnreadInView(view),
  });
}
