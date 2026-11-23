// Bytes → text for feed bodies. Encoding order: BOM, Content-Type charset, XML declaration, UTF-8.

const CHARSET_PARAM = /;\s*charset\s*=\s*["']?([^"';\s]+)/i;
const XML_ENCODING = /^\s*<\?xml\s[^>]*?\bencoding\s*=\s*["']([A-Za-z0-9._:-]+)["']/;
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

function declaredEncoding(body: Uint8Array): string | null {
  let prolog = '';
  for (const byte of body.subarray(0, PROLOG_BYTES)) {
    prolog += String.fromCharCode(byte);
  }
  return XML_ENCODING.exec(prolog)?.[1] ?? null;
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
