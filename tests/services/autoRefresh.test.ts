import { describe, expect, it } from 'vitest';
import { AUTO_REFRESH_AFTER_MS, shouldAutoRefresh } from '../../src/services/feeds/autoRefresh';

const NOW = 1_767_600_000_000;

describe('shouldAutoRefresh', () => {
  it('waits 15 minutes', () => {
    expect(AUTO_REFRESH_AFTER_MS).toBe(900_000);
  });

  it('refreshes when no refresh has completed yet', () => {
    expect(shouldAutoRefresh(null, NOW)).toBe(true);
  });

  it('leaves data exactly 15 minutes old alone and refreshes 1 ms later', () => {
    expect(shouldAutoRefresh(NOW - 900_000, NOW)).toBe(false);
    expect(shouldAutoRefresh(NOW - 900_001, NOW)).toBe(true);
  });

  it('leaves data 1 minute old alone', () => {
    expect(shouldAutoRefresh(NOW - 60_000, NOW)).toBe(false);
  });

  it('refreshes when the last refresh lies in the future, after the clock moved back', () => {
    expect(shouldAutoRefresh(NOW + 1, NOW)).toBe(true);
    expect(shouldAutoRefresh(NOW + 3_600_000, NOW)).toBe(true);
  });
});
