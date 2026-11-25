// `entities` (used by feedsmith) calls atob while loading, and the Background Runner has no atob.
// feed/parse.ts and feed/contentQuality.ts import this before entities; it is a no-op where atob
// exists.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Decodes base64 to a binary string, like atob for valid input.
export function base64ToBinary(input: string): string {
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const char of input.replace(/[\s=]/g, '')) {
    buffer = ((buffer << 6) | ALPHABET.indexOf(char)) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return output;
}

if (typeof globalThis.atob !== 'function') {
  globalThis.atob = base64ToBinary;
}
