import { describe, expect, it } from 'vitest';
import type { FailureKind } from '../../../src/core';
import {
  BARREN_PAUSE,
  barrenStep,
  failureAction,
  holdDelay,
  nextAttemptAt,
  REJECTED_PAUSE,
  rejectionStep,
  type Streaks,
} from '../../../src/services/analysis/policy';

const MINUTE = 60_000;
const NONE: Streaks = { barren: 0, barrenIds: [], rejectedInRow: 0 };

describe('analysis failure policy', () => {
  it('waits 5 minutes before the second attempt and 2 hours before the third', () => {
    expect(nextAttemptAt(1, 0)).toBe(5 * MINUTE);
    expect(nextAttemptAt(2, 0)).toBe(120 * MINUTE);
    expect(nextAttemptAt(3, 0)).toBe(120 * MINUTE);
  });

  it('holds for 1, 5, 30 and 120 minutes, or the longer retry-after', () => {
    expect([1, 2, 3, 4, 5].map((strikes) => holdDelay(strikes))).toEqual([
      1 * MINUTE,
      5 * MINUTE,
      30 * MINUTE,
      120 * MINUTE,
      120 * MINUTE,
    ]);
    expect(holdDelay(1, 10 * MINUTE)).toBe(10 * MINUTE);
    expect(holdDelay(3, 10 * MINUTE)).toBe(30 * MINUTE);
  });

  it('gives each failure kind its action', () => {
    const actions = Object.fromEntries(
      (
        [
          'auth',
          'quota',
          'redirect',
          'rate-limit',
          'server',
          'network',
          'timeout',
          'unknown',
          'bad-request',
          'invalid-output',
          'truncated',
          'refused',
        ] satisfies FailureKind[]
      ).map((kind) => [kind, failureAction(kind)]),
    );
    expect(actions).toEqual({
      auth: { step: 'pause', reason: 'auth' },
      quota: { step: 'pause', reason: 'quota' },
      redirect: { step: 'pause', reason: 'redirect' },
      'rate-limit': { step: 'hold' },
      server: { step: 'hold' },
      network: { step: 'hold' },
      timeout: { step: 'hold' },
      unknown: { step: 'hold' },
      'bad-request': { step: 'reject' },
      'invalid-output': { step: 'barren' },
      truncated: { step: 'barren' },
      refused: { step: 'retry' },
    });
  });

  it(`pauses after ${BARREN_PAUSE} barren replies from different batches; retries count once`, () => {
    const first = barrenStep(NONE, [1, 2]);
    const retry = barrenStep(first.streaks, [2, 1]);
    const second = barrenStep(retry.streaks, [2, 3]);
    const third = barrenStep(second.streaks, [4]);
    expect([first.pause, retry.pause, second.pause, third.pause]).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(retry.streaks).toEqual(first.streaks);
    expect(third.streaks).toEqual({ barren: 3, barrenIds: [1, 2, 3, 4], rejectedInRow: 0 });
  });

  it('refunds and isolates a rejected request of several articles', () => {
    expect(rejectionStep(NONE, [[1], [2]], false)).toEqual({
      refund: true,
      isolate: true,
      streaks: NONE,
      pause: false,
    });
  });

  it(`pauses after ${REJECTED_PAUSE} unmarked articles rejected alone; a remembered one never counts`, () => {
    const first = rejectionStep(NONE, [[1]], false);
    expect(first).toEqual({
      refund: false,
      isolate: false,
      streaks: { ...NONE, rejectedInRow: 1 },
      pause: false,
    });
    const remembered = rejectionStep(first.streaks, [[1]], true);
    expect(remembered.pause).toBe(false);
    expect(remembered.streaks.rejectedInRow).toBe(1);
    expect(rejectionStep(remembered.streaks, [[2]], false).pause).toBe(true);
  });

  it('treats one item of several articles sharing a link as rejected alone', () => {
    expect(rejectionStep(NONE, [[1, 2]], false)).toEqual({
      refund: false,
      isolate: false,
      streaks: { ...NONE, rejectedInRow: 1 },
      pause: false,
    });
  });
});
