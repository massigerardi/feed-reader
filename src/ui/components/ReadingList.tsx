import {
  IonIcon,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  useIonRouter,
} from '@ionic/react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  bookmark,
  bookmarkOutline,
  logoRss,
  mailOpenOutline,
  mailUnreadOutline,
} from 'ionicons/icons';
import {
  type MouseEvent,
  type ReactElement,
  type TouchEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { isCategoryKey } from '../../core';
import { impactLight } from '../../platform/haptics';
import {
  type ArticleView,
  type ReadingOrder,
  setArticleRead,
  setArticleSaved,
} from '../../services/articles';
import { loadThumbnail } from '../../services/images';
import { useLoadImages } from '../appearanceQuery';
import { startsInEdgeZone } from '../gestures/edgeDeadZone';
import { setReaderContext } from '../readerContext';
import { patchArticleInLists } from '../readingListCache';
import { refreshCategoryCounts, useReadingList } from '../readingListQuery';
import { formatRelativeTime, formatShortRelativeTime } from '../relativeTime';
import { strings } from '../strings';
import { readerPath } from '../tabBar';
import './ReadingList.css';

// Keep in sync with .reading-row's height in ReadingList.css: about 7 rows on a 412×915 screen.
const ROW_HEIGHT = 112;
// Load the next page while this many loaded rows are still below the viewport.
const PREFETCH_ROWS = 20;
const { swipe } = strings.readingList;
// The empty alt of the row's images: the favicon and thumbnail add nothing to the row's name.
const DECORATIVE = '';

type Props = {
  // The list's articles; the reader opens over the view's page.
  view: ArticleView;
  order: ReadingOrder;
  // Only unread articles and those read since `since`, when the list was loaded.
  unreadOnly: boolean;
  since: number;
  // Called as a row opens its article in the reader.
  onOpenArticle: () => void;
  // IonContent's scroll element, which the virtualizer listens to.
  scrollElement: HTMLElement | null;
  // How far below the scroll element's top the list starts: the height of what sits above it.
  scrollMargin: number;
  // What to show instead of the rows, given how many rows the list loaded, or null for the rows.
  // Asked only once the query's own first page has loaded: never while the list loads, nor while
  // the previous cutoff's rows stand in for it.
  emptyState: (rowCount: number) => ReactElement | null;
};

// The row's thumbnail as a data: URI, loaded only while enabled: for a rendered row with an image
// URL, while Load images automatically is on. null when it could not be loaded.
function useThumbnail(imageUrl: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['thumb', imageUrl],
    queryFn: enabled && imageUrl !== null ? () => loadThumbnail(imageUrl) : skipToken,
    staleTime: Number.POSITIVE_INFINITY,
    // It reads the image cache first: TanStack Query would pause it while offline, so a cached
    // thumbnail would never show then. Offline, an uncached one resolves to null and its box goes.
    networkMode: 'always',
  });
}

// The thumbnail slot at the row's end: nothing while images do not load automatically or the
// article has none, a box on the secondary surface while it loads, then the image, or nothing again
// when it failed.
function RowThumbnail({ imageUrl, autoLoad }: { imageUrl: string | null; autoLoad: boolean }) {
  const { data, isError } = useThumbnail(imageUrl, autoLoad);
  if (!autoLoad || imageUrl === null || isError || data === null) {
    return null;
  }
  return (
    <span className="reading-row-thumb">
      {data?.startsWith('data:image/') && (
        <img className="reading-row-thumb-image" src={data} alt={DECORATIVE} />
      )}
    </span>
  );
}

// The row an event happened in, whose options a swipe reveals.
function slidingRow(target: EventTarget): HTMLIonItemSlidingElement | null {
  return target instanceof Element ? target.closest('ion-item-sliding') : null;
}

// Before the row's own swipe gesture sees a touch or mouse down, turns it off for a gesture that
// starts in a screen-edge zone, which belongs to the system back gesture, and on again for any
// other. It has to happen in this same event: the gesture decides on pointer-down.
function guardEdgeZone(target: EventTarget, clientX: number): void {
  const row = slidingRow(target);
  if (row !== null) {
    row.disabled = startsInEdgeZone(clientX, window.innerWidth);
  }
}

