// The order of the Feeds tab (FEED-05): by title, ignoring case and accents, then by id.

const titleCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

export function compareFeedsByName(
  a: { id: number; title: string },
  b: { id: number; title: string },
): number {
  return titleCollator.compare(a.title, b.title) || a.id - b.id;
}
