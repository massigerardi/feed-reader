import { IonButton, IonText } from '@ionic/react';
import { strings } from '../strings';

type Props = {
  onAdd: () => void;
};

// The minimal empty state shown while no feed is saved, linking to the add-feed sheet.
export function NoFeeds({ onAdd }: Props) {
  return (
    <div className="ion-padding ion-text-center">
      <IonText color="medium">
        <p>{strings.feeds.empty}</p>
      </IonText>
      <IonButton onClick={onAdd}>{strings.feeds.addFirst}</IonButton>
    </div>
  );
}
