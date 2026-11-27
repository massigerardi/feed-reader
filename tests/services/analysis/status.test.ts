import { describe, expect, it } from 'vitest';
import { type AnalysisPauseState, EMPTY_ANALYSIS_PAUSE } from '../../../src/core';
import {
  categoryState,
  deriveStatus,
  type StatusInputs,
} from '../../../src/services/analysis/status';

const NOW = 10_000;

const base: StatusInputs = {
  backend: 'own-key',
  consent: true,
  hasConnection: true,
  keyMissing: false,
  addressValid: true,
  pause: EMPTY_ANALYSIS_PAUSE,
  online: true,
  overCap: false,
  running: false,
  pending: 2,
  now: NOW,
};

const paused = (reason: AnalysisPauseState['reason'], until: number | null = null) => ({
  ...EMPTY_ANALYSIS_PAUSE,
  reason,
  until,
});

// Every condition at once, then each row taken away in priority order.
const everything: StatusInputs = {
  ...base,
  consent: false,
  keyMissing: true,
  addressValid: false,
  pause: paused('auth'),
  online: false,
  overCap: true,
  running: true,
};

describe('deriveStatus', () => {
  it('walks the eleven rows in priority order, consent first', () => {
    const steps: [Partial<StatusInputs>, string][] = [
      [{}, 'consent'],
      [{ consent: true }, 'missing-key'],
      [{ keyMissing: false }, 'auth'],
      [{ pause: paused('quota') }, 'quota'],
      [{ pause: paused('bad-request') }, 'bad-request'],
      [{ pause: paused('redirect') }, 'redirect'],
      [{ pause: paused('unusable') }, 'bad-address'],
      [{ addressValid: true }, 'unusable'],
      [{ pause: paused('hold', NOW + 1) }, 'cap'],
      [{ overCap: false }, 'offline'],
      [{ online: true }, 'retry-later'],
      [{ pause: EMPTY_ANALYSIS_PAUSE }, 'running'],
      [{ running: false }, 'idle'],
    ];
    let inputs = everything;
    const seen = steps.map(([change]) => {
      inputs = { ...inputs, ...change };
      return deriveStatus(inputs);
    });
    expect(seen).toEqual(steps.map(([, condition]) => condition));
  });

  it('is off without the own-key backend or a saved connection, consent still first', () => {
    expect(deriveStatus({ ...everything, backend: 'none' })).toBe('off');
    expect(deriveStatus({ ...base, hasConnection: false })).toBe('off');
    expect(deriveStatus({ ...base, hasConnection: false, consent: false })).toBe('consent');
  });

  it('shows cap, offline and retry later only while articles are pending', () => {
    const idle = { ...base, pending: 0 };
    expect(deriveStatus({ ...idle, overCap: true })).toBe('idle');
    expect(deriveStatus({ ...idle, online: false })).toBe('idle');
    expect(deriveStatus({ ...idle, pause: paused('hold', NOW + 1) })).toBe('idle');
    expect(deriveStatus({ ...idle, pause: paused('auth') })).toBe('auth');
  });

  it('ends retry later when the hold ends', () => {
    expect(deriveStatus({ ...base, pause: paused('hold', NOW) })).toBe('idle');
    expect(deriveStatus({ ...base, pause: paused('hold', NOW + 1) })).toBe('retry-later');
  });
});

describe('categoryState', () => {
  it('shows a stored category whether or not AI is on', () => {
    for (const aiOn of [true, false]) {
      expect(categoryState({ categoryKey: 'sport', attempts: 3, lastError: 'x', aiOn })).toEqual({
        kind: 'done',
        categoryKey: 'sport',
      });
    }
  });

  it('is pending while attempts remain or the last one is unsettled, failed after 3 with an error', () => {
    const at = (attempts: number, lastError: string | null) =>
      categoryState({ categoryKey: null, attempts, lastError, aiOn: true });
    expect(at(0, null)).toEqual({ kind: 'pending' });
    expect(at(2, 'refused')).toEqual({ kind: 'pending' });
    expect(at(3, null)).toEqual({ kind: 'pending' });
    expect(at(3, 'refused')).toEqual({ kind: 'failed' });
  });

  it('gives no line with AI off and no category', () => {
    expect(
      categoryState({ categoryKey: null, attempts: 3, lastError: 'x', aiOn: false }),
    ).toBeNull();
  });
});
