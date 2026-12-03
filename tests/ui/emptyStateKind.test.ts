import { describe, expect, it } from 'vitest';
import { pickListEmptyState } from '../../src/ui/emptyStateKind';

describe('pickListEmptyState', () => {
  it('shows the first run without feeds, whatever the rows and Unread only', () => {
    for (const unreadOnly of [false, true]) {
      expect(pickListEmptyState({ feedCount: 0, rowCount: 0, unreadOnly })).toBe('firstRun');
      expect(pickListEmptyState({ feedCount: 0, rowCount: 3, unreadOnly })).toBe('firstRun');
    }
  });

  it('shows All caught up with Unread only on and no rows, before No articles yet', () => {
    expect(pickListEmptyState({ feedCount: 1, rowCount: 0, unreadOnly: true })).toBe('allCaughtUp');
    expect(pickListEmptyState({ feedCount: 5, rowCount: 0, unreadOnly: true })).toBe('allCaughtUp');
  });

  it('shows No articles yet with Unread only off and no rows', () => {
    expect(pickListEmptyState({ feedCount: 1, rowCount: 0, unreadOnly: false })).toBe('noArticles');
  });

  it('shows no empty state while the list has rows', () => {
    for (const unreadOnly of [false, true]) {
      expect(pickListEmptyState({ feedCount: 1, rowCount: 1, unreadOnly })).toBeNull();
      expect(pickListEmptyState({ feedCount: 2, rowCount: 40, unreadOnly })).toBeNull();
    }
  });

  describe('a category view', () => {
    const base = { feedCount: 2, rowCount: 0 };

    it('shows All caught up with Unread only on when the category has read articles', () => {
      expect(
        pickListEmptyState({ ...base, unreadOnly: true, category: { total: 3, pending: 5 } }),
      ).toBe('allCaughtUp');
    });

    it('shows No articles yet while analysis has articles pending', () => {
      for (const unreadOnly of [false, true]) {
        expect(
          pickListEmptyState({ ...base, unreadOnly, category: { total: 0, pending: 1 } }),
        ).toBe('categoryPending');
      }
      // Unread only off: read articles are listed, so 0 rows means none at all.
      expect(
        pickListEmptyState({ ...base, unreadOnly: false, category: { total: 3, pending: 1 } }),
      ).toBe('categoryPending');
    });

    it('shows No articles with nothing pending', () => {
      for (const unreadOnly of [false, true]) {
        expect(
          pickListEmptyState({ ...base, unreadOnly, category: { total: 0, pending: 0 } }),
        ).toBe('categoryEmpty');
      }
    });

    it('shows the first run without feeds and no empty state with rows', () => {
      const category = { total: 0, pending: 0 };
      expect(pickListEmptyState({ feedCount: 0, rowCount: 0, unreadOnly: false, category })).toBe(
        'firstRun',
      );
      expect(
        pickListEmptyState({ feedCount: 1, rowCount: 2, unreadOnly: true, category }),
      ).toBeNull();
    });
  });
});
