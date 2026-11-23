import { describe, expect, it } from 'vitest';
import { format, locale, plural, strings } from '../../src/ui/strings';
import { en } from '../../src/ui/strings/en';

const PLURAL_KEYS = ['zero', 'one', 'two', 'few', 'many', 'other'];

function isPluralForms(value: object): boolean {
  const entries = Object.entries(value);
  return (
    'other' in value &&
    entries.every(
      ([key, form]) => PLURAL_KEYS.includes(key) && typeof form === 'string' && form.length > 0,
    )
  );
}

// Returns the paths of leaves that are neither a non-empty string nor a valid plural object.
function invalidLeaves(node: unknown, path: string): string[] {
  if (typeof node === 'string') {
    return node.length > 0 ? [] : [path];
  }
  if (typeof node !== 'object' || node === null) {
    return [path];
  }
  if (isPluralForms(node)) {
    return [];
  }
  const children = Object.entries(node);
  if (children.length === 0) {
    return [path];
  }
  return children.flatMap(([key, child]) => invalidLeaves(child, path ? `${path}.${key}` : key));
}

describe('string catalog', () => {
  it('uses the English catalog', () => {
    expect(locale).toBe('en');
    expect(strings).toBe(en);
    expect(strings.app.name).toBe('feed-reader');
  });

  it('has only non-empty strings or valid plural objects as leaves', () => {
    expect(invalidLeaves(en, '')).toEqual([]);
  });

  it('flags invalid leaves in the self-check', () => {
    expect(invalidLeaves({ a: '', b: { c: 1 } }, '')).toEqual(['a', 'b.c']);
    expect(invalidLeaves({ n: { one: '{count} feed', other: '{count} feeds' } }, '')).toEqual([]);
    expect(invalidLeaves({ n: { one: '', other: '{count} feeds' } }, '')).toEqual(['n.one']);
  });
});

describe('format', () => {
  it('substitutes one placeholder', () => {
    expect(format('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
  });

  it('substitutes several placeholders, including repeats', () => {
    expect(format('{a} and {b}, then {a}', { a: 'x', b: 'y' })).toBe('x and y, then x');
  });

  it('formats numbers with Intl.NumberFormat', () => {
    expect(format('{n} articles', { n: 1234 })).toBe('1,234 articles');
  });

  it('leaves a placeholder with no param in place', () => {
    expect(format('{found} of {total}', { found: 3 })).toBe('3 of {total}');
  });
});

describe('plural', () => {
  const feeds = { one: '{count} feed', other: '{count} feeds' };

  it('picks `one` for 1', () => {
    expect(plural(feeds, 1)).toBe('1 feed');
  });

  it('picks `other` for 0 and 2', () => {
    expect(plural(feeds, 0)).toBe('0 feeds');
    expect(plural(feeds, 2)).toBe('2 feeds');
  });

  it('formats the count and extra params', () => {
    expect(
      plural({ one: '{count} in {name}', other: '{count} in {name}' }, 1234, { name: 'News' }),
    ).toBe('1,234 in News');
  });

  it('falls back to `other` when the chosen form is missing', () => {
    expect(plural({ other: '{count} items' }, 1)).toBe('1 items');
  });
});
