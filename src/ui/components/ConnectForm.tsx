import { IonButton, IonInput, useIonViewWillLeave } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { JsonMode, ProviderKind } from '../../core';
import {
  type BaseUrlCheck,
  type ConnectInput,
  checkBaseUrl,
  connectAnalysis,
  DEFAULT_MODELS,
  type TestResult,
  testAnalysisDraft,
} from '../../services/analysis';
import {
  AI_BACKEND_QUERY_KEY,
  AI_CONNECTION_QUERY_KEY,
  AI_KEY_SAVED_QUERY_KEY,
  AI_SETUP_DISMISSED_QUERY_KEY,
  useDailyCap,
} from '../aiQuery';
import { format, strings } from '../strings';
import { useAppToast } from '../useAppToast';
import { BaseUrlField } from './BaseUrlField';
import { KeyTestResult, type TestState, testState } from './KeyTestResult';
import { ModelField } from './ModelField';
import { ProviderRadios } from './ProviderRadios';

type ConnectFormProps = {
  // The connection is saved: the page goes back to where it was opened from.
  onConnected: () => void;
  // A test of the typed values started or ended, so the page can show its progress.
  onTestingChange: (testing: boolean) => void;
};

// The first connection (AI-03): a provider, then for a compatible server its base URL, the key,
// required for Anthropic and OpenAI and optional for a compatible server, and the model (SET-04),
// pre-filled with Anthropic's and OpenAI's default and remembered per provider while the form is
// mounted. The base URL is checked with the policy the runs use (D-18) on blur and on submit. The typed key lives only in this form's state until it is saved or
// the page is left. The keyboard's action key submits. Above the buttons, the daily token limit
// that will apply, once it is read. Test key tests the typed values and saves nothing (SET-03); Turn
// on analysis saves only values that passed a test, running one first when they have not.
export function ConnectForm({ onConnected, onTestingChange }: ConnectFormProps) {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const { data: dailyCap } = useDailyCap();
  const [provider, setProvider] = useState<ProviderKind | null>(null);
  const [baseURL, setBaseURL] = useState('');
  const [key, setKey] = useState('');
  // Each provider's typed model, kept only here until a connection is saved.
  const [models, setModels] = useState<Record<ProviderKind, string>>({
    ...DEFAULT_MODELS,
    compatible: '',
  });
  // The last check shown under the base URL, from a blur or a submit; editing hides it.
  const [shownAddress, setShownAddress] = useState<BaseUrlCheck | null>(null);
  const [keyTouched, setKeyTouched] = useState(false);
  const [modelTouched, setModelTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  // Set while the typed values have passed a test since their last edit, with the mode it found.
  const [passed, setPassed] = useState<{ jsonMode?: JsonMode } | null>(null);
  // Counts the page's leaves: a test that ends after one is ignored, and its save is cancelled.
  const leaves = useRef(0);
  const copy = strings.ai.connect;
  const compatible = provider === 'compatible';
  const trimmedKey = key.trim();
  const trimmedModel = provider === null ? '' : models[provider].trim();
  const keyMissing = !compatible && trimmedKey === '';
  const modelMissing = trimmedModel === '';
  const addressOk = !compatible || checkBaseUrl(baseURL).ok;
  const testing = test.kind === 'running';
  // One test or save at a time: every field and button waits for it.
  const locked = saving || testing;
  const canSave = provider !== null && !keyMissing && !modelMissing && addressOk && !locked;

  useEffect(() => onTestingChange(testing), [testing, onTestingChange]);

  // A running test keeps its line until it ends; then it finds the page was left.
  useIonViewWillLeave(() => {
    leaves.current += 1;
    setKey('');
    setPassed(null);
    setTest((current) => (current.kind === 'running' ? current : { kind: 'idle' }));
  });

  // Edited values have not passed a test.
  const forgetTest = () => {
    setTest({ kind: 'idle' });
    setPassed(null);
  };

  // A key typed for one provider is never kept for another, so it cannot be sent to the wrong
  // server; the fields' errors start over too.
  const changeProvider = (next: ProviderKind) => {
    setProvider(next);
    setKey('');
    setKeyTouched(false);
    setModelTouched(false);
    forgetTest();
  };

  const typedInput = (kind: ProviderKind): ConnectInput =>
    kind === 'compatible'
      ? { kind, key: trimmedKey, baseURL, model: trimmedModel }
      : { kind, key: trimmedKey, model: trimmedModel };

  // Gives the test's result, or null when the page was left before it ended.
  const runTest = async (input: ConnectInput): Promise<TestResult | null> => {
    const leavesAtStart = leaves.current;
    setTest({ kind: 'running' });
    let result: TestResult;
    try {
      result = await testAnalysisDraft(input);
    } catch {
      result = { ok: false, kind: null };
    }
    if (leaves.current !== leavesAtStart) {
      setTest({ kind: 'idle' });
      return null;
    }
    setTest(testState(result));
    setPassed(result.ok ? { jsonMode: result.jsonMode } : null);
    return result;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (provider === null || locked) {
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
    const input = typedInput(provider);
    setSaving(true);
    try {
      let jsonMode = passed?.jsonMode;
      if (passed === null) {
        const result = await runTest(input);
        if (result === null || !result.ok) {
          return;
        }
        jsonMode = result.jsonMode;
      }
      const connection = await connectAnalysis(input, jsonMode);
      queryClient.setQueryData(AI_BACKEND_QUERY_KEY, 'own-key');
      queryClient.setQueryData(AI_CONNECTION_QUERY_KEY, connection);
      queryClient.setQueryData(AI_SETUP_DISMISSED_QUERY_KEY, true);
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
      <ProviderRadios value={provider} disabled={locked} onChange={changeProvider} />
      {compatible && (
        <BaseUrlField
          value={baseURL}
          shown={shownAddress}
          disabled={locked}
          onChange={(next) => {
            setBaseURL(next);
            setShownAddress(null);
            forgetTest();
          }}
          onBlurCheck={setShownAddress}
        />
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
          disabled={locked}
          onIonInput={(event) => {
            setKey(event.detail.value ?? '');
            forgetTest();
          }}
          onIonBlur={() => setKeyTouched(true)}
        />
      )}
      {provider !== null && (
        <ModelField
          provider={provider}
          value={models[provider]}
          touched={modelTouched}
          disabled={locked}
          onChange={(next) => {
            setModels((current) => ({ ...current, [provider]: next }));
            forgetTest();
          }}
          onBlur={() => setModelTouched(true)}
        />
      )}
      {provider !== null && dailyCap !== undefined && (
        <p className="ai-connect-limit-note">{format(copy.limitNote, { limit: dailyCap })}</p>
      )}
      {provider !== null && (
        <>
          <p className="ai-connect-test-help">{copy.testHelp}</p>
          <div className="ai-connect-test">
            <IonButton
              type="button"
              fill="outline"
              expand="block"
              disabled={!canSave}
              onClick={() => void runTest(typedInput(provider))}
            >
              {strings.ai.test.button}
            </IonButton>
            <KeyTestResult state={test} slow={compatible} />
          </div>
          <IonButton
            className="ai-connect-turn-on"
            type="submit"
            expand="block"
            disabled={!canSave}
          >
            {copy.turnOn}
          </IonButton>
        </>
      )}
    </form>
  );
}
