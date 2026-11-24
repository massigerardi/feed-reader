import {
  IonButton,
  IonButtons,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPopover,
  IonRadio,
  IonRadioGroup,
} from '@ionic/react';
import { checkmarkDoneOutline, ellipsisVertical } from 'ionicons/icons';
import { useState } from 'react';
import type { ReadingOrder } from '../../services/articles';
import { strings } from '../strings';
import './ReadingOrderMenu.css';

type Props = {
  order: ReadingOrder;
  onChange: (order: ReadingOrder) => void;
  // Called each time the menu opens.
  onOpen?: () => void;
  // Mark all as read for the list's view; left out where the list has no such action.
  markAllRead?: { disabled: boolean; onClick: () => void };
};

// The top-bar ⋮ overflow menu of the reading list, with the sort order as a radio choice and,
// below a divider, Mark all as read. Any choice closes the menu.
export function ReadingOrderMenu({ order, onChange, onOpen, markAllRead }: Props) {
  // The click that opened the menu, which anchors the popover; null while it is closed.
  const [opener, setOpener] = useState<MouseEvent | null>(null);

  return (
    <IonButtons slot="end">
      <IonButton
        aria-label={strings.readingList.moreOptions}
        onClick={(event) => {
          setOpener(event.nativeEvent);
          onOpen?.();
        }}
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
            {markAllRead !== undefined && (
              <>
                <hr className="reading-menu-divider" />
                <IonItem button disabled={markAllRead.disabled} onClick={markAllRead.onClick}>
                  <IonIcon slot="start" icon={checkmarkDoneOutline} aria-hidden="true" />
                  <IonLabel>{strings.readingList.markAllRead}</IonLabel>
                </IonItem>
              </>
            )}
          </IonList>
        </IonContent>
      </IonPopover>
    </IonButtons>
  );
}
