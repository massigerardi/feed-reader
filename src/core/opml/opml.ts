// OPML bytes → the feeds it lists, flattened out of their folders. Never throws: failures come back
// as error codes. Hostile files are refused before parsing (size, DOCTYPE / ENTITY) or cut off
// while walking (depth), so no entity is ever expanded and no nesting overflows the stack.
// The other way, a feed list → an OPML document of top-level outlines, for export.
import '../polyfill-atob';
import { generateOpml as generateOpmlDocument, type Opml, parseOpml } from 'feedsmith';
import { decodeFeedBody } from '../feed/decode';
import { plainText } from '../feed/parse';
import { normalizeFeedInput, withoutUserinfo } from '../feed/url';

export const OPML_MAX_BYTES = 2 * 1024 * 1024;

// Outlines nested deeper than this (top-level outlines are depth 1) are neither read nor walked.
const MAX_DEPTH = 64;
const DTD = /<!(?:DOCTYPE|ENTITY)/i;
const HTTP_URL = /^https?:\/\//i;

export type OpmlEntry = { url: string; title: string | null; siteUrl: string | null };

export type OpmlExportFeed = { title: string; xmlUrl: string; htmlUrl: string | null };

// The exported document's head title: data naming the file's origin, not UI copy.
export const OPML_EXPORT_TITLE = 'feed-reader feeds';

export type ParseOpmlResult =
  | { ok: true; entries: OpmlEntry[]; invalid: number }
  | { ok: false; error: 'unreadable' | 'empty' | 'too-large' };

type Outline = Opml.Outline<string>;

// An absolute http(s) URL, else null.
function siteUrlOf(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed || !HTTP_URL.test(trimmed)) {
    return null;
  }
  try {
    return new URL(trimmed).href;
  } catch {
    return null;
  }
}

// Every outline with an xmlUrl, in document order; folders are walked, not listed. An xmlUrl that
// is not an http(s) feed address counts as invalid. Duplicates are kept.
export function parseOpmlFeeds(body: Uint8Array): ParseOpmlResult {
  if (body.byteLength > OPML_MAX_BYTES) {
    return { ok: false, error: 'too-large' };
  }
  const text = decodeFeedBody(body, null);
  if (DTD.test(text)) {
    return { ok: false, error: 'unreadable' };
  }
  let document: Opml.Document<string>;
  try {
    document = parseOpml(text);
  } catch {
    return { ok: false, error: 'unreadable' };
  }
  const entries: OpmlEntry[] = [];
  let invalid = 0;
  // feedsmith leaves out a body without outlines, so a missing body is an empty list; a document
  // that is not OPML at all made it throw. Reversed onto the stack, so outlines pop in document
  // order.
  const stack: { outline: Outline; depth: number }[] = (document.body?.outlines ?? [])
    .map((outline) => ({ outline, depth: 1 }))
    .reverse();
  for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
    const { outline, depth } = next;
    if (outline.xmlUrl !== undefined) {
      const url = normalizeFeedInput(outline.xmlUrl);
      if (url === null) {
        invalid += 1;
      } else {
        entries.push({
          url,
          title: plainText(outline.title ?? null) ?? plainText(outline.text ?? null),
          siteUrl: siteUrlOf(outline.htmlUrl),
        });
      }
    }
    if (depth < MAX_DEPTH) {
      for (const child of (outline.outlines ?? []).toReversed()) {
        stack.push({ outline: child, depth: depth + 1 });
      }
    }
  }

  if (entries.length === 0 && invalid === 0) {
    return { ok: false, error: 'empty' };
  }
  return { ok: true, entries, invalid };
}

// Every absolute URL in a title, up to the next whitespace.
const URL_IN_TEXT = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;

// The title with the userinfo removed from every URL in it; a URL that does not parse is dropped,
// as it cannot be shown to be free of credentials.
function titleWithoutUserinfo(title: string): string {
  return title.replace(URL_IN_TEXT, (url) => withoutUserinfo(url) ?? '');
}

// One top-level rss outline per feed, in the given order, with only its title (as text and title),
// feed URL and, when known, site URL. feedsmith escapes the attribute values. No username or
// password from any URL reaches the text (withoutUserinfo): a site URL that does not parse is left
// out, and so is a feed whose own URL does not parse. feedsmith refuses a document without
// outlines, so a list with no exportable feed throws.
export function generateOpml(feeds: OpmlExportFeed[], now: number): string {
  const outlines: Outline[] = [];
  for (const feed of feeds) {
    const xmlUrl = withoutUserinfo(feed.xmlUrl);
    if (xmlUrl === null) {
      continue;
    }
    const htmlUrl = feed.htmlUrl === null ? null : withoutUserinfo(feed.htmlUrl);
    const title = titleWithoutUserinfo(feed.title);
    outlines.push({
      type: 'rss',
      text: title,
      title,
      xmlUrl,
      ...(htmlUrl === null ? {} : { htmlUrl }),
    });
  }
  return generateOpmlDocument({
    head: { title: OPML_EXPORT_TITLE, dateCreated: new Date(now) },
    body: { outlines },
  });
}
