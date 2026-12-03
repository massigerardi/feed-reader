/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: the page clock starts within 72 hours of them,
// so their articles are still analyzed (MAX_ANALYSIS_AGE_MS).
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

// No setup card dismissal stored, unlike the config's default storage state.
test.use({ viewport: { width: 412, height: 915 }, storageState: { cookies: [], origins: [] } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const CUP = 'Local team wins the cup';
const PARK = 'City council approves new park';
const HARBOUR = 'https://fixtures.local/rss2-summary-only.xml';
const HARBOUR_TITLES = [
  'Full article',
  'Missing page',
  'Cyrillic page',
  'Cookie wall',
  'Teaser',
  'Offline item',
];
const MANY_ITEMS = 'https://fixtures.local/rss2-many-items.xml';
const MANY_ROUTE = '**/__fixtures/rss2-many-items.xml';
const MANY_FIXTURE = readFileSync(
  new URL('../../fixtures/feeds/rss2-many-items.xml', import.meta.url),
  'utf8',
);

// The 2,000-item fixture with `count` newer items on top, Item 2001 and up, one hour apart.
function manyPlus(count: number): string {
  const items = Array.from({ length: count }, (_, i) => 2000 + count - i).map(
    (n) => `<item>
      <title>Item ${n}</title>
      <link>https://fixtures.local/many/${n}</link>
      <guid isPermaLink="true">https://fixtures.local/many/${n}</guid>
      <pubDate>Wed, 26 Mar 2025 0${n - 2000}:00:00 +0000</pubDate>
    </item>
    `,
  );
  return MANY_FIXTURE.replace('<item>', `${items.join('')}<item>`);
}
const ROW_HEIGHT = 112;
const CARD_MARGIN = 16;
const DISMISSED_KEY = 'CapacitorStorage.ai.setupDismissed';
const STAMP_KEY = 'CapacitorStorage.refresh.lastSuccessAt';
const MINUTE = 60 * 1000;

let dialogs: string[] = [];
let foreignRequests: string[] = [];
test.beforeEach(({ page }) => {
  dialogs = [];
  foreignRequests = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') {
      foreignRequests.push(request.url());
    }
  });
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  // Nothing in the browser reaches a provider.
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
// Ionic keeps the pages it has shown in the DOM; only the one on screen is visible.
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const card = (page: Page) => page.locator('.ai-setup-card').filter({ visible: true });
const cardButton = (page: Page, label: string) =>
  card(page).locator('ion-button').filter({ hasText: label });
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const titles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const tag = (page: Page, title: string) =>
  rows(page).filter({ hasText: title }).locator('.reading-row-category > [aria-hidden="true"]');
const chipRow = (page: Page) => page.locator('.category-chips').filter({ visible: true });
const slot = (page: Page) => page.locator('.analysis-status').filter({ visible: true });
const emptyHeading = (page: Page) => page.locator('.empty-state-heading').filter({ visible: true });
const toast = (page: Page) => page.locator('ion-toast');
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const listContent = (page: Page) => page.locator('ion-content:has(.reading-list)');

const stored = (page: Page, key: string) =>
  page.evaluate((name) => localStorage.getItem(name), key);

async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openList(page: Page) {
  await page.locator('ion-tab-button[tab="list"]').click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(pageTitle(page)).toHaveText([strings.app.name]);
}

// Opens the app with one feed and its List tab on screen.
async function startWithFeed(page: Page, url: string) {
  await page.goto('/feeds');
  await addFeed(page, url);
  await openList(page);
}

// What the app sees as a resume in the browser: the page becoming visible again.
async function resume(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

// Makes the last refresh 16 minutes old and resumes, which refreshes every feed; resolves once it
// has recorded its time.
async function refreshOnResume(page: Page) {
  const at = String(Date.now() - 16 * MINUTE);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STAMP_KEY, at]);
  await resume(page);
  await expect.poll(() => stored(page, STAMP_KEY), { timeout: 30_000 }).not.toBe(at);
}

// Sets the List tab's scroll position.
async function scrollListTo(page: Page, top: number) {
  await listContent(page).evaluate(async (content, value) => {
    const scroller = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    scroller.scrollTop = value;
  }, top);
}

// The List tab's scroll position and the title of the row at the top of its viewport.
const listPosition = (page: Page) =>
  listContent(page).evaluate(async (content) => {
    const scroller = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    const top = scroller.getBoundingClientRect().top + 1;
    const row = [...content.querySelectorAll('.reading-row')].find((element) => {
      const box = element.getBoundingClientRect();
      return box.top <= top && box.bottom > top;
    });
    return {
      title: row?.querySelector('.reading-row-title')?.textContent ?? null,
      scrollTop: scroller.scrollTop,
    };
  });

