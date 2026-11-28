import { describe, expect, it } from 'vitest';
import { parseDailyLimit } from '../../src/ui/dailyLimit';

describe('parseDailyLimit', () => {
  it('reads ASCII digits from 20,000 to the largest safe integer, ignoring surrounding spaces', () => {
    expect(parseDailyLimit('20000')).toBe(20_000);
    expect(parseDailyLimit('200000')).toBe(200_000);
    expect(parseDailyLimit('  50000 ')).toBe(50_000);
    expect(parseDailyLimit('020000')).toBe(20_000);
    expect(parseDailyLimit('9007199254740991')).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('refuses anything else', () => {
    for (const text of [
      '',
      '   ',
      '19999',
      '0',
      '1.5',
      '20000.0',
      '200,000',
      '200 000',
      '-1',
      '-20000',
      '+5',
      '+20000',
      '2e5',
      'abc',
      '20000a',
      '０５００００',
      '٢٠٠٠٠',
      '9007199254740992',
      '99999999999999999999',
    ]) {
      expect(parseDailyLimit(text)).toBeNull();
    }
  });
});
