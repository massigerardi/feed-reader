import { describe, expect, it } from 'vitest';
import {
  COMMON_FEED_PATHS,
  dedupeCandidates,
  type FeedCandidate,
  feedTypeFromMime,
} from '../../../src/core';

describe('feedTypeFromMime', () => {
  it.each([
    ['application/rss+xml', 'rss'],
    ['application/atom+xml', 'atom'],
    ['application/rdf+xml', 'rdf'],
    ['application/xml', 'unknown'],
    ['text/xml', 'unknown'],
  ])('maps %s to %s', (mime, type) => {
    expect(feedTypeFromMime(mime)).toBe(type);
  });

  it('ignores case', () => {
    expect(feedTypeFromMime('Application/RSS+XML')).toBe('rss');
    expect(feedTypeFromMime('TEXT/XML')).toBe('unknown');
  });

  it('ignores parameters and surrounding spaces', () => {
    expect(feedTypeFromMime('application/atom+xml; charset=utf-8')).toBe('atom');
    expect(feedTypeFromMime(' application/rss+xml ;charset="UTF-8"')).toBe('rss');
  });

  it.each([
    'application/feed+json',
    'application/json',
    'text/html',
    'text/css',
    '',
    'constructor',
    'toString',
  ])('gives null for %j', (mime) => {
    expect(feedTypeFromMime(mime)).toBeNull();
  });

  it('gives null for a missing type', () => {
    expect(feedTypeFromMime(null)).toBeNull();
  });
});

describe('COMMON_FEED_PATHS', () => {
  it('lists the six probed paths in order', () => {
    expect(COMMON_FEED_PATHS).toEqual([
      '/feed',
      '/rss',
      '/feed.xml',
      '/rss.xml',
      '/atom.xml',
      '/index.xml',
    ]);
  });
});

describe('dedupeCandidates', () => {
  const candidate = (url: string, title: string | null = null): FeedCandidate => ({
    url,
    title,
    type: 'rss',
  });

  it('keeps the first candidate per feed URL key, in order', () => {
    expect(
      dedupeCandidates([
        candidate('https://ex.com/feed.xml', 'First'),
        candidate('https://ex.com/atom.xml', 'Atom'),
        candidate('http://EX.com/feed.xml/', 'Second'),
        candidate('https://ex.com/feed.xml#top', 'Third'),
        candidate('https://ex.com/feed.xml?page=2', 'Query'),
      ]),
    ).toEqual([
      candidate('https://ex.com/feed.xml', 'First'),
      candidate('https://ex.com/atom.xml', 'Atom'),
      candidate('https://ex.com/feed.xml?page=2', 'Query'),
    ]);
  });

  it('returns an empty list for an empty list', () => {
    expect(dedupeCandidates([])).toEqual([]);
  });
});
