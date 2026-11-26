// URL helpers for adding feeds: input normalization and the duplicate-detection key.
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

// Trims the input, adds https:// when no scheme is given, and returns the parsed href.
// Returns null unless the result is an http(s) URL with a host.
export function normalizeFeedInput(raw: string): string | null {
  const trimmed = raw.trim();
  // Chromium's URL parser percent-encodes spaces and other bad characters in a host instead of
  // rejecting them, so check for them explicitly.
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  try {
    const url = new URL(HAS_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      !url.hostname ||
      url.hostname.includes('%')
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

// The key two feed URLs share when they are the same feed: no scheme or fragment, lowercase host,
// any non-default port, the path without trailing slashes, and the query. Takes an absolute URL.
export function feedUrlKey(url: string): string {
  const parsed = new URL(url);
  return `${parsed.host.toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
}

// The URL without its user name and password, for text that leaves the device (OPML export). A
// URL without userinfo comes back exactly as given; one with userinfo as its href with both
// cleared; a string that does not parse as an http(s) URL as null. Other schemes are refused:
// `alice:s3cret@host/feed` parses with the scheme `alice:` and keeps its credentials in the path.
export function withoutUserinfo(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username === '' && parsed.password === '') {
    return url;
  }
  parsed.username = '';
  parsed.password = '';
  return parsed.href;
}
