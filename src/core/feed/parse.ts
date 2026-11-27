// Feed bytes → NormalizedFeed via feedsmith. Never throws: failures come back as error codes.
import '../polyfill-atob';
import { decodeHTMLStrict } from 'entities';
import { type AtomFeed, type MediaNs, parseFeed, type RdfFeed, type RssFeed } from 'feedsmith';
import type { NormalizedFeed, NormalizedItem } from '../model/feed';
import { parseFeedDate } from './date';
import { decodeFeedBody } from './decode';
import { isTrackingImage } from './trackers';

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
// Comments and script, style and template elements with their bodies, to the end of the string when
// unterminated. The opening tag cannot cross a `<`, so a hostile title stays linear.
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const RAW_BODY = /<(script|style|template)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;
const HTTP_URL = /^https?:\/\//i;
// An img start tag in raw HTML, and one of its attributes (a leading space, so data-src is not src).
// The tag body excludes `<`, so an unterminated `<img` stops at the next tag instead of scanning to
// the end of the HTML for every start.
const IMG_TAG = /<img\b[^<>]*>/gi;
const IMG_ATTRIBUTE = /\s(src|width|height)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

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

// Strips comments, script, style and template bodies and tags, decodes leftover entities (CDATA,
// double escaping) and collapses whitespace.
export function plainText(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const markup = value.replace(COMMENT, ' ').replace(RAW_BODY, ' ').replace(TAG, '');
  const text = decodeHTMLStrict(markup).replace(/\s+/g, ' ').trim();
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

// The absolute http(s) URLs of the img tags in raw HTML that are not tracking pixels, in document
// order. Each src is resolved before the tracker check, so a protocol-relative tracker is caught too.
function htmlImages(html: string | null, base: string): string[] {
  const urls: string[] = [];
  for (const [tag] of (html ?? '').matchAll(IMG_TAG)) {
    const attrs: Record<string, string> = {};
    for (const match of tag.matchAll(IMG_ATTRIBUTE)) {
      attrs[match[1].toLowerCase()] ??= decodeHTMLStrict(match[2] ?? match[3] ?? match[4]);
    }
    const src = resolveUrl(first(attrs.src), base);
    if (src !== null && !isTrackingImage(attrs.width ?? null, attrs.height ?? null, src)) {
      urls.push(src);
    }
  }
  return urls;
}

// The item's image, from the first candidate that resolves to absolute http(s): a media thumbnail,
// a media image, an image enclosure, then the first content image, else the first summary image.
function itemImage(
  media: MediaNs.ItemOrFeed | undefined,
  enclosures: { url?: string; type?: string }[],
  content: string | null,
  summary: string | null,
  base: string,
): string | null {
  const groups = [media, ...(media?.groups ?? [])];
  const contents = groups.flatMap((group) => group?.contents ?? []);
  const isImage = (type: string | undefined) => type?.trim().toLowerCase().startsWith('image/');
  const candidates = [
    ...[...groups, ...contents].flatMap((entry) => entry?.thumbnails ?? []).map((t) => t.url),
    ...contents
      .filter((entry) => entry.medium?.trim().toLowerCase() === 'image' || isImage(entry.type))
      .map((entry) => entry.url),
    ...enclosures.filter((enclosure) => isImage(enclosure.type)).map((enclosure) => enclosure.url),
    ...htmlImages(content, base),
    ...htmlImages(summary, base),
  ];
  for (const candidate of candidates) {
    const url = resolveUrl(first(candidate), base);
    if (url !== null) {
      return url;
    }
  }
  return null;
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
  const summary = first(item.description);
  const content = first(item.content?.encoded);
  return {
    guid: first(item.guid?.value),
    link: resolveUrl(first(item.link, permalink), base),
    title: plainText(first(item.title)) ?? '',
    author: plainText(first(author?.name, author?.email, item.dc?.creators?.[0])),
    summary,
    content,
    publishedAt: parseFeedDate(first(item.pubDate, item.dc?.dates?.[0])),
    imageUrl: itemImage(item.media, item.enclosures ?? [], content, summary, base),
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
  const summary = first(entry.summary?.value);
  const content = first(entry.content?.value);
  // Atom's enclosures are rel="enclosure" links.
  const enclosures = (entry.links ?? [])
    .filter((link) => link.rel === 'enclosure')
    .map((link) => ({ url: link.href, type: link.type }));
  return {
    guid: first(entry.id),
    link: resolveUrl(first(atomAlternate(entry.links)), base),
    title: plainText(first(entry.title?.value)) ?? '',
    author: plainText(first(entry.authors?.[0]?.name)),
    summary,
    content,
    publishedAt: parseFeedDate(first(entry.published, entry.updated)),
    imageUrl: itemImage(entry.media, enclosures, content, summary, base),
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
  const summary = first(item.description);
  const content = first(item.content?.encoded);
  return {
    guid: first(item.rdf?.about),
    link: resolveUrl(first(item.link, httpUrlOrNull(item.rdf?.about)), base),
    title: plainText(first(item.title)) ?? '',
    author: plainText(first(item.dc?.creators?.[0])),
    summary,
    content,
    publishedAt: parseFeedDate(first(item.dc?.dates?.[0])),
    imageUrl: itemImage(item.media, [], content, summary, base),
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
