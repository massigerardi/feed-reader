// The live evaluation's HttpPostPort over Node fetch, with nativePost's semantics
// (src/platform/http.ts): no redirect followed, a timeout counts as sent, and only errors that
// certainly never reached the server are not sent. Never throws.
import type { HttpPostPort, HttpPostResult } from '../src/platform/httpPort';

// DNS and connection failures: the request never left.
const NEVER_SENT = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED']);

function errorCode(error: unknown): string | undefined {
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
  return typeof cause?.code === 'string' ? cause.code : undefined;
}

export const nodeHttpPost: HttpPostPort = async ({ url, headers, body, readTimeoutMs }) => {
  const signal = AbortSignal.timeout(readTimeoutMs);
  // The header is always set, so a differently cased copy is dropped first.
  const sentHeaders = Object.fromEntries(
    Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'content-type'),
  );
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { ...sentHeaders, 'Content-Type': 'application/json' },
      body,
      redirect: 'manual',
      signal,
    });
    const text = await response.text();
    return {
      ok: true,
      status: response.status,
      headers: Object.fromEntries(response.headers),
      text,
    };
  } catch (error) {
    if (signal.aborted) {
      return { ok: false, error: 'timeout', sent: true };
    }
    const code = errorCode(error);
    return { ok: false, error: 'network', sent: code === undefined || !NEVER_SENT.has(code) };
  }
};

// One request as the run folder keeps it: never a header, so never a key.
export type PostRecord = {
  url: string;
  // The parsed JSON body, or the text when it is not JSON.
  body: unknown;
  status: number | null;
  error: 'network' | 'timeout' | null;
  text: string | null;
  latencyMs: number;
};

function parsedBody(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

// Wraps a port and hands every request and its reply to the sink.
export function recordingPost(
  inner: HttpPostPort,
  sink: (entry: PostRecord) => void,
): HttpPostPort {
  return async (options) => {
    const started = performance.now();
    const result: HttpPostResult = await inner(options);
    sink({
      url: options.url,
      body: parsedBody(options.body),
      status: result.ok ? result.status : null,
      error: result.ok ? null : result.error,
      text: result.ok ? result.text : null,
      latencyMs: performance.now() - started,
    });
    return result;
  };
}
