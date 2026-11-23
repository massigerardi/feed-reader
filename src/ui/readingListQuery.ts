// The reading list as TanStack Query queries: the sort order, and the list itself paged by cursor
// for that order. Invalidate READING_LIST_QUERY_KEY after articles are added.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  getReadingOrder,
  listReadingList,
  type ReadingCursor,
  type ReadingOrder,
} from '../services/articles';

export const READING_LIST_QUERY_KEY = ['readingList'];
export const READING_ORDER_QUERY_KEY = ['readingOrder'];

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