// The card's slot height: the card with its margins, where the list starts.
const slotHeight = (page: Page) =>
  page
    .locator('.ai-setup-card-slot')
    .filter({ visible: true })
    .evaluate((element) => (element as HTMLElement).offsetHeight);

test('the card sits above the first row with its copy and buttons', async ({ page }) => {
  await startWithFeed(page, EXAMPLE_DAILY);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(card(page)).toHaveCount(1);
  await expect(card(page).locator('h2')).toHaveText(strings.setupCard.heading);
  await expect(card(page).locator('p')).toHaveText(strings.setupCard.body);
  await expect(card(page).locator('ion-icon')).toHaveAttribute('aria-hidden', 'true');
  await expect(card(page).locator('ion-button')).toHaveText([
    strings.setupCard.dismiss,
    strings.setupCard.setUp,
  ]);
  await expect(cardButton(page, strings.setupCard.dismiss)).toHaveAttribute('fill', 'clear');
  await expect(cardButton(page, strings.setupCard.dismiss)).toHaveAttribute('color', 'medium');

  // The first row starts right under the card's margin: no overlap, no gap.
  const cardBox = await card(page).boundingBox();
  const rowBox = await rows(page).first().boundingBox();
  expect(cardBox).not.toBeNull();
  expect(rowBox).not.toBeNull();
  expect(rowBox?.y).toBeCloseTo((cardBox?.y ?? 0) + (cardBox?.height ?? 0) + CARD_MARGIN, 0);
  await expect(chipRow(page)).toHaveCount(0);
  await expect(slot(page)).toHaveCount(0);

  // Only on the List tab: not on a feed's list nor on Saved.
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await page.locator('.feed-row-hit').first().click();
  await expect(page).toHaveURL(/\/feeds\/\d+$/);
  await expect(rows(page)).toHaveCount(2);
  await expect(card(page)).toHaveCount(0);
  await page.locator('ion-tab-button[tab="saved"]').click();
  await expect(page).toHaveURL(/\/saved$/);
  await expect(card(page)).toHaveCount(0);
});

test('the card sits above the empty state when every article is read', async ({ page }) => {
  await startWithFeed(page, EXAMPLE_DAILY);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await menuButton(page).click();
  await popover(page)
    .locator('ion-item')
    .filter({ hasText: strings.readingList.markAllRead })
    .click();
  await expect(popover(page)).toHaveCount(0);
  await menuButton(page).click();
  await popover(page).getByRole('switch', { name: strings.readingList.unreadOnly }).click();
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);

  await expect(emptyHeading(page)).toHaveText(strings.emptyStates.allCaughtUp.heading);
  await expect(card(page)).toHaveCount(1);
  const cardBox = await card(page).boundingBox();
  const emptyBox = await page.locator('.empty-state').filter({ visible: true }).boundingBox();
  expect((emptyBox?.y ?? 0) >= (cardBox?.y ?? 0) + (cardBox?.height ?? 0)).toBe(true);
});

test('no card over the first-run state', async ({ page }) => {
  await page.goto('/list');
  await expect(emptyHeading(page)).toHaveText(strings.emptyStates.firstRun.heading);
  await page.waitForTimeout(1000);
  await expect(card(page)).toHaveCount(0);
});

test('Set up AI opens the connect page', async ({ page }) => {
  await startWithFeed(page, EXAMPLE_DAILY);
  await cardButton(page, strings.setupCard.setUp).click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
});

test("Don't show again hides the card at once and for good", async ({ page }) => {
  await startWithFeed(page, EXAMPLE_DAILY);
  await expect(card(page)).toHaveCount(1);
  await cardButton(page, strings.setupCard.dismiss).click();
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => stored(page, DISMISSED_KEY)).toBe('true');
  // The list moves up to where the card was.
  const contentTop = (await listContent(page).boundingBox())?.y ?? 0;
  await expect.poll(async () => (await rows(page).first().boundingBox())?.y).toBe(contentTop);

  await page.reload();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await page.waitForTimeout(1000);
  await expect(card(page)).toHaveCount(0);
});

