import { describe, expect, it } from 'vitest';
import { parseFeedDate } from '../../../src/core/feed/date';

describe('parseFeedDate', () => {
  it.each([
    // RFC 822 / 1123
    ['Tue, 03 Jun 2003 09:39:21 GMT', Date.UTC(2003, 5, 3, 9, 39, 21)],
    ['03 Jun 2003 09:39:21 GMT', Date.UTC(2003, 5, 3, 9, 39, 21)],
    ['Tue, 3 Jun 2003 09:39:21 EST', Date.UTC(2003, 5, 3, 14, 39, 21)],
    ['Tue, 03 Jun 03 09:39:21 GMT', Date.UTC(2003, 5, 3, 9, 39, 21)],
    ['Sat, 01 Jan 99 00:00:00 GMT', Date.UTC(1999, 0, 1)],
    ['Tue, 03 Jun 2003 09:39 GMT', Date.UTC(2003, 5, 3, 9, 39)],
    ['Tue, 03 Jun 2003 09:39:21 +0200', Date.UTC(2003, 5, 3, 7, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 -0500', Date.UTC(2003, 5, 3, 14, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 +0530', Date.UTC(2003, 5, 3, 4, 9, 21)],
    ['Tue, 03 Jun 2003 09:39:21 UT', Date.UTC(2003, 5, 3, 9, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 UTC', Date.UTC(2003, 5, 3, 9, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 Z', Date.UTC(2003, 5, 3, 9, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 EDT', Date.UTC(2003, 5, 3, 13, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 CST', Date.UTC(2003, 5, 3, 15, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 CDT', Date.UTC(2003, 5, 3, 14, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 MST', Date.UTC(2003, 5, 3, 16, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 MDT', Date.UTC(2003, 5, 3, 15, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 PST', Date.UTC(2003, 5, 3, 17, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21 PDT', Date.UTC(2003, 5, 3, 16, 39, 21)],
    ['Tue, 03 Jun 2003 09:39:21', Date.UTC(2003, 5, 3, 9, 39, 21)],
    ['tue, 03 jun 2003 09:39:21 gmt', Date.UTC(2003, 5, 3, 9, 39, 21)],
    // ISO 8601 / RFC 3339
    ['2026-01-02T03:04:05Z', Date.UTC(2026, 0, 2, 3, 4, 5)],
    ['2026-01-02T03:04:05+02:00', Date.UTC(2026, 0, 2, 1, 4, 5)],
    ['2026-01-02T03:04:05-0530', Date.UTC(2026, 0, 2, 8, 34, 5)],
    ['2026-01-02T03:04:05.123Z', Date.UTC(2026, 0, 2, 3, 4, 5, 123)],
    ['2026-01-02T03:04:05.5+01:00', Date.UTC(2026, 0, 2, 2, 4, 5, 500)],
    ['2026-01-02T03:04:05', Date.UTC(2026, 0, 2, 3, 4, 5)],
    ['2026-01-02 03:04:05Z', Date.UTC(2026, 0, 2, 3, 4, 5)],
    ['2026-01-02', Date.UTC(2026, 0, 2)],
    ['  2026-01-02  ', Date.UTC(2026, 0, 2)],
  ])('parses %s', (value, expected) => {
    expect(parseFeedDate(value)).toBe(expected);
  });

  it.each([
    'mar., 6 janv. 2026 10:00:00 +0100',
    '6 Juni 2026 10:00:00',
    'sometime yesterday',
    'Tue, 03 Jun 2003 09:39:21 XYZ',
    'Tue, 31 Feb 2003 09:39:21 GMT',
    'Tue, 03 Jun 2003 25:39:21 GMT',
    '2026-13-02',
    '2026-02-30T00:00:00Z',
    '',
    '   ',
  ])('returns null for %j', (value) => {
    expect(parseFeedDate(value)).toBeNull();
  });

  it('returns null for a missing date', () => {
    expect(parseFeedDate(null)).toBeNull();
    expect(parseFeedDate(undefined)).toBeNull();
  });
});
