// Bytes → text for feed bodies (BOM, Content-Type charset, XML declaration, UTF-8) and for article
// pages (Content-Type charset, meta charset, BOM, UTF-8).

const CHARSET_PARAM = /;\s*charset\s*=\s*["']?([^"';\s]+)/i;
const XML_ENCODING = /^\s*<\?xml\s[^>]*?\bencoding\s*=\s*["']([A-Za-z0-9._:-]+)["']/;
// <meta charset="…">, or the charset in <meta http-equiv="content-type" content="…; charset=…">.
const META_CHARSET = /<meta\s[^>]*?\bcharset\s*=\s*["']?\s*([A-Za-z0-9._:-]+)/i;
const PROLOG_BYTES = 1024;

function bomEncoding(body: Uint8Array): string | null {
  if (body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf) {
    return 'utf-8';
  }
  if (body[0] === 0xff && body[1] === 0xfe) {
    return 'utf-16le';
  }
  if (body[0] === 0xfe && body[1] === 0xff) {
    return 'utf-16be';
  }
  return null;
}

// The first PROLOG_BYTES bytes read as latin1, enough to find an ASCII declaration in any encoding
// that keeps ASCII as is.
function prologOf(body: Uint8Array): string {
  let prolog = '';
  for (const byte of body.subarray(0, PROLOG_BYTES)) {
    prolog += String.fromCharCode(byte);
  }
  return prolog;
}

function declaredEncoding(body: Uint8Array): string | null {
  return XML_ENCODING.exec(prologOf(body))?.[1] ?? null;
}

function metaCharset(body: Uint8Array): string | null {
  return META_CHARSET.exec(prologOf(body))?.[1] ?? null;
}

// Returns a decoder for a WHATWG label, or null when the label is unknown or unsupported.
function decoderFor(label: string | null | undefined) {
  if (!label) {
    return null;
  }
  try {
    return new TextDecoder(label.trim());
  } catch {
    return null;
  }
}

export function decodeFeedBody(body: Uint8Array, contentType?: string | null): string {
  const decoder =
    decoderFor(bomEncoding(body)) ??
    decoderFor(contentType ? CHARSET_PARAM.exec(contentType)?.[1] : null) ??
    decoderFor(declaredEncoding(body)) ??
    new TextDecoder('utf-8');
  return decoder.decode(body);
}

// An article page's text. A label TextDecoder does not know falls through to the next source.
// Invalid bytes become U+FFFD; it never throws.
export function decodeHtmlBody(body: Uint8Array, contentType: string | null): string {
  const decoder =
    decoderFor(contentType ? CHARSET_PARAM.exec(contentType)?.[1] : null) ??
    decoderFor(metaCharset(body)) ??
    decoderFor(bomEncoding(body)) ??
    new TextDecoder('utf-8');
  return decoder.decode(body);
}