test('the card scrolls away with the list, and inserted rows keep the rows on screen in place', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await startWithFeed(page, MANY_ITEMS);
  await expect(titles(page).first()).toHaveText('Item 2000');
  await expect(card(page)).toBeInViewport();
  const margin = await slotHeight(page);
  expect(margin).toBeGreaterThan(0);

  // With the card still partly on screen, the list counts as at its top: new rows just appear
  // under the card.
  await scrollListTo(page, 50);
  await page.route(MANY_ROUTE, (route) =>
    route.fulfill({ body: manyPlus(3), contentType: 'application/xml' }),
  );
  await refreshOnResume(page);
  await expect(toast(page)).toContainText('3 new articles', { timeout: 30_000 });
  await expect(titles(page).first()).toHaveText('Item 2003');
  expect((await listPosition(page)).scrollTop).toBe(50);
  await page.unroute(MANY_ROUTE);

  await scrollListTo(page, margin + 30 * ROW_HEIGHT);
  await expect(card(page)).not.toBeInViewport();
  // Scrolled that far, the second page loads; wait for it, so only the refresh changes the rows.
  await expect(page.locator('.reading-list')).toHaveCSS('height', `${100 * ROW_HEIGHT}px`);
  await expect.poll(async () => (await listPosition(page)).title).toBe('Item 1973');
  const before = await listPosition(page);

  await page.route(MANY_ROUTE, (route) =>
    route.fulfill({ body: manyPlus(6), contentType: 'application/xml' }),
  );
  await refreshOnResume(page);
  await expect(toast(page)).toContainText('3 new articles', { timeout: 30_000 });

  expect(await listPosition(page)).toEqual({
    title: before.title,
    scrollTop: before.scrollTop + 3 * ROW_HEIGHT,
  });
  await scrollListTo(page, 0);
  await expect(titles(page).first()).toHaveText('Item 2006');
  await expect(card(page)).toBeInViewport();
});

test('without a backend the app is a plain reader that sends nothing to AI', async ({ page }) => {
  await startWithFeed(page, HARBOUR);
  await refreshOnResume(page);
  // Every article is listed, none analyzed: no chip row, no status, no tag.
  await expect(titles(page)).toHaveCount(HARBOUR_TITLES.length);
  expect((await titles(page).allTextContents()).toSorted()).toEqual(HARBOUR_TITLES.toSorted());
  await expect(page.locator('.reading-row-category > *').filter({ visible: true })).toHaveCount(0);
  await expect(chipRow(page)).toHaveCount(0);
  await expect(slot(page)).toHaveCount(0);
  await expect(card(page)).toHaveCount(1);

  await rows(page).filter({ hasText: 'Full article' }).locator('.reading-row-hit').click();
  await expect(page).toHaveURL(/\/list\/article\/\d+$/);
  await expect(page.locator('.reader-title').filter({ visible: true })).toHaveText('Full article');
  await page.waitForTimeout(1000);
  expect(await stored(page, 'fake.ai.calls')).toBeNull();
  expect(await stored(page, 'CapacitorStorage.ai.backend')).toBeNull();
});

test('connecting with the dev fake dismisses the card for good; removing the key keeps the tags', async ({
  page,
}) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
  await startWithFeed(page, EXAMPLE_DAILY);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await cardButton(page, strings.setupCard.setUp).click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await shownPage(page).getByRole('button', { name: strings.ai.disclosure.agree }).click();
  const form = shownPage(page).locator('.ai-connect-form');
  await form.locator('ion-radio[value="anthropic"]').click();
  await form.locator('ion-input.ai-connect-new-key input').fill('sk-fake');
  await form.locator('ion-button.ai-connect-turn-on').click();
  await expect(toast(page)).toHaveText(strings.ai.connect.turnedOn);

  // Back on the List tab, analysis on: tags, the chip row, and no card.
  await expect(page).toHaveURL(/\/list$/);
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);
  await expect(tag(page, PARK)).toHaveText(strings.categoriesShort.politics);
  await expect(chipRow(page)).toHaveCount(1);
  await expect(card(page)).toHaveCount(0);
  expect(await stored(page, DISMISSED_KEY)).toBe('true');

  // Remove key, in the same session.
  await page
    .getByRole('button', { name: strings.common.settings })
    .filter({ visible: true })
    .click();
  await shownPage(page).locator('ion-item').filter({ hasText: strings.settings.ai }).click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await shownPage(page).locator('.ai-analysis-remove ion-button').click();
  await page
    .locator('ion-alert')
    .locator('button')
    .filter({ hasText: strings.ai.remove.confirm })
    .click();
  await expect(toast(page)).toHaveText(strings.ai.remove.done);
  expect(await stored(page, 'CapacitorStorage.ai.backend')).toBe('none');

  // Back to the List tab through Settings, still in the same session.
  const back = () => shownPage(page).locator('ion-back-button').filter({ visible: true }).click();
  await back();
  await expect(pageTitle(page)).toHaveText([strings.settings.title]);
  await back();
  await expect(pageTitle(page)).toHaveText([strings.app.name]);
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);
  await expect(tag(page, PARK)).toHaveText(strings.categoriesShort.politics);
  await expect(chipRow(page)).toHaveCount(0);
  await expect(slot(page)).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);

  await page.reload();
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);
  await expect(tag(page, PARK)).toHaveText(strings.categoriesShort.politics);
  await page.waitForTimeout(1000);
  await expect(chipRow(page)).toHaveCount(0);
  await expect(slot(page)).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
});
