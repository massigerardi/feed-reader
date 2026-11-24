import {
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
  type RefresherCustomEvent,
} from '@ionic/react';
import { add, logoRss } from 'ionicons/icons';
import { useState } from 'react';
import { AddFeedSheet } from '../components/AddFeedSheet';
import { FirstRunEmptyState } from '../components/FirstRunEmptyState';
import { useFeeds } from '../feedsQuery';
import { useAutoRefreshing } from '../refreshStatus';
import { strings } from '../strings';
import { useRefreshAll } from '../useRefreshAll';
import './Feeds.css';

// The Feeds tab: the saved feeds, or the first-run state without any, and the add button. Pulling
// down refreshes every feed.
export function Feeds() {
  const [adding, setAdding] = useState(false);
  const { data: feeds } = useFeeds();
  const refresh = useRefreshAll();
  const autoRefreshing = useAutoRefreshing();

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
                <IonLabel>{feed.title}</IonLabel>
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
