import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonRouter,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { trashOutline } from 'ionicons/icons';
import { useId } from 'react';
import {
  type AiBackend,
  needsKey,
  removeAnalysisKey,
  type UsageFigures,
} from '../../services/analysis';
import {
  AI_BACKEND_QUERY_KEY,
  AI_CONNECTION_QUERY_KEY,
  AI_KEY_SAVED_QUERY_KEY,
  useAnalysisUsage,
  useEffectiveBackend,
  useSetAiBackend,
} from '../aiQuery';
import { format, formatNumber, strings } from '../strings';
import { AI_CONNECT_PATH, SETTINGS_PATH } from '../tabBar';
import { useAppToast } from '../useAppToast';
import './AiAnalysis.css';

// One group of the Usage section: its articles and tokens, with the estimates the tokens include.
function UsageGroup({ title, figures }: { title: string; figures: UsageFigures }) {
  const copy = strings.ai.usage;
  const titleId = useId();
  return (
    <section className="ai-usage-group" aria-labelledby={titleId}>
      <p className="ai-usage-group-title" id={titleId}>
        {title}
      </p>
      <IonItem>
        <IonLabel>{copy.articles}</IonLabel>
        <div className="ai-usage-value" slot="end">
          <IonNote>{formatNumber(figures.articles)}</IonNote>
        </div>
      </IonItem>
      <IonItem>
        <IonLabel>{copy.tokens}</IonLabel>
        <div className="ai-usage-value" slot="end">
          <IonNote>{formatNumber(figures.tokens)}</IonNote>
          {figures.estimated > 0 && (
            <span className="ai-usage-estimated">
              {format(copy.estimated, { count: figures.estimated })}
            </span>
          )}
        </div>
      </IonItem>
    </section>
  );
}

// The Usage section (UI-SPEC section 4, SET-05): today's and this month's figures from the usage
// ledger, shown with a saved connection or once the ledger has rows. Nothing shows until both are
// read, and a failed read shows nothing.
function UsageSection({ hasConnection }: { hasConnection: boolean | undefined }) {
  const { data, status } = useAnalysisUsage();
  const copy = strings.ai.usage;
  if (status !== 'success' || !(hasConnection === true || data.hasRows)) {
    return null;
  }
  return (
    <IonList className="ai-analysis-list ai-usage" lines="none">
      <IonListHeader>
        <IonLabel>{copy.header}</IonLabel>
      </IonListHeader>
      <UsageGroup title={copy.today} figures={data.today} />
      <UsageGroup title={copy.month} figures={data.month} />
      <p className="ai-usage-help">{copy.help}</p>
    </IonList>
  );
}

// The AI analysis page (UI-SPEC "AI analysis page", E7, E8): the backend picker, No AI first and the
// default. Own API key shows only with a saved connection; without one, choosing it opens the
// connect page and stores nothing. With one, a switch applies at once both ways, keeping the
// connection, the key and every stored category. Then Usage, with a saved connection or once
// anything was spent. Remove API key, last and only with a saved connection, deletes the key and the
// connection and turns analysis off.
export function AiAnalysis() {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const [presentAlert] = useIonAlert();
  const { backend, connection } = useEffectiveBackend();
  const setBackend = useSetAiBackend();
  const copy = strings.ai.backend;
  // A keyless connection has no key to remove, so its removal speaks of the connection.
  const removeCopy =
    connection && !needsKey(connection) ? strings.ai.removeConnection : strings.ai.remove;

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

  // The service deletes the key first, so a later failure never leaves it behind. On any failure
  // the page keeps showing what it showed.
  const remove = async () => {
    try {
      await removeAnalysisKey();
    } catch {
      await toast({ message: removeCopy.failed });
      return;
    }
    queryClient.setQueryData(AI_BACKEND_QUERY_KEY, 'none');
    queryClient.setQueryData(AI_CONNECTION_QUERY_KEY, null);
    void queryClient.invalidateQueries({ queryKey: AI_KEY_SAVED_QUERY_KEY });
    await toast({ message: removeCopy.done });
  };

  const confirmRemove = () =>
    void presentAlert({
      header: removeCopy.header,
      message: removeCopy.message,
      buttons: [
        { text: removeCopy.keep, role: 'cancel' },
        {
          text: removeCopy.confirm,
          role: 'destructive',
          cssClass: 'alert-button-danger',
          handler: () => void remove(),
        },
      ],
    });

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
        <UsageSection hasConnection={connection === undefined ? undefined : connection !== null} />
        {connection && (
          <div className="ai-analysis-remove">
            <IonButton expand="block" fill="outline" color="danger" onClick={confirmRemove}>
              <IonIcon slot="start" icon={trashOutline} aria-hidden="true" />
              {removeCopy.button}
            </IonButton>
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}
