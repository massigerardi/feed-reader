import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonPage,
  IonTitle,
  IonToolbar,
  useIonRouter,
  useIonViewWillLeave,
} from '@ionic/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { alertCircleOutline, checkmarkCircleOutline } from 'ionicons/icons';
import { type FormEvent, useState } from 'react';
import type { Connection, FailureKind } from '../../core';
import {
  agreeToDisclosure,
  hasCurrentConsent,
  needsKey,
  saveAnalysisKey,
  testAnalysisKey,
} from '../../services/analysis';
import { AI_KEY_SAVED_QUERY_KEY, useKeySaved, useSavedConnection } from '../aiQuery';
import { strings } from '../strings';
import { TAB_PATHS } from '../tabBar';
import { useAppToast } from '../useAppToast';
import './AiConnect.css';

const CONSENT_QUERY_KEY = ['ai', 'consent'];

type TestState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok' }
  | { kind: 'failed'; text: string };

// The test's failure in the catalog's words, never the provider's.
function testError(kind: FailureKind | null): string {
  const { errors } = strings.ai.test;
  switch (kind) {
    case 'auth':
      return errors.auth;
    case 'quota':
      return errors.quota;
    case 'rate-limit':
      return errors.rateLimit;
    case 'bad-request':
      return errors.badRequest;
    case 'redirect':
      return errors.redirect;
    case 'network':
      return errors.network;
    case 'timeout':
      return errors.timeout;
    default:
      return errors.server;
  }
}

type KeyFieldProps = {
  connection: Connection;
  // A key test is running: no save starts until it ends, so its result is never shown for a key
  // saved meanwhile.
  testRunning: boolean;
  onSavingChange: (saving: boolean) => void;
  // A new key is saved, so any earlier test result no longer applies.
  onSaved: () => void;
};

// The API key of the saved connection (SET-02): masked, with no reveal, and held in this field only
// until it is saved or the page is left. The saved key is never read back; the page only asks
// whether one exists. The keyboard's action key saves too, as in the add-feed sheet.
function KeyField({ connection, testRunning, onSavingChange, onSaved }: KeyFieldProps) {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const keySaved = useKeySaved(connection);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const copy = strings.ai.connect;
  const trimmed = key.trim();
  const canSave = trimmed !== '' && !saving && !testRunning;

  useIonViewWillLeave(() => setKey(''));

  const changeSaving = (next: boolean) => {
    setSaving(next);
    onSavingChange(next);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) {
      return;
    }
    changeSaving(true);
    try {
      await saveAnalysisKey(trimmed);
      setKey('');
      queryClient.setQueryData([...AI_KEY_SAVED_QUERY_KEY, connection], true);
      onSaved();
      await toast({ message: copy.keySaved });
    } catch {
      await toast({ message: copy.keySaveFailed });
    } finally {
      changeSaving(false);
    }
  };

  return (
    <form className="ai-connect-key" noValidate onSubmit={(event) => void save(event)}>
      <IonInput
        label={copy.keyLabel}
        labelPlacement="stacked"
        fill="outline"
        type="password"
        autocomplete="off"
        autocorrect={false}
        spellcheck={false}
        helperText={keySaved.data === true ? copy.keepKey : undefined}
        value={key}
        disabled={saving}
        onIonInput={(event) => setKey(event.detail.value ?? '')}
      />
      <IonButton type="submit" expand="block" disabled={!canSave}>
        {copy.saveKey}
      </IonButton>
    </form>
  );
}

// The disclosure, which must be agreed on this phone before anything is sent (D-12, D-32), and,
// once agreed, the key of the saved connection and its test. With no saved connection there is
// nothing to enter or test, so the page says so. The connect form comes with SET-03, SET-04 and
// AI-03.
export function AiConnect() {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const consent = useQuery({ queryKey: CONSENT_QUERY_KEY, queryFn: hasCurrentConsent });
  const { data: connection } = useSavedConnection();
  const [saving, setSaving] = useState(false);
  const [keySaving, setKeySaving] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  const copy = strings.ai.disclosure;

  const leave = () => {
    if (router.canGoBack()) {
      router.goBack();
    } else {
      router.push(TAB_PATHS.list, 'back');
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
      setTest(result.ok ? { kind: 'ok' } : { kind: 'failed', text: testError(result.kind) });
    } catch {
      setTest({ kind: 'failed', text: testError(null) });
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
        {consent.data === true && connection === null && (
          <div className="ai-connect">
            <p className="ai-connect-note">{strings.ai.connect.noConnection}</p>
          </div>
        )}
        {consent.data === true && connection && (
          <div className="ai-connect">
            {needsKey(connection) && (
              <KeyField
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
            {test.kind === 'running' && (
              <p className="ai-connect-result" role="status">
                {strings.ai.test.running}
              </p>
            )}
            {test.kind === 'ok' && (
              <p className="ai-connect-result" role="status">
                <IonIcon icon={checkmarkCircleOutline} aria-hidden="true" />
                {strings.ai.test.ok}
              </p>
            )}
            {test.kind === 'failed' && (
              <p className="ai-connect-result ai-connect-result--failed" role="alert">
                <IonIcon icon={alertCircleOutline} aria-hidden="true" />
                {test.text}
              </p>
            )}
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}
