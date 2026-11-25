// Recognizes article image bytes by their magic numbers. Only raster formats are accepted: SVG is
// active content, and ICO is not an article image.
export type ImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'image/avif';

function startsWith(bytes: Uint8Array, magic: number[], offset = 0): boolean {
  return magic.every((byte, i) => bytes[offset + i] === byte);
}

function asciiAt(bytes: Uint8Array, text: string, offset = 0): boolean {
  return startsWith(
    bytes,
    [...text].map((char) => char.charCodeAt(0)),
    offset,
  );
}

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return 'image/png';
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }
  if (asciiAt(bytes, 'GIF8')) {
    return 'image/gif';
  }
  // RIFF....WEBP
  if (asciiAt(bytes, 'RIFF') && asciiAt(bytes, 'WEBP', 8)) {
    return 'image/webp';
  }
  // ....ftypavif (a still image) or ....ftypavis (an image sequence).
  if (asciiAt(bytes, 'ftyp', 4) && (asciiAt(bytes, 'avif', 8) || asciiAt(bytes, 'avis', 8))) {
    return 'image/avif';
  }
  return null;
}
