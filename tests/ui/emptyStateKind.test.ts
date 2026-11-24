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
});
