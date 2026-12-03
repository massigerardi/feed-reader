import { useQueryClient } from '@tanstack/react-query';
import {
  type ArticleView,
  markAllReadInView,
  type ReadingOrder,
  undoMarkAllRead,
} from '../../services/articles';
import { patchArticlesInLists } from '../readingListCache';
import { refreshCategoryCounts, useUnreadCount } from '../readingListQuery';
import { plural, strings } from '../strings';
import { TAB_BAR_ID } from '../tabBar';
import { useAppToast } from '../useAppToast';
import { ReadingOrderMenu } from './ReadingOrderMenu';

type MenuProps = {
  view: ArticleView;
  order: ReadingOrder;
  unreadOnly: boolean;
  onChangeOrder: (order: ReadingOrder) => void;
  onChangeUnreadOnly: (on: boolean) => void;
  onFeedSettings?: () => void;
};

// The list's ⋮ menu: the sort order, Unread only, Mark all as read for the view, disabled while
// the view's unread count is unknown or 0, and Feed settings when the page gives it.
export function ListMenu({
  view,
  order,
  unreadOnly,
  onChangeOrder,
  onChangeUnreadOnly,
  onFeedSettings,
}: MenuProps) {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const unreadCount = useUnreadCount(view);

  // Marks every unread article in the view read and dims the rows in place. Undo marks exactly
  // those articles unread again. A failed write changes no row and offers no Undo.
  const markAllRead = async () => {
    let ids: number[];
    try {
      ids = await markAllReadInView(view);
    } catch {
      await toast({ message: strings.readingList.markAllReadFailed, anchor: TAB_BAR_ID });
      return;
    }
    if (ids.length === 0) {
      return;
    }
    patchArticlesInLists(queryClient, new Set(ids), { isRead: true });
    void refreshCategoryCounts(queryClient);
    await toast({
      message: plural(strings.readingList.markedAllRead, ids.length),
      anchor: TAB_BAR_ID,
      action: { text: strings.common.undo, handler: () => void undo(ids) },
    });
  };

  // A failed undo leaves the rows read, as they are in the database.
  const undo = async (ids: number[]) => {
    try {
      await undoMarkAllRead(ids);
    } catch {
      await toast({ message: strings.readingList.undoMarkAllReadFailed, anchor: TAB_BAR_ID });
      return;
    }
    patchArticlesInLists(queryClient, new Set(ids), { isRead: false });
    void refreshCategoryCounts(queryClient);
  };

  return (
    <ReadingOrderMenu
      order={order}
      onChange={onChangeOrder}
      // Re-read on every open: articles opened, refreshed or undone since change the count.
      onOpen={() => void unreadCount.refetch()}
      unreadOnly={{ checked: unreadOnly, onChange: onChangeUnreadOnly }}
      markAllRead={{
        // Unknown while it is being read, so a stale count is never acted on.
        disabled: unreadCount.isFetching || (unreadCount.data ?? 0) === 0,
        onClick: () => void markAllRead(),
      }}
      onFeedSettings={onFeedSettings}
    />
  );
}
