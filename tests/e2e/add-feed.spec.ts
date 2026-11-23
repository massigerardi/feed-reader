import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const HTML_PAGE_MESSAGE =
  "This looks like a web page, not a feed. Paste the site's RSS/Atom feed URL.";

// Any alert/confirm/prompt fails the test: feed text must never execute.
let dialogs: string[] = [];
test.beforeEach(({ page }) => {
  dialogs = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const rows = (page: Page) => page.locator('ion-list ion-item');
const row = (page: Page, title: string) => rows(page).filter({ hasText: title });

async function openSheetFromFeeds(page: Page) {
  await page.locator('ion-fab-button').click();
  await expect(sheet(page).locator('input')).toBeVisible();
}

async function submit(page: Page, url: string) {
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
}

async function addFromFeeds(page: Page, url: string) {
  await openSheetFromFeeds(page);
  await submit(page, url);
  await expect(sheet(page)).toHaveCount(0);
}

test('the empty List tab links to the add-feed sheet, with only two tabs', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/list$/);
  await expect(page.getByText(strings.feeds.empty)).toBeVisible();

  await expect(page.locator('ion-tab-button')).toHaveText([strings.tabs.list, strings.tabs.feeds]);
  await expect(page.locator('ion-header ion-buttons')).toHaveCount(0);

  await page.getByRole('button', { name: strings.feeds.addFirst }).click();
  await expect(sheet(page).locator('input')).toBeVisible();
  await expect(sheet(page).locator('ion-title')).toHaveText(strings.addFeed.title);
});

test('adds a valid feed after validating it, with its title and favicon', async ({ page }) => {
  await page.goto('/feeds');
  await expect(page.getByText(strings.feeds.empty)).toBeVisible();
  await openSheetFromFeeds(page);

  // Slow the network so the progress state can be seen. (page.route would intercept requests,
  // and Chromium then fails fetches of favicon.ico paths.)
  const cdp = await page.context().newCDPSession(page);
  const latency = (ms: number) =>
    cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: ms,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  await latency(1500);
  await sheet(page).locator('input').fill(EXAMPLE_DAILY);
  await sheet(page).locator('input').press('Enter');

  await expect(sheet(page).getByRole('status')).toHaveText(strings.addFeed.adding);
  await expect(sheet(page).locator('ion-progress-bar')).toBeVisible();
  await expect(sheet(page).locator('input')).toBeDisabled();
  await expect(sheet(page).locator('ion-button[type="submit"]')).toHaveAttribute('disabled', '');
  await latency(0);

  await expect(sheet(page)).toHaveCount(0);
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(row(page, 'Example Daily').locator('img')).toHaveAttribute('src', /^data:image\//);

  await page.reload();
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(rows(page)).toHaveCount(1);
});

test('rejects invalid feeds with their own messages and saves nothing', async ({ page }) => {
  await page.goto('/feeds');
  await openSheetFromFeeds(page);
  const cases = [
    ['https://fixtures.local/not-a-feed.html', HTML_PAGE_MESSAGE],
    ['https://fixtures.local/missing.xml', strings.addFeed.errors.notFound],
    ['https://example.invalid/feed.xml', strings.addFeed.errors.network],
    ['not a url', strings.addFeed.errors.invalidUrl],
  ];
  for (const [url, message] of cases) {
    await submit(page, url);
    await expect(sheet(page).getByRole('alert')).toHaveText(message);
    await expect(sheet(page)).toHaveCount(1);
    await expect(sheet(page).locator('input')).toHaveValue(url);
  }
  await sheet(page).getByRole('button', { name: strings.addFeed.cancel }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(strings.feeds.empty)).toBeVisible();
});

test('catches a duplicate that differs in scheme, host case and trailing slash', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFromFeeds(page, EXAMPLE_DAILY);
  await expect(row(page, 'Example Daily')).toHaveCount(1);

  await openSheetFromFeeds(page);
  await submit(page, 'http://FIXTURES.local/rss2-utf8-content.xml/');
  await expect(page.getByText('You already follow this feed')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(rows(page)).toHaveCount(1);
});

test('saves a feed whose favicon is unreachable, with the generic icon', async ({ page }) => {
  await page.goto('/feeds');
  await addFromFeeds(page, 'https://fixtures.local/atom-xml-base.xml');
  await expect(row(page, 'Example Blog')).toHaveCount(1);
  await expect(row(page, 'Example Blog').locator('ion-icon')).toHaveCount(1);
  await expect(row(page, 'Example Blog').locator('img')).toHaveCount(0);
});

test('renders a title containing markup as literal text', async ({ page }) => {
  await page.goto('/feeds');
  await addFromFeeds(page, 'https://fixtures.local/rss2-markup-title.xml');
  const markup = row(page, 'Markup Daily');
  await expect(markup.locator('ion-label')).toHaveText('<img src=x onerror=alert(1)> Markup Daily');
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(markup.locator('img')).toHaveCount(1);
  await expect(markup.locator('img')).toHaveAttribute('src', /^data:image\//);
});
