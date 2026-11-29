import { describe, expect, it } from 'vitest';
import { feedOf, fixtureNames } from './fixtures';

const MOJIBAKE = /Ã|â€|\uFFFD/;
const HTTP_URL = /^https?:\/\//;

const feeds = fixtureNames('.xml');

describe('fixture corpus', () => {
  it('has the fixtures for every pathology', () => {
    expect(feeds).toEqual(
      expect.arrayContaining([
        'atom-utf16le-bom.xml',
        'atom-xml-base.xml',
        'rdf-rss1.xml',
        'rss2-cdata.xml',
        'rss2-date-forms.xml',
        'rss2-entities.xml',
        'rss2-guid-link.xml',
        'rss2-hidden-text.xml',
        'rss2-hostile-content.xml',
        'rss2-iso-8859-1-cp1252.xml',
        'rss2-italian-country.xml',
        'rss2-markup-title.xml',
        'rss2-media-thumbnail.xml',
        'rss2-missing-dates.xml',
        'rss2-multiscript.xml',
        'rss2-relative-links.xml',
        'rss2-shift-jis.xml',
        'rss2-utf8-bom.xml',
        'rss2-utf8-content.xml',
        'rss2-windows-1251.xml',
      ]),
    );
  });

  it('covers RSS 2.0, RSS 1.0/RDF and Atom 1.0', () => {
    expect(new Set(feeds.map((name) => feedOf(name).format))).toEqual(
      new Set(['rss', 'rdf', 'atom']),
    );
  });

  it.each(feeds)('%s parses with items, clean titles and absolute URLs', (name) => {
    const feed = feedOf(name);
    expect(feed.items.length).toBeGreaterThan(0);

    const titles = [feed.title ?? '', ...feed.items.map((item) => item.title)];
    for (const title of titles) {
      expect(title).not.toMatch(MOJIBAKE);
    }

    const urls = [
      feed.siteUrl,
      feed.imageUrl,
      ...feed.items.flatMap((item) => [item.link, item.imageUrl]),
    ];
    for (const url of urls) {
      if (url !== null) {
        expect(url).toMatch(HTTP_URL);
      }
    }
  });
});
