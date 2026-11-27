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
import { checkmarkDoneCircleOutline, documentTextOutline } from 'ionicons/icons';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import {
  type ArticleView,
  markAllReadInView,
  type ReadingOrder,
  setReadingOrder,
  setUnreadOnly,
  undoMarkAllRead,
} from '../../services/articles';
import { pickListEmptyState } from '../emptyStateKind';
import { useFeeds } from '../feedsQuery';
import { useOpmlImport } from '../opml/useOpml';
import { patchArticlesInLists } from '../readingListCache';
import {
  READING_ORDER_QUERY_KEY,
  UNREAD_ONLY_QUERY_KEY,
  useReadingOrder,
  useUnreadCount,
  useUnreadOnly,
} from '../readingListQuery';
import { useAutoRefreshing, useRefreshesDone } from '../refreshStatus';
import { plural, strings } from '../strings';
import { TAB_BAR_ID } from '../tabBar';
import { useAppToast } from '../useAppToast';
import { useRefreshAll } from '../useRefreshAll';
import { AddFeedSheet } from './AddFeedSheet';
import { AnalysisStatusSlot } from './AnalysisStatusSlot';
import { EmptyState } from './EmptyState';
import { FirstRunEmptyState } from './FirstRunEmptyState';
import { ReadingList } from './ReadingList';
import { ReadingOrderMenu } from './ReadingOrderMenu';
import { SettingsButton } from './SettingsButton';
import './ReadingListPage.css';

type MenuProps = {
  view: ArticleView;
  order: ReadingOrder;
  unreadOnly: boolean;
  onChangeOrder: (order: ReadingOrder) => void;
  onChangeUnreadOnly: (on: boolean) => void;
  onFeedSettings?: () => void;
};

// The list's ⋮ menu: the sort order, Unread only, Mark all as read for the view, disabled while
// the view's unread count is unknown or 0, and Feed settings when the page gives it.
function ListMenu({
  view,
  order,
  unreadOnly,
  onChangeOrder,
  onChangeUnreadOnly,
  onFeedSettings,
}: MenuProps) {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const unreadCount = useUnreadCount(view);

  // Marks every unread article in the view read and dims the rows in place. Undo marks exactly
  // those articles unread again. A failed write changes no row and offers no Undo.
  const markAllRead = async () => {
    let ids: number[];
    try {
      ids = await markAllReadInView(view);
    } catch {
      await toast({ message: strings.readingList.markAllReadFailed, anchor: TAB_BAR_ID });
      return;
    }
    if (ids.length === 0) {
      return;
    }
    patchArticlesInLists(queryClient, new Set(ids), { isRead: true });
    await toast({
      message: plural(strings.readingList.markedAllRead, ids.length),
      anchor: TAB_BAR_ID,
      action: { text: strings.common.undo, handler: () => void undo(ids) },
    });
  };

  // A failed undo leaves the rows read, as they are in the database.
  const undo = async (ids: number[]) => {
    try {
      await undoMarkAllRead(ids);
    } catch {
      await toast({ message: strings.readingList.undoMarkAllReadFailed, anchor: TAB_BAR_ID });
      return;
    }
    patchArticlesInLists(queryClient, new Set(ids), { isRead: false });
  };

  return (
    <ReadingOrderMenu
      order={order}
      onChange={onChangeOrder}
      // Re-read on every open: articles opened, refreshed or undone since change the count.
      onOpen={() => void unreadCount.refetch()}
      unreadOnly={{ checked: unreadOnly, onChange: onChangeUnreadOnly }}
      markAllRead={{
        // Unknown while it is being read, so a stale count is never acted on.
        disabled: unreadCount.isFetching || (unreadCount.data ?? 0) === 0,
        onClick: () => void markAllRead(),
      }}
      onFeedSettings={onFeedSettings}
    />
  );
}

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
};

// A reading-list page: the List tab (All) and a feed's list. It shows the view's list once a feed
// exists, otherwise the first-run state; an empty list shows All caught up or No articles yet.
// Pulling down refreshes every feed, on any of them. The header holds the analysis status slot
// under the toolbar, with the auto-refresh progress bar along its lower edge.
export function ReadingListPage({ view, unlisted, title, backHref, onFeedSettings }: Props) {
  const [adding, setAdding] = useState(false);
  const { data: feeds } = useFeeds();
  const { data: order } = useReadingOrder();
  const { data: unreadOnly } = useUnreadOnly();
  const queryClient = useQueryClient();
  const contentRef = useRef<HTMLIonContentElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const hasFeeds = feeds !== undefined && feeds.length > 0;
  const refresh = useRefreshAll();
  const importFromFile = useOpmlImport();
  const autoRefreshing = useAutoRefreshing();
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

  // The empty state for these counts, or null when the list shows its rows.
  const emptyState = (
    feedCount: number,
    rowCount: number,
    unreadOnly: boolean,
  ): ReactElement | null => {
    const { allCaughtUp, noArticles } = strings.emptyStates;
    switch (pickListEmptyState({ feedCount, rowCount, unreadOnly })) {
      case 'firstRun':
        return (
          <FirstRunEmptyState
            onAddFeed={() => setAdding(true)}
            onImportOpml={() => void importFromFile()}
          />
        );
      case 'allCaughtUp':
        return (
          <EmptyState
            icon={checkmarkDoneCircleOutline}
            heading={allCaughtUp.heading}
            body={allCaughtUp.body}
            actions={[
              {
                label: allCaughtUp.showRead,
                onClick: () => void changeUnreadOnly(false),
                fill: 'outline',
              },
            ]}
          />
        );
      case 'noArticles':
        return (
          <EmptyState
            icon={documentTextOutline}
            heading={noArticles.heading}
            body={noArticles.body}
          />
        );
      case null:
        return null;
    }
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
            emptyState={(rowCount) => emptyState(feeds.length, rowCount, unreadOnly)}
          />
        )}
      </IonContent>
      <AddFeedSheet isOpen={adding} onClose={() => setAdding(false)} />
    </IonPage>
  );
}
