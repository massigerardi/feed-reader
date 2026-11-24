import { useIonRouter } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useMemo } from 'react';
import type { ReadingOrder } from '../../services/articles';
import { patchArticleInLists } from '../readingListCache';
import { useReadingList } from '../readingListQuery';
import { formatRelativeTime } from '../relativeTime';
import { strings } from '../strings';
import { readerPath } from '../tabBar';
import './ReadingList.css';

// Keep in sync with .reading-row's height in ReadingList.css: about 7 rows on a 412×915 screen.
const ROW_HEIGHT = 112;
// Load the next page while this many loaded rows are still below the viewport.
const PREFETCH_ROWS = 20;

type Props = {
  order: ReadingOrder;
  // IonContent's scroll element, which the virtualizer listens to.
  scrollElement: HTMLElement | null;
};

// The non-filtered articles, paged from SQLite as the user scrolls. Only the rows near the
// viewport are in the DOM. A tap on a row opens the article in the reader and dims the row in
// place, without refetching the list.
export function ReadingList({ order, scrollElement }: Props) {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useReadingList(order);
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

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && lastIndex >= rows.length - PREFETCH_ROWS) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, lastIndex, rows.length, fetchNextPage]);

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
                router.push(readerPath(row.id));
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
              </span>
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
