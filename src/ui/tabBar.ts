import type { ArticleView } from '../services/articles';

// The bottom tab bar's id. Toasts anchor to it so they never cover it.
export const TAB_BAR_ID = 'main-tab-bar';

// The root path of each tab. Back on one of them sends the app to the background.
export const TAB_PATHS = { list: '/list', saved: '/saved', feeds: '/feeds' } as const;

export function isTabRoot(pathname: string): boolean {
  return Object.values<string>(TAB_PATHS).includes(pathname);
}

// One feed's article list, pushed inside the Feeds tab.
export function feedPath(feedId: number): string {
  return `${TAB_PATHS.feeds}/${feedId}`;
}

// A feed's settings page, pushed inside the Feeds tab.
export function feedSettingsPath(feedId: number): string {
  return `${feedPath(feedId)}/settings`;
}

// The page that lists the view: All and a category on the List tab, Saved on the Saved tab, a
// feed's list on the Feeds tab.
export function listPath(view: ArticleView): string {
  switch (view.kind) {
    case 'all':
    case 'category':
      return TAB_PATHS.list;
    case 'saved':
      return TAB_PATHS.saved;
    case 'feed':
      return feedPath(view.feedId);
  }
}

// The reader for one article, pushed over the list of the view it was opened from.
export function readerPath(view: ArticleView, articleId: number): string {
  return `${listPath(view)}/article/${articleId}`;
}

// A feed id from a route, or null when it is not a positive integer.
export function parseFeedId(param: string | undefined): number | null {
  return param !== undefined && /^[1-9]\d*$/.test(param) && Number.isSafeInteger(Number(param))
    ? Number(param)
    : null;
}

// The app's Settings, opened from the gear on every tab root.
export const SETTINGS_PATH = '/settings';

// The AI analysis page, opened from Settings: the backend picker.
export const AI_SETTINGS_PATH = `${SETTINGS_PATH}/ai`;

// The AI consent step, opened from the analysis status slot and the backend picker.
export const AI_CONNECT_PATH = `${AI_SETTINGS_PATH}/connect`;

// The focus marker of the AI analysis page: entered with it, the page scrolls to the Daily token
// limit and focuses its input.
export const AI_FOCUS_PARAM = 'focus';
export const AI_FOCUS_LIMIT = 'limit';

// The AI analysis page at its Daily token limit, opened from the cap message's Change limit.
export const AI_LIMIT_PATH = `${AI_SETTINGS_PATH}?${AI_FOCUS_PARAM}=${AI_FOCUS_LIMIT}`;

// Full-screen pages, the reader, Settings and its pages, hide the tab bar.
export function isFullScreenRoute(pathname: string): boolean {
  return (
    pathname === SETTINGS_PATH ||
    pathname.startsWith(`${SETTINGS_PATH}/`) ||
    pathname.includes('/article/')
  );
}
