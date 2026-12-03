import { CONSENT_VERSION, type Connection, type JsonMode } from '../../core';
import { type AnalysisRepo, createAnalysisRepo } from '../../data/repos/analysis';
import {
  createUsageRepo,
  localDay,
  type UsageFigures,
  type UsageRepo,
} from '../../data/repos/usage';
import { isForeground } from '../../platform/appLifecycle';
import { isOnline } from '../../platform/network';
import {
  type AiBackend,
  getAiBackend,
  getAnalysisPause,
  getConnection,
  getDailyCap,
  getSetupDismissed,
  setAiBackend,
  setAnalysisPause,
  setConnection,
  setDailyCap,
  setSetupDismissed,
} from '../../platform/preferences';
import {
  deleteApiKey,
  hasApiKeyFor,
  readDeviceConsent,
  recordDeviceConsent,
  writeApiKey,
} from '../../platform/secretStore';
import { appDatabase } from '../database';
import { applyFeedSuggestions } from '../feeds';
import {
  type ConnectInput,
  connectionOrigin,
  draftConnection,
  isValidConnection,
  sameConnection,
} from './connection';
import { type AnalysisEvent, createAnalysisController } from './controller';
import { createProvider, providerWithKey } from './providerFactory';
import { runAnalysis } from './runAnalysis';
import { setCurrentStatus } from './status';
import { type TestDeps, type TestResult, testConnection } from './testConnection';

export type { UsageFigures } from '../../data/repos/usage';
export type { AiBackend } from '../../platform/preferences';
export { type BaseUrlCheck, checkBaseUrl } from './baseUrl';
export {
  type ConnectInput,
  connectionOrigin,
  DEFAULT_MODELS,
  isValidConnection,
  needsKey,
  PROVIDER_ORIGINS,
} from './connection';
export type { AnalysisEvent } from './controller';
export { createProvider } from './providerFactory';
export type { SavedCategory } from './runAnalysis';
export {
  type AnalysisCondition,
  type AnalysisStatus,
  type CategoryState,
  categoryState,
  currentAnalysisStatus,
} from './status';
export { SAMPLE_ARTICLES, type TestFailure, type TestResult } from './testConnection';

const REF_BYTES = 4;

let repo: Promise<AnalysisRepo> | null = null;

function analysisRepo(): Promise<AnalysisRepo> {
  repo ??= appDatabase().then(createAnalysisRepo);
  return repo;
}

let usage: Promise<UsageRepo> | null = null;

function usageRepo(): Promise<UsageRepo> {
  usage ??= appDatabase().then(createUsageRepo);
  return usage;
}

const listeners = new Set<(event: AnalysisEvent) => void>();

