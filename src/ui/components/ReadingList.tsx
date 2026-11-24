import { IonIcon, useIonRouter } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { bookmark } from 'ionicons/icons';
import { type ReactElement, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ArticleView, ReadingOrder } from '../../services/articles';
import { patchArticleInLists } from '../readingListCache';
import { useReadingList } from '../readingListQuery';
import { formatRelativeTime } from '../relativeTime';
import { strings } from '../strings';
import { type ReaderTab, readerPath } from '../tabBar';
import './ReadingList.css';

// Keep in sync with .reading-row's height in ReadingList.css: about 7 rows on a 412×915 screen.
const ROW_HEIGHT = 112;
// Load the next page while this many loaded rows are still below the viewport.
const PREFETCH_ROWS = 20;

type Props = {
  view: ArticleView;
  // The tab the list is on, which the reader opens inside.
  tab: ReaderTab;
  order: ReadingOrder;
  // Only unread articles and those read since `since`, when the list was loaded.
  unreadOnly: boolean;
  since: number;
  // Called as a row opens its article in the reader.
  onOpenArticle: () => void;
  // IonContent's scroll element, which the virtualizer listens to.
  scrollElement: HTMLElement | null;
  // What to show instead of the rows, given how many rows the list loaded, or null for the rows.
  // Asked only once the query's own first page has loaded: never while the list loads, nor while
  // the previous cutoff's rows stand in for it.
  emptyState: (rowCount: number) => ReactElement | null;
};

// The view's articles, paged from SQLite as the user scrolls. Only the rows near the
// viewport are in the DOM. A tap on a row opens the article in the reader and dims the row in
// place, without refetching the list, also with Unread only on. Rows inserted above a scrolled list keep the rows on screen
// where they are (UI-SPEC I-7).
export function ReadingList({
  view,
  tab,
  order,
  unreadOnly,
  since,
  onOpenArticle,
  scrollElement,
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
  });
  const items = virtualizer.getVirtualItems();
  const lastIndex = items.at(-1)?.index ?? -1;
  const previousRows = useRef(rows);

  // Before paint, moves the scroll position by the rows inserted above the first visible row, found
  // by id in the new rows. At the top, new rows just appear there. Appended pages and patched rows
  // leave its index, and so the scroll position, unchanged.
  useLayoutEffect(() => {
    const previous = previousRows.current;
    previousRows.current = rows;
    if (scrollElement === null || scrollElement.scrollTop <= 0) {
      return;
    }
    const oldIndex = Math.floor(scrollElement.scrollTop / ROW_HEIGHT);
    const anchor = previous[oldIndex];
    if (anchor === undefined) {
      return;
    }
    const newIndex = rows.findIndex((row) => row.id === anchor.id);
    if (newIndex !== -1 && newIndex !== oldIndex) {
      scrollElement.scrollTop += (newIndex - oldIndex) * ROW_HEIGHT;
    }
  }, [rows, scrollElement]);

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

  const empty = data !== undefined && !isPlaceholderData ? emptyState(rows.length) : null;
  if (empty !== null) {
    return empty;
  }

  const now = Date.now();
  return (
    <ul className="reading-list" style={{ height: virtualizer.getTotalSize() }}>
      {items.map((item) => {
        const row = rows[item.index];
        return (
          <li
            key={item.key}
            className={row.isRead ? 'reading-row reading-row--read' : 'reading-row'}
            style={{ transform: `translateY(${item.start}px)` }}
          >
            <button
              type="button"
              className="reading-row-hit"
              onClick={() => {
                patchArticleInLists(queryClient, row.id, { isRead: true });
                onOpenArticle();
                router.push(readerPath(tab, row.id));
              }}
            >
              {/* Spans, as a button holds only phrasing content; the CSS lays them out as blocks. */}
              <span className="reading-row-title">{row.title}</span>
              <span className="reading-row-meta">
                <span className="reading-row-source">{row.feedTitle}</span>
                {row.publishedAt !== null && (
                  <time
                    className="reading-row-time"
                    dateTime={new Date(row.publishedAt).toISOString()}
                  >
                    {formatRelativeTime(row.publishedAt, now)}
                  </time>
                )}
                {row.isStarred && (
                  <IonIcon className="reading-row-saved" icon={bookmark} aria-hidden="true" />
                )}
              </span>
              {row.isStarred && (
                <span className="reading-row-hidden">{strings.readingList.row.saved}</span>
              )}
              {row.isRead && (
                <span className="reading-row-hidden">{strings.readingList.row.read}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
