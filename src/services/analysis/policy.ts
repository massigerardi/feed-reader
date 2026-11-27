// What a failed or barren batch does, as pure functions of its outcome and the run's streaks. An
// attempt is refunded only when the request was certainly not billed (D-27), except for an article
// the provider rejects when sent alone, which keeps it (D-31). One article's own retries count once
// toward a pause (D-33).
import type { FailureKind, PauseReason } from '../../core';

// The wait before an article's second and third attempt (D-16).
export const ATTEMPT_DELAYS_MS = [5 * 60_000, 2 * 60 * 60_000] as const;
// The hold after the 1st, 2nd, 3rd and every later transient failure in a row.
export const HOLD_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000] as const;
// Barren replies from different batches that pause analysis (D-15).
export const BARREN_PAUSE = 3;
// Previously unmarked articles rejected alone, with no stored result between, that pause analysis.
export const REJECTED_PAUSE = 2;

// What a failure kind does to the whole run.
export type FailureAction =
  | { step: 'pause'; reason: 'auth' | 'quota' | 'redirect' }
  // A transient failure: no batch is sent until the hold ends.
  | { step: 'hold' }
  // The provider rejected the request: isolate its articles.
  | { step: 'reject' }
  // A reply with nothing usable.
  | { step: 'barren' }
  // The articles' own failure (a refusal): they wait for their next attempt, the run goes on.
  | { step: 'retry' };

export function failureAction(kind: FailureKind): FailureAction {
  switch (kind) {
    case 'auth':
    case 'quota':
    case 'redirect':
      return { step: 'pause', reason: kind };
    case 'rate-limit':
    case 'server':
    case 'network':
    case 'timeout':
    case 'unknown':
      return { step: 'hold' };
    case 'bad-request':
      return { step: 'reject' };
    case 'invalid-output':
    case 'truncated':
      return { step: 'barren' };
    case 'refused':
      return { step: 'retry' };
  }
}

// When an article that has made `attempts` attempts may be sent again (D-16).
export function nextAttemptAt(attempts: number, now: number): number {
  const index = Math.min(Math.max(attempts, 1), ATTEMPT_DELAYS_MS.length) - 1;
  return now + ATTEMPT_DELAYS_MS[index];
}

// How long the `strikes`-th hold in a row lasts, or the provider's longer retry-after.
export function holdDelay(strikes: number, retryAfterMs?: number): number {
  const index = Math.min(Math.max(strikes, 1), HOLD_DELAYS_MS.length) - 1;
  return Math.max(HOLD_DELAYS_MS[index], retryAfterMs ?? 0);
}

export type Streaks = { barren: number; barrenIds: number[]; rejectedInRow: number };

// A barren reply counts toward the pause only when it held an article no barren reply held before,
// so retries of the same articles count once (D-33).
export function barrenStep(
  streaks: Streaks,
  ids: readonly number[],
): { streaks: Streaks; pause: boolean } {
  const known = new Set(streaks.barrenIds);
  const fresh = ids.filter((id) => !known.has(id));
  if (fresh.length === 0) {
    return { streaks, pause: false };
  }
  const barren = streaks.barren + 1;
  return {
    streaks: { ...streaks, barren, barrenIds: [...streaks.barrenIds, ...fresh] },
    pause: barren >= BARREN_PAUSE,
  };
}

// A rejected request of several items is refunded and its items are sent one at a time. An item
// rejected alone keeps its attempt (D-31) and is remembered; only the rejection of an item not
// rejected alone before counts toward the pause, so a remembered one never pauses analysis again.
// `items` holds the ids of each request item's articles: one, or every article sharing its link.
export function rejectionStep(
  streaks: Streaks,
  items: readonly (readonly number[])[],
  rememberedAlone: boolean,
): { refund: boolean; isolate: boolean; streaks: Streaks; pause: boolean } {
  if (items.length > 1) {
    return { refund: true, isolate: true, streaks, pause: false };
  }
  if (rememberedAlone) {
    return { refund: false, isolate: false, streaks, pause: false };
  }
  const rejectedInRow = streaks.rejectedInRow + 1;
  return {
    refund: false,
    isolate: false,
    streaks: { ...streaks, rejectedInRow },
    pause: rejectedInRow >= REJECTED_PAUSE,
  };
}

// The pause a run ends with, for the stored state.
export type RunPause = Exclude<PauseReason, 'hold'>;
