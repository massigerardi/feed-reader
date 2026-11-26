import { describe, expect, it } from 'vitest';
import {
  generateOpml,
  OPML_EXPORT_TITLE,
  parseOpmlFeeds,
  withoutUserinfo,
} from '../../../src/core';

const NOW = Date.UTC(2026, 0, 5, 9, 30);
const FEEDS = [
  {
    title: 'Tom & Jerry: 1 < 2 "daily"',
    xmlUrl: 'https://example.com/feed.xml?a=1&b=2',
    htmlUrl: 'https://example.com/',
  },
  { title: 'No site', xmlUrl: 'https://nosite.example/rss', htmlUrl: null },
  { title: 'Third', xmlUrl: 'http://third.example/atom', htmlUrl: 'http://third.example/blog' },
];

const outlineTags = (text: string): string[] => text.match(/<outline\b[^>]*>/g) ?? [];
const attributeNames = (tag: string) =>
  [...tag.matchAll(/\s([A-Za-z:]+)=/g)].map((match) => match[1]);

describe('generateOpml', () => {
  it('round-trips through parseOpmlFeeds with the same URLs, titles and site URLs, in order', () => {
    const text = generateOpml(FEEDS, NOW);
    expect(parseOpmlFeeds(new TextEncoder().encode(text))).toEqual({
      ok: true,
      invalid: 0,
      entries: FEEDS.map(({ title, xmlUrl, htmlUrl }) => ({
        url: xmlUrl,
        title,
        siteUrl: htmlUrl,
      })),
    });
    expect(text).toContain('text="Tom &amp; Jerry: 1 &lt; 2 &quot;daily&quot;"');
  });

  it('gives each outline only text, title, type, xmlUrl and htmlUrl', () => {
    const tags = outlineTags(generateOpml(FEEDS, NOW));
    expect(tags).toHaveLength(3);
    for (const tag of tags) {
      for (const name of attributeNames(tag)) {
        expect(['text', 'title', 'type', 'xmlUrl', 'htmlUrl']).toContain(name);
      }
      expect(tag).toContain('type="rss"');
    }
    expect(attributeNames(tags[1] ?? '')).not.toContain('htmlUrl');
  });

  it('writes the head title and creation date, and no folders', () => {
    const text = generateOpml(FEEDS, NOW);
    expect(text).toContain(`<title>${OPML_EXPORT_TITLE}</title>`);
    expect(text).toContain(`<dateCreated>${new Date(NOW).toUTCString()}</dateCreated>`);
    expect(text).not.toMatch(/<outline\b[^>]*[^/]>/);
  });

  it('throws for a list with no feed to export', () => {
    expect(() => generateOpml([], NOW)).toThrow();
  });

  describe('userinfo', () => {
    const credentialed = {
      title: 'Private',
      xmlUrl: 'https://alice:s3cret@example.com/feed.xml',
      htmlUrl: 'https://bob@example.com/',
    };

    it('removes user:pass@ and user@ from xmlUrl and htmlUrl', () => {
      const [tag] = outlineTags(generateOpml([credentialed], NOW));
      expect(tag).toBeDefined();
      expect(tag).toContain('xmlUrl="https://example.com/feed.xml"');
      expect(tag).toContain('htmlUrl="https://example.com/"');
    });

    it('leaves no credential text and no @ in the output, titles included', () => {
      const text = generateOpml(
        [credentialed, { ...credentialed, title: 'Mirror of https://alice:s3cret@example.com/x' }],
        NOW,
      );
      for (const secret of ['alice', 's3cret', 'bob', '@']) {
        expect(text).not.toContain(secret);
      }
      expect(text).toContain('title="Mirror of https://example.com/x"');
    });

    it('exports a URL without userinfo byte for byte', () => {
      const url = 'http://example.com:8080/rss?x=1&y=2#top';
      const text = generateOpml([{ title: 'Plain', xmlUrl: url, htmlUrl: url }], NOW);
      const parsed = parseOpmlFeeds(new TextEncoder().encode(text));
      expect(parsed.ok && parsed.entries[0]?.url).toBe(url);
      expect(text).toContain('xmlUrl="http://example.com:8080/rss?x=1&amp;y=2#top"');
      expect(text).toContain('htmlUrl="http://example.com:8080/rss?x=1&amp;y=2#top"');
      expect(withoutUserinfo(url)).toBe(url);
    });

    it('leaves out a site URL that does not parse', () => {
      const tags = outlineTags(
        generateOpml([{ title: 'Odd', xmlUrl: 'https://example.com/f', htmlUrl: 'user@/x' }], NOW),
      );
      expect(tags).toHaveLength(1);
      expect(attributeNames(tags[0] ?? '')).not.toContain('htmlUrl');
    });

    it('withoutUserinfo returns null for a string that is not an http(s) URL', () => {
      expect(withoutUserinfo('not a url')).toBeNull();
      expect(withoutUserinfo('alice:s3cret@example.com/feed')).toBeNull();
      expect(withoutUserinfo('mailto:alice@example.com')).toBeNull();
    });

    it('withoutUserinfo clears both parts and keeps the rest', () => {
      expect(withoutUserinfo('https://alice:s3cret@example.com:8443/feed?q=1#f')).toBe(
        'https://example.com:8443/feed?q=1#f',
      );
      expect(withoutUserinfo('https://:s3cret@example.com/')).toBe('https://example.com/');
    });
  });
});
