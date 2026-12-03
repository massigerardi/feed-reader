// Which empty state the reading list shows (UI-SPEC "First-run and empty states" and "Category
// view"), or null when it shows rows. `rowCount` is the row count of the list's loaded, current
// first page.
export type ListEmptyState =
  | 'firstRun'
  | 'allCaughtUp'
  | 'noArticles'
  | 'categoryPending'
  | 'categoryEmpty';

export function pickListEmptyState({
  feedCount,
  rowCount,
  unreadOnly,
  category = null,
}: {
  feedCount: number;
  rowCount: number;
  unreadOnly: boolean;
  // For a category view: its visible articles, read or unread, and how many articles analysis
  // still has to sort.
  category?: { total: number; pending: number } | null;
}): ListEmptyState | null {
  if (feedCount === 0) {
    return 'firstRun';
  }
  if (rowCount > 0) {
    return null;
  }
  if (category !== null) {
    if (unreadOnly && category.total > 0) {
      return 'allCaughtUp';
    }
    return category.pending > 0 ? 'categoryPending' : 'categoryEmpty';
  }
  return unreadOnly ? 'allCaughtUp' : 'noArticles';
}
