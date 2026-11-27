import { describe, expect, it } from 'vitest';
import { MAX_LINK_CHARS, MAX_TITLE_CHARS, toPromptInput, truncate } from '../../../src/core';

describe('toPromptInput', () => {
  it('returns exactly country, title and link when the feed has a country', () => {
    const input = toPromptInput({
      title: 'Local team wins the cup',
      link: 'https://example.com/cup',
      country: 'IT',
    });
    expect(input).toEqual({
      country: 'IT',
      title: 'Local team wins the cup',
      link: 'https://example.com/cup',
    });
    expect(Object.keys(input).sort()).toEqual(['country', 'link', 'title']);
  });

  it('leaves the country out when the feed has none', () => {
    const input = toPromptInput({
      title: 'Local team wins the cup',
      link: 'https://example.com/cup',
      country: null,
    });
    expect(Object.keys(input).sort()).toEqual(['link', 'title']);
    expect('country' in input).toBe(false);
  });

  it('removes the user name and password from the link', () => {
    const input = toPromptInput({
      title: 'Story',
      link: 'https://alice:s3cret@example.com/story?id=1',
      country: null,
    });
    expect(input.link).toBe('https://example.com/story?id=1');
    expect(JSON.stringify(input)).not.toMatch(/alice|s3cret/);
  });

  it('omits a link that is not http(s)', () => {
    for (const link of ['javascript:alert(1)', 'ftp://example.com/story', 'not a url']) {
      expect(toPromptInput({ title: 'Story', link, country: null })).toEqual({ title: 'Story' });
    }
  });

  it('gives the title only for an article without a link', () => {
    expect(toPromptInput({ title: 'Story', link: null, country: null })).toEqual({
      title: 'Story',
    });
  });

  it('cuts the title at 300 code points and the link at 500', () => {
    const title = '😀'.repeat(MAX_TITLE_CHARS + 1);
    const input = toPromptInput({
      title,
      link: `https://example.com/${'a'.repeat(MAX_LINK_CHARS)}`,
      country: null,
    });
    expect(Array.from(input.title)).toHaveLength(MAX_TITLE_CHARS);
    expect(input.title).toBe('😀'.repeat(MAX_TITLE_CHARS));
    expect(input.link).toHaveLength(MAX_LINK_CHARS);
  });
});

describe('truncate', () => {
  it('cuts 301 astral characters to 300 code points without a broken surrogate', () => {
    const cut = truncate('𝔸'.repeat(301), 300);
    expect(Array.from(cut)).toHaveLength(300);
    expect(cut).toHaveLength(600);
    expect(cut).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(cut).toBe('𝔸'.repeat(300));
  });

  it('returns short text unchanged', () => {
    expect(truncate('short', 300)).toBe('short');
  });
});
