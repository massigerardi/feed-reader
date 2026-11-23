import {
  IonButton,
  IonButtons,
  IonContent,
  IonIcon,
  IonItem,
  IonList,
  IonPopover,
  IonRadio,
  IonRadioGroup,
} from '@ionic/react';
import { ellipsisVertical } from 'ionicons/icons';
import { useState } from 'react';
import type { ReadingOrder } from '../../services/articles';
import { strings } from '../strings';

type Props = {
  order: ReadingOrder;
  onChange: (order: ReadingOrder) => void;
};

// The top-bar ⋮ overflow menu of the reading list, with the sort order as a radio choice.
export function ReadingOrderMenu({ order, onChange }: Props) {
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
      <IonPopover
        isOpen={opener !== null}
        event={opener}
        dismissOnSelect
        onDidDismiss={() => setOpener(null)}
      >
        <IonContent>
          <IonList lines="none">
            <IonRadioGroup
              value={order}
              onIonChange={(event) => onChange(event.detail.value as ReadingOrder)}
            >
              <IonItem>
                <IonRadio value="newest" justify="space-between">
                  {strings.readingList.newestFirst}
                </IonRadio>
              </IonItem>
              <IonItem>
                <IonRadio value="oldest" justify="space-between">
                  {strings.readingList.oldestFirst}
                </IonRadio>
              </IonItem>
            </IonRadioGroup>
          </IonList>
        </IonContent>
      </IonPopover>
    </IonButtons>
  );
}
