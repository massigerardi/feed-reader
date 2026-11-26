import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { shareOutline } from 'ionicons/icons';
import { plural, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const { opml } = strings;
const fixturePath = (name: string) =>
  fileURLToPath(new URL(`../../fixtures/feeds/${name}`, import.meta.url));
const NESTED = fixturePath('subscriptions-nested.opml');
const EMPTY = fixturePath('subscriptions-empty.opml');
const NOT_OPML = fixturePath('not-opml.opml');
const SUMMARY_LINES = [
  plural(opml.imported, 3),
  plural(opml.duplicates, 1),
  plural(opml.invalid, 2),
];
const IMPORTED_TITLES = ['Atom with xml:base', 'RSS 1.0', 'UTF-8 content'];

// Any native alert/confirm/prompt fails the test, and so does a request to a host other than the
// dev server.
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
  expect(foreignRequests).toEqual([]);
});

const STAMP_KEY = 'CapacitorStorage.refresh.lastSuccessAt';
const readStamp = (page: Page) => page.evaluate((key) => localStorage.getItem(key), STAMP_KEY);

// Opens the app at `path` on a fresh profile and waits for the first launch's automatic refresh
// (no feeds yet) to record its time, so the refresh after an import cannot join it.
async function start(page: Page, path: '/feeds' | '/list') {
  await page.goto(path);
  await expect.poll(() => readStamp(page)).not.toBeNull();
}

const alert = (page: Page) => page.locator('ion-alert');
const alertButtons = (page: Page) => alert(page).locator('.alert-button');
const loading = (page: Page) => page.locator('ion-loading');
const feedsContent = (page: Page) => page.locator('ion-content:has(> ion-fab)');
const feedRows = (page: Page) => feedsContent(page).locator('.feed-row');
const feedRow = (page: Page, title: string) =>
  feedRows(page).filter({ has: page.locator('.feed-title', { hasText: title }) });
const feedsHeaderBar = (page: Page) =>
  feedsContent(page).locator('xpath=..').locator(':scope > ion-header ion-progress-bar');
const emptyState = (page: Page) => page.locator('.empty-state').filter({ visible: true });

async function openFeedsMenu(page: Page) {
  await page
    .getByRole('button', { name: strings.readingList.moreOptions })
    .filter({ visible: true })
    .click();
}

const menuItems = (page: Page) => page.locator('ion-popover:not(.overlay-hidden) ion-item');
const menuItem = (page: Page, text: string) => menuItems(page).filter({ hasText: text });

async function openFeedsMenuImport(page: Page) {
  await openFeedsMenu(page);
  await menuItem(page, strings.feeds.menu.importOpml).click();
}

async function addFeed(page: Page, url: string) {
  await page.locator('ion-fab-button').click();
  const sheet = page.locator('ion-modal.show-modal');
  await sheet.locator('input').fill(url);
  await sheet.locator('ion-button[type="submit"]').click();
  await expect(sheet).toHaveCount(0, { timeout: 30_000 });
}

