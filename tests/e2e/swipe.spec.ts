import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
// Published 08:30 and 10:00 on the same day, so the cup comes first, newest first.
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';
const READ = /\breading-row--read\b/;
const { swipe } = strings.readingList;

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
// Ionic keeps the pages of every visited tab in the DOM; only the one on screen is visible.
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const articleRow = (page: Page, title: string) => rows(page).filter({ hasText: title });
const titles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const options = (page: Page, title: string) => articleRow(page, title).locator('ion-item-option');
const visibleOption = (page: Page, title: string) => options(page, title).filter({ visible: true });
const bookmark = (page: Page, title: string) =>
  articleRow(page, title).locator('.reading-row-saved');
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const saveButton = (page: Page) =>
  page.locator('.reader-footer-button').filter({ visible: true }).locator('button');
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const unreadOnlySwitch = (page: Page) =>
  popover(page).getByRole('switch', { name: strings.readingList.unreadOnly });

const TAB_TITLES = {
  list: strings.app.name,
  saved: strings.tabs.saved,
  feeds: strings.feeds.title,
};

// Switches tabs and waits until the tab's page is the only one shown, so no locator resolves to
// the previous tab's page while Ionic swaps them.
async function openTab(page: Page, tab: keyof typeof TAB_TITLES) {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(
    page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden) ion-header ion-title'),
  ).toHaveText([TAB_TITLES[tab]]);
}

async function withFeed(page: Page) {
  await page.goto('/feeds');
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(EXAMPLE_DAILY);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
  await openTab(page, 'list');
  await expect(titles(page)).toHaveText([CUP, PARK]);
}

// The vertical centre of the article's row.
async function rowCentre(page: Page, title: string): Promise<number> {
  const box = await articleRow(page, title).boundingBox();
  if (box === null) {
    throw new Error(`The row "${title}" is not on screen`);
  }
  return box.y + box.height / 2;
}

// The inline transform Ionic slides the row's item with; empty while it is closed.
const itemTransform = (page: Page, title: string) =>
  articleRow(page, title)
    .locator('ion-item')
    .evaluate((element) => (element as HTMLElement).style.transform);

// Presses the mouse at x on the row and drags it horizontally to toX, without releasing.
async function drag(page: Page, title: string, fromX: number, toX: number) {
  const y = await rowCentre(page, title);
  await page.mouse.move(fromX, y);
  await page.mouse.down();
  await page.mouse.move(toX, y, { steps: 12 });
}

// A swipe ends on the list tab it started on, without a toast.
async function expectStayed(page: Page, tab: 'list' | 'saved') {
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(page.locator('ion-toast')).toHaveCount(0);
}

// A full swipe: far enough to expand the option, which commits on release. The row closes again.
async function fullSwipe(page: Page, title: string, direction: 'left' | 'right') {
  const [from, to] = direction === 'left' ? [300, 40] : [60, 400];
  await drag(page, title, from, to);
  await page.mouse.up();
  await expect(visibleOption(page, title)).toHaveCount(0);
}

// A partial swipe: only far enough to reveal the option, which stays open.
async function partialSwipe(page: Page, title: string, direction: 'left' | 'right') {
  const [from, to] = direction === 'left' ? [300, 205] : [100, 195];
  await drag(page, title, from, to);
  await page.mouse.up();
  await expect(visibleOption(page, title)).toHaveCount(1);
}

test('a full left swipe marks a row read, and a second one unread again', async ({ page }) => {
  await withFeed(page);
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);

  await fullSwipe(page, PARK, 'left');
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);
  expect(await itemTransform(page, PARK)).toBe('');
  await expectStayed(page, 'list');

  await fullSwipe(page, PARK, 'left');
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);
  await expectStayed(page, 'list');

  // Written, not only patched: once more read, then the list loads again from the database.
  await fullSwipe(page, PARK, 'left');
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await page.reload();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expect(articleRow(page, CUP)).not.toHaveClass(READ);
});

test('a full right swipe saves a row, and a second one unsaves it', async ({ page }) => {
  await withFeed(page);
  await expect(bookmark(page, PARK)).toHaveCount(0);

  await fullSwipe(page, PARK, 'right');
  await expect(bookmark(page, PARK)).toBeVisible();
  await expect(bookmark(page, CUP)).toHaveCount(0);
  // Saving leaves the read state alone.
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);
  await expectStayed(page, 'list');

  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText([PARK]);
  await openTab(page, 'list');

  await fullSwipe(page, PARK, 'right');
  await expect(bookmark(page, PARK)).toHaveCount(0);
  await expectStayed(page, 'list');
  await openTab(page, 'saved');
  await expect(rows(page)).toHaveCount(0);
});

