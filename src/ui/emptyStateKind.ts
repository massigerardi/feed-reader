// Which empty state the reading list shows (UI-SPEC "First-run and empty states"), or null when it
// shows rows. `rowCount` is the row count of the list's loaded, current first page.
export type ListEmptyState = 'firstRun' | 'allCaughtUp' | 'noArticles';

export function pickListEmptyState({
  feedCount,
  rowCount,
  unreadOnly,
}: {
  feedCount: number;
  rowCount: number;
  unreadOnly: boolean;
}): ListEmptyState | null {
  if (feedCount === 0) {
    return 'firstRun';
  }
  if (unreadOnly && rowCount === 0) {
    return 'allCaughtUp';
  }
  if (rowCount === 0) {
    return 'noArticles';
  }
  return null;
}
