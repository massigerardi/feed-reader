import { describe, expect, it } from 'vitest';
import { compareFeedsByName } from '../../src/services/feeds/feedOrder';

const feed = (id: number, displayName: string) => ({ id, displayName });
const titlesInOrder = (feeds: { id: number; displayName: string }[]) =>
  feeds.toSorted(compareFeedsByName).map((item) => `${item.displayName}#${item.id}`);

describe('compareFeedsByName', () => {
  it('ignores case', () => {
    expect(titlesInOrder([feed(1, 'beta'), feed(2, 'Alpha')])).toEqual(['Alpha#2', 'beta#1']);
  });

  it('ignores accents', () => {
    expect(titlesInOrder([feed(1, 'Zeta'), feed(2, 'Éclair'), feed(3, 'eclipse')])).toEqual([
      'Éclair#2',
      'eclipse#3',
      'Zeta#1',
    ]);
  });

  it('orders feeds with the same title by id', () => {
    expect(titlesInOrder([feed(9, 'News'), feed(4, 'News'), feed(7, 'news')])).toEqual([
      'News#4',
      'news#7',
      'News#9',
    ]);
    expect(compareFeedsByName(feed(4, 'News'), feed(4, 'News'))).toBe(0);
  });
});