test('a partial left swipe reveals Read, then Unread, and a tap commits', async ({ page }) => {
  await withFeed(page);
  await partialSwipe(page, PARK, 'left');
  const option = visibleOption(page, PARK);
  await expect(option).toHaveText(swipe.markRead);
  await expect(option).toHaveAttribute('color', 'medium');
  const box = await option.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(48);
  expect(box?.height).toBeGreaterThanOrEqual(48);
  await expectStayed(page, 'list');

  await option.click();
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expect(visibleOption(page, PARK)).toHaveCount(0);
  await expectStayed(page, 'list');

  await partialSwipe(page, PARK, 'left');
  await expect(visibleOption(page, PARK)).toHaveText(swipe.markUnread);
  await visibleOption(page, PARK).click();
  await expect(articleRow(page, PARK)).not.toHaveClass(READ);
  await expect(visibleOption(page, PARK)).toHaveCount(0);
  await expectStayed(page, 'list');
});

test('a partial right swipe reveals Save, then Unsave, and a tap commits', async ({ page }) => {
  await withFeed(page);
  await partialSwipe(page, PARK, 'right');
  const option = visibleOption(page, PARK);
  await expect(option).toHaveText(swipe.save);
  await expect(option).toHaveAttribute('color', 'primary');
  const box = await option.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(48);
  expect(box?.height).toBeGreaterThanOrEqual(48);

  await option.click();
  await expect(bookmark(page, PARK)).toBeVisible();
  await expect(visibleOption(page, PARK)).toHaveCount(0);
  await expectStayed(page, 'list');

  await partialSwipe(page, PARK, 'right');
  await expect(visibleOption(page, PARK)).toHaveText(swipe.unsave);
  await visibleOption(page, PARK).click();
  await expect(bookmark(page, PARK)).toHaveCount(0);
  await expect(visibleOption(page, PARK)).toHaveCount(0);
  await expectStayed(page, 'list');
});

test('a drag that starts at either screen edge reveals no option', async ({ page }) => {
  await withFeed(page);
  for (const [from, to] of [
    [8, 208],
    [406, 206],
  ]) {
    await drag(page, PARK, from, to);
    await expect(visibleOption(page, PARK)).toHaveCount(0);
    expect(await itemTransform(page, PARK)).toBe('');
    // Released over the tab bar, not the row: a desktop mouse released on the button it was pressed
    // on clicks it, which a touch drag never does.
    await page.mouse.move(206, 880, { steps: 4 });
    await page.mouse.up();
    await expectStayed(page, 'list');
  }

  // The same row still swipes from mid-row.
  await partialSwipe(page, PARK, 'left');
  await expect(visibleOption(page, PARK)).toHaveText(swipe.markRead);
});

test('rows stay 112px tall, closed and with an option revealed', async ({ page }) => {
  await withFeed(page);
  const heights = () =>
    rows(page).evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(await heights()).toEqual([112, 112]);
  await expect(articleRow(page, PARK).locator('ion-item')).toHaveCSS('height', '111px');

  await partialSwipe(page, PARK, 'left');
  expect(await heights()).toEqual([112, 112]);
  await partialSwipe(page, CUP, 'right');
  expect(await heights()).toEqual([112, 112]);
  // A closed row still has a single button: the options are out of the accessibility tree.
  await fullSwipe(page, PARK, 'left');
  await expect(articleRow(page, PARK).getByRole('button')).toHaveCount(1);
});

test('with Unread only on, a row swiped read stays in place, dimmed', async ({ page }) => {
  await withFeed(page);
  await menuButton(page).click();
  await unreadOnlySwitch(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText([CUP, PARK]);

  await fullSwipe(page, CUP, 'left');
  await expect(articleRow(page, CUP)).toHaveClass(READ);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expectStayed(page, 'list');

  // Gone once the list loads again.
  await openTab(page, 'feeds');
  await openTab(page, 'list');
  await expect(titles(page)).toHaveText([PARK]);
});

test('on the Saved tab, a row swiped to Unsave stays until the tab is entered again', async ({
  page,
}) => {
  await withFeed(page);
  await fullSwipe(page, PARK, 'right');
  await fullSwipe(page, CUP, 'right');
  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText([CUP, PARK]);

  await partialSwipe(page, CUP, 'right');
  await expect(visibleOption(page, CUP)).toHaveText(swipe.unsave);
  await visibleOption(page, CUP).click();
  await expect(bookmark(page, CUP)).toHaveCount(0);
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expectStayed(page, 'saved');

  // Read state works on Saved too.
  await fullSwipe(page, PARK, 'left');
  await expect(articleRow(page, PARK)).toHaveClass(READ);
  await expectStayed(page, 'saved');

  await openTab(page, 'list');
  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText([PARK]);
});

test('a row saved by a swipe opens in the reader as saved', async ({ page }) => {
  await withFeed(page);
  await fullSwipe(page, PARK, 'right');
  await expect(bookmark(page, PARK)).toBeVisible();

  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(page).toHaveURL(/\/list\/article\/\d+$/);
  await expect(readerTitle(page)).toHaveText(PARK);
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'true');
});
