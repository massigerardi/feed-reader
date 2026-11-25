import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { format, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const SUMMARY_ONLY = 'https://fixtures.local/rss2-summary-only.xml';
const FULL_PAGE = 'article-full.html';
const MISSING_PAGE = 'article-missing.html';
// Only on article-full.html, never in the feed.
const FULL_SENTENCE =
  'The lighthouse keeper counted exactly four hundred and twelve herons before breakfast';
const FULL_SUMMARY =
  'The harbour reopened after a long winter of repairs. Fishing boats returned on the first calm morning.';
const MISSING_SUMMARY = 'The ferry timetable changes next week.';
const OFFLINE_SUMMARY = 'The lifeboat crew trained at night.';
const CYRILLIC_SENTENCE =
  'Смотритель маяка насчитал ровно четыреста двенадцать цапель до завтрака.';

// Any alert/confirm/prompt fails the test: page text must never execute. Nothing may contact a
// host other than the dev server. Every fixture request is recorded by file name.
let dialogs: string[] = [];
let foreignRequests: string[] = [];
let fixtureRequests: string[] = [];
test.beforeEach(({ page }) => {
  dialogs = [];
  foreignRequests = [];
  fixtureRequests = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') {
      foreignRequests.push(request.url());
    }
    if (url.pathname.startsWith('/__fixtures/')) {
      fixtureRequests.push(decodeURIComponent(url.pathname.slice('/__fixtures/'.length)));
    }
  });
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const rows = (page: Page) => page.locator('.reading-row');
const reader = (page: Page) => page.locator('.reader-column');
const readerBody = (page: Page) => reader(page).locator('.reader-body');
const loading = (page: Page) => reader(page).getByRole('status');
const notice = (page: Page) => reader(page).locator('.reader-notice');
const tryAgain = (page: Page) =>
  reader(page).getByRole('button', { name: strings.common.tryAgain });
const requestsFor = (name: string) => fixtureRequests.filter((request) => request === name);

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
}

async function openArticle(page: Page, title: string) {
  await rows(page)
    .filter({ has: page.locator('.reading-row-title', { hasText: title }) })
    .locator('button.reading-row-hit')
    .click();
  await expect(page).toHaveURL(/\/list\/article\/\d+$/);
  await expect(reader(page).locator('.reader-title')).toHaveText(title);
}

async function back(page: Page) {
  await page.locator('ion-back-button').click();
  await expect(page).toHaveURL(/\/list$/);
}

async function setup(page: Page) {
  await page.goto('/feeds');
  await addFeed(page, SUMMARY_ONLY);
  await openList(page);
  await expect(rows(page)).toHaveCount(6);
  fixtureRequests = [];
}

