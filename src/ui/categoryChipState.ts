// How a category chip looks and is named (UI-SPEC "Category chip row"): dimmed when tapping it would
// show no rows, its visible unread count, and its accessible name with the exact count.
import { format, formatNumber, plural, strings } from './strings';

// Counts above this show as 999+.
const MAX_SHOWN_COUNT = 999;

export type ChipCounts = {
  // The chip's visible articles, read or unread. All's is never used.
  total: number;
  unread: number;
};

export type ChipState = {
  dimmed: boolean;
  // The count after the label, or null for none (0, or not read yet).
  count: string | null;
  name: string;
};

// The chip's state for its counts (null while they are unknown: the name alone, not dimmed). All is
// never dimmed.
export function chipState({
  label,
  counts,
  unreadOnly,
  all,
}: {
  label: string;
  counts: ChipCounts | null;
  unreadOnly: boolean;
  all: boolean;
}): ChipState {
  const { categoryRow } = strings;
  const params = { category: label };
  if (counts === null) {
    return { dimmed: false, count: null, name: format(categoryRow.chipNoUnread, params) };
  }
  if (counts.unread > 0) {
    return {
      dimmed: false,
      count:
        counts.unread > MAX_SHOWN_COUNT ? categoryRow.overflowCount : formatNumber(counts.unread),
      name: plural(categoryRow.chipUnread, counts.unread, params),
    };
  }
  if (all || (counts.total > 0 && !unreadOnly)) {
    return { dimmed: false, count: null, name: format(categoryRow.chipNoUnread, params) };
  }
  if (counts.total > 0) {
    return { dimmed: true, count: null, name: format(categoryRow.chipAllRead, params) };
  }
  return { dimmed: true, count: null, name: format(categoryRow.chipEmpty, params) };
}
