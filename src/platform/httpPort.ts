// The HTTP port services depend on, and the body size check its adapters share. No Capacitor here.
export type HttpGetOptions = {
  // Bodies larger than this many bytes come back as `too-large`; exactly maxBytes passes.
  maxBytes: number;
  // The Accept header, the feed types when absent.
  accept?: string;
};

// The Accept header for article pages.
export const ACCEPT_HTML = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8';

// The Accept header for article images: the raster types sniffImageType accepts, never SVG.
export const ACCEPT_IMAGE = 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9';

export type HttpResult =
  | {
      ok: true;
      status: number;
      // The URL after redirects.
      url: string;
      contentType: string | null;
      body: Uint8Array;
    }
  // `network`: DNS, connection, TLS or timeout failure, a refused https→http redirect, or a body
  // that could not be decoded.
  | { ok: false; error: 'network' | 'too-large' };

export type HttpPort = {
  // Never throws.
  get(url: string, options: HttpGetOptions): Promise<HttpResult>;
};

// A JSON POST to an AI provider. The body is sent as given, with Content-Type application/json.
export type HttpPostOptions = {
  url: string;
  headers: Record<string, string>;
  body: string;
  readTimeoutMs: number;
};

export type HttpPostResult =
  // Any status, redirects included: nothing is followed. The body is always text.
  | { ok: true; status: number; headers: Record<string, string>; text: string }
  // `sent` false: the request certainly never reached the server, so nothing was billed.
  | { ok: false; error: 'network' | 'timeout'; sent: boolean };

// Never throws.
export type HttpPostPort = (options: HttpPostOptions) => Promise<HttpPostResult>;

// The decoded size of a base64 string, without decoding it. Line breaks and other whitespace
// (Android wraps base64 at 76 characters) do not count.
function base64ByteLength(base64: string): number {
  let chars = 0;
  let padding = 0;
  for (let i = 0; i < base64.length; i++) {
    const code = base64.charCodeAt(i);
    if (code === 0x3d) {
      padding++;
    } else if (code > 0x20) {
      chars++;
    }
  }
  return Math.floor(((chars + padding) * 3) / 4) - padding;
}

// True when the body, as raw bytes or as a base64 string, is larger than maxBytes.
export function bodyTooLarge(body: Uint8Array | string, maxBytes: number): boolean {
  const bytes = typeof body === 'string' ? base64ByteLength(body) : body.length;
  return bytes > maxBytes;
}
