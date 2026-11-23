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
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { add, logoRss } from 'ionicons/icons';
import { useState } from 'react';
import { AddFeedSheet } from '../components/AddFeedSheet';
import { NoFeeds } from '../components/NoFeeds';
import { useFeeds } from '../feedsQuery';
import { strings } from '../strings';
import './Feeds.css';

export function Feeds() {
  const [adding, setAdding] = useState(false);
  const { data: feeds } = useFeeds();

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.feeds.title}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {feeds?.length === 0 && <NoFeeds onAdd={() => setAdding(true)} />}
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
