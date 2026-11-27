import { describe, expect, it } from 'vitest';
import { formatRelativeTime, formatShortRelativeTime } from '../../src/ui/relativeTime';

const NOW = Date.UTC(2026, 0, 10, 12, 0, 0);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('formatRelativeTime', () => {
  it('uses the largest unit that fits', () => {
    expect(formatRelativeTime(NOW - 30_000, NOW)).toBe('30 seconds ago');
    expect(formatRelativeTime(NOW - 5 * MINUTE, NOW)).toBe('5 minutes ago');
    expect(formatRelativeTime(NOW - 3 * HOUR - 20 * MINUTE, NOW)).toBe('3 hours ago');
    expect(formatRelativeTime(NOW - 3 * DAY, NOW)).toBe('3 days ago');
    expect(formatRelativeTime(NOW - 15 * DAY, NOW)).toBe('2 weeks ago');
    expect(formatRelativeTime(NOW - 65 * DAY, NOW)).toBe('2 months ago');
    expect(formatRelativeTime(NOW - 800 * DAY, NOW)).toBe('2 years ago');
  });

  it('uses words for the nearest units', () => {
    expect(formatRelativeTime(NOW, NOW)).toBe('now');
    expect(formatRelativeTime(NOW - DAY, NOW)).toBe('yesterday');
  });

  it('formats a time in the future', () => {
    expect(formatRelativeTime(NOW + 2 * HOUR, NOW)).toBe('in 2 hours');
  });
});

describe('formatShortRelativeTime', () => {
  it('uses the narrow form with the same units, leaving the long form as it was', () => {
    expect(formatShortRelativeTime(NOW - 3 * HOUR, NOW)).toBe('3h ago');
    expect(formatRelativeTime(NOW - 3 * HOUR, NOW)).toBe('3 hours ago');
    expect(formatShortRelativeTime(NOW - 5 * MINUTE, NOW)).toBe('5m ago');
    expect(formatShortRelativeTime(NOW - 3 * DAY, NOW)).toBe('3d ago');
    expect(formatShortRelativeTime(NOW - 15 * DAY, NOW)).toBe('2w ago');
    expect(formatShortRelativeTime(NOW, NOW)).toBe('now');
  });
});