test('extracts a summary-only article on open and serves it from the cache after', async ({
  page,
}) => {
  await setup(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/__fixtures/${FULL_PAGE}`, async (route) => {
    await held;
    await route.continue();
  });

  await openArticle(page, 'Full article');
  await expect(loading(page)).toHaveText(strings.reader.loadingFull);
  await expect(loading(page).locator('ion-spinner')).toBeVisible();
  await expect(readerBody(page)).toHaveText(FULL_SUMMARY);
  const statusBox = await loading(page).boundingBox();
  const bodyBox = await readerBody(page).boundingBox();
  expect(statusBox && bodyBox && statusBox.y + statusBox.height <= bodyBox.y).toBe(true);
  await expect(reader(page)).not.toContainText(FULL_SENTENCE);

  release();
  await expect(readerBody(page)).toContainText(FULL_SENTENCE);
  await expect(loading(page)).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0);
  expect(requestsFor(FULL_PAGE)).toEqual([FULL_PAGE]);

  await back(page);
  await openArticle(page, 'Full article');
  await expect(readerBody(page)).toContainText(FULL_SENTENCE);
  await expect(loading(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(requestsFor(FULL_PAGE)).toEqual([FULL_PAGE]);
});

test('shows the summary with a notice when extraction fails, and Try again fetches once', async ({
  page,
}) => {
  await setup(page);
  await openArticle(page, 'Missing page');
  await expect(notice(page)).toContainText(strings.reader.extractionFailed);
  await expect(tryAgain(page)).toBeVisible();
  await expect(readerBody(page)).toContainText(MISSING_SUMMARY);
  await expect(loading(page)).toHaveCount(0);
  expect(requestsFor(MISSING_PAGE)).toHaveLength(1);

  await back(page);
  await openArticle(page, 'Missing page');
  await expect(notice(page)).toContainText(strings.reader.extractionFailed);
  await page.waitForTimeout(500);
  expect(requestsFor(MISSING_PAGE)).toHaveLength(1);

  await tryAgain(page).click();
  await expect.poll(() => requestsFor(MISSING_PAGE).length).toBe(2);
  await expect(notice(page)).toContainText(strings.reader.extractionFailed);
  await expect(tryAgain(page)).toBeVisible();
  await expect(readerBody(page)).toContainText(MISSING_SUMMARY);
  await page.waitForTimeout(500);
  expect(requestsFor(MISSING_PAGE)).toHaveLength(2);
});

test('extracts the page when the feed content is a teaser ending in Read more', async ({
  page,
}) => {
  await setup(page);
  await openArticle(page, 'Teaser');
  await expect(readerBody(page)).toContainText(FULL_SENTENCE);
  await expect(notice(page)).toHaveCount(0);
  await expect(loading(page)).toHaveCount(0);
});

test('counts a cookie-consent wall as a failed extraction', async ({ page }) => {
  await setup(page);
  await openArticle(page, 'Cookie wall');
  await expect(notice(page)).toContainText(strings.reader.extractionFailed);
  await expect(tryAgain(page)).toBeVisible();
  await expect(readerBody(page)).not.toContainText('Accept all cookies');
  await expect(readerBody(page)).not.toContainText('We value your privacy');
});

test('decodes a windows-1251 page declared by its meta charset', async ({ page }) => {
  await setup(page);
  await openArticle(page, 'Cyrillic page');
  await expect(readerBody(page)).toContainText(CYRILLIC_SENTENCE);
  await expect(reader(page)).not.toContainText('Ð');
  await expect(reader(page)).not.toContainText('Ã');
});

test('shows the summary with the offline notice and fetches nothing while offline', async ({
  page,
  context,
}) => {
  await setup(page);
  await context.setOffline(true);
  await openArticle(page, 'Offline item');
  await expect(notice(page)).toContainText(strings.reader.offlineSummary);
  await expect(tryAgain(page)).toHaveCount(0);
  await expect(readerBody(page)).toContainText(OFFLINE_SUMMARY);
  await page.waitForTimeout(500);
  expect(requestsFor(FULL_PAGE)).toEqual([]);
});

const FEED_ROUTE = '**/__fixtures/rss2-summary-only.xml';
const FEED_TITLE = 'Harbour Notes';
const PREFETCHED = 'Prefetched';
// The summary-only feed with one newer item on top, linking to the full article page.
const FEED_WITH_PREFETCHED = readFileSync(
  new URL('../../fixtures/feeds/rss2-summary-only.xml', import.meta.url),
  'utf8',
).replace(
  '<item>',
  `<item>
      <title>${PREFETCHED}</title>
      <link>https://fixtures.local/${FULL_PAGE}</link>
      <guid isPermaLink="false">summary-only-prefetched</guid>
      <pubDate>Sun, 11 Jan 2026 09:00:00 +0000</pubDate>
      <description>A short summary of the prefetched article.</description>
    </item>
    <item>`,
);

const feedsContent = (page: Page) => page.locator('ion-content:has(> ion-fab)');
const fullArticleToggle = (page: Page) =>
  page.getByRole('switch', { name: strings.feedSettings.fullArticle });

// Opens the Feeds tab at its root: a second tap on the selected tab pops it.
async function openFeedsRoot(page: Page) {
  const button = page.locator('ion-tab-button[tab="feeds"]');
  await button.click();
  if (!/\/feeds$/.test(new URL(page.url()).pathname)) {
    await button.click();
  }
  await expect(page).toHaveURL(/\/feeds$/);
}

// Turns Always fetch full article on from the feed's settings, then goes back to the Feeds tab.
async function turnOnFullArticle(page: Page) {
  await openFeedsRoot(page);
  await page
    .getByRole('button', { name: format(strings.feeds.row.options, { feed: FEED_TITLE }) })
    .click();
  await expect(page).toHaveURL(/\/feeds\/\d+\/settings$/);
  await fullArticleToggle(page).click();
  await expect(fullArticleToggle(page)).toBeChecked();
  await openFeedsRoot(page);
  // The settings page leaves with a transition, which the pull must not start during.
  await expect(page.locator('.ion-page:has(.feed-settings-form)')).toHaveCount(0);
}

// Pulls the Feeds tab's content down far enough to refresh, and waits for the refresh to complete.
async function pullFeeds(page: Page) {
  const content = feedsContent(page);
  const refresher = content.locator('ion-refresher');
  await expect(content.locator('xpath=..')).not.toHaveClass(/ion-page-(hidden|invisible)/);
  await expect(refresher).toHaveClass(/refresher-native/);
  await refresher.evaluate((element) => {
    const events: string[] = [];
    (window as unknown as { refresherEvents: string[] }).refresherEvents = events;
    element.addEventListener('ionRefresh', () => events.push('refresh'), { once: true });
    element.addEventListener(
      'ionPullEnd',
      (event) => events.push(`end:${(event as CustomEvent<{ reason: string }>).detail.reason}`),
      { once: true },
    );
  });
  const box = await content.boundingBox();
  if (box === null) {
    throw new Error('The content is not on screen');
  }
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 440, { steps: 20 });
  await page.mouse.up();
  const events = () =>
    page.evaluate(() => (window as unknown as { refresherEvents: string[] }).refresherEvents);
  // ionPullEnd with reason "complete" follows the refresher's complete().
  await expect.poll(events, { timeout: 15_000 }).toEqual(['refresh', 'end:complete']);
  await expect(refresher).not.toHaveClass(/refresher-refreshing/);
}

async function serveFeedWithPrefetched(page: Page) {
  await page.route(FEED_ROUTE, (route) =>
    route.fulfill({ body: FEED_WITH_PREFETCHED, contentType: 'application/xml' }),
  );
}

test('a refresh prefetches the new articles of a feed set to always fetch the full article', async ({
  page,
  context,
}) => {
  await setup(page);
  await turnOnFullArticle(page);
  await serveFeedWithPrefetched(page);
  fixtureRequests = [];
  const prefetched = page.waitForResponse((response) =>
    response.url().endsWith(`/__fixtures/${FULL_PAGE}`),
  );

  await pullFeeds(page);
  await prefetched;
  // No article was opened: the page was fetched by the refresh's prefetch, once.
  expect(requestsFor(FULL_PAGE)).toEqual([FULL_PAGE]);
  // Lets the extraction be saved.
  await page.waitForTimeout(1000);

  await context.setOffline(true);
  await openList(page);
  await openArticle(page, PREFETCHED);
  await expect(readerBody(page)).toContainText(FULL_SENTENCE);
  await expect(loading(page)).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0);
  expect(requestsFor(FULL_PAGE)).toEqual([FULL_PAGE]);
});

test('a refresh fetches no article page for a feed not set to always fetch the full article', async ({
  page,
}) => {
  await setup(page);
  await openFeedsRoot(page);
  await serveFeedWithPrefetched(page);
  fixtureRequests = [];

  await pullFeeds(page);
  await page.waitForTimeout(1500);
  expect(fixtureRequests.filter((request) => request.startsWith('article-'))).toEqual([]);
  await openList(page);
  await expect(rows(page)).toHaveCount(7);
  expect(requestsFor(FULL_PAGE)).toEqual([]);
});
