// The saved feeds with their unread counts, as a TanStack Query query. Invalidate FEEDS_QUERY_KEY
// after a feed is added or a refresh completes; the Feeds tab refetches it each time it is entered.
import { useQuery } from '@tanstack/react-query';
import { listFeedsWithStats } from '../services/feeds';

export const FEEDS_QUERY_KEY = ['feeds'];

export function useFeeds() {
  return useQuery({ queryKey: FEEDS_QUERY_KEY, queryFn: listFeedsWithStats });
}
