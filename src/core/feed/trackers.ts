// Tracking pixels (D-05), shared by the reader's sanitizer and the article image found at ingest.

// Tracking-pixel URLs: feedburner redirects, WordPress stats, DoubleClick, and a pixel or
// track(ing) path segment.
export const TRACKER_PATTERNS: readonly RegExp[] = [
  /\/~(?:r|ff)\//,
  /^https?:\/\/(?:[^/?#]*\.)?pixel\.wp\.com(?:[:/?#]|$)/i,
  /^https?:\/\/(?:[^/?#]*\.)?stats\.wordpress\.com(?:[:/?#]|$)/i,
  /^https?:\/\/(?:[^/?#]*\.)?doubleclick\.net(?:[:/?#]|$)/i,
  /\/(?:pixel|track(?:ing)?)(?:\/|\.gif)/i,
];

// A width or height attribute in pixels ("1", "1px"), else null (missing, a percentage, junk).
export function pixelSize(value: string | null): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i.exec(value ?? '');
  return match ? Number(match[1]) : null;
}

// Either side 2px or less, or a URL from a known tracker.
export function isTrackingImage(
  width: string | null,
  height: string | null,
  src: string | null,
): boolean {
  if ([pixelSize(width), pixelSize(height)].some((side) => side !== null && side <= 2)) {
    return true;
  }
  return src !== null && TRACKER_PATTERNS.some((pattern) => pattern.test(src));
}
