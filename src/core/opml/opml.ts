// OPML bytes → the feeds it lists, flattened out of their folders. Never throws: failures come back
// as error codes. Hostile files are refused before parsing (size, DOCTYPE / ENTITY) or cut off
// while walking (depth), so no entity is ever expanded and no nesting overflows the stack.
import '../polyfill-atob';
import { type Opml, parseOpml } from 'feedsmith';
import { decodeFeedBody } from '../feed/decode';
import { plainText } from '../feed/parse';
import { normalizeFeedInput } from '../feed/url';

export const OPML_MAX_BYTES = 2 * 1024 * 1024;

// Outlines nested deeper than this (top-level outlines are depth 1) are neither read nor walked.
const MAX_DEPTH = 64;
const DTD = /<!(?:DOCTYPE|ENTITY)/i;
const HTTP_URL = /^https?:\/\//i;

export type OpmlEntry = { url: string; title: string | null; siteUrl: string | null };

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
