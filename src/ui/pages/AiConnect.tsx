import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonTitle,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { alertCircleOutline, checkmarkCircleOutline } from 'ionicons/icons';
import { useState } from 'react';
import type { FailureKind } from '../../core';
import { agreeToDisclosure, hasCurrentConsent, testAnalysisKey } from '../../services/analysis';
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

// The disclosure, which must be agreed on this phone before anything is sent (D-12, D-32), and,
// once agreed, the key test of the saved connection. The connect form comes with SET-01 to SET-04.
export function AiConnect() {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const consent = useQuery({ queryKey: CONSENT_QUERY_KEY, queryFn: hasCurrentConsent });
  const [saving, setSaving] = useState(false);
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
        {consent.data === true && (
          <div className="ai-connect">
            <IonButton
              expand="block"
              fill="outline"
              disabled={test.kind === 'running'}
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
