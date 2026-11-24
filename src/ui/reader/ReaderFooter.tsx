import { IonButton, IonButtons, IonFooter, IonIcon, IonToolbar } from '@ionic/react';
import { bookmark, bookmarkOutline } from 'ionicons/icons';
import { strings } from '../strings';

type Props = {
  saved: boolean;
  onToggleSaved: () => void;
};

// The reader's bottom toolbar on the secondary surface (UI-SPEC "Footer toolbar"). For now it holds
// only slot 4: Save, or Remove from saved once the article is saved.
export function ReaderFooter({ saved, onToggleSaved }: Props) {
  return (
    <IonFooter className="reader-footer">
      <IonToolbar>
        <IonButtons slot="end">
          <IonButton
            className="reader-footer-button"
            aria-label={saved ? strings.reader.unsave : strings.reader.save}
            // A string: React gives custom elements a boolean as an empty or missing attribute.
            aria-pressed={saved ? 'true' : 'false'}
            color={saved ? 'primary' : undefined}
            onClick={onToggleSaved}
          >
            <IonIcon
              slot="icon-only"
              icon={saved ? bookmark : bookmarkOutline}
              aria-hidden="true"
            />
          </IonButton>
        </IonButtons>
      </IonToolbar>
    </IonFooter>
  );
}
