// Refuses a reply that is too broken to trust (D-15): in a batch of 4 or more, when at least half of
// the results had an invalid category, the whole reply is an invalid-output failure, so nothing is
// stored and the articles stay pending. A single invalid category in a sound reply becomes other.
import type { BatchOutcome } from './provider';

const MIN_JUDGED_BATCH = 4;

export function judge(outcome: BatchOutcome, batchSize: number): BatchOutcome {
  if (
    outcome.ok &&
    batchSize >= MIN_JUDGED_BATCH &&
    outcome.coerced * 2 >= outcome.results.length
  ) {
    return { ok: false, kind: 'invalid-output', usage: outcome.usage, billed: true };
  }
  return outcome;
}
