import { IonContent, IonHeader, IonPage, IonTitle, IonToolbar } from '@ionic/react';
import { useState } from 'react';
import { AddFeedSheet } from '../components/AddFeedSheet';
import { NoFeeds } from '../components/NoFeeds';
import { useFeeds } from '../feedsQuery';
import { strings } from '../strings';

// The List tab. The reading list itself comes with LIST-01; for now it only prompts for a feed.
export function Home() {
  const [adding, setAdding] = useState(false);
  const { data: feeds } = useFeeds();

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.app.name}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>{feeds?.length === 0 && <NoFeeds onAdd={() => setAdding(true)} />}</IonContent>
      <AddFeedSheet isOpen={adding} onClose={() => setAdding(false)} />
    </IonPage>
  );
}
