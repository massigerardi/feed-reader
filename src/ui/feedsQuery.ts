// The saved feeds as a TanStack Query query. Invalidate FEEDS_QUERY_KEY after a feed is added.
import { useQuery } from '@tanstack/react-query';
import { listFeeds } from '../services/feeds';

export const FEEDS_QUERY_KEY = ['feeds'];

export function useFeeds() {
  return useQuery({ queryKey: FEEDS_QUERY_KEY, queryFn: listFeeds });
}
