// What leaves the device for analysis. toPromptInput is the only builder of an article's payload:
// its title, its own link without any user name or password, and the feed's country code, nothing
// else (D-10, D-11). No summary, article text, feed name, feed address or language is ever sent.
import { withoutUserinfo } from '../feed/url';

export const MAX_TITLE_CHARS = 300;
export const MAX_LINK_CHARS = 500;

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

export function toPromptInput({ title, link, country }: ArticleInput): Omit<PromptArticle, 'ref'> {
  const safeLink = link === null ? null : withoutUserinfo(link);
  return {
    ...(country !== null && { country }),
    title: truncate(title, MAX_TITLE_CHARS),
    ...(safeLink !== null && { link: truncate(safeLink, MAX_LINK_CHARS) }),
  };
}
