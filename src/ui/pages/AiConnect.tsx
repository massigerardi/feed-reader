import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonPage,
  IonProgressBar,
  IonTitle,
  IonToolbar,
  useIonRouter,
  useIonViewDidLeave,
} from '@ionic/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  agreeToDisclosure,
  hasCurrentConsent,
  needsKey,
  testAnalysisKey,
} from '../../services/analysis';
import { AI_CONNECTION_QUERY_KEY, useSavedConnection } from '../aiQuery';
import { ConnectForm } from '../components/ConnectForm';
import { KeyTestResult, type TestState, testState } from '../components/KeyTestResult';
import { SavedKeyField } from '../components/SavedKeyField';
import { strings } from '../strings';
import { AI_SETTINGS_PATH, TAB_PATHS } from '../tabBar';
import { useAppToast } from '../useAppToast';
import './AiConnect.css';

const CONSENT_QUERY_KEY = ['ai', 'consent'];

// The disclosure, which must be agreed on this phone before anything is sent (D-12, D-32), and,
// once agreed, the connect form when no connection is saved, else the key of the saved connection
// and its test. While either test runs, the header shows its progress and the page waits for it.
export function AiConnect() {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const consent = useQuery({ queryKey: CONSENT_QUERY_KEY, queryFn: hasCurrentConsent });
  const { data: connection } = useSavedConnection();
  const [saving, setSaving] = useState(false);
  const [keySaving, setKeySaving] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  const [formTesting, setFormTesting] = useState(false);
  // Set once the form saved a connection: the form stays on screen while the page goes back, then
  // the page forgets it.
  const [connected, setConnected] = useState(false);
  const copy = strings.ai.disclosure;
  const testing = formTesting || test.kind === 'running';

  useIonViewDidLeave(() => setConnected(false));

  const leave = () => {
    if (router.canGoBack()) {
      router.goBack();
    } else {
      router.push(TAB_PATHS.list, 'back');
    }
  };

  const goBackAfterConnect = () => {
    setConnected(true);
    if (router.canGoBack()) {
      router.goBack();
    } else {
      router.push(AI_SETTINGS_PATH, 'back');
    }
  };

  const agree = async () => {
    setSaving(true);
    try {
      await agreeToDisclosure();
      queryClient.setQueryData(CONSENT_QUERY_KEY, true);
    } catch {
      await toast({ message: strings.ai.saveFailed });
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTest({ kind: 'running' });
    try {
      const result = await testAnalysisKey();
      // A pass may have saved the JSON mode that worked.
      if (result.ok) {
        void queryClient.invalidateQueries({ queryKey: AI_CONNECTION_QUERY_KEY });
      }
      setTest(testState(result));
    } catch {
      setTest({ kind: 'failed', failure: null });
    }
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text={strings.common.back} defaultHref={TAB_PATHS.list} />
          </IonButtons>
          <IonTitle>{strings.ai.connect.title}</IonTitle>
        </IonToolbar>
        {testing && <IonProgressBar type="indeterminate" />}
      </IonHeader>
      <IonContent>
        {consent.data === false && (
          <div className="ai-connect">
            <h2 className="ai-connect-heading">{copy.consentTitle}</h2>
            <p>{copy.intro}</p>
            <p>{copy.listHeader}</p>
            <ul>
              <li>{copy.itemTitle}</li>
              <li>{copy.itemLink}</li>
              <li>{copy.itemCountry}</li>
              <li>{copy.itemRef}</li>
            </ul>
            <p>{copy.notSent}</p>
            <p>{copy.linkNote}</p>
            <p>{copy.when}</p>
            <p>{copy.cost}</p>
            <p>{copy.terms}</p>
            <div className="ai-connect-actions">
              <IonButton expand="block" disabled={saving} onClick={() => void agree()}>
                {copy.agree}
              </IonButton>
              <IonButton expand="block" fill="clear" color="medium" onClick={leave}>
                {copy.decline}
              </IonButton>
            </div>
          </div>
        )}
        {consent.data === true && (connection === null || connected) && (
          <div className="ai-connect">
            <ConnectForm onConnected={goBackAfterConnect} onTestingChange={setFormTesting} />
          </div>
        )}
        {consent.data === true && connection && !connected && (
          <div className="ai-connect">
            {needsKey(connection) && (
              <SavedKeyField
                connection={connection}
                testRunning={test.kind === 'running'}
                onSavingChange={setKeySaving}
                onSaved={() => setTest({ kind: 'idle' })}
              />
            )}
            <IonButton
              expand="block"
              fill="outline"
              disabled={test.kind === 'running' || keySaving}
              onClick={() => void runTest()}
            >
              {strings.ai.test.button}
            </IonButton>
            <KeyTestResult state={test} slow={connection.kind === 'compatible'} />
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}
