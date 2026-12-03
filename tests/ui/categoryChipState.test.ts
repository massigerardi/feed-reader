import { describe, expect, it } from 'vitest';
import { chipState } from '../../src/ui/categoryChipState';

const sport = (total: number, unread: number, unreadOnly: boolean) =>
  chipState({ label: 'Sport', counts: { total, unread }, unreadOnly, all: false });

describe('chipState', () => {
  it('shows the unread count, not dimmed, whatever Unread only', () => {
    for (const unreadOnly of [false, true]) {
      expect(sport(5, 3, unreadOnly)).toEqual({
        dimmed: false,
        count: '3',
        name: 'Sport, 3 unread',
      });
    }
    expect(sport(1, 1, false).name).toBe('Sport, 1 unread');
  });

  it('names a category whose articles are all read by its name alone with Unread only off', () => {
    expect(sport(4, 0, false)).toEqual({ dimmed: false, count: null, name: 'Sport' });
  });

  it('dims a category whose articles are all read with Unread only on', () => {
    expect(sport(4, 0, true)).toEqual({
      dimmed: true,
      count: null,
      name: 'Sport, no unread articles',
    });
  });

  it('dims a category with no articles, whatever Unread only', () => {
    for (const unreadOnly of [false, true]) {
      expect(sport(0, 0, unreadOnly)).toEqual({
        dimmed: true,
        count: null,
        name: 'Sport, no articles',
      });
    }
  });

  it('shows 999+ above 999 and keeps the exact number in the name', () => {
    expect(sport(999, 999, false)).toMatchObject({ count: '999', name: 'Sport, 999 unread' });
    expect(sport(1000, 1000, false)).toMatchObject({
      count: '999+',
      name: 'Sport, 1,000 unread',
    });
    expect(sport(5000, 1234, false)).toMatchObject({ count: '999+', name: 'Sport, 1,234 unread' });
  });

  it('never dims All', () => {
    for (const unreadOnly of [false, true]) {
      expect(
        chipState({ label: 'All', counts: { total: 0, unread: 0 }, unreadOnly, all: true }),
      ).toEqual({ dimmed: false, count: null, name: 'All' });
      expect(
        chipState({ label: 'All', counts: { total: 7, unread: 7 }, unreadOnly, all: true }),
      ).toEqual({ dimmed: false, count: '7', name: 'All, 7 unread' });
    }
  });

  it('shows the name alone, not dimmed, while the counts are unknown', () => {
    expect(chipState({ label: 'Sport', counts: null, unreadOnly: true, all: false })).toEqual({
      dimmed: false,
      count: null,
      name: 'Sport',
    });
  });
});
