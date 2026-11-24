import {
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
import { AddFeedSheet } from '../components/AddFeedSheet';
import { EmptyState } from '../components/EmptyState';
import { FirstRunEmptyState } from '../components/FirstRunEmptyState';
import { ReadingList } from '../components/ReadingList';
import { ReadingOrderMenu } from '../components/ReadingOrderMenu';
import { pickListEmptyState } from '../emptyStateKind';
import { useFeeds } from '../feedsQuery';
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

// The List tab shows every feed's articles.
const VIEW: ArticleView = { kind: 'all' };

// The List tab: the reading list once a feed exists, otherwise the first-run state; an empty list
// shows All caught up or No articles yet. Pulling down refreshes every feed, on any of them.
export function Home() {
  const [adding, setAdding] = useState(false);
  const { data: feeds } = useFeeds();
  const { data: order } = useReadingOrder();
  const { data: unreadOnly } = useUnreadOnly();
  const queryClient = useQueryClient();
  const contentRef = useRef<HTMLIonContentElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const hasFeeds = feeds !== undefined && feeds.length > 0;
  const refresh = useRefreshAll();
  const autoRefreshing = useAutoRefreshing();
  const toast = useAppToast();
  const unreadCount = useUnreadCount(VIEW);
  // When the list was loaded. With Unread only on, articles read since then keep their rows,
  // dimmed, until the list loads again: after a toggle, a sort change, a completed refresh or a
  // return from another tab (D-13).
  const [since, setSince] = useState(Date.now);
  // Set when a row opens the reader, so coming back from it keeps the list as it is. It starts set
  // because the first view-enter is the page's first load.
  const keepOnEnter = useRef(true);
  const refreshesDone = useRefreshesDone();
  const seenRefreshesDone = useRef(refreshesDone);

  useEffect(() => {
    void contentRef.current?.getScrollElement().then(setScrollElement);
  }, []);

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

  // Marks every unread article in the view read and dims the rows in place. Undo marks exactly
  // those articles unread again. A failed write changes no row and offers no Undo.
  const markAllRead = async () => {
    let ids: number[];
    try {
      ids = await markAllReadInView(VIEW);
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
        return <FirstRunEmptyState onAddFeed={() => setAdding(true)} />;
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

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.app.name}</IonTitle>
          {hasFeeds && order !== undefined && unreadOnly !== undefined && (
            <ReadingOrderMenu
              order={order}
              onChange={changeOrder}
              // Re-read on every open: articles opened, refreshed or undone since change the count.
              onOpen={() => void unreadCount.refetch()}
              unreadOnly={{ checked: unreadOnly, onChange: (on) => void changeUnreadOnly(on) }}
              markAllRead={{
                // Unknown while it is being read, so a stale count is never acted on.
                disabled: unreadCount.isFetching || (unreadCount.data ?? 0) === 0,
                onClick: () => void markAllRead(),
              }}
            />
          )}
          {autoRefreshing && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent ref={contentRef}>
        <IonRefresher slot="fixed" onIonRefresh={pullToRefresh}>
          <IonRefresherContent />
        </IonRefresher>
        {feeds?.length === 0 && unreadOnly !== undefined && emptyState(0, 0, unreadOnly)}
        {hasFeeds && order !== undefined && unreadOnly !== undefined && (
          <ReadingList
            view={VIEW}
            tab="list"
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
