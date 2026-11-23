import { describe, expect, it } from 'vitest';
import { feedUrlKey, normalizeFeedInput } from '../../../src/core';

describe('normalizeFeedInput', () => {
  it('trims and returns the parsed href', () => {
    expect(normalizeFeedInput('  https://Example.com/feed.xml \n')).toBe(
      'https://example.com/feed.xml',
    );
  });

  it('keeps an http scheme', () => {
    expect(normalizeFeedInput('http://example.com/rss')).toBe('http://example.com/rss');
  });

  it('prepends https:// when there is no scheme', () => {
    expect(normalizeFeedInput('example.com/feed')).toBe('https://example.com/feed');
    expect(normalizeFeedInput('localhost:8080/feed')).toBe('https://localhost:8080/feed');
  });

  it('rejects empty input, text that is not a URL and non-http schemes', () => {
    expect(normalizeFeedInput('')).toBeNull();
    expect(normalizeFeedInput('   ')).toBeNull();
    expect(normalizeFeedInput('not a url')).toBeNull();
    expect(normalizeFeedInput('https://example.com/my feed.xml')).toBeNull();
    expect(normalizeFeedInput('ftp://example.com/feed')).toBeNull();
    expect(normalizeFeedInput('file:///etc/passwd')).toBeNull();
    expect(normalizeFeedInput('javascript:alert(1)')).toBeNull();
    expect(normalizeFeedInput('https://')).toBeNull();
  });
});

describe('feedUrlKey', () => {
  it('ignores the scheme, host case and a trailing slash', () => {
    const key = feedUrlKey('https://example.com/feed');
    expect(feedUrlKey('http://Example.com/feed/')).toBe(key);
    expect(feedUrlKey('http://EXAMPLE.COM/feed//')).toBe(key);
    expect(key).toBe('example.com/feed');
  });

  it('drops the fragment and keeps the query', () => {
    expect(feedUrlKey('https://example.com/feed?format=rss#top')).toBe(
      'example.com/feed?format=rss',
    );
    expect(feedUrlKey('https://example.com/feed?format=atom')).not.toBe(
      feedUrlKey('https://example.com/feed?format=rss'),
    );
  });

  it('keeps a non-default port and drops a default one', () => {
    expect(feedUrlKey('https://example.com:8443/feed')).toBe('example.com:8443/feed');
    expect(feedUrlKey('https://example.com:443/feed')).toBe('example.com/feed');
    expect(feedUrlKey('http://example.com:80/feed')).toBe('example.com/feed');
  });

  it('keys a bare origin by its host', () => {
    expect(feedUrlKey('https://example.com/')).toBe('example.com');
    expect(feedUrlKey('http://example.com')).toBe('example.com');
  });

  it('keeps path case', () => {
    expect(feedUrlKey('https://example.com/Feed')).not.toBe(feedUrlKey('https://example.com/feed'));
  });
});
