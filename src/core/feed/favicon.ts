// Recognizes favicon bytes by their magic numbers. SVG is not accepted: it is active content.
export type FaviconType = 'image/x-icon' | 'image/png' | 'image/gif' | 'image/jpeg' | 'image/webp';

function startsWith(bytes: Uint8Array, magic: number[], offset = 0): boolean {
  return magic.every((byte, i) => bytes[offset + i] === byte);
}

export function sniffFaviconType(bytes: Uint8Array): FaviconType | null {
  if (startsWith(bytes, [0x00, 0x00, 0x01, 0x00])) {
    return 'image/x-icon';
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }
  // GIF87a or GIF89a.
  if (
    startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }
  // RIFF....WEBP
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }
  return null;
}
