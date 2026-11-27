// The preset category taxonomy (AI-01). Every analyzed article holds exactly one of these keys, in
// this fixed order, which is also the order the UI lists them in.
export const CATEGORY_KEYS = [
  'politics',
  'world',
  'country',
  'society',
  'economy',
  'tech',
  'science',
  'health',
  'sport',
  'culture',
  'music',
  'entertainment',
  'other',
] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

// Stamped on every result. Raising it re-analyzes nothing (D-23): only articles without a result use
// the new taxonomy.
export const TAXONOMY_VERSION = 1;

const KEYS: ReadonlySet<unknown> = new Set(CATEGORY_KEYS);

export function isCategoryKey(value: unknown): value is CategoryKey {
  return KEYS.has(value);
}
