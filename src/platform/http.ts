// HttpPort → the CapacitorHttp direct API on a device; the fixture stand-in in a browser.
import { Capacitor, CapacitorHttp, type HttpResponse } from '@capacitor/core';
import {
  bodyTooLarge,
  type HttpPort,
  type HttpPostPort,
  type HttpPostResult,
  type HttpResult,
} from './httpPort';
import { webHttp } from './httpWeb';

const TIMEOUT_MS = 15_000;
const ACCEPT =
  'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.8';
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;

function header(headers: Record<string, string>, name: string): string | null {
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? null : headers[key];
}

// Only http and https targets are followed; any other scheme leaves the redirect as the response.
function resolveLocation(location: string | null, base: string): URL | null {
  if (location === null) {
    return null;
  }
  try {
    const target = new URL(location, base);
    return target.protocol === 'http:' || target.protocol === 'https:' ? target : null;
  } catch {
    return null;
  }
}

// Null when the body is not valid base64.
function base64ToBytes(base64: string): Uint8Array | null {
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Sends only the Accept header: no client identity, referring page or cookies of its own.
async function nativeGet(url: string, maxBytes: number, accept: string): Promise<HttpResult> {
  let current = url;
  for (let redirects = 0; ; redirects++) {
    let response: HttpResponse;
    try {
      response = await CapacitorHttp.request({
        method: 'GET',
        url: current,
        headers: { Accept: accept },
        responseType: 'arraybuffer',
        connectTimeout: TIMEOUT_MS,
        readTimeout: TIMEOUT_MS,
      });
    } catch {
      return { ok: false, error: 'network' };
    }
    const finalUrl = response.url || current;
    // Android follows redirects itself, except between http and https; those arrive here.
    const next = REDIRECT_STATUSES.has(response.status)
      ? resolveLocation(header(response.headers, 'location'), finalUrl)
      : null;
    if (next !== null && redirects < MAX_REDIRECTS) {
      // Never follow an https URL down to cleartext http.
      if (new URL(finalUrl).protocol === 'https:' && next.protocol === 'http:') {
        return { ok: false, error: 'network' };
      }
      current = next.href;
      continue;
    }
    const contentType = header(response.headers, 'content-type');
    // Capacitor returns base64 only for 2xx non-JSON bodies. Error bodies come back as text and
    // JSON bodies already parsed; nothing here reads either, so they become an empty body.
    const isBase64 =
      response.status >= 200 &&
      response.status < 300 &&
      typeof response.data === 'string' &&
      !contentType?.includes('application/json');
    const base64: string = isBase64 ? response.data : '';
    if (bodyTooLarge(base64, maxBytes)) {
      return { ok: false, error: 'too-large' };
    }
    const body = base64ToBytes(base64);
    if (body === null) {
      return { ok: false, error: 'network' };
    }
    return { ok: true, status: response.status, url: finalUrl, contentType, body };
  }
}

const nativeHttp: HttpPort = {
  get: (url, { maxBytes, accept }) => nativeGet(url, maxBytes, accept ?? ACCEPT),
};

export const http: HttpPort = Capacitor.isNativePlatform() ? nativeHttp : webHttp;

// Native errors whose request certainly never reached the server.
const NEVER_SENT = new Set(['UnknownHostException', 'ConnectException', 'SSLHandshakeException']);

// A JSON POST that follows no redirect, so a key is never carried to another URL. Only the error's
// code is read, never its message, and nothing is logged.
const nativePost: HttpPostPort = async ({ url, headers, body, readTimeoutMs }) => {
  let response: HttpResponse;
  try {
    response = await CapacitorHttp.request({
      method: 'POST',
      url,
      // Android writes no request body without a Content-Type.
      headers: { ...headers, 'Content-Type': 'application/json' },
      data: body,
      responseType: 'text',
      disableRedirects: true,
      connectTimeout: TIMEOUT_MS,
      readTimeout: readTimeoutMs,
    });
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (code === 'SocketTimeoutException') {
      return { ok: false, error: 'timeout', sent: true };
    }
    return { ok: false, error: 'network', sent: typeof code !== 'string' || !NEVER_SENT.has(code) };
  }
  // JSON bodies arrive already parsed.
  const text =
    typeof response.data === 'string' ? response.data : (JSON.stringify(response.data) ?? '');
  return { ok: true, status: response.status, headers: response.headers ?? {}, text };
};

// Real providers are reached only from the app: the browser makes no request at all.
const NOT_SENT: HttpPostResult = { ok: false, error: 'network', sent: false };

export const httpPost: HttpPostPort = Capacitor.isNativePlatform()
  ? nativePost
  : async () => NOT_SENT;
