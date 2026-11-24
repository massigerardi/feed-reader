// Turns untrusted feed HTML into a ReaderNode tree that the reader renders as React elements.
// Uses DOMParser and DOMPurify, so it lives outside src/core. Nothing here touches the live
// document: no <base> is ever inserted, and URLs are resolved in code against the base URL.
import DOMPurify, { type Config } from 'dompurify';

export type ReaderNode =
  | { type: 'text'; text: string }
  | { type: 'element'; tag: string; attrs: Record<string, string>; children: ReaderNode[] }
  | { type: 'image'; src: string; width: number | null; height: number | null; alt: string }
  | { type: 'media'; url: string | null };

// Image and embedded-media markers: the walker turns them into image and media nodes. Their data
// lives in these attributes, never on an img, iframe or video element.
const IMAGE_MARKER = 'reader-image';
const MEDIA_MARKER = 'reader-media';
const IMAGE_SRC = 'data-reader-src';
const IMAGE_WIDTH = 'data-reader-width';
const IMAGE_HEIGHT = 'data-reader-height';
const MEDIA_URL = 'data-reader-url';

// Tracking-pixel URLs (D-05): feedburner redirects, WordPress stats, DoubleClick, and a pixel or
// track(ing) path segment.
export const TRACKER_PATTERNS: readonly RegExp[] = [
  /\/~(?:r|ff)\//,
  /^https?:\/\/(?:[^/?#]*\.)?pixel\.wp\.com(?:[:/?#]|$)/i,
  /^https?:\/\/(?:[^/?#]*\.)?stats\.wordpress\.com(?:[:/?#]|$)/i,
  /^https?:\/\/(?:[^/?#]*\.)?doubleclick\.net(?:[:/?#]|$)/i,
  /\/(?:pixel|track(?:ing)?)(?:\/|\.gif)/i,
];

const MEDIA_TAGS = 'video, audio, iframe, embed, object';
// Removed together with their contents (D-06), before DOMPurify sees them.
const REMOVED_TAGS =
  'form, input, button, select, textarea, link, meta, base, style, noscript, font';

const ALLOWED_TAGS = [
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'sub',
  'sup',
  'small',
  'mark',
  'blockquote',
  'q',
  'cite',
  'code',
  'pre',
  'kbd',
  'samp',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'a',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'caption',
  'div',
  'span',
  'abbr',
  'time',
  'del',
  'ins',
  IMAGE_MARKER,
  MEDIA_MARKER,
];

// The attributes an element node keeps; the marker attributes only matter on the markers.
const ELEMENT_ATTRS = ['href', 'title', 'alt', 'colspan', 'rowspan', 'datetime'];

const PURIFY_CONFIG: Config & { RETURN_DOM_FRAGMENT: true } = {
  ALLOWED_TAGS,
  ALLOWED_ATTR: [...ELEMENT_ATTRS, IMAGE_SRC, IMAGE_WIDTH, IMAGE_HEIGHT, MEDIA_URL],
  ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i,
  // With that strict URI pattern DOMPurify would also drop every non-URL value, such as
  // colspan="2"; these attributes never hold a URL.
  ADD_URI_SAFE_ATTR: ['colspan', 'rowspan', 'datetime', IMAGE_WIDTH, IMAGE_HEIGHT],
  ALLOW_DATA_ATTR: false,
  RETURN_DOM_FRAGMENT: true,
};

// An absolute URL with one of the protocols, or null when value is missing, unresolvable or
// another protocol.
function resolveUrl(
  value: string | null,
  baseUrl: string | null,
  protocols: readonly string[],
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(trimmed, baseUrl ?? undefined);
  } catch {
    return null;
  }
  return protocols.includes(url.protocol) ? url.href : null;
}

const WEB = ['http:', 'https:'];

// A width or height attribute in pixels ("1", "1.5", "300px"), else null.
function pixelSize(value: string | null): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i.exec(value ?? '');
  return match ? Number(match[1]) : null;
}

// The image's URL: src, else data-src or data-lazy-src (lazy loading), else the first srcset
// candidate; the first of them that resolves to http(s).
function imageSource(img: Element, baseUrl: string | null): string | null {
  const srcset = img.getAttribute('srcset')?.split(',')[0]?.trim().split(/\s+/)[0] ?? null;
  for (const value of [
    img.getAttribute('src'),
    img.getAttribute('data-src'),
    img.getAttribute('data-lazy-src'),
    srcset,
  ]) {
    const src = resolveUrl(value, baseUrl, WEB);
    if (src !== null) {
      return src;
    }
  }
  return null;
}

// A 1×1-style image (either side 2px or less), or one served from a known tracker.
export function isTrackingPixel(img: Element, src: string | null): boolean {
  const sides = [pixelSize(img.getAttribute('width')), pixelSize(img.getAttribute('height'))];
  if (sides.some((side) => side !== null && side <= 2)) {
    return true;
  }
  return src !== null && TRACKER_PATTERNS.some((pattern) => pattern.test(src));
}

// The http(s) URL an embed plays: its src (or data for object), else a video/audio's first source.
function mediaUrl(media: Element, baseUrl: string | null): string | null {
  const own = media.getAttribute(media.localName === 'object' ? 'data' : 'src');
  const source =
    media.localName === 'video' || media.localName === 'audio'
      ? (media.querySelector('source[src]')?.getAttribute('src') ?? null)
      : null;
  return resolveUrl(own, baseUrl, WEB) ?? resolveUrl(source, baseUrl, WEB);
}

function toNodes(parent: Node): ReaderNode[] {
  const nodes: ReaderNode[] = [];
  for (const child of parent.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      nodes.push({ type: 'text', text: child.textContent ?? '' });
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const element = child as Element;
      const tag = element.localName;
      if (tag === IMAGE_MARKER) {
        const src = element.getAttribute(IMAGE_SRC);
        if (src !== null) {
          nodes.push({
            type: 'image',
            src,
            width: pixelSize(element.getAttribute(IMAGE_WIDTH)),
            height: pixelSize(element.getAttribute(IMAGE_HEIGHT)),
            alt: element.getAttribute('alt') ?? '',
          });
        }
      } else if (tag === MEDIA_MARKER) {
        nodes.push({ type: 'media', url: element.getAttribute(MEDIA_URL) });
      } else {
        const attrs: Record<string, string> = {};
        for (const name of ELEMENT_ATTRS) {
          const value = element.getAttribute(name);
          if (value !== null) {
            attrs[name] = value;
          }
        }
        nodes.push({ type: 'element', tag, attrs, children: toNodes(element) });
      }
    }
  }
  return nodes;
}

// True when the tree holds something to read or look at, not only whitespace.
function hasContent(nodes: ReaderNode[]): boolean {
  return nodes.some((node) => {
    switch (node.type) {
      case 'text':
        return node.text.trim() !== '';
      case 'element':
        return hasContent(node.children);
      default:
        return true;
    }
  });
}

// Sanitizes feed or page HTML into reader nodes. Relative URLs resolve against baseUrl; links keep
// only http(s) and mailto targets, images become image nodes, embeds become media nodes, and
// tracking pixels, scripts, forms, handlers and presentation attributes are dropped. The same
// input always gives the same tree, and HTML with nothing left to show gives [].
export function sanitizeArticleHtml(html: string, baseUrl: string | null): ReaderNode[] {
  // 1. Parse into a detached document: nothing in it loads or runs. Feed HTML may not bring its
  // own markers.
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const { body } = doc;
  for (const fake of body.querySelectorAll(`${IMAGE_MARKER}, ${MEDIA_MARKER}`)) {
    fake.remove();
  }

  // 2. Resolve link targets in code.
  for (const link of body.querySelectorAll('a[href]')) {
    const href = resolveUrl(link.getAttribute('href'), baseUrl, [...WEB, 'mailto:']);
    if (href === null) {
      link.removeAttribute('href');
    } else {
      link.setAttribute('href', href);
    }
  }

  // 3 and 4. Drop tracking pixels and images without an http(s) URL; mark the rest.
  for (const img of body.querySelectorAll('img')) {
    const src = imageSource(img, baseUrl);
    if (src === null || isTrackingPixel(img, src)) {
      img.remove();
      continue;
    }
    const marker = doc.createElement(IMAGE_MARKER);
    marker.setAttribute(IMAGE_SRC, src);
    for (const [from, to] of [
      ['width', IMAGE_WIDTH],
      ['height', IMAGE_HEIGHT],
    ]) {
      const size = pixelSize(img.getAttribute(from));
      if (size !== null && size > 0) {
        marker.setAttribute(to, String(size));
      }
    }
    const alt = img.getAttribute('alt')?.trim();
    if (alt) {
      marker.setAttribute('alt', alt);
    }
    img.replaceWith(marker);
  }

  // 5. Embeds become media markers; forms and document-level tags go with their contents.
  for (const media of body.querySelectorAll(MEDIA_TAGS)) {
    // An embed nested in one already replaced is gone with it.
    if (!body.contains(media)) {
      continue;
    }
    const marker = doc.createElement(MEDIA_MARKER);
    const url = mediaUrl(media, baseUrl);
    if (url !== null) {
      marker.setAttribute(MEDIA_URL, url);
    }
    media.replaceWith(marker);
  }
  for (const removed of body.querySelectorAll(REMOVED_TAGS)) {
    removed.remove();
  }

  // 6. The allow-list: no script, svg, math, style, class, id or on* attribute survives. DOMPurify
  // takes the body's content as a fragment: it refuses a detached body element as the root.
  const content = doc.createDocumentFragment();
  content.append(...body.childNodes);
  const fragment = DOMPurify.sanitize(content, PURIFY_CONFIG);

  // 7. Into reader nodes.
  const nodes = toNodes(fragment);
  return hasContent(nodes) ? nodes : [];
}
