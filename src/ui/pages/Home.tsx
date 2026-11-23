import { IonContent, IonHeader, IonPage, IonTitle, IonToolbar } from '@ionic/react';
import { en } from '../strings/en';

export function Home() {
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{en.appName}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent />
    </IonPage>
  );
}
