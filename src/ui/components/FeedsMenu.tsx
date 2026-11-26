import {
  IonButton,
  IonButtons,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPopover,
} from '@ionic/react';
import { cloudDownloadOutline, ellipsisVertical, shareOutline } from 'ionicons/icons';
import { useState } from 'react';
import { strings } from '../strings';

type Props = {
  onImportOpml: () => void;
  onExportOpml: () => void;
  // Export OPML is disabled while the feeds load and when there are none.
  canExport: boolean;
};

// The Feeds tab's top-bar ⋮ overflow menu, with Import OPML and then Export OPML; each closes the
// menu.
export function FeedsMenu({ onImportOpml, onExportOpml, canExport }: Props) {
  // The click that opened the menu, which anchors the popover; null while it is closed.
  const [opener, setOpener] = useState<MouseEvent | null>(null);

  return (
    <IonButtons slot="end">
      <IonButton
        aria-label={strings.readingList.moreOptions}
        onClick={(event) => setOpener(event.nativeEvent)}
      >
        <IonIcon slot="icon-only" icon={ellipsisVertical} aria-hidden="true" />
      </IonButton>
      <IonPopover isOpen={opener !== null} event={opener} onDidDismiss={() => setOpener(null)}>
        <IonContent>
          <IonList lines="none">
            <IonItem
              button
              onClick={() => {
                setOpener(null);
                onImportOpml();
              }}
            >
              <IonIcon slot="start" icon={cloudDownloadOutline} aria-hidden="true" />
              <IonLabel>{strings.feeds.menu.importOpml}</IonLabel>
            </IonItem>
            <IonItem
              button
              disabled={!canExport}
              onClick={() => {
                setOpener(null);
                onExportOpml();
              }}
            >
              <IonIcon slot="start" icon={shareOutline} aria-hidden="true" />
              <IonLabel>{strings.feeds.menu.exportOpml}</IonLabel>
            </IonItem>
          </IonList>
        </IonContent>
      </IonPopover>
    </IonButtons>
  );
}
