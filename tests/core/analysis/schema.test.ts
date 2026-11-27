import { describe, expect, it } from 'vitest';
import { CATEGORY_KEYS, Envelope, validateItems, wireJsonSchema } from '../../../src/core';

const REFS = ['a1', 'b2', 'c3'];

const item = (ref: string, category: unknown, lang: unknown = 'en') => ({ ref, category, lang });

describe('validateItems', () => {
  it('returns results in the order of the sent refs, whatever the reply order', () => {
    const { results, missing, rejected, coerced } = validateItems(
      [item('c3', 'tech'), item('a1', 'sport'), item('b2', 'politics')],
      REFS,
    );
    expect(results.map((result) => [result.ref, result.category])).toEqual([
      ['a1', 'sport'],
      ['b2', 'politics'],
      ['c3', 'tech'],
    ]);
    expect(missing).toEqual([]);
    expect(rejected).toBe(0);
    expect(coerced).toBe(0);
  });

  it('stores an unknown or absent category as other and counts it as coerced', () => {
    const { results, coerced } = validateItems(
      [item('a1', 'gossip'), { ref: 'b2', lang: 'en' }, item('c3', 42)],
      REFS,
    );
    expect(results.map((result) => result.category)).toEqual(['other', 'other', 'other']);
    expect(coerced).toBe(3);
  });

  it('keeps music as its own key', () => {
    const { results, coerced } = validateItems([item('a1', 'music')], ['a1']);
    expect(results.map((result) => result.category)).toEqual(['music']);
    expect(coerced).toBe(0);
  });

  it('keeps a padded upper-case key and a literal other without coercing them', () => {
    const { results, coerced } = validateItems(
      [item('a1', '  SPORT '), item('b2', 'Other'), item('c3', 'other')],
      REFS,
    );
    expect(results.map((result) => result.category)).toEqual(['sport', 'other', 'other']);
    expect(coerced).toBe(0);
  });

  it('stores nothing for a ref answered twice and counts the repeat as rejected', () => {
    const { results, missing, rejected } = validateItems(
      [item('a1', 'sport'), item('a1', 'tech'), item('b2', 'politics'), item('c3', 'tech')],
      REFS,
    );
    expect(results.map((result) => result.ref)).toEqual(['b2', 'c3']);
    expect(missing).toEqual(['a1']);
    expect(rejected).toBe(1);
  });

  it('rejects unsent refs and unparsable items, and lists unanswered refs as missing', () => {
    const { results, missing, rejected } = validateItems(
      [item('zz', 'sport'), 'not an item', null, { ref: 7, category: 'tech' }, item('b2', 'tech')],
      REFS,
    );
    expect(results.map((result) => result.ref)).toEqual(['b2']);
    expect(missing).toEqual(['a1', 'c3']);
    expect(rejected).toBe(4);
  });

  it('stores nothing for an empty results list', () => {
    expect(validateItems([], REFS)).toEqual({
      results: [],
      missing: REFS,
      rejected: 0,
      coerced: 0,
    });
  });

  it('keeps a two- or three-letter lang and turns anything else into null', () => {
    const { results } = validateItems(
      [item('a1', 'tech', 'IT'), item('b2', 'tech', 'fil'), item('c3', 'tech', 'english')],
      REFS,
    );
    expect(results.map((result) => result.lang)).toEqual(['it', 'fil', null]);
    expect(validateItems([{ ref: 'a1', category: 'tech' }], ['a1']).results[0].lang).toBeNull();
  });

  it('drops a malformed verdict on its own and keeps the item', () => {
    const { results } = validateItems(
      [
        {
          ...item('a1', 'sport'),
          verdicts: [
            { criterion: 1, matched: true, reason: 'about football' },
            { criterion: 'two', matched: true, reason: 'bad' },
          ],
        },
      ],
      ['a1'],
    );
    expect(results).toEqual([
      {
        ref: 'a1',
        category: 'sport',
        lang: 'en',
        verdicts: [{ criterion: 1, matched: true, reason: 'about football' }],
      },
    ]);
  });
});

describe('wireJsonSchema', () => {
  type ItemSchema = {
    required: string[];
    properties: Record<string, { enum?: string[] }>;
  };
  const itemOf = (schema: unknown) =>
    (schema as { properties: { results: { items: ItemSchema } } }).properties.results.items;

  it('requires every item property and enumerates the 13 keys', () => {
    for (const withVerdicts of [false, true]) {
      const items = itemOf(wireJsonSchema(withVerdicts));
      expect(items.required.sort()).toEqual(Object.keys(items.properties).sort());
      expect(items.properties.category.enum).toEqual([...CATEGORY_KEYS]);
    }
    expect(itemOf(wireJsonSchema(false)).required.sort()).toEqual(['category', 'lang', 'ref']);
    expect(itemOf(wireJsonSchema(true)).required.sort()).toEqual([
      'category',
      'lang',
      'ref',
      'verdicts',
    ]);
  });

  it('has no length or item-count keywords', () => {
    for (const withVerdicts of [false, true]) {
      expect(JSON.stringify(wireJsonSchema(withVerdicts))).not.toMatch(
        /maxLength|minLength|maxItems|minItems/,
      );
    }
  });
});

describe('Envelope', () => {
  it('accepts any results array and rejects a reply without one', () => {
    expect(Envelope.safeParse({ results: [1, 'x', null] }).success).toBe(true);
    expect(Envelope.safeParse({ items: [] }).success).toBe(false);
    expect(Envelope.safeParse('text').success).toBe(false);
  });
});
