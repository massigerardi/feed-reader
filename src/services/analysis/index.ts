import {
  type AnalysisProvider,
  CONSENT_VERSION,
  type Connection,
  type FailureKind,
} from '../../core';
import { type AnalysisRepo, createAnalysisRepo } from '../../data/repos/analysis';
import { isForeground, isNativeApp } from '../../platform/appLifecycle';
import { isOnline } from '../../platform/network';
import {
  type AiBackend,
  getAiBackend,
  getAnalysisPause,
  getConnection,
  setAiBackend,
  setAnalysisPause,
} from '../../platform/preferences';
import { hasApiKey, readDeviceConsent, recordDeviceConsent } from '../../platform/secretStore';
import { appDatabase } from '../database';
import { applyFeedSuggestions } from '../feeds';
import { type AnalysisEvent, createAnalysisController } from './controller';
import { createFakeProvider } from './fakeProvider';
import { runAnalysis } from './runAnalysis';
import { setCurrentStatus } from './status';

export type { AiBackend } from '../../platform/preferences';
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

// No real provider exists before AI-03: the browser dev mode uses the deterministic fake, and the
// app and production builds have none, so nothing is ever sent from them.
export async function createProvider(connection: Connection): Promise<AnalysisProvider | null> {
  if (isNativeApp() || !import.meta.env.DEV) {
    return null;
  }
  return createFakeProvider(connection);
}

function newRef(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(REF_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// A compatible server needs an http(s) base URL with a host.
export function isValidConnection(connection: Connection): boolean {
  if (connection.kind !== 'compatible') {
    return true;
  }
  try {
    const url = new URL(connection.baseURL ?? '');
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

const controller = createAnalysisController({
  now: Date.now,
  newRef,
  readBackend: getAiBackend,
  readConsent: hasCurrentConsent,
  readConnection: getConnection,
  readKeyPresent: hasApiKey,
  isValidConnection,
  isForeground,
  readOnline: isOnline,
  readPause: getAnalysisPause,
  savePause: setAnalysisPause,
  // No usage is recorded before the usage ledger (SET-05) and the daily cap (SET-06) exist, so
  // nothing counts toward the cap yet.
  readRoomUnderCap: async () => true,
  createProvider,
  beforeRun: applyFeedSuggestions,
  getRepo: analysisRepo,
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

// The stored backend and the saved connection, which together decide whether analysis is on.
export const readAnalysisBackend = (): Promise<AiBackend> => getAiBackend();
export const readSavedConnection = (): Promise<Connection | null> => getConnection();

// Stores the backend, then starts a fresh run without waiting for it. A failed write is thrown.
// The consent record, the connection and the key stay as they are.
export async function setAnalysisBackend(backend: AiBackend): Promise<void> {
  await setAiBackend(backend);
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
// failure, or null when there is no connection or provider to test.
export async function testAnalysisKey(): Promise<
  { ok: true } | { ok: false; kind: FailureKind | null }
> {
  // Nothing is sent from a phone without consent, not even the made-up article (D-32).
  const connection = (await hasCurrentConsent()) ? await getConnection() : null;
  const provider = connection === null ? null : await createProvider(connection);
  if (provider === null) {
    return { ok: false, kind: null };
  }
  const outcome = await provider.analyze([{ ref: newRef(), title: TEST_TITLE }]);
  if (!outcome.ok) {
    return { ok: false, kind: outcome.kind };
  }
  void controller.testPassed();
  return { ok: true };
}
