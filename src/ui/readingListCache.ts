// In-place edits to the cached reading list. A read change patches the cached rows instead of
// refetching, so no row moves or disappears under the user's finger (D-13).
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { ReadingListPage, ReadingListRow } from '../services/articles';
import { READING_LIST_QUERY_KEY } from './readingListQuery';

// Applies the patch to the article's row in every cached page of every cached reading list
// (both sort orders), keeping the pages and their cursors as they are.
export function patchArticleInLists(
  queryClient: QueryClient,
  id: number,
  patch: Partial<ReadingListRow>,
): void {
  patchArticlesInLists(queryClient, new Set([id]), patch);
}

// The same for several articles at once, such as the ones Mark all as read changed.
export function patchArticlesInLists(
  queryClient: QueryClient,
  ids: ReadonlySet<number>,
  patch: Partial<ReadingListRow>,
): void {
  queryClient.setQueriesData<InfiniteData<ReadingListPage>>(
    { queryKey: READING_LIST_QUERY_KEY },
    (data) =>
      data === undefined
        ? data
        : {
            ...data,
            pages: data.pages.map((page) =>
              page.rows.some((row) => ids.has(row.id))
                ? {
                    ...page,
                    rows: page.rows.map((row) => (ids.has(row.id) ? { ...row, ...patch } : row)),
                  }
                : page,
            ),
          },
  );
}
