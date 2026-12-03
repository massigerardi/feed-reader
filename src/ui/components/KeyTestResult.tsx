import { IonIcon } from '@ionic/react';
import { alertCircleOutline, checkmarkCircleOutline } from 'ionicons/icons';
import type { TestFailure, TestResult } from '../../services/analysis';
import { strings } from '../strings';

// A null failure: nothing could be tested, or the test threw.
export type TestState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok' }
  | { kind: 'failed'; failure: TestFailure | null };

export function testState(result: TestResult): TestState {
  return result.ok ? { kind: 'ok' } : { kind: 'failed', failure: result.kind };
}

// The test's failure in the catalog's words, never the provider's.
export function testError(failure: TestFailure | null): string {
  const { errors } = strings.ai.test;
  switch (failure) {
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
    case 'offline':
      return errors.offline;
    case 'timeout':
      return errors.timeout;
    case 'server':
      return errors.server;
    case 'unusable':
      return errors.unusable;
    case 'refused':
      return errors.refused;
    case 'cap':
      return errors.cap;
    case 'unknown':
    case null:
      return errors.unknown;
  }
}

type KeyTestResultProps = {
  state: TestState;
  // A compatible server is being tested: a local model can be slow, which the running line says.
  slow: boolean;
};

// The key test's result line, for the connect form and the saved connection alike.
export function KeyTestResult({ state, slow }: KeyTestResultProps) {
  switch (state.kind) {
    case 'idle':
      return null;
    case 'running':
      return (
        <>
          <p className="ai-connect-result" role="status">
            {strings.ai.test.running}
          </p>
          {slow && <p className="ai-connect-slow">{strings.ai.test.slow}</p>}
        </>
      );
    case 'ok':
      return (
        <p className="ai-connect-result" role="status">
          <IonIcon icon={checkmarkCircleOutline} aria-hidden="true" />
          {strings.ai.test.ok}
        </p>
      );
    case 'failed':
      return (
        <p className="ai-connect-result ai-connect-result--failed" role="alert">
          <IonIcon icon={alertCircleOutline} aria-hidden="true" />
          {testError(state.failure)}
        </p>
      );
  }
}
