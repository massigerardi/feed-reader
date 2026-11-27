import { expect, type Page, test } from '@playwright/test';
import { format, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const MANY_ITEMS = 'https://fixtures.local/rss2-many-items.xml';
const PARK = 'City council approves new park';
const PARK_PUBLISHED = '2026-01-05T08:30:00.000Z';
const CUP = 'Local team wins the cup';

// Any alert/confirm/prompt fails the test: feed text must never execute. Nothing may contact a
// host other than the dev server: fixture feeds come through it, and reader images never load.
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

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const rows = (page: Page) => page.locator('.reading-row');
const tabBar = (page: Page) => page.locator('ion-tab-bar');
const reader = (page: Page) => page.locator('.reader-column');
const backButton = (page: Page) => page.locator('ion-back-button');
const markUnreadButton = (page: Page) =>
  page.getByRole('button', { name: strings.reader.markUnread });
const articleRow = (page: Page, title: string) => rows(page).filter({ hasText: title });
const READ = /\breading-row--read\b/;

// Adds a feed from the Feeds tab, where the add-feed sheet lands.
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

// The List tab's IonContent scroll element.
function listScroller(page: Page) {
  return page.locator('ion-content:has(.reading-list)');
}

async function listScrollTop(page: Page): Promise<number> {
  return listScroller(page).evaluate(async (content) => {
    const scroller = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    return scroller.scrollTop;
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`opens an article from the list in the full-screen reader (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/feeds');
    await addFeed(page, EXAMPLE_DAILY);
    await openList(page);

    await expect(rows(page).first().locator('button.reading-row-hit')).toHaveCount(1);
    await rows(page).filter({ hasText: PARK }).locator('button.reading-row-hit').click();
    await expect(page).toHaveURL(/\/list\/article\/\d+$/);

    await expect(tabBar(page)).toBeHidden();
    await expect(backButton(page)).toBeVisible();
    await expect(backButton(page)).toHaveText(strings.common.back);

    const source = reader(page).locator('.reader-source');
    await expect(source).toHaveText('Example Daily');
    await expect(source.locator('.reader-favicon')).toBeVisible();

    const title = reader(page).locator('.reader-title');
    await expect(title).toHaveText(PARK);
    await expect(title).toHaveCSS('font-size', '24px');
    await expect(title).toHaveCSS('font-weight', '500');

    const expectedDate = await page.evaluate(
      (time) =>
        new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
          Date.parse(time),
        ),
      PARK_PUBLISHED,
    );
    await expect(reader(page).locator('.reader-author')).toHaveText(
      format(strings.reader.byline, { author: 'Maria Rossi' }),
    );
    await expect(reader(page).locator('.reader-date')).toHaveText(expectedDate);
    await expect(reader(page).locator('.reader-date')).toHaveAttribute('datetime', PARK_PUBLISHED);
    const dot = await reader(page)
      .locator('.reader-date')
      .evaluate((date) => getComputedStyle(date, '::before').content);
    expect(dot).toBe('"·"');

    const body = reader(page).locator('.reader-body');
    await expect(body.locator('p')).toHaveText('The council voted 7 to 2 for a park by the river.');
    await expect(body.locator('strong')).toHaveText('7 to 2');
    await expect(body.locator('strong')).toHaveCSS('font-weight', '500');
    await expect(body.locator('.reader-image')).toHaveCount(1);
    await expect(body.locator('.reader-image')).toBeVisible();
    await expect(body.locator('img')).toHaveCount(0);

    // Nothing is wider than the screen.
    const overflow = await page
      .locator('ion-content:has(.reader-column)')
      .evaluate(async (content) => {
        const scroller = await (
          content as unknown as { getScrollElement(): Promise<HTMLElement> }
        ).getScrollElement();
        return {
          content: scroller.scrollWidth - scroller.clientWidth,
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
    expect(overflow).toEqual({ content: 0, page: 0 });
  });
}

test('shows the date alone when the article has no author', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, MANY_ITEMS);
  await openList(page);
  await rows(page).first().locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-date')).toBeVisible();
  await expect(reader(page).locator('.reader-author')).toHaveCount(0);
});

test('shows no category line with analysis off and no stored category', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await articleRow(page, CUP).locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-title')).toHaveText(CUP);
  await expect(reader(page).locator('.reader-category')).toHaveCount(0);
});

test('goes back from the reader to the list, with the tab bar', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await rows(page).filter({ hasText: PARK }).locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-title')).toHaveText(PARK);

  await backButton(page).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(tabBar(page)).toBeVisible();
  await expect(rows(page).filter({ hasText: PARK })).toBeVisible();
});

test('keeps the list scroll position across a trip to the reader', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, MANY_ITEMS);
  await openList(page);
  await expect(rows(page).first()).toBeVisible();

  await listScroller(page).evaluate(async (content) => {
    const scroller = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    scroller.scrollTop = 3000;
  });
  await expect.poll(() => listScrollTop(page)).toBe(3000);
  const row = rows(page).filter({ hasText: 'Item 1970' });
  await expect(row).toBeInViewport();
  await expect(row).not.toHaveClass(READ);

  await row.locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-title')).toHaveText('Item 1970');
  await backButton(page).click();

  await expect(page).toHaveURL(/\/list$/);
  await expect(row).toBeInViewport();
  // The row was dimmed in place: the list was not refetched or reflowed.
  await expect(row).toHaveClass(READ);
  expect(await listScrollTop(page)).toBe(3000);
});

test('marks an opened article read, and keeps it read across a reload', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);

  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-title')).toHaveText(PARK);
  await backButton(page).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);

  await page.reload();
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);
});

test('names a read row with a trailing "Read", and an unread row without it', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-title')).toHaveText(PARK);
  await backButton(page).click();
  await expect(articleRow(page, PARK)).toHaveClass(READ);

  const readName = new RegExp(`${strings.readingList.row.read}$`);
  await expect(articleRow(page, PARK).getByRole('button')).toHaveAccessibleName(readName);
  await expect(articleRow(page, PARK).getByRole('button')).toHaveAccessibleName(
    new RegExp(`^${PARK}`),
  );
  await expect(articleRow(page, CUP).getByRole('button')).not.toHaveAccessibleName(readName);
  await expect(articleRow(page, CUP).getByRole('button')).toHaveAccessibleName(
    new RegExp(`^${CUP}`),
  );
});

for (const [colorScheme, dimmed] of [
  ['light', 'rgb(102, 102, 102)'],
  ['dark', 'rgb(160, 160, 160)'],
] as const) {
  test(`dims a read row's title only (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/feeds');
    await addFeed(page, EXAMPLE_DAILY);
    await openList(page);
    await articleRow(page, PARK).locator('button.reading-row-hit').click();
    await expect(reader(page).locator('.reader-title')).toHaveText(PARK);
    await backButton(page).click();
    await expect(articleRow(page, PARK)).toHaveClass(READ);

    const readTitle = articleRow(page, PARK).locator('.reading-row-title');
    const unreadTitle = articleRow(page, CUP).locator('.reading-row-title');
    await expect(readTitle).toHaveCSS('font-weight', '400');
    await expect(readTitle).toHaveCSS('color', dimmed);
    await expect(unreadTitle).toHaveCSS('font-weight', '500');
    await expect(unreadTitle).not.toHaveCSS('color', dimmed);
    const metaColor = (title: string) =>
      articleRow(page, title)
        .locator('.reading-row-meta')
        .evaluate((meta) => getComputedStyle(meta).color);
    expect(await metaColor(PARK)).toBe(await metaColor(CUP));
    await expect(articleRow(page, PARK)).toHaveCSS('height', '112px');
    await expect(articleRow(page, CUP)).toHaveCSS('height', '112px');
  });
}

test('marks an article unread from the reader header', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-title')).toHaveText(PARK);
  await backButton(page).click();
  await expect(articleRow(page, PARK)).toHaveClass(READ);

  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(reader(page).locator('.reader-title')).toHaveText(PARK);
  await expect(markUnreadButton(page)).toBeVisible();
  await markUnreadButton(page).click();
  await expect(page.locator('ion-toast')).toHaveText(strings.reader.markedUnread);
  await expect(page).toHaveURL(/\/list\/article\/\d+$/);
  await expect(reader(page).locator('.reader-title')).toHaveText(PARK);

  await backButton(page).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);

  // Still unread after a reload, so the reader's open effect did not mark it read again.
  await page.reload();
  await expect(articleRow(page, CUP)).toBeVisible();
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);
});

test('shows a not-available message for an unknown article', async ({ page }) => {
  await page.goto('/list/article/999999');
  await expect(reader(page).locator('.reader-message')).toHaveText(strings.reader.notAvailable);
  await expect(tabBar(page)).toBeHidden();
  await expect(backButton(page)).toBeVisible();
  await expect(markUnreadButton(page)).toHaveCount(0);
});
