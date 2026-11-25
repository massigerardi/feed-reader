import { describe, expect, it } from 'vitest';
import {
  COMPLETE_CONTENT_MIN_CHARS,
  CONSENT_WALL_MAX_CHARS,
  CONSENT_WALL_PHRASES,
  EXTRACTION_MIN_CHARS,
  isCompleteFeedContent,
  isUsableExtraction,
  looksLikeConsentWall,
  TRUNCATION_MARKERS,
} from '../../../src/core';

// Plain prose of exactly n characters.
function prose(n: number): string {
  return 'The council met on Monday to discuss the park. '.repeat(Math.ceil(n / 47)).slice(0, n);
}

describe('content-quality thresholds', () => {
  it('has the thresholds of Pitfall 9', () => {
    expect(COMPLETE_CONTENT_MIN_CHARS).toBe(1500);
    expect(EXTRACTION_MIN_CHARS).toBe(500);
    expect(CONSENT_WALL_MAX_CHARS).toBe(3000);
  });
});

describe('isCompleteFeedContent', () => {
  const text = (n: number) => `${prose(n - 1)}.`;

  it('needs 1,500 plain-text characters', () => {
    expect(isCompleteFeedContent(text(1499))).toBe(false);
    expect(isCompleteFeedContent(text(1500))).toBe(true);
  });

  it('counts the text without tags, with entities decoded and whitespace collapsed', () => {
    // 748 + 1 (&) + 1 (the collapsed break) + n characters.
    const html = (n: number) =>
      `<p>${'a'.repeat(748)}&amp;</p>\n\n  <p><em>${'b'.repeat(n)}</em></p>\n`;
    expect(isCompleteFeedContent(html(749))).toBe(false);
    expect(isCompleteFeedContent(html(750))).toBe(true);
  });

  it('is false for null and empty content', () => {
    expect(isCompleteFeedContent(null)).toBe(false);
    expect(isCompleteFeedContent('')).toBe(false);
  });

  it('has every truncation marker', () => {
    expect(TRUNCATION_MARKERS).toEqual([
      '…',
      '...',
      '[…]',
      'Read more',
      'Continue reading',
      'Leggi tutto',
      'Weiterlesen',
      'Lire la suite',
      'Leer más',
    ]);
  });

  it.each(TRUNCATION_MARKERS)('treats 2,000 characters ending in "%s" as a teaser', (marker) => {
    const body = prose(2000 - marker.length - 1);
    expect(isCompleteFeedContent(`${body} ${marker}`)).toBe(false);
    expect(isCompleteFeedContent(`<p>${body} ${marker.toUpperCase()}</p>  \n`)).toBe(false);
    expect(isCompleteFeedContent(`<p>${body} <a href="/x">${marker.toLowerCase()}</a></p>\n`)).toBe(
      false,
    );
  });

  it('accepts 2,000 characters that mention a marker before the end', () => {
    expect(isCompleteFeedContent(`Read more about it. ${prose(1980)}.`)).toBe(true);
  });
});

describe('isUsableExtraction', () => {
  it('needs 500 characters', () => {
    expect(isUsableExtraction(prose(499))).toBe(false);
    expect(isUsableExtraction(prose(500))).toBe(true);
  });

  it('counts collapsed whitespace once', () => {
    expect(isUsableExtraction(`\n\n   ${prose(499).replace(/ /g, '\n\t ')}   \n`)).toBe(false);
  });

  it('rejects 1,200 characters with "Accept all cookies"', () => {
    const wall = `We use cookies. Accept all cookies to continue. ${prose(1152)}`;
    expect(wall.length).toBe(1200);
    expect(looksLikeConsentWall(wall)).toBe(true);
    expect(isUsableExtraction(wall)).toBe(false);
  });

  it('accepts 5,000 characters that mention cookies once', () => {
    const article = `${prose(2500)} The bakery said it would accept all cookies sent in. ${prose(2446)}`;
    expect(article.length).toBe(5000);
    expect(looksLikeConsentWall(article)).toBe(false);
    expect(isUsableExtraction(article)).toBe(true);
  });
});

describe('looksLikeConsentWall', () => {
  it.each(CONSENT_WALL_PHRASES)('finds "%s" in any case in a short text', (phrase) => {
    expect(looksLikeConsentWall(`Hello. ${phrase.toUpperCase()}. ${prose(600)}`)).toBe(true);
  });

  it('is limited to texts under 3,000 characters', () => {
    const lead = 'Manage consent. ';
    expect(looksLikeConsentWall(lead + prose(CONSENT_WALL_MAX_CHARS - lead.length - 1))).toBe(true);
    expect(looksLikeConsentWall(lead + prose(CONSENT_WALL_MAX_CHARS - lead.length))).toBe(false);
  });

  it('is false for text without a phrase', () => {
    expect(looksLikeConsentWall(prose(800))).toBe(false);
  });
});
