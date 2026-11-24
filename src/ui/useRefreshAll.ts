import { useIonRouter } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshAllFeeds } from '../services/feeds';
import { READING_LIST_QUERY_KEY } from './readingListQuery';
import { refreshToast } from './refreshMessages';
import { strings } from './strings';
import { TAB_BAR_ID, TAB_PATHS } from './tabBar';
import { useAppToast } from './useAppToast';

// Pull-to-refresh: refreshes every feed, shows the new articles and at most one toast. View on
// the toast opens the Feeds tab. Never rejects, so the refresher always completes.
export function useRefreshAll(): () => Promise<void> {
  const queryClient = useQueryClient();
  const router = useIonRouter();
  const toast = useAppToast();

  return async () => {
    try {
      const result = await refreshAllFeeds();
      if (result.kind === 'done') {
        await queryClient.invalidateQueries({ queryKey: READING_LIST_QUERY_KEY });
      }
      const message = refreshToast(result);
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
    }
  };
}