export function subscribeAnalysis(listener: (event: AnalysisEvent) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(event: AnalysisEvent): void {
  if (event.kind === 'status') {
    setCurrentStatus(event.status);
  }
  for (const listener of listeners) {
    listener(event);
  }
}

function newRef(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(REF_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Whether secure storage keeps a key for the connection's origin. A connection whose origin cannot
// be derived has none. The key itself is never returned.
export async function hasSavedKey(connection: Connection): Promise<boolean> {
  const origin = connectionOrigin(connection);
  return origin !== null && (await hasApiKeyFor(origin));
}

const controller = createAnalysisController({
  now: Date.now,
  newRef,
  readBackend: getAiBackend,
  readConsent: hasCurrentConsent,
  readConnection: getConnection,
  readKeyPresent: hasSavedKey,
  isValidConnection,
  isForeground,
  readOnline: isOnline,
  readPause: getAnalysisPause,
  savePause: setAnalysisPause,
  // Room for `needed` more tokens today, over every provider, under the stored cap.
  readRoomUnderCap: async (needed) => {
    const today = await (await usageRepo()).dayUsage(localDay(Date.now()));
    return today.tokens + needed <= (await getDailyCap());
  },
  readDailyCap: getDailyCap,
  createProvider,
  beforeRun: applyFeedSuggestions,
  getRepo: analysisRepo,
  getUsageRepo: usageRepo,
  run: runAnalysis,
  emit,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
});

// Every trigger (start, resume, refresh, added feed, changed feed URL, network return, a timer)
// calls this without awaiting it. It never rejects.
export const requestAnalysis = (): Promise<void> => controller.request();

// A newly saved connection: clears waits and pauses, keeps attempt counts (D-30).
export const analysisConnectionChanged = (): Promise<void> => controller.connectionChanged();

// A backend, cap or consent change: a fresh run, any pause kept.
export const analysisSettingsChanged = (): Promise<void> => controller.settingsChanged();

// The daily token cap over every provider (SET-06).
export const readDailyTokenCap = (): Promise<number> => getDailyCap();

// Stores the cap, then starts a fresh run without waiting for it, so a raised cap sends the pending
// articles at once. No pause or wait is cleared. A failed write is thrown.
export async function setDailyTokenCap(cap: number): Promise<void> {
  await setDailyCap(cap);
  void analysisSettingsChanged();
}

// The stored backend and the saved connection, which together decide whether analysis is on.
export const readAnalysisBackend = (): Promise<AiBackend> => getAiBackend();
export const readSavedConnection = (): Promise<Connection | null> => getConnection();
// Whether the List tab's setup card is dismissed for good (D-22), and its dismissal.
export { getSetupDismissed as readSetupDismissed, setSetupDismissed as dismissSetupCard };

// Stores the backend, then starts a fresh run without waiting for it. A failed write is thrown.
// The consent record, the connection and the key stay as they are.
export async function setAnalysisBackend(backend: AiBackend): Promise<void> {
  await setAiBackend(backend);
  void analysisSettingsChanged();
}

// Stores the key for the saved connection's origin, then starts a fresh run like a new connection
// (D-30) without waiting for it. A failed write, or no connection with an origin, is thrown.
export async function saveAnalysisKey(key: string): Promise<void> {
  const connection = await getConnection();
  const origin = connection === null ? null : connectionOrigin(connection);
  if (origin === null) {
    throw new Error('no-connection');
  }
  await writeApiKey(origin, key);
  void analysisConnectionChanged();
}

// Saves a new connection and turns analysis on: the key for the connection's origin when one was
// typed, the connection, then the own-key backend, then starts a fresh run like a new connection
// (D-30) without waiting for it. Every provider is saved with the typed model; a compatible server
// also with the JSON mode its passing test found, Anthropic and OpenAI with none. Gives the saved
// connection. Input the form should have refused (no model, no key for a cloud provider, a disallowed
// base URL) or a failed step is thrown and stops the ones after it.
export async function connectAnalysis(
  input: ConnectInput,
  jsonMode?: JsonMode,
): Promise<Connection> {
  const draft = draftConnection(input);
  if (draft === null) {
    throw new Error('invalid-connection');
  }
  const connection =
    draft.kind === 'compatible' && jsonMode !== undefined ? { ...draft, jsonMode } : draft;
  if (input.key !== '') {
    const origin = connectionOrigin(connection);
    if (origin === null) {
      throw new Error('invalid-connection');
    }
    await writeApiKey(origin, input.key);
  }
  await setConnection(connection);
  await setAiBackend('own-key');
  // Connecting dismisses the setup card for good. A failed write is ignored: the card only shows
  // again after a later Remove key.
  await setSetupDismissed().catch(() => undefined);
  void analysisConnectionChanged();
  return connection;
}

// Deletes the key first, then turns analysis off and forgets the connection, then publishes the
// change without waiting for it. The consent record and stored categories stay. A failed step is
// thrown and stops the ones after it.
export async function removeAnalysisKey(): Promise<void> {
  await deleteApiKey();
  await setAiBackend('none');
  await setConnection(null);
  void analysisSettingsChanged();
}

// Whether the user agreed to the current disclosure on this phone (D-32).
export async function hasCurrentConsent(): Promise<boolean> {
  return (await readDeviceConsent()) === CONSENT_VERSION;
}

// Records the agreement on this phone, then starts a run without waiting for it.
export async function agreeToDisclosure(): Promise<void> {
  await recordDeviceConsent();
  void controller.settingsChanged();
}

// The key test's dependencies for one connection, its provider built per JSON mode by providerFor.
async function testDeps(providerFor: TestDeps['providerFor']): Promise<TestDeps> {
  return { providerFor, usage: await usageRepo(), dailyCap: getDailyCap, newRef, now: Date.now };
}

// Tests the connect form's typed values with the two sample articles, writing no setting or key and
// leaving the controller alone, since nothing is saved yet. Nothing is sent without consent (D-32)
// or offline, nor for input the form should have refused. A pass gives the JSON mode that worked for
// a compatible server.
export async function testAnalysisDraft(input: ConnectInput): Promise<TestResult> {
  if (!(await hasCurrentConsent())) {
    return { ok: false, kind: null };
  }
  if (!(await isOnline())) {
    return { ok: false, kind: 'offline' };
  }
  const connection = draftConnection(input);
  if (connection === null) {
    return { ok: false, kind: null };
  }
  const apiKey = input.key === '' ? null : input.key;
  const deps = await testDeps((jsonMode) => providerWithKey({ ...connection, jsonMode }, apiKey));
  return testConnection(connection.kind, deps);
}

// Tests the saved connection with the two sample articles. A pass stores the JSON mode that worked
// when it differs from the saved one, then clears waits and pauses like a new connection (D-30); a
// failure changes nothing and gives its kind (cap when a booking did not fit under the daily cap,
// offline with no request), or null when there is no consent, connection or provider.
export async function testAnalysisKey(): Promise<TestResult> {
  // Nothing is sent from a phone without consent, not even the samples (D-32).
  const connection = (await hasCurrentConsent()) ? await getConnection() : null;
  if (connection === null) {
    return { ok: false, kind: null };
  }
  if (!(await isOnline())) {
    return { ok: false, kind: 'offline' };
  }
  const deps = await testDeps((jsonMode) => createProvider({ ...connection, jsonMode }));
  const result = await testConnection(connection.kind, deps);
  // A connection removed or replaced while the test ran gets nothing from it.
  const current = result.ok ? await getConnection() : null;
  if (!result.ok || current === null || !sameConnection(current, connection)) {
    return result;
  }
  if (result.jsonMode !== undefined && result.jsonMode !== current.jsonMode) {
    await setConnection({ ...current, jsonMode: result.jsonMode });
  }
  void controller.testPassed();
  return result;
}

export type AnalysisUsage = { today: UsageFigures; month: UsageFigures; hasRows: boolean };

// Today's and this month's figures from the usage ledger, device-local, over every provider. They
// never leave the device.
export async function analysisUsage(now: number): Promise<AnalysisUsage> {
  const ledger = await usageRepo();
  const day = localDay(now);
  const [today, month, hasRows] = await Promise.all([
    ledger.dayUsage(day),
    ledger.monthUsage(day.slice(0, 7)),
    ledger.hasRows(),
  ]);
  return { today, month, hasRows };
}
