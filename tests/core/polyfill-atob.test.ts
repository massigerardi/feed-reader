import { describe, expect, it } from 'vitest';
import { base64ToBinary } from '../../src/core/polyfill-atob';

describe('base64ToBinary', () => {
  it.each(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar', '\u0000\u00ff\u0080 binary'])(
    'matches atob for %j',
    (text) => {
      const encoded = btoa(text);
      expect(base64ToBinary(encoded)).toBe(atob(encoded));
      expect(base64ToBinary(encoded)).toBe(text);
    },
  );
});
