import { describe, expect, it } from 'vitest';
import { isSameView } from '../../src/ui/readerContext';
import {
  AI_CONNECT_PATH,
  AI_SETTINGS_PATH,
  feedPath,
  feedSettingsPath,
  isFullScreenRoute,
  isTabRoot,
  listPath,
  parseFeedId,
  readerPath,
  SETTINGS_PATH,
} from '../../src/ui/tabBar';

describe('routes', () => {
  it('pushes the reader over the list of its view', () => {
    expect(readerPath({ kind: 'all' }, 7)).toBe('/list/article/7');
    expect(readerPath({ kind: 'saved' }, 7)).toBe('/saved/article/7');
    expect(readerPath({ kind: 'feed', feedId: 3 }, 7)).toBe('/feeds/3/article/7');
  });

  it('lists a category on the List tab and pushes its reader there', () => {
    const sport = { kind: 'category', category: 'sport' } as const;
    expect(listPath(sport)).toBe('/list');
    expect(readerPath(sport, 7)).toBe('/list/article/7');
    expect(isFullScreenRoute(readerPath(sport, 7))).toBe(true);
  });

  it("opens a feed's list inside the Feeds tab, which shows the tab bar", () => {
    expect(feedPath(3)).toBe('/feeds/3');
    expect(isTabRoot(feedPath(3))).toBe(false);
    expect(isFullScreenRoute(feedPath(3))).toBe(false);
    expect(isFullScreenRoute(readerPath({ kind: 'feed', feedId: 3 }, 7))).toBe(true);
  });

  it("opens a feed's settings inside the Feeds tab, which shows the tab bar", () => {
    expect(feedSettingsPath(3)).toBe('/feeds/3/settings');
    expect(isTabRoot(feedSettingsPath(3))).toBe(false);
    expect(isFullScreenRoute(feedSettingsPath(3))).toBe(false);
  });

  it('opens Settings full screen, outside the tabs', () => {
    expect(SETTINGS_PATH).toBe('/settings');
    expect(isFullScreenRoute('/settings')).toBe(true);
    expect(isTabRoot('/settings')).toBe(false);
  });

  it('opens the AI analysis page full screen, under Settings', () => {
    expect(AI_SETTINGS_PATH).toBe('/settings/ai');
    expect(isFullScreenRoute(AI_SETTINGS_PATH)).toBe(true);
    expect(isTabRoot(AI_SETTINGS_PATH)).toBe(false);
  });

  it('opens the AI consent step full screen, under Settings', () => {
    expect(AI_CONNECT_PATH).toBe('/settings/ai/connect');
    expect(isFullScreenRoute(AI_CONNECT_PATH)).toBe(true);
    expect(isFullScreenRoute('/settingsx')).toBe(false);
  });

  it('reads a feed id only when it is a positive integer', () => {
    expect(parseFeedId('3')).toBe(3);
    expect(parseFeedId('999999')).toBe(999999);
    const invalid = [undefined, '', '0', '-1', '1.5', '01', 'abc', '3abc', '1e3', '9'.repeat(20)];
    for (const param of invalid) {
      expect(parseFeedId(param)).toBeNull();
    }
  });
});

describe('isSameView', () => {
  it('matches a feed view only for the same feed', () => {
    expect(isSameView({ kind: 'feed', feedId: 3 }, { kind: 'feed', feedId: 3 })).toBe(true);
    expect(isSameView({ kind: 'feed', feedId: 3 }, { kind: 'feed', feedId: 4 })).toBe(false);
    expect(isSameView({ kind: 'feed', feedId: 3 }, { kind: 'all' })).toBe(false);
    expect(isSameView({ kind: 'all' }, { kind: 'all' })).toBe(true);
    expect(isSameView({ kind: 'saved' }, { kind: 'all' })).toBe(false);
  });

  it('matches a category view only for the same category', () => {
    const sport = { kind: 'category', category: 'sport' } as const;
    expect(isSameView(sport, { kind: 'category', category: 'sport' })).toBe(true);
    expect(isSameView(sport, { kind: 'category', category: 'politics' })).toBe(false);
    expect(isSameView(sport, { kind: 'all' })).toBe(false);
    expect(isSameView({ kind: 'all' }, sport)).toBe(false);
  });
});
