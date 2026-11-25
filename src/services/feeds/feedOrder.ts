// The order of the Feeds tab (FEED-05): by display name, ignoring case and accents, then by id.

const titleCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

export function compareFeedsByName(
  a: { id: number; displayName: string },
  b: { id: number; displayName: string },
): number {
  return titleCollator.compare(a.displayName, b.displayName) || a.id - b.id;
}
