import { describe, expect, it } from 'vitest';
import { decodeFeedBody } from '../../../src/core';

const encoder = new TextEncoder();

// "Привет" in windows-1251.
const CP1251_PRIVET = [0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2];

function bytes(...parts: (string | number[])[]): Uint8Array {
  return new Uint8Array(
    parts.flatMap((part) => (typeof part === 'string' ? [...encoder.encode(part)] : part)),
  );
}

describe('decodeFeedBody', () => {
  it('defaults to UTF-8', () => {
    expect(decodeFeedBody(bytes('<rss>Café</rss>'))).toBe('<rss>Café</rss>');
  });

  it('uses the XML declaration when there is no BOM or header charset', () => {
    const body = bytes('<?xml version="1.0" encoding="windows-1251"?><t>', CP1251_PRIVET, '</t>');
    expect(decodeFeedBody(body)).toContain('<t>Привет</t>');
  });

  it('lets the Content-Type charset override a conflicting XML declaration', () => {
    const body = bytes('<?xml version="1.0" encoding="UTF-8"?><t>', CP1251_PRIVET, '</t>');
    expect(decodeFeedBody(body, 'text/xml; charset=windows-1251')).toContain('<t>Привет</t>');
    expect(decodeFeedBody(body, 'text/xml; charset="windows-1251"')).toContain('<t>Привет</t>');
  });

  it('lets a BOM override both the header charset and the XML declaration', () => {
    const body = bytes(
      [0xef, 0xbb, 0xbf],
      '<?xml version="1.0" encoding="windows-1251"?><t>Привет</t>',
    );
    const text = decodeFeedBody(body, 'text/xml; charset=windows-1251');
    expect(text).toBe('<?xml version="1.0" encoding="windows-1251"?><t>Привет</t>');
  });

  it('decodes UTF-16LE and UTF-16BE with a BOM', () => {
    const units = [...'<t>Ж</t>'].map((char) => char.charCodeAt(0));
    const le = new Uint8Array([0xff, 0xfe, ...units.flatMap((unit) => [unit & 0xff, unit >> 8])]);
    const be = new Uint8Array([0xfe, 0xff, ...units.flatMap((unit) => [unit >> 8, unit & 0xff])]);
    expect(decodeFeedBody(le, 'text/xml; charset=iso-8859-1')).toBe('<t>Ж</t>');
    expect(decodeFeedBody(be)).toBe('<t>Ж</t>');
  });

  it('decodes ISO-8859-1, latin1 and us-ascii labels as Windows-1252', () => {
    const body = bytes('<t>', [0x92, 0x80], '</t>');
    for (const label of ['ISO-8859-1', 'latin1', 'us-ascii']) {
      expect(decodeFeedBody(body, `text/xml; charset=${label}`)).toBe('<t>’€</t>');
    }
  });

  it('falls through unknown or unsupported labels to the next source', () => {
    const declared = bytes(
      '<?xml version="1.0" encoding="windows-1251"?><t>',
      CP1251_PRIVET,
      '</t>',
    );
    expect(decodeFeedBody(declared, 'text/xml; charset=x-unknown')).toContain('<t>Привет</t>');
    expect(decodeFeedBody(declared, 'text/xml; charset=iso-2022-kr')).toContain('<t>Привет</t>');
    const undeclared = bytes('<?xml version="1.0" encoding="bogus"?><t>Café</t>');
    expect(decodeFeedBody(undeclared)).toContain('<t>Café</t>');
  });

  it('replaces invalid bytes with U+FFFD instead of throwing', () => {
    expect(decodeFeedBody(bytes('<t>', [0xff, 0xfe, 0xfd], '</t>'), null)).toBe(
      '<t>\uFFFD\uFFFD\uFFFD</t>',
    );
    expect(decodeFeedBody(new Uint8Array())).toBe('');
  });
});
