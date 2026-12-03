import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonPage,
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
  type RefresherCustomEvent,
  useIonViewWillEnter,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import type { CategoryKey } from '../../core';
import {
  type ArticleView,
  type ReadingOrder,
  setReadingOrder,
  setUnreadOnly,
} from '../../services/articles';
import { useAnalysisStatus } from '../analysisStatus';
import { pickListEmptyState } from '../emptyStateKind';
import { useFeeds } from '../feedsQuery';
import { useOpmlImport } from '../opml/useOpml';
import {
  READING_ORDER_QUERY_KEY,
  UNREAD_ONLY_QUERY_KEY,
  useCategoryCounts,
  useReadingOrder,
  useUnreadOnly,
} from '../readingListQuery';
import { useAutoRefreshing, useRefreshesDone } from '../refreshStatus';
import { strings } from '../strings';
import { useRefreshAll } from '../useRefreshAll';
import { AddFeedSheet } from './AddFeedSheet';
import { AiSetupCard } from './AiSetupCard';
import { AnalysisStatusSlot } from './AnalysisStatusSlot';
import { CategoryChips } from './CategoryChips';
import { ListEmptyState } from './ListEmptyState';
import { ListMenu } from './ListMenu';
import { ReadingList } from './ReadingList';
import { SettingsButton } from './SettingsButton';
import './ReadingListPage.css';

type Props = {
  // The articles the page lists under its ⋮ menu, or null for none: `unlisted` shows instead.
  view: ArticleView | null;
  // Shown in place of the menu and the list while `view` is null, such as Feed not found.
  unlisted?: ReactElement;
  title?: string;
  // Where Back goes when the page was opened directly; without it the page has no Back button.
  backHref?: string;
  // Opens the listed feed's settings from the ⋮ menu; only a feed's list gives it.
  onFeedSettings?: () => void;
  // The category chip row's selection; only the List tab gives it.
  categories?: { selected: CategoryKey | null; onSelect: (next: CategoryKey | null) => void };
};

