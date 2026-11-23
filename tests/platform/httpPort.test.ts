import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { bodyTooLarge } from '../../src/platform/httpPort';

const CAP = 1000;

const raw = (length: number) => new Uint8Array(length).fill(0x61);
const base64 = (length: number) => Buffer.from(raw(length)).toString('base64');
// Android's Base64.DEFAULT wraps lines at 76 characters.
const wrapped = (length: number) => base64(length).replace(/.{76}/g, '$&\n');

describe('bodyTooLarge', () => {
  it.each([
    ['raw', raw],
    ['base64', base64],
    ['line-wrapped base64', wrapped],
  ])('checks %s bodies at cap - 1, cap and cap + 1 bytes', (_, body) => {
    expect(bodyTooLarge(body(CAP - 1), CAP)).toBe(false);
    expect(bodyTooLarge(body(CAP), CAP)).toBe(false);
    expect(bodyTooLarge(body(CAP + 1), CAP)).toBe(true);
  });

  it('counts base64 padding correctly for every remainder', () => {
    for (const cap of [998, 999, 1000]) {
      expect(bodyTooLarge(base64(cap), cap)).toBe(false);
      expect(bodyTooLarge(base64(cap + 1), cap)).toBe(true);
    }
  });

  it('treats empty bodies as within any cap', () => {
    expect(bodyTooLarge(new Uint8Array(), 0)).toBe(false);
    expect(bodyTooLarge('', 0)).toBe(false);
  });
});
