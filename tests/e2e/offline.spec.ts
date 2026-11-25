import { expect, type Page, test } from '@playwright/test';

test.use({ viewport: { width: 412, height: 915 } });

const SUMMARY_ONLY = 'https://fixtures.local/rss2-summary-only.xml';
const COMPLETE_FEED = 'https://fixtures.local/complete-content.xml';
const FULL_PAGE = 'article-full.html';
const COMPLETE_PAGE = 'complete-story.html';
const COMPLETE_TITLE = 'Complete story';
// Only on article-full.html, never in the feed.
const FULL_SENTENCE =
  'The lighthouse keeper counted exactly four hundred and twelve herons before breakfast';
const COMPLETE_SENTENCE = 'The tide tables for the whole year were printed in the feed itself.';
// Well over 1,500 plain-text characters, ending in a full stop: complete feed content.
const COMPLETE_CONTENT = `<p>${COMPLETE_SENTENCE}</p>${'<p>The harbour master read every line of the new rules aloud at the quay, and the fishing crews listened until the very end of the meeting.</p>'.repeat(14)}`;
const COMPLETE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Tide Notes</title>
    <link>https://fixtures.local/</link>
    <description>A feed with complete content.</description>
    <item>
      <title>${COMPLETE_TITLE}</title>
      <link>https://fixtures.local/${COMPLETE_PAGE}</link>
      <guid isPermaLink="false">complete-story</guid>
      <pubDate>Sun, 11 Jan 2026 09:00:00 +0000</pubDate>
      <description>The tide tables are out.</description>
      <content:encoded><![CDATA[${COMPLETE_CONTENT}]]></content:encoded>
    </item>
  </channel>
</rss>`;

// Any alert/confirm/prompt fails the test: page text must never execute. Nothing may contact a
// host other than the dev server. Every fixture request is recorded by file name.
let dialogs: string[] = [];
let foreignRequests: string[] = [];
let fixtureRequests: string[] = [];
test.beforeEach(async ({ page }) => {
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
  await page.route('**/__fixtures/complete-content.xml', (route) =>
    route.fulfill({ body: COMPLETE, contentType: 'application/xml' }),
  );
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const rows = (page: Page) => page.locator('.reading-row');
const row = (page: Page, title: string) =>
  rows(page).filter({ has: page.locator('.reading-row-title', { hasText: title }) });
const reader = (page: Page) => page.locator('.reader-column').filter({ visible: true });
const readerBody = (page: Page) => reader(page).locator('.reader-body');
const notice = (page: Page) => reader(page).locator('.reader-notice');
const loading = (page: Page) => reader(page).getByRole('status');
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
  await row(page, title).locator('button.reading-row-hit').click();
  await expect(page).toHaveURL(/\/list\/article\/\d+$/);
  await expect(reader(page).locator('.reader-title')).toHaveText(title);
}

async function back(page: Page) {
  await page.locator('ion-back-button').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/list$/);
}

test('previously fetched articles read offline after a reload', async ({ page, context }) => {
  await page.goto('/feeds');
  await addFeed(page, COMPLETE_FEED);
  await addFeed(page, SUMMARY_ONLY);
  await openList(page);
  await expect(rows(page)).toHaveCount(7);

  // Online, the summary-only article's page is extracted and cached.
  await openArticle(page, 'Full article');
  await expect(readerBody(page)).toContainText(FULL_SENTENCE);
  await expect(loading(page)).toHaveCount(0);
  expect(requestsFor(FULL_PAGE)).toEqual([FULL_PAGE]);
  await back(page);
  // The read state is saved once the row dims.
  await expect(row(page, 'Full article')).toHaveClass(/reading-row--read/);

  await page.reload();
  await expect(rows(page)).toHaveCount(7);
  fixtureRequests = [];
  await context.setOffline(true);

  // Complete feed content: its own text, no notice, and its page is never asked for.
  await openArticle(page, COMPLETE_TITLE);
  await expect(readerBody(page)).toContainText(COMPLETE_SENTENCE);
  await expect(notice(page)).toHaveCount(0);
  await expect(loading(page)).toHaveCount(0);
  await back(page);

  // The cached extraction: the page's text, no notice, no request.
  await openArticle(page, 'Full article');
  await expect(readerBody(page)).toContainText(FULL_SENTENCE);
  await expect(notice(page)).toHaveCount(0);
  await expect(loading(page)).toHaveCount(0);
  await back(page);

  // Neither: the feed's summary with the offline notice, and still no request.
  await openArticle(page, 'Offline item');
  await expect(notice(page)).toBeVisible();
  await page.waitForTimeout(500);
  expect(requestsFor(FULL_PAGE)).toEqual([]);
  expect(requestsFor(COMPLETE_PAGE)).toEqual([]);
});
