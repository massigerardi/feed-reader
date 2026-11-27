import { describe, expect, it } from 'vitest';
import { ISO_COUNTRIES, suggestCountry } from '../../../src/core';

const suggest = (url: string, siteUrl: string | null = null, language: string | null = null) =>
  suggestCountry({ url, siteUrl, language });

describe('ISO_COUNTRIES', () => {
  it('has the 249 alpha-2 codes, each once', () => {
    expect(ISO_COUNTRIES).toHaveLength(249);
    expect(new Set(ISO_COUNTRIES).size).toBe(249);
    for (const code of ISO_COUNTRIES) {
      expect(code).toMatch(/^[A-Z]{2}$/);
    }
    expect(ISO_COUNTRIES).not.toContain('UK');
    expect(ISO_COUNTRIES).not.toContain('EU');
  });
});

describe('suggestCountry', () => {
  it('takes the ccTLD over the language', () => {
    expect(suggest('https://news.example.de/feed', null, 'fr-FR')).toBe('DE');
  });

  it('takes the site host first, then the feed host', () => {
    expect(suggest('https://feeds.example.com/rss', 'https://www.example.fr/')).toBe('FR');
    expect(suggest('https://example.fr/rss', 'https://www.example.com/')).toBe('FR');
  });

  it('gives GB for .uk and .co.uk', () => {
    expect(suggest('https://example.co.uk/feed')).toBe('GB');
    expect(suggest('https://example.uk/feed')).toBe('GB');
  });

  it('skips generic endings such as io and tv, unless under com', () => {
    expect(suggest('https://example.io/feed')).toBeNull();
    expect(suggest('https://example.tv/feed')).toBeNull();
    expect(suggest('https://example.co/feed')).toBeNull();
    expect(suggest('https://example.com.co/feed')).toBe('CO');
  });

  it('never takes .eu or .asia', () => {
    expect(suggest('https://example.eu/feed')).toBeNull();
    expect(suggest('https://example.asia/feed')).toBeNull();
  });

  it('takes the region of the language tag, en-UK as GB, but never en-US', () => {
    expect(suggest('https://example.com/feed', null, 'en-UK')).toBe('GB');
    expect(suggest('https://example.com/feed', null, 'en_GB')).toBe('GB');
    expect(suggest('https://example.com/feed', null, 'pt-br')).toBe('BR');
    expect(suggest('https://example.com/feed', null, 'en-US')).toBeNull();
    expect(suggest('https://example.com/feed', null, 'en-us')).toBeNull();
  });

  it('takes a bare language that points to one country, and no other', () => {
    expect(suggest('https://example.com/feed', null, 'it')).toBe('IT');
    expect(suggest('https://example.com/feed', null, 'uk')).toBe('UA');
    expect(suggest('https://example.com/feed', null, 'es')).toBeNull();
    expect(suggest('https://example.com/feed', null, 'en')).toBeNull();
  });

  it('gives none for an invalid tag, without throwing', () => {
    for (const language of ['', 'x', '!!', 'en--GB', 'toString']) {
      expect(suggest('https://example.com/feed', null, language)).toBeNull();
    }
  });

  it('gives GB for bbc.com with en-gb', () => {
    expect(suggest('https://feeds.bbci.co.uk/news/rss.xml', 'https://www.bbc.com/', 'en-gb')).toBe(
      'GB',
    );
    expect(suggest('https://www.bbc.com/rss', 'https://www.bbc.com/', 'en-gb')).toBe('GB');
  });

  it('gives none without any signal', () => {
    expect(suggest('https://fixtures.local/rss2-utf8-content.xml', null, 'en-us')).toBeNull();
  });
});
