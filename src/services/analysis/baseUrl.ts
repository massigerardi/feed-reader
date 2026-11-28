// The base URL policy for OpenAI-compatible servers (D-18), checked before a connection is saved
// and before every run. https works anywhere; cleartext http only for loopback, private (RFC 1918),
// link-local and .local hosts, since the key and the articles would be readable on the way. The
// WHATWG parser normalizes the host first, so 0x7f.1 and 2130706433 are 127.0.0.1, while a public
// name such as 127.0.0.1.nip.io stays public. Tailscale (100.64/10) and IPv6 private ranges are
// rejected over http.
const PRIVATE_HOST =
  /^(localhost|127(\.\d{1,3}){3}|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2}|\[::1\]|[a-z0-9-]+\.local)$/;

export type BaseUrlCheck =
  | { ok: true; baseURL: string; cleartext: boolean }
  | { ok: false; reason: 'invalid' | 'has-credentials' | 'public-http' };

export function checkBaseUrl(input: string): BaseUrlCheck {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, reason: 'invalid' };
  }
  if (url.username || url.password || url.search || url.hash) {
    return { ok: false, reason: 'has-credentials' };
  }
  const cleartext = url.protocol === 'http:';
  if (cleartext && !PRIVATE_HOST.test(url.hostname)) {
    return { ok: false, reason: 'public-http' };
  }
  return { ok: true, baseURL: `${url.origin}${url.pathname}`.replace(/\/+$/, ''), cleartext };
}
