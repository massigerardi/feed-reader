import {
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
  type RefresherCustomEvent,
  useIonViewWillEnter,
} from '@ionic/react';
import { add, logoRss } from 'ionicons/icons';
import { useState } from 'react';
import { AddFeedSheet } from '../components/AddFeedSheet';
import { FirstRunEmptyState } from '../components/FirstRunEmptyState';
import { useFeeds } from '../feedsQuery';
import { useAutoRefreshing } from '../refreshStatus';
import { locale, plural, strings } from '../strings';
import { useRefreshAll } from '../useRefreshAll';
import './Feeds.css';

const countFormat = new Intl.NumberFormat(locale);

// The Feeds tab: the saved feeds with their unread counts, or the first-run state without any, and
// the add button. Pulling down refreshes every feed. The counts are read again each time the tab is
// entered, since reading elsewhere changes them while the tab stays mounted.
export function Feeds() {
  const [adding, setAdding] = useState(false);
  const { data: feeds, refetch } = useFeeds();
  const refresh = useRefreshAll();
  const autoRefreshing = useAutoRefreshing();

  useIonViewWillEnter(() => {
    void refetch();
  });

  const pullToRefresh = async (event: RefresherCustomEvent) => {
    await refresh('pull');
    event.detail.complete();
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.feeds.title}</IonTitle>
          {autoRefreshing && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonRefresher slot="fixed" onIonRefresh={pullToRefresh}>
          <IonRefresherContent />
        </IonRefresher>
        {feeds?.length === 0 && <FirstRunEmptyState onAddFeed={() => setAdding(true)} />}
        {feeds !== undefined && feeds.length > 0 && (
          <IonList>
            {feeds.map((feed) => (
              <IonItem key={feed.id}>
                {feed.favicon !== null ? (
                  // Decorative next to the title, so hidden from screen readers.
                  <img
                    className="feed-favicon"
                    slot="start"
                    src={feed.favicon}
                    alt={feed.title}
                    aria-hidden="true"
                  />
                ) : (
                  <IonIcon icon={logoRss} slot="start" color="medium" aria-hidden="true" />
                )}
                <IonLabel className="feed-title">{feed.title}</IonLabel>
                {feed.unreadCount > 0 && (
                  <>
                    <span className="feed-row-hidden">
                      {plural(strings.feeds.row.unread, feed.unreadCount)}
                    </span>
                    <IonNote
                      className="feed-unread-count"
                      slot="end"
                      color="medium"
                      aria-hidden="true"
                    >
                      {countFormat.format(feed.unreadCount)}
                    </IonNote>
                  </>
                )}
              </IonItem>
            ))}
          </IonList>
        )}
        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton aria-label={strings.feeds.addButton} onClick={() => setAdding(true)}>
            <IonIcon icon={add} aria-hidden="true" />
          </IonFabButton>
        </IonFab>
      </IonContent>
      <AddFeedSheet isOpen={adding} onClose={() => setAdding(false)} />
    </IonPage>
  );
}
