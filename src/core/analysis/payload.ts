// What leaves the device for analysis. toPromptInput is the only builder of an article's payload:
// its title, its own link without any user name or password, and the feed's country code, nothing
// else (D-10, D-11). No summary, article text, feed name, feed address or language is ever sent.
// Hidden text is stripped from both first (D-17): comments, script, style and template bodies, and
// invisible characters, also percent-encoded ones in the link.
import { withoutUserinfo } from '../feed/url';

export const MAX_TITLE_CHARS = 300;
export const MAX_LINK_CHARS = 500;

// Comments and raw-text elements run to the end of the string when unterminated. The opening tag
// cannot cross a `<`, so each start scans no further than the next tag.
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const RAW_BODY = /<(script|style|template)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;
const CONTROL_SPACE = /[\t\n\v\f\r]/g;
// Controls, format characters (zero-width, bidi, tag characters), private use and every default
// ignorable. Not \p{Cn}: it would remove letters assigned after this engine's Unicode version.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Co}\p{Default_Ignorable_Code_Point}]/gu;
const IS_INVISIBLE = new RegExp(INVISIBLE.source, 'u');
const PERCENT_RUN = /(?:%[0-9a-f]{2})+/gi;

// One article as the provider sees it. ref is a random per-request id that matches the result to
// the article; it is never derived from the article's id. country is left out when the feed has
// none, link when the article has no http(s) link.
export type PromptArticle = { ref: string; country?: string; title: string; link?: string };

export type ArticleInput = { title: string; link: string | null; country: string | null };

// Cuts by code point, so a surrogate pair is never split.
export function truncate(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return Array.from(text.slice(0, max * 2))
    .slice(0, max)
    .join('');
}

// The text a reader sees: no comments, no script, style or template bodies, no invisible
// characters, whitespace collapsed. No normalization.
export function visibleText(raw: string): string {
  return raw
    .replace(COMMENT, ' ')
    .replace(RAW_BODY, ' ')
    .replace(CONTROL_SPACE, ' ')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// The UTF-8 length of a code point, so a decoded character can be matched to its escapes.
function utf8Length(codePoint: number): number {
  return codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
}

// Decodes a run of percent escapes: invisible characters go, ASCII keeps its original escapes and
// other text appears decoded. A run that is not valid UTF-8 stays as it was.
function decodeRun(run: string): string {
  let text: string;
  try {
    text = decodeURIComponent(run);
  } catch {
    return run;
  }
  let offset = 0;
  let out = '';
  for (const char of text) {
    const codePoint = char.codePointAt(0) as number;
    const end = offset + utf8Length(codePoint) * 3;
    if (!IS_INVISIBLE.test(char)) {
      out += codePoint < 0x80 ? run.slice(offset, end) : char;
    }
    offset = end;
  }
  return out;
}

// The link as sent: no userinfo, no invisible characters raw or percent-encoded, cut at 500 code
// points. Undefined when the link is not http(s).
export function promptLink(link: string | null): string | undefined {
  const safe = link === null ? null : withoutUserinfo(link);
  if (safe === null) {
    return undefined;
  }
  return truncate(safe.replace(PERCENT_RUN, decodeRun).replace(INVISIBLE, ''), MAX_LINK_CHARS);
}

export function toPromptInput({ title, link, country }: ArticleInput): Omit<PromptArticle, 'ref'> {
  const safeLink = promptLink(link);
  return {
    ...(country !== null && { country }),
    title: truncate(visibleText(title), MAX_TITLE_CHARS),
    ...(safeLink !== undefined && { link: safeLink }),
  };
}