// A reading-list page: the List tab (All) and a feed's list. It shows the view's list once a feed
// exists, otherwise the first-run state; an empty list shows All caught up or No articles yet.
// Pulling down refreshes every feed, on any of them. The header holds the analysis status slot
// under the toolbar, with the auto-refresh progress bar along its lower edge.
export function ReadingListPage({
  view,
  unlisted,
  title,
  backHref,
  onFeedSettings,
  categories,
}: Props) {
  const [adding, setAdding] = useState(false);
  const { data: feeds } = useFeeds();
  const { data: order } = useReadingOrder();
  const { data: unreadOnly } = useUnreadOnly();
  const queryClient = useQueryClient();
  const contentRef = useRef<HTMLIonContentElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  // The setup card's height above the list, 0 without it.
  const [setupCardHeight, setSetupCardHeight] = useState(0);
  const hasFeeds = feeds !== undefined && feeds.length > 0;
  const refresh = useRefreshAll();
  const importFromFile = useOpmlImport();
  const autoRefreshing = useAutoRefreshing();
  const { pending: analysisPending } = useAnalysisStatus();
  const { data: categoryCounts } = useCategoryCounts(view?.kind === 'category');
  // When the list was loaded. With Unread only on, articles read since then keep their rows,
  // dimmed, until the list loads again: after a toggle, a sort change, a completed refresh or a
  // return from another page that is not the reader (D-13).
  const [since, setSince] = useState(Date.now);
  // Set when a row opens the reader, so coming back from it keeps the list as it is. It starts set
  // because the first view-enter is the page's first load.
  const keepOnEnter = useRef(true);
  const refreshesDone = useRefreshesDone();
  const seenRefreshesDone = useRef(refreshesDone);

  useEffect(() => {
    void contentRef.current?.getScrollElement().then(setScrollElement);
  }, []);

  // The status slot grows or shrinks the header, which moves the content's top by the same amount.
  // Scrolled down, the rows on screen stay where they are; at the top they move with it (A-8). A
  // ResizeObserver runs after layout and before paint. While the page is hidden (another tab, or
  // the reader over it) the header has no box: that is no change. A slot that came or went
  // meanwhile is made up for when the page shows again, from where the list was last seen.
  const headerRef = useRef<HTMLIonHeaderElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (header === null || scrollElement === null) {
      return;
    }
    const shown = () => header.getClientRects().length > 0;
    let last: number | null = null;
    let seenTop = scrollElement.scrollTop;
    let hidden = false;
    const onScroll = () => {
      if (shown()) {
        seenTop = scrollElement.scrollTop;
      }
    };
    const observer = new ResizeObserver(() => {
      if (!shown()) {
        hidden = true;
        return;
      }
      const height = header.offsetHeight;
      const top = hidden ? seenTop : scrollElement.scrollTop;
      hidden = false;
      if (last !== null && height !== last && top > 0) {
        scrollElement.scrollTop = top + height - last;
        seenTop = scrollElement.scrollTop;
      }
      last = height;
    });
    observer.observe(header);
    scrollElement.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      scrollElement.removeEventListener('scroll', onScroll);
    };
  }, [scrollElement]);

  useIonViewWillEnter(() => {
    if (keepOnEnter.current) {
      keepOnEnter.current = false;
    } else {
      setSince(Date.now());
    }
  });

  useEffect(() => {
    if (refreshesDone !== seenRefreshesDone.current) {
      seenRefreshesDone.current = refreshesDone;
      setSince(Date.now());
    }
  }, [refreshesDone]);

  // Shows the list in the new order from the top, and remembers the choice.
  const changeOrder = async (next: ReadingOrder) => {
    if (next === order) {
      return;
    }
    await contentRef.current?.scrollToTop(0);
    setSince(Date.now());
    queryClient.setQueryData(READING_ORDER_QUERY_KEY, next);
    await setReadingOrder(next);
  };

  // Shows the list with or without read articles from the top, and remembers the choice. The
  // choice applies at once; a failed write leaves it for this session only.
  const changeUnreadOnly = async (next: boolean) => {
    await contentRef.current?.scrollToTop(0);
    setSince(Date.now());
    queryClient.setQueryData(UNREAD_ONLY_QUERY_KEY, next);
    try {
      await setUnreadOnly(next);
    } catch {
      // Nothing to show.
    }
  };

  const pullToRefresh = async (event: RefresherCustomEvent) => {
    await refresh('pull');
    event.detail.complete();
  };

  // Lists the chosen category, or All, from the top with a fresh cutoff (A-5).
  const selectCategory = async (next: CategoryKey | null) => {
    await contentRef.current?.scrollToTop(0);
    setSince(Date.now());
    categories?.onSelect(next);
  };

  // The empty state for these counts, or null when the list shows its rows.
  const emptyState = (
    feedCount: number,
    rowCount: number,
    unreadOnly: boolean,
  ): ReactElement | null => {
    const category =
      view?.kind === 'category'
        ? {
            total: categoryCounts?.byCategory.get(view.category)?.total ?? 0,
            pending: analysisPending,
          }
        : null;
    const kind = pickListEmptyState({ feedCount, rowCount, unreadOnly, category });
    return kind === null ? null : (
      <ListEmptyState
        kind={kind}
        categoryName={view?.kind === 'category' ? strings.categories[view.category] : ''}
        onAddFeed={() => setAdding(true)}
        onImportOpml={() => void importFromFile()}
        onShowRead={() => void changeUnreadOnly(false)}
        onShowAll={() => void selectCategory(null)}
      />
    );
  };

  const listed = view !== null && hasFeeds && order !== undefined && unreadOnly !== undefined;

  return (
    <IonPage>
      <IonHeader ref={headerRef}>
        <IonToolbar>
          {backHref !== undefined && (
            <IonButtons slot="start">
              <IonBackButton text={strings.common.back} defaultHref={backHref} />
            </IonButtons>
          )}
          {title !== undefined && <IonTitle>{title}</IonTitle>}
          {backHref === undefined && <SettingsButton />}
          {listed && (
            <ListMenu
              view={view}
              order={order}
              unreadOnly={unreadOnly}
              onChangeOrder={(next) => void changeOrder(next)}
              onChangeUnreadOnly={(on) => void changeUnreadOnly(on)}
              onFeedSettings={onFeedSettings}
            />
          )}
        </IonToolbar>
        {categories !== undefined && (
          <CategoryChips
            selected={categories.selected}
            onSelect={(next) => void selectCategory(next)}
          />
        )}
        <AnalysisStatusSlot />
        {autoRefreshing && (
          <div className="reading-list-progress">
            <IonProgressBar type="indeterminate" />
          </div>
        )}
      </IonHeader>
      <IonContent ref={contentRef}>
        <IonRefresher slot="fixed" onIonRefresh={pullToRefresh}>
          <IonRefresherContent />
        </IonRefresher>
        {view === null && unlisted}
        {view !== null &&
          feeds?.length === 0 &&
          unreadOnly !== undefined &&
          emptyState(0, 0, unreadOnly)}
        {categories !== undefined && view?.kind === 'all' && (
          <AiSetupCard onHeightChange={setSetupCardHeight} />
        )}
        {listed && (
          <ReadingList
            view={view}
            order={order}
            unreadOnly={unreadOnly}
            since={since}
            onOpenArticle={() => {
              keepOnEnter.current = true;
            }}
            scrollElement={scrollElement}
            scrollMargin={setupCardHeight}
            emptyState={(rowCount) => emptyState(feeds.length, rowCount, unreadOnly)}
          />
        )}
      </IonContent>
      <AddFeedSheet isOpen={adding} onClose={() => setAdding(false)} />
    </IonPage>
  );
}
