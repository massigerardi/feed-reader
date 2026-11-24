// The reading list as TanStack Query queries: the sort order, and the list itself paged by cursor
// for that order. Invalidate READING_LIST_QUERY_KEY after articles are added.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  type ArticleView,
  countUnreadInView,
  getReadingOrder,
  listReadingList,
  type ReadingCursor,
  type ReadingOrder,
} from '../services/articles';

export const READING_LIST_QUERY_KEY = ['readingList'];
export const READING_ORDER_QUERY_KEY = ['readingOrder'];
// Outside READING_LIST_QUERY_KEY, so the in-place row patches never touch the count.
export const UNREAD_COUNT_QUERY_KEY = ['unreadCount'];

export function useReadingOrder() {
  return useQuery({ queryKey: READING_ORDER_QUERY_KEY, queryFn: getReadingOrder });
}

export function useReadingList(order: ReadingOrder) {
  return useInfiniteQuery({
    queryKey: [...READING_LIST_QUERY_KEY, order],
    queryFn: ({ pageParam }) => listReadingList(order, pageParam),
    initialPageParam: null as ReadingCursor | null,
    getNextPageParam: (page) => page.next,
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
