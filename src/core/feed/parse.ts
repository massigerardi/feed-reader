// Feed bytes → NormalizedFeed via feedsmith. Never throws: failures come back as error codes.
import '../polyfill-atob';
import { decodeHTMLStrict } from 'entities';
import { type AtomFeed, parseFeed, type RdfFeed, type RssFeed } from 'feedsmith';
import type { NormalizedFeed, NormalizedItem } from '../model/feed';
import { parseFeedDate } from './date';
import { decodeFeedBody } from './decode';

export type ParseFeedInput = {
  body: Uint8Array;
  // The URL the feed was fetched from; the base for relative URLs.
  url: string;
  contentType?: string | null;
};

export type ParseFeedError = 'html-page' | 'unparseable';

export type ParseFeedResult =
  | { ok: true; feed: NormalizedFeed }
  | { ok: false; error: ParseFeedError };

// Each comment ends at its first `-->`, so the repetition cannot backtrack exponentially.
const HTML_START = /^(?:\s|<\?xml[^>]*>|<!--(?:[^-]|-(?!->))*-->)*<(?:!doctype\s+html|html[\s>])/i;
// The HTML check only looks at the start of the body.
const HTML_PREFIX_CHARS = 4096;
const TAG = /<\/?[a-z][^<>]*>/gi;
const HTTP_URL = /^https?:\/\//i;

// Returns the first value that is a non-empty string after trimming.
function first(...values: (string | undefined)[]): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) {
      return trimmed;
    }
  }
  return null;
}

// Strips tags, decodes leftover entities (CDATA, double escaping) and collapses whitespace.
function plainText(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const text = decodeHTMLStrict(value.replace(TAG, '')).replace(/\s+/g, ' ').trim();
  return text || null;
}

// Resolves a URL against base; anything that is not absolute http(s) afterwards becomes null.
function resolveUrl(value: string | null, base: string): string | null {
  if (value === null) {
    return null;
  }
  try {
    const url = new URL(value, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// Applies an xml:base to the current base; an unusable xml:base leaves the base unchanged.
function withXmlBase(base: string, xmlBase: string | undefined): string {
  const value = first(xmlBase);
  if (value === null) {
    return base;
  }
  try {
    return new URL(value, base).href;
  } catch {
    return base;
  }
}

function httpUrlOrNull(value: string | undefined): string | undefined {
  return value && HTTP_URL.test(value.trim()) ? value : undefined;
}

// The first rel="alternate" (or rel-less) link, preferring type="text/html".
function atomAlternate(links: AtomFeed.Link<string>[] | undefined): string | undefined {
  const alternates = (links ?? []).filter(
    (link) => (link.rel === undefined || link.rel === 'alternate') && first(link.href) !== null,
  );
  return (alternates.find((link) => link.type === 'text/html') ?? alternates[0])?.href;
}

function rssItem(item: RssFeed.Item<string>, feedBase: string): NormalizedItem {
  const base = withXmlBase(feedBase, item.xml?.base);
  const permalink = item.guid?.isPermaLink === false ? undefined : httpUrlOrNull(item.guid?.value);
  const author = item.authors?.[0];
  return {
    guid: first(item.guid?.value),
    link: resolveUrl(first(item.link, permalink), base),
    title: plainText(first(item.title)) ?? '',
    author: plainText(first(author?.name, author?.email, item.dc?.creators?.[0])),
    summary: first(item.description),
    content: first(item.content?.encoded),
    publishedAt: parseFeedDate(first(item.pubDate, item.dc?.dates?.[0])),
  };
}

function rss(feed: RssFeed.Feed<string>, url: string): NormalizedFeed {
  const base = withXmlBase(url, feed.xml?.base);
  return {
    format: 'rss',
    title: plainText(first(feed.title)),
    siteUrl: resolveUrl(first(feed.link), base),
    language: first(feed.language, feed.dc?.languages?.[0]),
    imageUrl: resolveUrl(first(feed.image?.url), base),
    items: (feed.items ?? []).map((item) => rssItem(item, base)),
  };
}

function atomItem(entry: AtomFeed.Entry<string>, feedBase: string): NormalizedItem {
  const base = withXmlBase(feedBase, entry.xml?.base);
  return {
    guid: first(entry.id),
    link: resolveUrl(first(atomAlternate(entry.links)), base),
    title: plainText(first(entry.title?.value)) ?? '',
    author: plainText(first(entry.authors?.[0]?.name)),
    summary: first(entry.summary?.value),
    content: first(entry.content?.value),
    publishedAt: parseFeedDate(first(entry.published, entry.updated)),
  };
}

function atom(feed: AtomFeed.Feed<string>, url: string): NormalizedFeed {
  const base = withXmlBase(url, feed.xml?.base);
  return {
    format: 'atom',
    title: plainText(first(feed.title?.value)),
    siteUrl: resolveUrl(first(atomAlternate(feed.links)), base),
    language: first(feed.xml?.lang),
    imageUrl: resolveUrl(first(feed.logo, feed.icon), base),
    items: (feed.entries ?? []).map((entry) => atomItem(entry, base)),
  };
}

function rdfItem(item: RdfFeed.Item<string>, feedBase: string): NormalizedItem {
  const base = withXmlBase(feedBase, item.xml?.base);
  return {
    guid: first(item.rdf?.about),
    link: resolveUrl(first(item.link, httpUrlOrNull(item.rdf?.about)), base),
    title: plainText(first(item.title)) ?? '',
    author: plainText(first(item.dc?.creators?.[0])),
    summary: first(item.description),
    content: first(item.content?.encoded),
    publishedAt: parseFeedDate(first(item.dc?.dates?.[0])),
  };
}

function rdf(feed: RdfFeed.Feed<string>, url: string): NormalizedFeed {
  const base = withXmlBase(url, feed.xml?.base);
  return {
    format: 'rdf',
    title: plainText(first(feed.title)),
    siteUrl: resolveUrl(first(feed.link), base),
    language: first(feed.dc?.languages?.[0]),
    imageUrl: resolveUrl(first(feed.image?.url), base),
    items: (feed.items ?? []).map((item) => rdfItem(item, base)),
  };
}

export function parseFeedBody({ body, url, contentType }: ParseFeedInput): ParseFeedResult {
  const text = decodeFeedBody(body, contentType);
  if (HTML_START.test(text.slice(0, HTML_PREFIX_CHARS))) {
    return { ok: false, error: 'html-page' };
  }
  try {
    const parsed = parseFeed(text);
    switch (parsed.format) {
      case 'rss':
        return { ok: true, feed: rss(parsed.feed, url) };
      case 'atom':
        return { ok: true, feed: atom(parsed.feed, url) };
      case 'rdf':
        return { ok: true, feed: rdf(parsed.feed, url) };
      default:
        return { ok: false, error: 'unparseable' };
    }
  } catch {
    return { ok: false, error: 'unparseable' };
  }
}
