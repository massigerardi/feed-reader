import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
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
  useIonViewDidLeave,
  useIonViewWillLeave,
} from '@ionic/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { alertCircleOutline, checkmarkCircleOutline, warningOutline } from 'ionicons/icons';
import { type FormEvent, useState } from 'react';
import type { Connection, FailureKind, ProviderKind } from '../../core';
import {
  agreeToDisclosure,
  type BaseUrlCheck,
  type ConnectInput,
  checkBaseUrl,
  connectAnalysis,
  hasCurrentConsent,
  needsKey,
  saveAnalysisKey,
  testAnalysisKey,
} from '../../services/analysis';
import {
  AI_BACKEND_QUERY_KEY,
  AI_CONNECTION_QUERY_KEY,
  AI_KEY_SAVED_QUERY_KEY,
  useDailyCap,
  useKeySaved,
  useSavedConnection,
} from '../aiQuery';
import { format, strings } from '../strings';
import { AI_SETTINGS_PATH, TAB_PATHS } from '../tabBar';
import { useAppToast } from '../useAppToast';
import './AiConnect.css';

const CONSENT_QUERY_KEY = ['ai', 'consent'];

type TestState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok' }
  | { kind: 'failed'; text: string };

// The test's failure in the catalog's words, never the provider's.
function testError(kind: FailureKind | 'cap' | null): string {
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
    case 'cap':
      return errors.cap;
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

// The address error in the catalog's words, or null for an allowed address.
function addressError(check: BaseUrlCheck): string | null {
  if (check.ok) {
    return null;
  }
  const { errors } = strings.ai.connect;
  switch (check.reason) {
    case 'invalid':
      return errors.addressInvalid;
    case 'has-credentials':
      return errors.addressExtras;
    case 'public-http':
      return errors.addressHttp;
  }
}

type ConnectFormProps = {
  // The connection is saved: the page goes back to where it was opened from.
  onConnected: () => void;
};

// The first connection (AI-03): a provider, then for a compatible server its base URL and model, and
// the key, required for Anthropic and OpenAI and optional for a compatible server. Anthropic and
// OpenAI connect with their default model. The base URL is checked with the policy the runs use
// (D-18) on blur and on submit. The typed key lives only in this form's state until it is saved or
// the page is left. The keyboard's action key submits. Above Turn on analysis, the daily token limit
// that will apply, once it is read.
function ConnectForm({ onConnected }: ConnectFormProps) {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const { data: dailyCap } = useDailyCap();
  const [provider, setProvider] = useState<ProviderKind | null>(null);
  const [baseURL, setBaseURL] = useState('');
  const [key, setKey] = useState('');
  const [model, setModel] = useState('');
  // The last check shown under the base URL, from a blur or a submit; editing hides it.
  const [shownAddress, setShownAddress] = useState<BaseUrlCheck | null>(null);
  const [keyTouched, setKeyTouched] = useState(false);
  const [modelTouched, setModelTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const copy = strings.ai.connect;
  const compatible = provider === 'compatible';
  const trimmedKey = key.trim();
  const trimmedModel = model.trim();
  const keyMissing = !compatible && trimmedKey === '';
  const modelMissing = compatible && trimmedModel === '';
  const address = checkBaseUrl(baseURL);
  const addressOk = !compatible || address.ok;
  const canSave = provider !== null && !keyMissing && !modelMissing && addressOk && !saving;

  useIonViewWillLeave(() => setKey(''));

  const shownAddressError = shownAddress === null ? null : addressError(shownAddress);

  // A key typed for one provider is never kept for another, so it cannot be sent to the wrong
  // server; the fields' errors start over too.
  const changeProvider = (next: ProviderKind) => {
    setProvider(next);
    setKey('');
    setKeyTouched(false);
    setModelTouched(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (provider === null || saving) {
      return;
    }
    if (compatible) {
      setShownAddress(checkBaseUrl(baseURL));
    }
    setKeyTouched(true);
    setModelTouched(true);
    if (!canSave) {
      return;
    }
    const input: ConnectInput = compatible
      ? { kind: 'compatible', key: trimmedKey, baseURL, model: trimmedModel }
      : { kind: provider, key: trimmedKey };
    setSaving(true);
    try {
      const connection = await connectAnalysis(input);
      queryClient.setQueryData(AI_BACKEND_QUERY_KEY, 'own-key');
      queryClient.setQueryData(AI_CONNECTION_QUERY_KEY, connection);
      void queryClient.invalidateQueries({ queryKey: AI_KEY_SAVED_QUERY_KEY });
      setKey('');
      void toast({ message: copy.turnedOn });
      onConnected();
    } catch {
      await toast({ message: copy.saveFailed });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="ai-connect-form" noValidate onSubmit={(event) => void submit(event)}>
      <IonList className="ai-connect-providers" lines="none">
        {/* The header sits inside the group, so Ionic names the group after it on every render. */}
        <IonRadioGroup
          name="ai-provider"
          value={provider}
          onIonChange={(event) => changeProvider(event.detail.value as ProviderKind)}
        >
          <IonListHeader>
            <IonLabel>{copy.providerHeader}</IonLabel>
          </IonListHeader>
          <IonItem>
            <IonRadio
              className="ai-connect-provider"
              value="anthropic"
              justify="space-between"
              disabled={saving}
            >
              <span className="ai-connect-provider-name">{strings.ai.providers.anthropic}</span>
            </IonRadio>
          </IonItem>
          <IonItem>
            <IonRadio
              className="ai-connect-provider"
              value="openai"
              justify="space-between"
              disabled={saving}
            >
              <span className="ai-connect-provider-name">{strings.ai.providers.openai}</span>
            </IonRadio>
          </IonItem>
          <IonItem>
            <IonRadio
              className="ai-connect-provider"
              value="compatible"
              justify="space-between"
              disabled={saving}
            >
              <span className="ai-connect-provider-name">{strings.ai.providers.compatible}</span>
              <span className="ai-connect-provider-help">{copy.compatibleHelp}</span>
            </IonRadio>
          </IonItem>
        </IonRadioGroup>
      </IonList>
      {compatible && (
        <>
          <IonInput
            className={
              shownAddressError === null
                ? 'ai-connect-address'
                : 'ai-connect-address ion-invalid ion-touched'
            }
            label={copy.addressLabel}
            labelPlacement="stacked"
            fill="outline"
            type="url"
            inputmode="url"
            autocomplete="off"
            autocorrect={false}
            spellcheck={false}
            placeholder={copy.addressPlaceholder}
            errorText={shownAddressError ?? undefined}
            value={baseURL}
            disabled={saving}
            onIonInput={(event) => {
              setBaseURL(event.detail.value ?? '');
              setShownAddress(null);
            }}
            // The element's own value: a blur right after typing can come before the re-render.
            onIonBlur={(event) => setShownAddress(checkBaseUrl(String(event.target.value ?? '')))}
          />
          {/* Shown as soon as the address is a local http one, so it is read before any save. */}
          {address.ok && address.cleartext && (
            <p className="ai-connect-cleartext" role="status">
              <IonIcon icon={warningOutline} aria-hidden="true" />
              {copy.cleartext}
            </p>
          )}
        </>
      )}
      {provider !== null && (
        <IonInput
          className={
            keyTouched && keyMissing
              ? 'ai-connect-new-key ion-invalid ion-touched'
              : 'ai-connect-new-key'
          }
          label={compatible ? copy.keyOptionalLabel : copy.keyLabel}
          labelPlacement="stacked"
          fill="outline"
          type="password"
          autocomplete="off"
          autocorrect={false}
          spellcheck={false}
          errorText={copy.errors.keyRequired}
          value={key}
          disabled={saving}
          onIonInput={(event) => setKey(event.detail.value ?? '')}
          onIonBlur={() => setKeyTouched(true)}
        />
      )}
      {compatible && (
        <IonInput
          className={
            modelTouched && modelMissing
              ? 'ai-connect-model ion-invalid ion-touched'
              : 'ai-connect-model'
          }
          label={copy.modelLabel}
          labelPlacement="stacked"
          fill="outline"
          autocomplete="off"
          autocorrect={false}
          spellcheck={false}
          placeholder={copy.modelPlaceholder}
          errorText={copy.errors.modelRequired}
          value={model}
          disabled={saving}
          onIonInput={(event) => setModel(event.detail.value ?? '')}
          onIonBlur={() => setModelTouched(true)}
        />
      )}
      {provider !== null && dailyCap !== undefined && (
        <p className="ai-connect-limit-note">{format(copy.limitNote, { limit: dailyCap })}</p>
      )}
      {provider !== null && (
        <IonButton className="ai-connect-turn-on" type="submit" expand="block" disabled={!canSave}>
          {copy.turnOn}
        </IonButton>
      )}
    </form>
  );
}

// The disclosure, which must be agreed on this phone before anything is sent (D-12, D-32), and,
// once agreed, the connect form when no connection is saved, else the key of the saved connection
// and its test. Testing the typed values and choosing the model come with SET-03 and SET-04.
export function AiConnect() {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const consent = useQuery({ queryKey: CONSENT_QUERY_KEY, queryFn: hasCurrentConsent });
  const { data: connection } = useSavedConnection();
  const [saving, setSaving] = useState(false);
  const [keySaving, setKeySaving] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  // Set once the form saved a connection: the form stays on screen while the page goes back, then
  // the page forgets it.
  const [connected, setConnected] = useState(false);
  const copy = strings.ai.disclosure;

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
        {consent.data === true && (connection === null || connected) && (
          <div className="ai-connect">
            <ConnectForm onConnected={goBackAfterConnect} />
          </div>
        )}
        {consent.data === true && connection && !connected && (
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
