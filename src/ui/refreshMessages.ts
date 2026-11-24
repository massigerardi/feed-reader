// The toast a pull-to-refresh ends with (UI-SPEC I-5), or null when there is nothing to say.
// `view` asks for a View action that opens the Feeds tab.
import type { RefreshAllResult } from '../services/feeds/refreshAll';
import { format, plural, strings } from './strings';

export type RefreshToast = { message: string; view: boolean };

export function refreshToast(result: RefreshAllResult): RefreshToast | null {
  const { refresh } = strings;
  if (result.kind === 'offline') {
    return { message: refresh.offline, view: false };
  }
  const { newArticles, failedFeeds } = result;
  if (newArticles > 0 && failedFeeds > 0) {
    return {
      message: format(refresh.summary, {
        newArticles: plural(refresh.newArticles, newArticles),
        feedsFailed: plural(refresh.feedsFailed, failedFeeds),
      }),
      view: true,
    };
  }
  if (failedFeeds > 0) {
    return { message: plural(refresh.feedsFailed, failedFeeds), view: true };
  }
  if (newArticles > 0) {
    return { message: plural(refresh.newArticles, newArticles), view: false };
  }
  return null;
}
