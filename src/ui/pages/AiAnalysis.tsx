import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonTitle,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import type { AiBackend } from '../../services/analysis';
import { useEffectiveBackend, useSetAiBackend } from '../aiQuery';
import { strings } from '../strings';
import { AI_CONNECT_PATH, SETTINGS_PATH } from '../tabBar';
import { useAppToast } from '../useAppToast';
import './AiAnalysis.css';

// The AI analysis page (UI-SPEC "AI analysis page", E7): the backend picker, No AI first and the
// default. Own API key shows only with a saved connection; without one, choosing it opens the
// connect page and stores nothing. With one, a switch applies at once both ways, keeping the
// connection, the key and every stored category.
export function AiAnalysis() {
  const router = useIonRouter();
  const toast = useAppToast();
  const { backend, connection } = useEffectiveBackend();
  const setBackend = useSetAiBackend();
  const copy = strings.ai.backend;

  const choose = async (group: HTMLIonRadioGroupElement, next: AiBackend) => {
    if (backend === undefined || next === backend) {
      return;
    }
    if (next === 'own-key' && connection === null) {
      // The group has already moved to the tapped radio: put it back on No AI. A failed write
      // below does the same.
      group.value = backend;
      router.push(AI_CONNECT_PATH);
      return;
    }
    if (!(await setBackend(next))) {
      group.value = backend;
      await toast({ message: strings.ai.saveFailed });
    }
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text={strings.common.back} defaultHref={SETTINGS_PATH} />
          </IonButtons>
          <IonTitle>{strings.ai.title}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonList className="ai-analysis-list" lines="none">
          {/* The header sits inside the group, so Ionic names the group after it on every render. */}
          <IonRadioGroup
            name="ai-backend"
            value={backend}
            onIonChange={(event) => void choose(event.target, event.detail.value as AiBackend)}
          >
            <IonListHeader>
              <IonLabel>{copy.header}</IonLabel>
            </IonListHeader>
            <IonItem>
              <IonRadio className="ai-backend-option" value="none" justify="space-between">
                <span className="ai-backend-name">{copy.none}</span>
                <span className="ai-backend-help">{copy.noneHelp}</span>
              </IonRadio>
            </IonItem>
            <IonItem>
              <IonRadio className="ai-backend-option" value="own-key" justify="space-between">
                <span className="ai-backend-name">{copy.ownKey}</span>
                <span className="ai-backend-help">{copy.ownKeyHelp}</span>
              </IonRadio>
            </IonItem>
          </IonRadioGroup>
        </IonList>
      </IonContent>
    </IonPage>
  );
}
