import { IonButton, IonButtons, IonIcon, useIonRouter } from '@ionic/react';
import { settingsOutline } from 'ionicons/icons';
import { strings } from '../strings';
import { SETTINGS_PATH } from '../tabBar';

// The gear at the end of every tab root's header, before its ⋮, which opens Settings.
export function SettingsButton() {
  const router = useIonRouter();
  return (
    <IonButtons slot="end">
      <IonButton aria-label={strings.common.settings} onClick={() => router.push(SETTINGS_PATH)}>
        <IonIcon slot="icon-only" icon={settingsOutline} aria-hidden="true" />
      </IonButton>
    </IonButtons>
  );
}
