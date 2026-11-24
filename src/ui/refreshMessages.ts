// The toast a refresh ends with (UI-SPEC I-5, I-6), or null when there is nothing to say. An
// automatic refresh is silent when offline. `view` asks for a View action that opens the Feeds tab.
import type { RefreshAllResult } from '../services/feeds/refreshAll';
import { format, plural, strings } from './strings';

export type RefreshToast = { message: string; view: boolean };

// What started the refresh: a pull-to-refresh, or the automatic one on open and resume.
export type RefreshTrigger = 'pull' | 'auto';

export function refreshToast(
  result: RefreshAllResult,
  trigger: RefreshTrigger,
): RefreshToast | null {
  const { refresh } = strings;
  if (result.kind === 'offline') {
    return trigger === 'auto' ? null : { message: refresh.offline, view: false };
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
