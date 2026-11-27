// Article analysis for the UI, wired to the platform adapters and the shared app database. Nothing is
// read or sent unless the backend is the user's own key, this phone holds consent to the current
// disclosure (D-32) and a connection is saved. Until the real providers exist (AI-03), only the
// browser dev mode has a provider, the deterministic fake: a device or production build sends
// nothing.
import { type AnalysisProvider, CONSENT_VERSION, type Connection } from '../../core';
import { type AnalysisRepo, createAnalysisRepo } from '../../data/repos/analysis';
import { isNativeApp } from '../../platform/appLifecycle';
import { getAiBackend, getConnection } from '../../platform/preferences';
import { readDeviceConsent } from '../../platform/secretStore';
import { appDatabase } from '../database';
import { applyFeedSuggestions } from '../feeds';
import { singleFlight } from '../feeds/refreshAll';
import { createFakeProvider } from './fakeProvider';
import { runAnalysis, type SavedCategory } from './runAnalysis';

export type { SavedCategory } from './runAnalysis';

export type AnalysisEvent = { kind: 'saved'; rows: SavedCategory[] };

const REF_BYTES = 4;

let repo: Promise<AnalysisRepo> | null = null;

function analysisRepo(): Promise<AnalysisRepo> {
  repo ??= appDatabase().then(createAnalysisRepo);
  return repo;
}

const listeners = new Set<(event: AnalysisEvent) => void>();

// Calls the listener with each batch of saved results. Returns the unsubscribe function.
export function subscribeAnalysis(listener: (event: AnalysisEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event: AnalysisEvent): void {
  for (const listener of listeners) {
    listener(event);
  }
}

// The provider for the connection, or null: on a device and in a production build there is none
// until the real providers arrive (AI-03).
export async function createProvider(connection: Connection): Promise<AnalysisProvider | null> {
  if (isNativeApp() || !import.meta.env.DEV) {
    return null;
  }
  return createFakeProvider(connection);
}

// Four random bytes in hex, never derived from an article's id.
function newRef(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(REF_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Analyzes every pending article, when analysis is on. A call made while a run is going joins it.
// Never throws: a failed run is tried again on the next start or resume.
export const requestAnalysis: () => Promise<void> = singleFlight(async () => {
  try {
    if ((await getAiBackend()) !== 'own-key') {
      return;
    }
    if ((await readDeviceConsent()) !== CONSENT_VERSION) {
      return;
    }
    const connection = await getConnection();
    const provider = connection === null ? null : await createProvider(connection);
    if (provider === null) {
      return;
    }
    try {
      await applyFeedSuggestions();
    } catch {
      // Suggestions are best effort: articles go with the countries stored so far.
    }
    await runAnalysis({
      provider,
      repo: await analysisRepo(),
      now: Date.now,
      newRef,
      onSaved: (rows) => emit({ kind: 'saved', rows }),
    });
  } catch {
    // The error is not logged: it may hold article data or provider text.
  }
});