// The local date as the export's file name writes it.
function localDate(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Runs `open`, which opens the file picker, and picks `file` in it.
async function pick(page: Page, open: () => Promise<void>, file: string) {
  const chooser = page.waitForEvent('filechooser');
  await open();
  await (await chooser).setFiles(file);
}

// The text as rendered, line by line: innerText follows the layout, so the lines prove the alert
// shows one sentence per line.
async function renderedLines(locator: Locator): Promise<string[]> {
  // biome-ignore lint/performance/useDomNodeTextContent: the rendered line breaks are under test.
  return (await locator.innerText()).split('\n');
}

async function expectSummary(page: Page) {
  await expect(alert(page).locator('.alert-title')).toHaveText(opml.summaryHeader);
  const message = alert(page).locator('.alert-message');
  expect(await renderedLines(message)).toEqual(SUMMARY_LINES);
  await expect(alertButtons(page)).toHaveText([opml.done]);
}

test('imports a nested OPML file from the Feeds ⋮ menu and refreshes the new feeds', async ({
  page,
}) => {
  await start(page, '/feeds');
  // Slows the network so the refresh's header progress bar stays up to be seen. (page.route would
  // intercept requests, and Chromium then fails fetches of favicon.ico paths.)
  const cdp = await page.context().newCDPSession(page);
  const latency = (ms: number) =>
    cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: ms,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });

  await pick(page, () => openFeedsMenuImport(page), NESTED);
  await expectSummary(page);
  await expect(loading(page)).toHaveCount(0);
  await latency(1500);
  await alertButtons(page).click();
  await expect(alert(page)).toHaveCount(0);

  await expect(page).toHaveURL(/\/feeds$/);
  await expect(feedRows(page).locator('.feed-title')).toHaveText(IMPORTED_TITLES);
  await expect(feedsHeaderBar(page)).toBeVisible();
  await latency(0);
  await expect(feedsHeaderBar(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(feedRows(page)).toHaveCount(3);
  await expect(feedRow(page, 'UTF-8 content').locator('img')).toHaveAttribute(
    'src',
    /^data:image\//,
  );
});

test('imports from the first-run state of the List tab', async ({ page }) => {
  await start(page, '/list');
  const buttons = emptyState(page).locator('ion-button');
  await expect(buttons).toHaveText([
    strings.emptyStates.firstRun.addFeed,
    strings.emptyStates.firstRun.importOpml,
  ]);
  await expect(buttons.nth(0)).toHaveAttribute('fill', 'solid');
  await expect(buttons.nth(1)).toHaveAttribute('fill', 'outline');

  await pick(page, () => buttons.nth(1).click(), NESTED);
  await expectSummary(page);
  await alertButtons(page).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(emptyState(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.reading-row').first()).toBeVisible({ timeout: 30_000 });
});

test('imports from the first-run state of the Feeds tab', async ({ page }) => {
  await start(page, '/feeds');
  await pick(
    page,
    () =>
      emptyState(page)
        .getByRole('button', { name: strings.emptyStates.firstRun.importOpml })
        .click(),
    NESTED,
  );
  await expectSummary(page);
  await alertButtons(page).click();
  await expect(feedRows(page)).toHaveCount(3);
});

test('counts every feed as already followed on a second import', async ({ page }) => {
  await start(page, '/feeds');
  await pick(page, () => openFeedsMenuImport(page), NESTED);
  await alertButtons(page).click();
  await expect(feedRows(page)).toHaveCount(3);
  await expect(feedsHeaderBar(page)).toHaveCount(0, { timeout: 30_000 });

  await pick(page, () => openFeedsMenuImport(page), NESTED);
  const message = alert(page).locator('.alert-message');
  await expect(message).toContainText(plural(opml.imported, 0));
  expect(await renderedLines(message)).toEqual([
    plural(opml.imported, 0),
    plural(opml.duplicates, 4),
    plural(opml.invalid, 2),
  ]);
  await alertButtons(page).click();
  await expect(feedRows(page)).toHaveCount(3);
});

for (const [name, file, message] of [
  ['a file that is not OPML', NOT_OPML, opml.errorUnreadable],
  ['an OPML file without feeds', EMPTY, opml.errorEmpty],
] as const) {
  test(`shows an error and adds nothing for ${name}`, async ({ page }) => {
    await start(page, '/feeds');
    const stamp = await readStamp(page);
    await pick(page, () => openFeedsMenuImport(page), file);
    await expect(alert(page).locator('.alert-title')).toHaveText(opml.errorHeader);
    await expect(alert(page).locator('.alert-message')).toHaveText(message);
    await expect(alertButtons(page)).toHaveText([opml.done]);
    await expect(loading(page)).toHaveCount(0);
    await alertButtons(page).click();
    await expect(alert(page)).toHaveCount(0);

    await expect(emptyState(page)).toBeVisible();
    await expect(feedRows(page)).toHaveCount(0);
    // No refresh runs after an error.
    await page.waitForTimeout(1000);
    await expect(feedsHeaderBar(page)).toHaveCount(0);
    expect(await readStamp(page)).toBe(stamp);
  });
}

test('an import made offline shows its feeds at once on both tabs', async ({ page, context }) => {
  await start(page, '/list');
  await context.setOffline(true);
  await pick(
    page,
    () =>
      emptyState(page)
        .getByRole('button', { name: strings.emptyStates.firstRun.importOpml })
        .click(),
    NESTED,
  );
  await expectSummary(page);
  await alertButtons(page).click();
  await expect(alert(page)).toHaveCount(0);

  // The List tab leaves the first-run state for its empty list; nothing could be fetched.
  await expect(emptyState(page).locator('h2')).toHaveText(strings.emptyStates.noArticles.heading);
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(feedRows(page).locator('.feed-title')).toHaveText(IMPORTED_TITLES);
  await expect(feedRows(page).locator('.feed-health').first()).toHaveText(
    strings.feeds.row.neverUpdated,
  );
  await expect(emptyState(page)).toHaveCount(0);
  // The refresh after the import is silent offline.
  await expect(page.locator('ion-toast')).toHaveCount(0);
  await context.setOffline(false);
});

test('a cancelled picker shows no loading, no alert and adds nothing', async ({ page }) => {
  await start(page, '/feeds');
  const chooser = page.waitForEvent('filechooser');
  await openFeedsMenuImport(page);
  // Picking no file is what the web picker reports for a cancel.
  await (await chooser).setFiles([]);
  await page.waitForTimeout(1000);
  await expect(loading(page)).toHaveCount(0);
  await expect(alert(page)).toHaveCount(0);
  await expect(feedRows(page)).toHaveCount(0);
});

test('exports the followed feeds as an OPML download from the Feeds ⋮ menu', async ({ page }) => {
  await start(page, '/feeds');
  const urls = ['https://fixtures.local/rdf-rss1.xml', 'https://fixtures.local/atom-xml-base.xml'];
  for (const url of urls) {
    await addFeed(page, url);
  }
  await expect(feedRows(page)).toHaveCount(2);
  const titles = await feedRows(page).locator('.feed-title').allTextContents();

  await openFeedsMenu(page);
  await expect(menuItems(page).locator('ion-label')).toHaveText([
    strings.feeds.menu.importOpml,
    strings.feeds.menu.exportOpml,
  ]);
  const exportItem = menuItem(page, strings.feeds.menu.exportOpml);
  expect(
    await exportItem
      .locator('ion-icon')
      .evaluate((icon) => (icon as HTMLElement & { icon?: string }).icon),
  ).toBe(shareOutline);
  await expect(exportItem).not.toHaveAttribute('disabled');
  const download = page.waitForEvent('download');
  await exportItem.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`feed-reader-feeds-${localDate()}.opml`);
  const text = await readFile(await file.path(), 'utf8');
  for (const url of urls) {
    expect(text).toContain(`xmlUrl="${url}"`);
  }
  for (const title of titles) {
    expect(text).toContain(`title="${title}"`);
  }
  await expect(page.locator('ion-popover:not(.overlay-hidden)')).toHaveCount(0);
  await expect(page.locator('ion-toast')).toHaveCount(0);
});

test('disables Export OPML with no feeds', async ({ page }) => {
  await start(page, '/feeds');
  await expect(emptyState(page)).toBeVisible();
  await openFeedsMenu(page);
  const exportItem = menuItem(page, strings.feeds.menu.exportOpml);
  await expect(exportItem).toHaveAttribute('disabled', '');
  await expect(exportItem).toHaveClass(/item-disabled/);
});
