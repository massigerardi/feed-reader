import {
  IonContent,
  IonHeader,
  IonPage,
  IonProgressBar,
  IonTitle,
  IonToolbar,
  useIonViewWillEnter,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { bookmarkOutline } from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { type ArticleView, type ReadingOrder, setReadingOrder } from '../../services/articles';
import { EmptyState } from '../components/EmptyState';
import { ReadingList } from '../components/ReadingList';
import { ReadingOrderMenu } from '../components/ReadingOrderMenu';
import { SettingsButton } from '../components/SettingsButton';
import { READING_ORDER_QUERY_KEY, useReadingOrder } from '../readingListQuery';
import { useAutoRefreshing } from '../refreshStatus';
import { strings } from '../strings';

// The Saved tab shows the saved articles.
const VIEW: ArticleView = { kind: 'saved' };

// The Saved tab: every saved article, filtered or read ones too, in the list's sort order. An
// article unsaved while the list is shown keeps its row, without its bookmark, until the list loads
// again on the next entry from another tab (D-13).
export function Saved() {
  const { data: order } = useReadingOrder();
  const queryClient = useQueryClient();
  const contentRef = useRef<HTMLIonContentElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const autoRefreshing = useAutoRefreshing();
  // When the list was loaded; a new value loads it again.
  const [since, setSince] = useState(Date.now);
  // Set when a row opens the reader, so coming back from it keeps the list as it is. It starts set
  // because the first view-enter is the page's first load.
  const keepOnEnter = useRef(true);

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

  // Shows the list in the new order from the top, and remembers the choice for every list.
  const changeOrder = async (next: ReadingOrder) => {
    if (next === order) {
      return;
    }
    await contentRef.current?.scrollToTop(0);
    queryClient.setQueryData(READING_ORDER_QUERY_KEY, next);
    await setReadingOrder(next);
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.tabs.saved}</IonTitle>
          <SettingsButton />
          {order !== undefined && <ReadingOrderMenu order={order} onChange={changeOrder} />}
          {autoRefreshing && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent ref={contentRef}>
        {order !== undefined && (
          <ReadingList
            view={VIEW}
            order={order}
            unreadOnly={false}
            since={since}
            onOpenArticle={() => {
              keepOnEnter.current = true;
            }}
            scrollElement={scrollElement}
            scrollMargin={0}
            emptyState={(rowCount) =>
              rowCount === 0 ? (
                <EmptyState
                  icon={bookmarkOutline}
                  heading={strings.emptyStates.saved.heading}
                  body={strings.emptyStates.saved.body}
                />
              ) : null
            }
          />
        )}
      </IonContent>
    </IonPage>
  );
}
