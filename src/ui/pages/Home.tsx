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
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { type ReadingOrder, setReadingOrder } from '../../services/articles';
import { AddFeedSheet } from '../components/AddFeedSheet';
import { NoFeeds } from '../components/NoFeeds';
import { ReadingList } from '../components/ReadingList';
import { ReadingOrderMenu } from '../components/ReadingOrderMenu';
import { useFeeds } from '../feedsQuery';
import { READING_ORDER_QUERY_KEY, useReadingOrder } from '../readingListQuery';
import { useAutoRefreshing } from '../refreshStatus';
import { strings } from '../strings';
import { useRefreshAll } from '../useRefreshAll';

// The List tab: the reading list once a feed exists, otherwise a prompt to add one. Pulling down
// refreshes every feed, on either.
export function Home() {
  const [adding, setAdding] = useState(false);
  const { data: feeds } = useFeeds();
  const { data: order } = useReadingOrder();
  const queryClient = useQueryClient();
  const contentRef = useRef<HTMLIonContentElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const hasFeeds = feeds !== undefined && feeds.length > 0;
  const refresh = useRefreshAll();
  const autoRefreshing = useAutoRefreshing();

  useEffect(() => {
    void contentRef.current?.getScrollElement().then(setScrollElement);
  }, []);

  // Shows the list in the new order from the top, and remembers the choice.
  const changeOrder = async (next: ReadingOrder) => {
    if (next === order) {
      return;
    }
    await contentRef.current?.scrollToTop(0);
    queryClient.setQueryData(READING_ORDER_QUERY_KEY, next);
    await setReadingOrder(next);
  };

  const pullToRefresh = async (event: RefresherCustomEvent) => {
    await refresh('pull');
    event.detail.complete();
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.app.name}</IonTitle>
          {hasFeeds && order !== undefined && (
            <ReadingOrderMenu order={order} onChange={changeOrder} />
          )}
          {autoRefreshing && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent ref={contentRef}>
        <IonRefresher slot="fixed" onIonRefresh={pullToRefresh}>
          <IonRefresherContent />
        </IonRefresher>
        {feeds?.length === 0 && <NoFeeds onAdd={() => setAdding(true)} />}
        {hasFeeds && order !== undefined && (
          <ReadingList order={order} scrollElement={scrollElement} />
        )}
      </IonContent>
      <AddFeedSheet isOpen={adding} onClose={() => setAdding(false)} />
    </IonPage>
  );
}
