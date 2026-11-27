import { describe, expect, it } from 'vitest';
import { type AnalysisItemResult, type BatchOutcome, judge } from '../../../src/core';

const results = (n: number): AnalysisItemResult[] =>
  Array.from({ length: n }, (_, i) => ({
    ref: `r${i}`,
    category: 'sport',
    lang: 'en',
    verdicts: [],
  }));

const ok = (n: number, coerced: number): BatchOutcome => ({
  ok: true,
  results: results(n),
  missing: [],
  rejected: 0,
  coerced,
  usage: { input: 300, output: 80 },
});

describe('judge', () => {
  it('refuses a batch of 4 where half the categories were invalid', () => {
    expect(judge(ok(4, 2), 4)).toEqual({
      ok: false,
      kind: 'invalid-output',
      usage: { input: 300, output: 80 },
      billed: true,
    });
  });

  it('passes a batch of 4 with one invalid category', () => {
    const outcome = ok(4, 1);
    expect(judge(outcome, 4)).toBe(outcome);
  });

  it('passes a batch of 3 whatever its invalid categories', () => {
    const outcome = ok(3, 3);
    expect(judge(outcome, 3)).toBe(outcome);
  });

  it('leaves a failure unchanged', () => {
    const failure: BatchOutcome = { ok: false, kind: 'server', usage: null, billed: true };
    expect(judge(failure, 10)).toBe(failure);
  });
});
