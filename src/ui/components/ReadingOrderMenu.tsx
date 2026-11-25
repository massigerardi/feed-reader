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
  IonToggle,
} from '@ionic/react';
import { checkmarkDoneOutline, ellipsisVertical, settingsOutline } from 'ionicons/icons';
import { useState } from 'react';
import type { ReadingOrder } from '../../services/articles';
import { strings } from '../strings';
import './ReadingOrderMenu.css';

type Props = {
  order: ReadingOrder;
  onChange: (order: ReadingOrder) => void;
  // Called each time the menu opens.
  onOpen?: () => void;
  // The Unread only switch; left out where the list has no such filter.
  unreadOnly?: { checked: boolean; onChange: (on: boolean) => void };
  // Mark all as read for the list's view; left out where the list has no such action.
  markAllRead?: { disabled: boolean; onClick: () => void };
  // Opens the feed's settings; only a feed's list has it.
  onFeedSettings?: () => void;
};

// The top-bar ⋮ overflow menu of the reading list, with the sort order as a radio choice and,
// below a divider, the Unread only switch, Mark all as read and, on a feed's list, Feed settings. A
// sort choice, Mark all as read and Feed settings close the menu; the switch leaves it open.
export function ReadingOrderMenu({
  order,
  onChange,
  onOpen,
  unreadOnly,
  markAllRead,
  onFeedSettings,
}: Props) {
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
      <IonPopover isOpen={opener !== null} event={opener} onDidDismiss={() => setOpener(null)}>
        <IonContent>
          <IonList lines="none">
            <IonRadioGroup
              value={order}
              onIonChange={(event) => onChange(event.detail.value as ReadingOrder)}
              // Any tap on a sort choice closes the menu, the current one too.
              onClick={() => setOpener(null)}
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
            {(unreadOnly !== undefined ||
              markAllRead !== undefined ||
              onFeedSettings !== undefined) && <hr className="reading-menu-divider" />}
            {unreadOnly !== undefined && (
              <IonItem>
                <IonToggle
                  checked={unreadOnly.checked}
                  justify="space-between"
                  onIonChange={(event) => unreadOnly.onChange(event.detail.checked)}
                >
                  {strings.readingList.unreadOnly}
                </IonToggle>
              </IonItem>
            )}
            {markAllRead !== undefined && (
              <IonItem
                button
                disabled={markAllRead.disabled}
                onClick={() => {
                  setOpener(null);
                  markAllRead.onClick();
                }}
              >
                <IonIcon slot="start" icon={checkmarkDoneOutline} aria-hidden="true" />
                <IonLabel>{strings.readingList.markAllRead}</IonLabel>
              </IonItem>
            )}
            {onFeedSettings !== undefined && (
              <IonItem
                button
                onClick={() => {
                  setOpener(null);
                  onFeedSettings();
                }}
              >
                <IonIcon slot="start" icon={settingsOutline} aria-hidden="true" />
                <IonLabel>{strings.readingList.feedSettings}</IonLabel>
              </IonItem>
            )}
          </IonList>
        </IonContent>
      </IonPopover>
    </IonButtons>
  );
}
