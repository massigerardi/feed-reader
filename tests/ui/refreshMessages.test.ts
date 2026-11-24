import { describe, expect, it } from 'vitest';
import type { RefreshAllResult } from '../../src/services/feeds/refreshAll';
import { refreshToast } from '../../src/ui/refreshMessages';

function done(newArticles: number, failedFeeds: number, feeds = 5): RefreshAllResult {
  return { kind: 'done', feeds, newArticles, failedFeeds };
}

describe('refresh toast', () => {
  it('counts new articles alone, without View', () => {
    expect(refreshToast(done(1, 0))).toEqual({ message: '1 new article', view: false });
    expect(refreshToast(done(3, 0))).toEqual({ message: '3 new articles', view: false });
  });

  it('counts failed feeds alone, with View', () => {
    expect(refreshToast(done(0, 1))).toEqual({ message: '1 feed failed to update', view: true });
    expect(refreshToast(done(0, 2))).toEqual({ message: '2 feeds failed to update', view: true });
  });

  it('summarises new articles and failed feeds together, with View', () => {
    expect(refreshToast(done(2, 1))).toEqual({
      message: '2 new articles · 1 feed failed to update',
      view: true,
    });
    expect(refreshToast(done(1, 3))).toEqual({
      message: '1 new article · 3 feeds failed to update',
      view: true,
    });
  });

  it('says nothing when nothing is new and nothing failed, including with no feeds', () => {
    expect(refreshToast(done(0, 0))).toBeNull();
    expect(refreshToast(done(0, 0, 0))).toBeNull();
  });

  it('explains being offline, without View', () => {
    expect(refreshToast({ kind: 'offline' })).toEqual({
      message: "You're offline. Connect to the internet to check for new articles.",
      view: false,
    });
  });
});
