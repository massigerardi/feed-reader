import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { checkmarkDoneOutline } from 'ionicons/icons';
import { plural, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const EXAMPLE_DAILY_ROUTE = '**/__fixtures/rss2-utf8-content.xml';
// Example Daily with no items.
const NO_ITEMS = readFileSync(
  new URL('../../fixtures/feeds/rss2-utf8-content.xml', import.meta.url),
  'utf8',
).replace(/<item>[\s\S]*<\/item>/, '');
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
// The ⋮ of the page on screen; the Feeds tab has one too, and stays mounted when hidden.
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
// The open popover; a dismissed inline one stays in the DOM, hidden.
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const markAllItem = (page: Page) =>
  popover(page).locator('ion-item').filter({ hasText: strings.readingList.markAllRead });
const toast = (page: Page) => page.locator('ion-toast');
const unreadOnlySwitch = (page: Page) =>
  popover(page).getByRole('switch', { name: strings.readingList.unreadOnly });
// The visible EmptyState, on the tab page on screen.
const emptyState = (page: Page) => page.locator('.empty-state').filter({ visible: true });
const { allCaughtUp, noArticles } = strings.emptyStates;
const UNREAD_ONLY_KEY = 'CapacitorStorage.readingList.unreadOnly';
const storedUnreadOnly = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), UNREAD_ONLY_KEY);

// Adds a feed from the Feeds tab, where the add-feed sheet lands.
async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

// Waits until the tab switch has shown the page titled `title` alone, so a ⋮ found next is not the
// previous page's (the Feeds tab has one too).
async function expectOnlyPageShown(page: Page, title: string) {
  await expect(page.locator('ion-header ion-title').filter({ visible: true })).toHaveText([title]);
}

async function openList(page: Page) {
  await page.locator('ion-tab-button[tab="list"]').click();
  await expect(page).toHaveURL(/\/list$/);
  await expectOnlyPageShown(page, strings.app.name);
}

// Opens ⋮ and taps Mark all as read once the item is enabled; the popover closes.
async function markAllRead(page: Page) {
  await menuButton(page).click();
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await markAllItem(page).click();
  await expect(popover(page)).toHaveCount(0);
}

async function openFeeds(page: Page) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expectOnlyPageShown(page, strings.feeds.title);
}

// Opens ⋮, flips Unread only to `on` and closes the menu, which the switch leaves open.
async function setUnreadOnlyFromMenu(page: Page, on: boolean) {
  await menuButton(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked({ checked: !on });
  await unreadOnlySwitch(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked({ checked: on });
  await expect(popover(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
}

// Opens the article from its row, then goes back to the list.
async function readAndReturn(page: Page, title: string) {
  await articleRow(page, title).locator('button.reading-row-hit').click();
  await expect(page.locator('.reader-title')).toHaveText(title);
  await page.locator('ion-back-button').click();
  await expect(page).toHaveURL(/\/list$/);
  // The back transition has finished once the reader page is gone.
  await expect(page.locator('.reader-title')).toHaveCount(0);
}

// Pulls the List tab's content down with the mouse, far enough to start a refresh, and waits for
// the refresher to complete (as in refresh.spec.ts).
async function pull(page: Page) {
  // The List tab's content: the Feeds tab's holds the add FAB, and the reader's has no refresher.
  const content = page.locator('ion-content:has(> ion-refresher):not(:has(> ion-fab))');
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
  await expect.poll(events, { timeout: 15_000 }).toEqual(['refresh', 'end:complete']);
  await expect(refresher).not.toHaveClass(/refresher-refreshing/);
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

test('shows the sort order, a divider, Unread only, then Mark all as read', async ({ page }) => {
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
    strings.readingList.unreadOnly,
    strings.readingList.markAllRead,
  ]);
  expect(await unreadOnlySwitch(page).count()).toBe(1);
  // Label at the start, switch at the end.
  await expect(unreadOnlySwitch(page)).toHaveClass(/\btoggle-justify-space-between\b/);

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

test('Unread only hides read articles and persists across a reload', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText([CUP, PARK]);

  await menuButton(page).click();
  await expect(unreadOnlySwitch(page)).not.toBeChecked();
  await unreadOnlySwitch(page).click();
  // The switch leaves the menu open.
  await expect(unreadOnlySwitch(page)).toBeChecked();
  await page.waitForTimeout(500);
  await expect(popover(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  expect(await storedUnreadOnly(page)).toBe('true');

  await readAndReturn(page, PARK);
  await openFeeds(page);
  await openList(page);
  await expect(titles(page)).toHaveText([CUP]);

  await page.reload();
  await expect(titles(page)).toHaveText([CUP]);
  await menuButton(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked();
  await expect(titles(page)).toHaveText([CUP]);

  await unreadOnlySwitch(page).click();
  await expect(unreadOnlySwitch(page)).not.toBeChecked();
  await expect(popover(page)).toBeVisible();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);
  expect(await storedUnreadOnly(page)).toBe('false');
});

test('a tap on the current sort choice closes the menu, the switch does not', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText([CUP, PARK]);

  await menuButton(page).click();
  await unreadOnlySwitch(page).click();
  await unreadOnlySwitch(page).click();
  await page.waitForTimeout(500);
  await expect(popover(page)).toBeVisible();
  await popover(page).getByRole('radio', { name: strings.readingList.newestFirst }).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText([CUP, PARK]);
});

test('with Unread only on, a read row stays until the sort order changes', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await setUnreadOnlyFromMenu(page, true);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  const before = await rowPositions(page);

  // Back from the reader is not a reload: the read row stays, dimmed, and nothing moves.
  await readAndReturn(page, CUP);
  await expect(articleRow(page, CUP)).toHaveClass(READ);
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);
  expect(await rowPositions(page)).toEqual(before);
  await page.waitForTimeout(500);
  expect(await rowPositions(page)).toEqual(before);

  await menuButton(page).click();
  await popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText([PARK]);
});

test('with Unread only on, a completed pull removes the rows read in place', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await setUnreadOnlyFromMenu(page, true);
  await readAndReturn(page, PARK);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(articleRow(page, PARK)).toHaveClass(READ);

  await pull(page);
  await expect(titles(page)).toHaveText([CUP]);
});

test('with Unread only on, Mark all as read dims the rows in place until a tab return', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await setUnreadOnlyFromMenu(page, true);
  // Started on the List tab, so its first view-enter is the page's own load.
  await page.reload();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  const before = await rowPositions(page);

  await markAllRead(page);
  await expect(toast(page)).toContainText('Marked 2 articles as read');
  for (const title of [CUP, PARK]) {
    await expect(articleRow(page, title)).toHaveClass(READ);
  }
  expect(await rowPositions(page)).toEqual(before);

  await openFeeds(page);
  await openList(page);
  await expect(rows(page)).toHaveCount(0);
});

test('an unrecognised stored Unread only reads as off, and turning it on stores true', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await readAndReturn(page, PARK);
  await page.evaluate((key) => localStorage.setItem(key, 'yes'), UNREAD_ONLY_KEY);

  await page.reload();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await menuButton(page).click();
  await expect(unreadOnlySwitch(page)).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);

  await setUnreadOnlyFromMenu(page, true);
  expect(await storedUnreadOnly(page)).toBe('true');
  await setUnreadOnlyFromMenu(page, false);
  await setUnreadOnlyFromMenu(page, true);
  expect(await storedUnreadOnly(page)).toBe('true');
  await expect(titles(page)).toHaveText([CUP]);
});