// The view's articles, paged from SQLite as the user scrolls. Only the rows near the
// viewport are in the DOM. A tap on a row opens the article in the reader and dims the row in
// place, without refetching the list, also with Unread only on. Rows inserted above a scrolled list keep the rows on screen
// where they are (UI-SPEC I-7). A swipe left toggles the row's read state and a swipe right its
// saved state, in place, without refetching the list either (D-12, D-13).
export function ReadingList({
  view,
  order,
  unreadOnly,
  since,
  onOpenArticle,
  scrollElement,
  scrollMargin,
  emptyState,
}: Props) {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const { data, hasNextPage, isFetchingNextPage, isPlaceholderData, fetchNextPage } =
    useReadingList(view, order, unreadOnly, since);
  const rows = useMemo(() => data?.pages.flatMap((page) => page.rows) ?? [], [data]);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => rows[index].id,
    overscan: 5,
    scrollMargin,
  });
  const items = virtualizer.getVirtualItems();
  // Off while the setting is read: no thumbnail loads before it is known to be on.
  const autoLoad = useLoadImages().data === true;
  const lastIndex = items.at(-1)?.index ?? -1;
  const previousRows = useRef(rows);

  // Before paint, moves the scroll position by the rows inserted above the first visible row, found
  // by id in the new rows. At the top, or with the setup card above the list still on screen, new
  // rows just appear there. Appended pages and patched rows leave its index, and so the scroll
  // position, unchanged.
  useLayoutEffect(() => {
    const previous = previousRows.current;
    previousRows.current = rows;
    if (scrollElement === null || scrollElement.scrollTop <= 0) {
      return;
    }
    const oldIndex = Math.floor((scrollElement.scrollTop - scrollMargin) / ROW_HEIGHT);
    const anchor = previous[oldIndex];
    if (anchor === undefined) {
      return;
    }
    const newIndex = rows.findIndex((row) => row.id === anchor.id);
    if (newIndex !== -1 && newIndex !== oldIndex) {
      scrollElement.scrollTop += (newIndex - oldIndex) * ROW_HEIGHT;
    }
  }, [rows, scrollElement, scrollMargin]);

  // Not from the previous cutoff's rows shown while the list loads again: their pages are not the
  // query's own.
  useEffect(() => {
    if (
      hasNextPage &&
      !isFetchingNextPage &&
      !isPlaceholderData &&
      lastIndex >= rows.length - PREFETCH_ROWS
    ) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, isPlaceholderData, lastIndex, rows.length, fetchNextPage]);

  // A full swipe or a tap on the revealed option: shows the new state at once in every cached list,
  // closes the row and writes it. A failed write puts the row back, silently.
  const toggleRead = async (target: EventTarget, id: number, read: boolean) => {
    patchArticleInLists(queryClient, id, { isRead: read });
    void slidingRow(target)?.close();
    void impactLight();
    try {
      await setArticleRead(id, read);
    } catch {
      patchArticleInLists(queryClient, id, { isRead: !read });
      return;
    }
    void refreshCategoryCounts(queryClient);
  };
  const toggleSaved = async (target: EventTarget, id: number, saved: boolean) => {
    patchArticleInLists(queryClient, id, { isStarred: saved });
    void slidingRow(target)?.close();
    void impactLight();
    try {
      await setArticleSaved(id, saved);
    } catch {
      patchArticleInLists(queryClient, id, { isStarred: !saved });
    }
  };

  const empty = data !== undefined && !isPlaceholderData ? emptyState(rows.length) : null;
  if (empty !== null) {
    return empty;
  }

  const now = Date.now();
  return (
    <ul
      className="reading-list"
      style={{ height: virtualizer.getTotalSize() }}
      onTouchStartCapture={(event: TouchEvent) =>
        guardEdgeZone(event.target, event.touches[0].clientX)
      }
      onMouseDownCapture={(event: MouseEvent) => guardEdgeZone(event.target, event.clientX)}
    >
      {items.map((item) => {
        const row = rows[item.index];
        return (
          <li
            key={item.key}
            className={row.isRead ? 'reading-row reading-row--read' : 'reading-row'}
            style={{ transform: `translateY(${item.start - scrollMargin}px)` }}
          >
            <IonItemSliding className="reading-row-sliding">
              <IonItemOptions
                side="start"
                onIonSwipe={(event) => void toggleSaved(event.target, row.id, !row.isStarred)}
              >
                <IonItemOption
                  className="reading-row-option"
                  color="primary"
                  expandable
                  onClick={(event) => void toggleSaved(event.target, row.id, !row.isStarred)}
                >
                  <IonIcon
                    slot="top"
                    icon={row.isStarred ? bookmark : bookmarkOutline}
                    aria-hidden="true"
                  />
                  {row.isStarred ? swipe.unsave : swipe.save}
                </IonItemOption>
              </IonItemOptions>
              <IonItem className="reading-row-item" lines="none">
                <button
                  type="button"
                  className="reading-row-hit"
                  onClick={() => {
                    patchArticleInLists(queryClient, row.id, { isRead: true });
                    // Next and Previous in the reader walk this list as it is now.
                    setReaderContext({
                      view,
                      order,
                      unreadOnly: view.kind === 'saved' ? false : unreadOnly,
                      since,
                    });
                    onOpenArticle();
                    router.push(readerPath(view, row.id));
                  }}
                >
                  {/* Spans, as a button holds only phrasing content; the CSS lays them out as blocks. */}
                  <span className="reading-row-text">
                    <span className="reading-row-title">{row.title}</span>
                    <span className="reading-row-meta">
                      {row.feedFavicon?.startsWith('data:image/') ? (
                        <img
                          className="reading-row-favicon"
                          src={row.feedFavicon}
                          alt={DECORATIVE}
                          aria-hidden="true"
                        />
                      ) : (
                        <IonIcon
                          className="reading-row-favicon"
                          icon={logoRss}
                          color="medium"
                          aria-hidden="true"
                        />
                      )}
                      <span className="reading-row-source">{row.feedTitle}</span>
                      {row.publishedAt !== null && (
                        <time
                          className="reading-row-time"
                          dateTime={new Date(row.publishedAt).toISOString()}
                        >
                          {/* The narrow form on screen ("3h ago"), the long one for screen readers. */}
                          <span aria-hidden="true">
                            {formatShortRelativeTime(row.publishedAt, now)}
                          </span>
                          <span className="reading-row-hidden">
                            {formatRelativeTime(row.publishedAt, now)}
                          </span>
                        </time>
                      )}
                      {row.isStarred && (
                        <IonIcon className="reading-row-saved" icon={bookmark} aria-hidden="true" />
                      )}
                      {/* The category tag (AI-01): the short name on screen, the full one in the
                          row's name. Empty, at zero width, while the article has no known category. */}
                      <span className="reading-row-category" data-slot="category">
                        {isCategoryKey(row.categoryKey) && (
                          <>
                            <span aria-hidden="true">
                              {strings.categoriesShort[row.categoryKey]}
                            </span>
                            <span className="reading-row-hidden">
                              {strings.categories[row.categoryKey]}
                            </span>
                          </>
                        )}
                      </span>
                    </span>
                  </span>
                  <RowThumbnail imageUrl={row.imageUrl} autoLoad={autoLoad} />
                  {row.isStarred && (
                    <span className="reading-row-hidden">{strings.readingList.row.saved}</span>
                  )}
                  {row.isRead && (
                    <span className="reading-row-hidden">{strings.readingList.row.read}</span>
                  )}
                </button>
              </IonItem>
              <IonItemOptions
                side="end"
                onIonSwipe={(event) => void toggleRead(event.target, row.id, !row.isRead)}
              >
                <IonItemOption
                  className="reading-row-option"
                  color="medium"
                  expandable
                  onClick={(event) => void toggleRead(event.target, row.id, !row.isRead)}
                >
                  <IonIcon
                    slot="top"
                    icon={row.isRead ? mailUnreadOutline : mailOpenOutline}
                    aria-hidden="true"
                  />
                  {row.isRead ? swipe.markUnread : swipe.markRead}
                </IonItemOption>
              </IonItemOptions>
            </IonItemSliding>
          </li>
        );
      })}
    </ul>
  );
}
