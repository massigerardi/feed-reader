import { describe, expect, it } from 'vitest';
import { isAligned16k, loadSegmentAlignments } from '../../scripts/check-16kb.mjs';

const PT_LOAD = 1;
const PT_DYNAMIC = 2;

// Builds a minimal little-endian ELF64 file with the given program headers.
function elf64(segments: { type: number; align: number }[]): Uint8Array {
  const headerSize = 64;
  const phentsize = 56;
  const bytes = new Uint8Array(headerSize + phentsize * segments.length);
  const view = new DataView(bytes.buffer);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);
  view.setBigUint64(0x20, BigInt(headerSize), true);
  view.setUint16(0x36, phentsize, true);
  view.setUint16(0x38, segments.length, true);
  segments.forEach(({ type, align }, i) => {
    const header = headerSize + i * phentsize;
    view.setUint32(header, type, true);
    view.setBigUint64(header + 48, BigInt(align), true);
  });
  return bytes;
}

describe('16 KB ELF alignment check', () => {
  it('passes a LOAD segment aligned to 0x4000', () => {
    expect(isAligned16k(elf64([{ type: PT_LOAD, align: 0x4000 }]))).toBe(true);
  });

  it('fails a LOAD segment aligned to 0x1000', () => {
    expect(isAligned16k(elf64([{ type: PT_LOAD, align: 0x1000 }]))).toBe(false);
  });

  it('fails when one of several LOAD segments is aligned to 0x1000', () => {
    const bytes = elf64([
      { type: PT_LOAD, align: 0x4000 },
      { type: PT_DYNAMIC, align: 8 },
      { type: PT_LOAD, align: 0x1000 },
      { type: PT_LOAD, align: 0x10000 },
    ]);
    expect(loadSegmentAlignments(bytes)).toEqual([0x4000, 0x1000, 0x10000]);
    expect(isAligned16k(bytes)).toBe(false);
  });

  it('rejects a buffer that is not ELF', () => {
    const bytes = new TextEncoder().encode(
      'PK\u0003\u0004 this is a zip, not a shared library'.padEnd(80),
    );
    expect(() => isAligned16k(bytes)).toThrow('Not an ELF file');
  });
});
