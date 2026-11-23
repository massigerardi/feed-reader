import { describe, expect, it } from 'vitest';
import { sniffFaviconType } from '../../../src/core';
import { readFixture } from './fixtures';

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => new TextEncoder().encode(text);

describe('sniffFaviconType', () => {
  it('recognizes ICO', () => {
    expect(sniffFaviconType(bytes(0x00, 0x00, 0x01, 0x00, 0x01, 0x00))).toBe('image/x-icon');
  });

  it('recognizes PNG', () => {
    expect(sniffFaviconType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00))).toBe(
      'image/png',
    );
  });

  it('recognizes GIF87a and GIF89a', () => {
    expect(sniffFaviconType(ascii('GIF87a....'))).toBe('image/gif');
    expect(sniffFaviconType(ascii('GIF89a....'))).toBe('image/gif');
    expect(sniffFaviconType(ascii('GIF88a....'))).toBeNull();
  });

  it('recognizes JPEG', () => {
    expect(sniffFaviconType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
  });

  it('recognizes WebP', () => {
    expect(sniffFaviconType(ascii('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('image/webp');
    expect(sniffFaviconType(ascii('RIFF\u0000\u0000\u0000\u0000WAVEfmt '))).toBeNull();
  });

  it('rejects SVG, HTML, empty and truncated bodies', () => {
    expect(sniffFaviconType(ascii('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffFaviconType(ascii('<?xml version="1.0"?><svg/>'))).toBeNull();
    expect(sniffFaviconType(ascii('<!doctype html><html></html>'))).toBeNull();
    expect(sniffFaviconType(bytes())).toBeNull();
    expect(sniffFaviconType(bytes(0x89, 0x50, 0x4e))).toBeNull();
  });

  it('recognizes the favicon fixture', () => {
    const favicon = readFixture('favicon.ico');
    expect(favicon.length).toBeLessThan(2048);
    expect(sniffFaviconType(favicon)).toBe('image/x-icon');
  });
});
