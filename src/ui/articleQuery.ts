// One article for the reader as a TanStack Query query. null when the id is unknown.
import { useQuery } from '@tanstack/react-query';
import { getReaderArticle } from '../services/articles';

export const ARTICLE_QUERY_KEY = ['article'];

export function useReaderArticle(id: number) {
  return useQuery({
    queryKey: [...ARTICLE_QUERY_KEY, id],
    // TanStack Query does not allow undefined data.
    queryFn: async () => (await getReaderArticle(id)) ?? null,
    // A local read: it runs while the device is offline too, so cached and extracted text shows.
    networkMode: 'always',
  });
}
