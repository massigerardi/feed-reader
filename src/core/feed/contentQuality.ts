// Content-quality checks for the reader (Pitfall 9): whether the feed's own content is the whole
// article, and whether an extracted page holds an article rather than a cookie or paywall notice.
import '../polyfill-atob';
import { decodeHTMLStrict } from 'entities';

// Feed content with fewer plain-text characters is treated as a teaser.
export const COMPLETE_CONTENT_MIN_CHARS = 1500;
// An extraction with fewer characters is not an article.
export const EXTRACTION_MIN_CHARS = 500;
// Text this long or longer is an article that merely mentions consent, not a consent wall.
export const CONSENT_WALL_MAX_CHARS = 3000;

// Endings of feed content cut short with a link to the rest.
export const TRUNCATION_MARKERS: readonly string[] = [
  '…',
  '...',
  '[…]',
  'Read more',
  'Continue reading',
  'Leggi tutto',
  'Weiterlesen',
  'Lire la suite',
  'Leer más',
];

// Phrases of cookie-consent and subscription walls, in the languages of the feeds users follow most.
export const CONSENT_WALL_PHRASES: readonly string[] = [
  'we value your privacy',
  'accept all cookies',
  'cookie settings',
  'manage consent',
  'subscribe to continue reading',
  'accetta tutti',
  'alle akzeptieren',
  'tout accepter',
  'aceptar todo',
];

const TAG = /<\/?[a-z][^<>]*>/gi;

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

// Strips tags, decodes entities and collapses whitespace, as the feed parser does for titles.
function plainText(html: string): string {
  return collapse(decodeHTMLStrict(html.replace(TAG, '')));
}

// True when the feed content is long enough to be the whole article and does not end in a
// truncation marker.
export function isCompleteFeedContent(html: string | null): boolean {
  if (html === null) {
    return false;
  }
  const text = plainText(html);
  const ending = text.toLowerCase();
  return (
    text.length >= COMPLETE_CONTENT_MIN_CHARS &&
    !TRUNCATION_MARKERS.some((marker) => ending.endsWith(marker.toLowerCase()))
  );
}

// True for a short text that contains a consent or subscription wall phrase.
export function looksLikeConsentWall(text: string): boolean {
  const plain = collapse(text);
  const lower = plain.toLowerCase();
  return (
    plain.length < CONSENT_WALL_MAX_CHARS &&
    CONSENT_WALL_PHRASES.some((phrase) => lower.includes(phrase))
  );
}

// True when an extracted page's text is long enough to be an article and is not a consent wall.
export function isUsableExtraction(text: string): boolean {
  return collapse(text).length >= EXTRACTION_MIN_CHARS && !looksLikeConsentWall(text);
}
