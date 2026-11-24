// The bottom tab bar's id. Toasts anchor to it so they never cover it.
export const TAB_BAR_ID = 'main-tab-bar';

// The root path of each tab. Back on one of them sends the app to the background.
export const TAB_PATHS = { list: '/list', saved: '/saved', feeds: '/feeds' } as const;

// The tabs whose lists open articles in the reader.
export type ReaderTab = 'list' | 'saved';

export function isTabRoot(pathname: string): boolean {
  return Object.values<string>(TAB_PATHS).includes(pathname);
}

// The reader for one article, pushed inside the tab it was opened from.
export function readerPath(tab: ReaderTab, articleId: number): string {
  return `${TAB_PATHS[tab]}/article/${articleId}`;
}

// Full-screen pages, such as the reader, hide the tab bar.
export function isFullScreenRoute(pathname: string): boolean {
  return pathname.includes('/article/');
}
