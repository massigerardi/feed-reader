import { expect, type Page, test } from '@playwright/test';
import { checkmarkDoneOutline } from 'ionicons/icons';
import { plural, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const MANY_ITEMS = 'https://fixtures.local/rss2-many-items.xml';
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';
const READ = /\breading-row--read\b/;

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
const rows = (page: Page) => page.locator('.reading-row');
const titles = (page: Page) => page.locator('.reading-row-title');
const articleRow = (page: Page, title: string) => rows(page).filter({ hasText: title });
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions });
// The open popover; a dismissed inline one stays in the DOM, hidden.
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const markAllItem = (page: Page) =>
  popover(page).locator('ion-item').filter({ hasText: strings.readingList.markAllRead });
const toast = (page: Page) => page.locator('ion-toast');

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

// Opens ⋮ and taps Mark all as read once the item is enabled; the popover closes.
async function markAllRead(page: Page) {
  await menuButton(page).click();
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await markAllItem(page).click();
  await expect(popover(page)).toHaveCount(0);
}

// Each row's title and vertical position, in DOM order.
async function rowPositions(page: Page) {
  return rows(page).evaluateAll((items) =>
    items.map((item) => ({
      title: item.querySelector('.reading-row-title')?.textContent,
      transform: (item as HTMLElement).style.transform,
    })),
  );
}

test('marks the list read in place, and Undo restores only what it changed', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(page.locator('.reader-title')).toHaveText(PARK);
  await page.locator('ion-back-button').click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);
  const before = await rowPositions(page);

  await markAllRead(page);
  await expect(articleRow(page, CUP)).toHaveClass(READ);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  expect(await rowPositions(page)).toEqual(before);

  await expect(toast(page)).toContainText(plural(strings.readingList.markedAllRead, 1));
  await expect(toast(page)).toContainText('Marked 1 article as read');
  const undo = toast(page).getByRole('button', { name: strings.common.undo });
  await expect(undo).toHaveText('Undo');
  await undo.click();

  await expect(articleRow(page, CUP)).not.toHaveClass(READ);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  expect(await rowPositions(page)).toEqual(before);

  // The menu reads the count again: there is an unread article to mark.
  await menuButton(page).click();
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);

  // Undo was written to the database too.
  await page.reload();
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
});

test('counts in the plural, persists, and disables the item with nothing unread', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText([CUP, PARK]);

  await markAllRead(page);
  await expect(toast(page)).toContainText('Marked 2 articles as read');
  await expect(rows(page).filter({ has: page.locator('.reading-row-title') })).toHaveCount(2);
  for (const title of [CUP, PARK]) {
    await expect(articleRow(page, title)).toHaveClass(READ);
  }

  await page.reload();
  for (const title of [CUP, PARK]) {
    await expect(articleRow(page, title)).toHaveClass(READ);
  }
  await menuButton(page).click();
  await expect(markAllItem(page)).toBeVisible();
  // Still disabled once the count has been read again, not only while it is being read.
  await page.waitForTimeout(500);
  await expect(markAllItem(page)).toHaveAttribute('aria-disabled', 'true');
});

test('marks the whole view read, including pages never loaded', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/feeds');
  await addFeed(page, MANY_ITEMS);
  await openList(page);
  await expect(titles(page).first()).toHaveText('Item 2000');

  await markAllRead(page);
  await expect(toast(page)).toContainText('Marked 2,000 articles as read');

  await menuButton(page).click();
  await popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page).first()).toHaveText('Item 0001');
  const count = await rows(page).count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(rows(page).nth(i)).toHaveClass(READ);
  }
});

test('shows the sort order, a divider, then Mark all as read', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText([CUP, PARK]);

  await menuButton(page).click();
  await expect(markAllItem(page)).toBeVisible();
  const entries = await popover(page)
    .locator('ion-list > *')
    .evaluateAll((children) =>
      children.flatMap((child) =>
        child.tagName === 'ION-RADIO-GROUP'
          ? [...child.querySelectorAll('ion-radio')].map((radio) => radio.textContent?.trim())
          : [child.tagName === 'HR' ? '<divider>' : child.textContent?.trim()],
      ),
    );
  expect(entries).toEqual([
    strings.readingList.newestFirst,
    strings.readingList.oldestFirst,
    '<divider>',
    strings.readingList.markAllRead,
  ]);

  const divider = popover(page).locator('hr.reading-menu-divider');
  await expect(divider).toHaveCSS('height', '1px');
  const widths = await divider.evaluate((hr) => ({
    divider: hr.getBoundingClientRect().width,
    list: (hr.parentElement as HTMLElement).getBoundingClientRect().width,
  }));
  expect(widths.divider).toBe(widths.list);
  await expect(markAllItem(page).locator('ion-icon')).toHaveAttribute('aria-hidden', 'true');
  expect(
    await markAllItem(page)
      .locator('ion-icon')
      .evaluate((icon) => (icon as HTMLElement & { icon?: string }).icon),
  ).toBe(checkmarkDoneOutline);

  // The sort choice still closes the menu and re-sorts.
  await popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText([PARK, CUP]);
});

test('has no overflow menu without feeds', async ({ page }) => {
  await page.goto('/list');
  await expect(page.getByText(strings.feeds.empty)).toBeVisible();
  await expect(menuButton(page)).toHaveCount(0);
});