test('has no overflow menu without feeds', async ({ page }) => {
  await page.goto('/list');
  await expect(page.getByText(strings.emptyStates.firstRun.heading)).toBeVisible();
  await expect(menuButton(page)).toHaveCount(0);
});

test('with Unread only on and nothing unread, shows All caught up after the list loads again', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await setUnreadOnlyFromMenu(page, true);
  await markAllRead(page);
  // The rows read in place stay, dimmed, with no empty state over them (D-13).
  for (const title of [CUP, PARK]) {
    await expect(articleRow(page, title)).toHaveClass(READ);
  }
  await expect(page.locator('.empty-state')).toHaveCount(0);

  await openFeeds(page);
  await openList(page);
  await expect(rows(page)).toHaveCount(0);
  await expect(emptyState(page).locator('h2')).toHaveText(allCaughtUp.heading);
  await expect(emptyState(page).locator('p')).toHaveText(allCaughtUp.body);
  await expect(emptyState(page).locator('ion-icon')).toHaveAttribute('aria-hidden', 'true');
  await expect(emptyState(page).locator('ion-button')).toHaveAttribute('fill', 'outline');
  await expect(menuButton(page)).toBeVisible();
  const content = page.locator('ion-content').filter({ has: emptyState(page) });
  await expect(content.locator(':scope > ion-refresher')).toHaveCount(1);

  await emptyState(page).getByRole('button', { name: allCaughtUp.showRead }).click();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(page.locator('.empty-state')).toHaveCount(0);
  await expect.poll(() => storedUnreadOnly(page)).toBe('false');
  await menuButton(page).click();
  await expect(unreadOnlySwitch(page)).not.toBeChecked();
});

test('with a feed without articles and Unread only off, shows No articles yet', async ({
  page,
}) => {
  await page.route(EXAMPLE_DAILY_ROUTE, (route) =>
    route.fulfill({ body: NO_ITEMS, contentType: 'application/xml' }),
  );
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);

  await expect(emptyState(page).locator('h2')).toHaveText(noArticles.heading);
  await expect(emptyState(page).locator('p')).toHaveText(noArticles.body);
  await expect(emptyState(page).locator('ion-icon')).toHaveAttribute('aria-hidden', 'true');
  await expect(emptyState(page).locator('ion-button')).toHaveCount(0);
  await expect(menuButton(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  const content = page.locator('ion-content').filter({ has: emptyState(page) });
  await expect(content.locator(':scope > ion-refresher')).toHaveCount(1);
});
