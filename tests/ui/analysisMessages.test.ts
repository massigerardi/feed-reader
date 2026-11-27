import { describe, expect, it } from 'vitest';
import type { AnalysisCondition } from '../../src/services/analysis';
import { analysisMessage } from '../../src/ui/analysisMessages';
import { strings } from '../../src/ui/strings';

const message = (condition: AnalysisCondition, pending = 3) =>
  analysisMessage({ condition, pending, failed: 0 });

const CONDITIONS: AnalysisCondition[] = [
  'consent',
  'missing-key',
  'auth',
  'quota',
  'bad-request',
  'redirect',
  'bad-address',
  'unusable',
  'cap',
  'offline',
  'retry-later',
  'running',
];

describe('analysisMessage', () => {
  it('uses the exact approved consent text with its Review action (D-35)', () => {
    expect(message('consent')).toEqual({
      text: 'Analysis paused: agree again to what is sent from this phone.',
      tone: 'danger',
      action: { label: 'Review' },
    });
  });

  it('maps every condition to one catalog message', () => {
    const copy = strings.aiStatus;
    expect(CONDITIONS.map((condition) => message(condition)?.text)).toEqual([
      copy.consent,
      copy.missingKey,
      copy.auth,
      copy.quota,
      copy.badRequest,
      copy.redirect,
      copy.badAddress,
      copy.unusable,
      copy.cap,
      copy.offline,
      copy.retryLater,
      'Analyzing articles · 3 left',
    ]);
    expect(message('running', 1)?.text).toBe('Analyzing articles · 1 left');
    expect(message('missing-key')?.action).toEqual({ label: copy.enterKey });
    expect(message('auth')?.action).toEqual({ label: copy.checkKey });
    expect(message('offline')?.action).toBeNull();
  });

  it('carries only catalog text: no provider message, address or key', () => {
    const catalog = new Set<string>([
      ...Object.values(strings.aiStatus).filter((value) => typeof value === 'string'),
      'Analyzing articles · 3 left',
    ]);
    for (const condition of CONDITIONS) {
      const shown = message(condition);
      expect(catalog).toContain(shown?.text);
      if (shown?.action) {
        expect(catalog).toContain(shown.action.label);
      }
      expect(JSON.stringify(shown)).not.toMatch(/https?:|sk-|\/v1/);
    }
  });

  it('shows nothing when analysis is off or idle', () => {
    expect(message('off')).toBeNull();
    expect(message('idle')).toBeNull();
  });
});
