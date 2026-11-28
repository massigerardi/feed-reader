import {
  type AnalysisProvider,
  CONSENT_VERSION,
  type Connection,
  type FailureKind,
  type ProviderKind,
  requestEstimate,
} from '../../core';
import { type AnalysisRepo, createAnalysisRepo } from '../../data/repos/analysis';
import {
  createUsageRepo,
  localDay,
  type UsageFigures,
  type UsageRepo,
} from '../../data/repos/usage';
import { isForeground, isNativeApp } from '../../platform/appLifecycle';
import { httpPost } from '../../platform/http';
import { isOnline } from '../../platform/network';
import {
  type AiBackend,
  getAiBackend,
  getAnalysisPause,
  getConnection,
  getDailyCap,
  setAiBackend,
  setAnalysisPause,
  setConnection,
  setDailyCap,
} from '../../platform/preferences';
import {
  deleteApiKey,
  hasApiKeyFor,
  readApiKey,
  readDeviceConsent,
  recordDeviceConsent,
  writeApiKey,
} from '../../platform/secretStore';
import { appDatabase } from '../database';
import { applyFeedSuggestions } from '../feeds';
import { checkBaseUrl } from './baseUrl';
import { connectionOrigin, DEFAULT_MODELS, needsKey } from './connection';
import { type AnalysisEvent, createAnalysisController } from './controller';
import { createFakeProvider } from './fakeProvider';
import type { ProviderConfig } from './models';
import { runAnalysis, settlementOf } from './runAnalysis';
import { setCurrentStatus } from './status';

export type { UsageFigures } from '../../data/repos/usage';
export type { AiBackend } from '../../platform/preferences';
export { type BaseUrlCheck, checkBaseUrl } from './baseUrl';
export { connectionOrigin, DEFAULT_MODELS, needsKey, PROVIDER_ORIGINS } from './connection';
export type { AnalysisEvent } from './controller';
export type { SavedCategory } from './runAnalysis';
export {
  type AnalysisCondition,
  type AnalysisStatus,
  type CategoryState,
  categoryState,
  currentAnalysisStatus,
} from './status';

const REF_BYTES = 4;
// The one made-up article a key test sends: no user data.
const TEST_TITLE = 'Connection test';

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

// The saved connection's own provider, never another one or another model. In the app it reads the
// key saved for the connection's origin and loads the SDK only then; it gives none when a needed key
// is missing or a compatible base URL is not allowed. The browser dev mode uses the deterministic
// fake, and a production build in a browser has none, so nothing is ever sent from there.
export async function createProvider(connection: Connection): Promise<AnalysisProvider | null> {
  if (!isNativeApp()) {
    return import.meta.env.DEV ? createFakeProvider(connection) : null;
  }
  const origin = connectionOrigin(connection);
  const apiKey = origin !== null && needsKey(connection) ? await readApiKey(origin) : null;
  if (needsKey(connection) && apiKey === null) {
    return null;
  }
  let config: ProviderConfig;
  if (connection.kind === 'compatible') {
    const address = checkBaseUrl(connection.baseURL ?? '');
    if (!address.ok) {
      return null;
    }
    config = {
      kind: 'compatible',
      apiKey,
      model: connection.model,
      baseURL: address.baseURL,
      jsonMode: connection.jsonMode,
    };
  } else {
    config = { kind: connection.kind, apiKey: apiKey ?? '', model: connection.model };
  }
  const { cloudProvider } = await import('./classifyBatch');
  return cloudProvider(config, httpPost);
}

function newRef(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(REF_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// A compatible server's base URL must pass the base URL policy (D-18), also when it was restored or
// edited by hand.
export function isValidConnection(connection: Connection): boolean {
  return connection.kind !== 'compatible' || checkBaseUrl(connection.baseURL ?? '').ok;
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

// What the connect form gives: the trimmed key ('' for none), and for a compatible server the base
// URL as typed and the trimmed model.
export type ConnectInput =
  | { kind: Exclude<ProviderKind, 'compatible'>; key: string }
  | { kind: 'compatible'; key: string; baseURL: string; model: string };

// Saves a new connection and turns analysis on: the key for the connection's origin when one was
// typed, the connection, then the own-key backend, then starts a fresh run like a new connection
// (D-30) without waiting for it. Gives the saved connection. Input the form should have refused (no
// key for a cloud provider, a disallowed base URL, no model) or a failed step is thrown and stops
// the ones after it.
export async function connectAnalysis(input: ConnectInput): Promise<Connection> {
  let connection: Connection;
  if (input.kind === 'compatible') {
    const address = checkBaseUrl(input.baseURL);
    if (!address.ok || input.model === '') {
      throw new Error('invalid-connection');
    }
    connection = {
      kind: 'compatible',
      model: input.model,
      baseURL: address.baseURL,
      hasKey: input.key !== '',
    };
  } else {
    if (input.key === '') {
      throw new Error('invalid-connection');
    }
    connection = { kind: input.kind, model: DEFAULT_MODELS[input.kind], hasKey: true };
  }
  if (input.key !== '') {
    const origin = connectionOrigin(connection);
    if (origin === null) {
      throw new Error('invalid-connection');
    }
    await writeApiKey(origin, input.key);
  }
  await setConnection(connection);
  await setAiBackend('own-key');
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

// Sends one made-up article through the saved connection: no user data. A test that passes clears
// waits and pauses like a new connection (D-30); one that fails changes nothing and gives its
// failure, cap when its booking does not fit under the daily cap (nothing is sent then), or null when
// there is no connection or provider to test.
export async function testAnalysisKey(): Promise<
  { ok: true } | { ok: false; kind: FailureKind | 'cap' | null }
> {
  // Nothing is sent from a phone without consent, not even the made-up article (D-32).
  const connection = (await hasCurrentConsent()) ? await getConnection() : null;
  const provider = connection === null ? null : await createProvider(connection);
  if (provider === null) {
    return { ok: false, kind: null };
  }
  const prompts = [{ ref: newRef(), title: TEST_TITLE }];
  // A real request: it reserves within the cap and settles like any other, with no article stored.
  const ledger = await usageRepo();
  const booking = {
    day: localDay(Date.now()),
    providerId: provider.id,
    reserved: requestEstimate(prompts, provider.outputHeadroom),
  };
  const reserved = await ledger.reserve({
    day: booking.day,
    providerId: booking.providerId,
    tokens: booking.reserved,
    dailyCap: await getDailyCap(),
  });
  if (!reserved) {
    return { ok: false, kind: 'cap' };
  }
  const outcome = await provider.analyze(prompts);
  await ledger.settle({ ...booking, articles: 0 }, settlementOf(outcome));
  if (!outcome.ok) {
    return { ok: false, kind: outcome.kind };
  }
  void controller.testPassed();
  return { ok: true };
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
