import { IonContent, IonHeader, IonPage, IonTitle, IonToolbar } from '@ionic/react';
import { strings } from '../strings';

export function Home() {
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.app.name}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent />
    </IonPage>
  );
}
