import { useIonRouter } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { requestAnalysis } from '../services/analysis';
import { refreshAllFeeds } from '../services/feeds';
import { FEEDS_QUERY_KEY } from './feedsQuery';
import { READING_LIST_QUERY_KEY, refreshCategoryCounts } from './readingListQuery';
import { type RefreshTrigger, refreshToast } from './refreshMessages';
import { markRefreshDone, setAutoRefreshing } from './refreshStatus';
import { strings } from './strings';
import { TAB_BAR_ID, TAB_PATHS } from './tabBar';
import { useAppToast } from './useAppToast';

// Pull-to-refresh, the automatic refresh and the one after an import: refreshes every feed, shows
// the new articles and the feeds' unread counts, and at most one toast. View on the toast opens the
// Feeds tab. An automatic or import run drives the header progress bar while it lasts, as no
// refresher shows it. Never rejects, so the refresher always completes.
export function useRefreshAll(): (trigger: RefreshTrigger) => Promise<void> {
  const queryClient = useQueryClient();
  const router = useIonRouter();
  const toast = useAppToast();

  return async (trigger) => {
    const showsProgress = trigger !== 'pull';
    if (showsProgress) {
      setAutoRefreshing(true);
    }
    try {
      const result = await refreshAllFeeds();
      if (result.kind === 'done') {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: READING_LIST_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY }),
          refreshCategoryCounts(queryClient),
        ]);
        markRefreshDone();
        void requestAnalysis();
      }
      const message = refreshToast(result, trigger);
      if (message !== null) {
        await toast({
          message: message.message,
          anchor: TAB_BAR_ID,
          action: message.view
            ? { text: strings.common.view, handler: () => router.push(TAB_PATHS.feeds, 'none') }
            : undefined,
        });
      }
    } catch {
      // Nothing to show; the refresher still completes.
    } finally {
      if (showsProgress) {
        setAutoRefreshing(false);
      }
    }
  };
}
