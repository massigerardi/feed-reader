import { describe, expect, it } from 'vitest';
import { type FeedHealthFields, feedHealthHint, STALE_DAYS } from '../../src/ui/feedHealth';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = 1_767_600_000_000;

function feed(fields: Partial<FeedHealthFields>): FeedHealthFields {
  return {
    lastError: null,
    lastFetchedAt: NOW - HOUR,
    lastNewArticleAt: NOW - HOUR,
    createdAt: NOW - 100 * DAY,
    ...fields,
  };
}

describe('feedHealthHint', () => {
  it('stales after 30 days', () => {
    expect(STALE_DAYS).toBe(30);
  });

  it('gives failed when the last fetch failed, even after 40 days without new articles', () => {
    expect(
      feedHealthHint(feed({ lastError: 'http-error', lastNewArticleAt: NOW - 40 * DAY }), NOW),
    ).toEqual({
      kind: 'failed',
    });
    expect(feedHealthHint(feed({ lastError: 'network', lastFetchedAt: null }), NOW)).toEqual({
      kind: 'failed',
    });
  });

  it('gives stale with 30 at exactly 30 days, and not at 29 days 23 hours', () => {
    expect(feedHealthHint(feed({ lastNewArticleAt: NOW - 30 * DAY }), NOW)).toEqual({
      kind: 'stale',
      days: 30,
    });
    expect(feedHealthHint(feed({ lastNewArticleAt: NOW - 29 * DAY - 23 * HOUR }), NOW)).toEqual({
      kind: 'updated',
      at: NOW - HOUR,
    });
    expect(
      feedHealthHint(
        feed({ lastNewArticleAt: NOW - 29 * DAY - 23 * HOUR, lastFetchedAt: null }),
        NOW,
      ),
    ).toEqual({ kind: 'never' });
  });

  it('counts whole days', () => {
    expect(feedHealthHint(feed({ lastNewArticleAt: NOW - 31 * DAY - 23 * HOUR }), NOW)).toEqual({
      kind: 'stale',
      days: 31,
    });
  });

  it('counts from createdAt when no fetch has added articles', () => {
    expect(
      feedHealthHint(feed({ lastNewArticleAt: null, createdAt: NOW - 45 * DAY }), NOW),
    ).toEqual({ kind: 'stale', days: 45 });
    expect(feedHealthHint(feed({ lastNewArticleAt: null, createdAt: NOW - 2 * DAY }), NOW)).toEqual(
      { kind: 'updated', at: NOW - HOUR },
    );
  });

  it('gives never for a feed never fetched that is not stale', () => {
    expect(
      feedHealthHint(
        feed({ lastFetchedAt: null, lastNewArticleAt: null, createdAt: NOW - DAY }),
        NOW,
      ),
    ).toEqual({ kind: 'never' });
  });

  it('gives updated with the last fetch time for a fetched feed that is not stale', () => {
    expect(feedHealthHint(feed({ lastFetchedAt: NOW - 5 * HOUR }), NOW)).toEqual({
      kind: 'updated',
      at: NOW - 5 * HOUR,
    });
  });
});
