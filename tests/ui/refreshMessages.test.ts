import { describe, expect, it } from 'vitest';
import type { RefreshAllResult } from '../../src/services/feeds/refreshAll';
import { type RefreshTrigger, refreshToast } from '../../src/ui/refreshMessages';

function done(newArticles: number, failedFeeds: number, feeds = 5): RefreshAllResult {
  return { kind: 'done', feeds, newArticles, failedFeeds };
}

const TRIGGERS: RefreshTrigger[] = ['pull', 'auto', 'import'];

describe.each(TRIGGERS)('refresh toast after a %s refresh', (trigger) => {
  it('counts new articles alone, without View', () => {
    expect(refreshToast(done(1, 0), trigger)).toEqual({ message: '1 new article', view: false });
    expect(refreshToast(done(3, 0), trigger)).toEqual({ message: '3 new articles', view: false });
  });

  it('counts failed feeds alone, with View', () => {
    expect(refreshToast(done(0, 1), trigger)).toEqual({
      message: '1 feed failed to update',
      view: true,
    });
    expect(refreshToast(done(0, 2), trigger)).toEqual({
      message: '2 feeds failed to update',
      view: true,
    });
  });

  it('summarises new articles and failed feeds together, with View', () => {
    expect(refreshToast(done(2, 1), trigger)).toEqual({
      message: '2 new articles · 1 feed failed to update',
      view: true,
    });
    expect(refreshToast(done(1, 3), trigger)).toEqual({
      message: '1 new article · 3 feeds failed to update',
      view: true,
    });
  });

  it('says nothing when nothing is new and nothing failed, including with no feeds', () => {
    expect(refreshToast(done(0, 0), trigger)).toBeNull();
    expect(refreshToast(done(0, 0, 0), trigger)).toBeNull();
  });
});

describe('refresh toast when offline', () => {
  it('explains being offline after a pull, without View', () => {
    expect(refreshToast({ kind: 'offline' }, 'pull')).toEqual({
      message: "You're offline. Connect to the internet to check for new articles.",
      view: false,
    });
  });

  it('says nothing after an automatic refresh', () => {
    expect(refreshToast({ kind: 'offline' }, 'auto')).toBeNull();
  });

  it('says nothing after the refresh that follows an import', () => {
    expect(refreshToast({ kind: 'offline' }, 'import')).toBeNull();
  });
});

describe('automatic refresh toast', () => {
  it('matches the pull toast for every completed refresh', () => {
    for (const result of [done(1, 0), done(0, 1), done(2, 1), done(0, 0)]) {
      expect(refreshToast(result, 'auto')).toEqual(refreshToast(result, 'pull'));
    }
  });
});

describe('import refresh toast', () => {
  it('matches the automatic toast for every result', () => {
    for (const result of [done(1, 0), done(0, 1), done(2, 1), done(0, 0), done(3, 0, 0)]) {
      expect(refreshToast(result, 'import')).toEqual(refreshToast(result, 'auto'));
    }
    expect(refreshToast({ kind: 'offline' }, 'import')).toEqual(
      refreshToast({ kind: 'offline' }, 'auto'),
    );
  });
});
