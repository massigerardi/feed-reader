// Browser stand-in for HttpPort. Real feed URLs fail in a browser (CORS), so it serves the fixture
// corpus for https://fixtures.local/<file> from the Vite dev server and fails everything else.
import { bodyTooLarge, type HttpPort, type HttpResult } from './httpPort';

const FIXTURE_HOST = 'fixtures.local';
// Served only by the dev server (vite.config.ts), so fixtures never reach dist/.
const FIXTURE_PATH = '/__fixtures/';

const CONTENT_TYPES: Record<string, string> = {
  xml: 'application/xml',
  html: 'text/html',
  ico: 'image/x-icon',
};

function fixtureName(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.host === FIXTURE_HOST
      ? parsed.pathname.slice(1)
      : null;
  } catch {
    return null;
  }
}

function contentTypeFor(name: string): string | null {
  return CONTENT_TYPES[name.slice(name.lastIndexOf('.') + 1)] ?? null;
}

async function webGet(url: string, maxBytes: number): Promise<HttpResult> {
  const name = fixtureName(url);
  if (!import.meta.env.DEV || name === null) {
    return { ok: false, error: 'network' };
  }
  let body: Uint8Array;
  try {
    const response = await fetch(`${FIXTURE_PATH}${encodeURIComponent(name)}`);
    // A missing fixture is a 404; a fixture route a test answers with another error keeps its status.
    if (!response.ok) {
      return { ok: true, status: response.status, url, contentType: null, body: new Uint8Array() };
    }
    body = new Uint8Array(await response.arrayBuffer());
  } catch {
    return { ok: false, error: 'network' };
  }
  if (bodyTooLarge(body, maxBytes)) {
    return { ok: false, error: 'too-large' };
  }
  return { ok: true, status: 200, url, contentType: contentTypeFor(name), body };
}

export const webHttp: HttpPort = {
  get: (url, { maxBytes }) => webGet(url, maxBytes),
};
