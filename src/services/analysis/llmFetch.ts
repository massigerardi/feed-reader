// The fetch every AI SDK provider is given: a JSON POST over the native POST port, pinned to the one
// origin the connection's key was saved for. No Capacitor here.
import type { HttpPostPort } from '../../platform/httpPort';

export type LlmTransportKind = 'network' | 'timeout' | 'redirect' | 'blocked-url';

export class LlmTransportError extends Error {
  // `sent` false: the request certainly never reached the provider, so nothing was billed.
  constructor(
    readonly kind: LlmTransportKind,
    readonly sent: boolean,
  ) {
    // Only the kind: never the URL, a header, the body or the native message.
    super(kind);
    this.name = 'LlmTransportError';
  }
}

// The body is decoded and re-serialized by then, so these no longer describe it.
const DROPPED_RESPONSE_HEADERS = /^(content-length|content-encoding|transfer-encoding)$/i;

function requestUrl(input: RequestInfo | URL): URL | null {
  try {
    return new URL(input instanceof Request ? input.url : String(input));
  } catch {
    return null;
  }
}

export function createLlmFetch(
  allowedOrigin: string,
  readTimeoutMs: number,
  post: HttpPostPort,
): typeof fetch {
  const llmFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = requestUrl(input);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    // Scheme, host and port must all match, so the key never reaches another server.
    if (url === null || url.origin !== allowedOrigin || method !== 'POST') {
      throw new LlmTransportError('blocked-url', false);
    }
    init?.signal?.throwIfAborted();

    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, name) => {
      // The SDK's user-agent carries the WebView's, which names the device model; the port sets
      // the Content-Type itself.
      if (name !== 'user-agent' && name !== 'content-type') {
        headers[name] = value;
      }
    });
    headers['User-Agent'] = 'feed-reader';
    const body = init?.body;
    if (typeof body !== 'string') {
      throw new TypeError('string body required');
    }

    const result = await post({ url: url.href, headers, body, readTimeoutMs });
    if (!result.ok) {
      throw new LlmTransportError(result.error, result.sent);
    }
    // Following a redirect would carry the key to another URL.
    if (result.status >= 300 && result.status < 400) {
      throw new LlmTransportError('redirect', true);
    }
    if (result.status < 200 || result.status > 599) {
      throw new LlmTransportError('network', true);
    }

    const responseHeaders = new Headers();
    for (const [name, value] of Object.entries(result.headers)) {
      if (!DROPPED_RESPONSE_HEADERS.test(name)) {
        try {
          responseHeaders.set(name, value);
        } catch {
          // An invalid header name from the platform.
        }
      }
    }
    const empty = result.status === 204 || result.status === 205;
    return new Response(empty ? null : result.text, {
      status: result.status,
      headers: responseHeaders,
    });
  };
  return llmFetch as typeof fetch;
}
