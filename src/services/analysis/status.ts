// What analysis is doing, for the status slot and the reader's category line. deriveStatus and
// categoryState are pure; the controller publishes each new status through setCurrentStatus.
import type { AnalysisPauseState } from '../../core';
import { MAX_ANALYSIS_AGE_MS, MAX_ATTEMPTS } from '../../data/repos/analysis';
import type { AiBackend } from '../../platform/preferences';

// In priority order (D-21, D-32, UI-SPEC "Analysis status slot"). Every condition from consent to
// offline is a pause; off and idle show nothing.
export type AnalysisCondition =
  | 'off'
  | 'consent'
  | 'missing-key'
  | 'auth'
  | 'quota'
  | 'bad-request'
  | 'redirect'
  | 'bad-address'
  | 'unusable'
  | 'cap'
  | 'offline'
  | 'retry-later'
  | 'running'
  | 'idle';

export type AnalysisStatus = { condition: AnalysisCondition; pending: number; failed: number };

// What is known when the status is derived. The controller fills in what it has read; a gate it has
// not reached keeps its harmless value (consent given, key present, online, no pause, room left).
export type StatusInputs = {
  backend: AiBackend;
  consent: boolean;
  hasConnection: boolean;
  keyMissing: boolean;
  addressValid: boolean;
  pause: AnalysisPauseState;
  online: boolean;
  overCap: boolean;
  running: boolean;
  pending: number;
  now: number;
};

// The first condition that applies. Cap, offline and retry later apply only with articles pending.
export function deriveStatus(inputs: StatusInputs): AnalysisCondition {
  const { pause, pending } = inputs;
  if (inputs.backend !== 'own-key') {
    return 'off';
  }
  if (!inputs.consent) {
    return 'consent';
  }
  if (!inputs.hasConnection) {
    return 'off';
  }
  if (inputs.keyMissing) {
    return 'missing-key';
  }
  if (pause.reason === 'auth' || pause.reason === 'quota') {
    return pause.reason;
  }
  if (pause.reason === 'bad-request' || pause.reason === 'redirect') {
    return pause.reason;
  }
  if (!inputs.addressValid) {
    return 'bad-address';
  }
  if (pause.reason === 'unusable') {
    return 'unusable';
  }
  if (pending > 0 && inputs.overCap) {
    return 'cap';
  }
  if (pending > 0 && !inputs.online) {
    return 'offline';
  }
  if (pending > 0 && pause.reason === 'hold' && (pause.until ?? 0) > inputs.now) {
    return 'retry-later';
  }
  return inputs.running ? 'running' : 'idle';
}

export type CategoryState =
  | { kind: 'done'; categoryKey: string }
  | { kind: 'pending' }
  | { kind: 'failed' }
  | null;

// The reader's line for one article: its stored category whether or not AI is on; with AI on,
// failed once MAX_ATTEMPTS attempts ended with an error (D-16), else pending while it is not too old
// to be sent (sortKey within MAX_ANALYSIS_AGE_MS of now); otherwise nothing, as with AI off.
export function categoryState({
  categoryKey,
  attempts,
  lastError,
  aiOn,
  sortKey,
  now,
}: {
  categoryKey: string | null;
  attempts: number;
  lastError: string | null;
  aiOn: boolean;
  sortKey: number;
  now: number;
}): CategoryState {
  if (categoryKey !== null) {
    return { kind: 'done', categoryKey };
  }
  if (!aiOn) {
    return null;
  }
  if (attempts >= MAX_ATTEMPTS && lastError !== null) {
    return { kind: 'failed' };
  }
  return now - sortKey > MAX_ANALYSIS_AGE_MS ? null : { kind: 'pending' };
}

let current: AnalysisStatus = { condition: 'off', pending: 0, failed: 0 };

// The last published status: the same object until the next one, for useSyncExternalStore.
export function currentAnalysisStatus(): AnalysisStatus {
  return current;
}

export function setCurrentStatus(status: AnalysisStatus): void {
  current = status;
}
