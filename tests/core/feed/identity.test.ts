import { describe, expect, it } from 'vitest';
import { articleIdentityKey, type NormalizedItem } from '../../../src/core';

const base: NormalizedItem = {
  guid: null,
  link: null,
  title: 'A title',
  author: null,
  summary: null,
  content: null,
  publishedAt: null,
  imageUrl: null,
};

describe('articleIdentityKey', () => {
  it('uses the guid first', () => {
    expect(
      articleIdentityKey({
        ...base,
        guid: 'tag:example.com,2026:1',
        link: 'https://example.com/1',
      }),
    ).toBe('guid:tag:example.com,2026:1');
  });

  it('uses the guid as raw text, whatever it contains', () => {
    expect(articleIdentityKey({ ...base, guid: 'javascript:alert(1)' })).toBe(
      'guid:javascript:alert(1)',
    );
  });

  it('falls back to the link', () => {
    expect(articleIdentityKey({ ...base, link: 'https://example.com/1' })).toBe(
      'link:https://example.com/1',
    );
  });

  it('falls back to the title and date', () => {
    expect(articleIdentityKey({ ...base, publishedAt: 1767602400000 })).toBe(
      'title:A title|1767602400000',
    );
  });

  it('leaves the date empty when there is none', () => {
    expect(articleIdentityKey(base)).toBe('title:A title|');
  });
});
