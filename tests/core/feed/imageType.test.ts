import { describe, expect, it } from 'vitest';
import { sniffImageType } from '../../../src/core';

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => new TextEncoder().encode(text);

describe('sniffImageType', () => {
  it('recognizes PNG', () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
  });

  it('recognizes JPEG', () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0x00))).toBe('image/jpeg');
  });

  it('recognizes GIF', () => {
    expect(sniffImageType(ascii('GIF89a\u0001\u0000'))).toBe('image/gif');
    expect(sniffImageType(ascii('GIF87a\u0001\u0000'))).toBe('image/gif');
  });

  it('recognizes WebP by RIFF and WEBP at offset 8', () => {
    expect(sniffImageType(ascii('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('image/webp');
    expect(sniffImageType(ascii('RIFF\u0000\u0000\u0000\u0000WAVEfmt '))).toBeNull();
  });

  it('recognizes AVIF by its avif and avis brands', () => {
    expect(sniffImageType(ascii('\u0000\u0000\u0000\u001cftypavif\u0000\u0000\u0000\u0000'))).toBe(
      'image/avif',
    );
    expect(sniffImageType(ascii('\u0000\u0000\u0000\u001cftypavis\u0000\u0000\u0000\u0000'))).toBe(
      'image/avif',
    );
    expect(
      sniffImageType(ascii('\u0000\u0000\u0000\u001cftypisom\u0000\u0000\u0000\u0000')),
    ).toBeNull();
  });

  it('rejects SVG, ICO, empty and random bytes', () => {
    expect(
      sniffImageType(ascii('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')),
    ).toBeNull();
    expect(sniffImageType(ascii('<?xml version="1.0"?><svg/>'))).toBeNull();
    expect(sniffImageType(bytes(0x00, 0x00, 0x01, 0x00, 0x01, 0x00))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
    expect(sniffImageType(bytes(0x13, 0x37, 0x42))).toBeNull();
  });

  it('rejects a truncated signature', () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e))).toBeNull();
    expect(sniffImageType(bytes(0xff, 0xd8))).toBeNull();
  });
});
