import { expect, type Page, test } from '@playwright/test';
import { formatRelativeTime } from '../../src/ui/relativeTime';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const MANY_ITEMS = 'https://fixtures.local/rss2-many-items.xml';
const MARKUP_TITLE = 'https://fixtures.local/rss2-markup-title.xml';
// Example Daily's items, newest first, with their publish times.
const EXAMPLE_TITLES = ['Local team wins the cup', 'City council approves new park'];
const EXAMPLE_TIMES = ['2026-01-05T10:00:00.000Z', '2026-01-05T08:30:00.000Z'];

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
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions });
// The open popover; a dismissed inline one stays in the DOM, hidden.
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');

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

async function chooseOrder(page: Page, label: string) {
  await menuButton(page).click();
  await popover(page).getByRole('radio', { name: label }).click();
  await expect(popover(page)).toHaveCount(0);
}

// Scrolls the List tab's IonContent scroll element to its current bottom.
async function scrollToBottom(page: Page) {
  await page.locator('ion-content:has(.reading-list)').evaluate(async (content) => {
    const scroller = await (
      content as unknown as {
        getScrollElement(): Promise<{ scrollTop: number; scrollHeight: number }>;
      }
    ).getScrollElement();
    scroller.scrollTop = scroller.scrollHeight;
  });
}

test('shows the articles newest first, with their feed and a relative time', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await page.goto('/list');

  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  await expect(page.locator('.reading-row-source')).toHaveText(['Example Daily', 'Example Daily']);
  const times = page.locator('.reading-row time');
  await expect(times).toHaveText(
    EXAMPLE_TIMES.map((time) => formatRelativeTime(Date.parse(time), Date.now())),
  );
  for (const [i, time] of EXAMPLE_TIMES.entries()) {
    await expect(times.nth(i)).toHaveAttribute('datetime', time);
  }
});

test('switches to oldest first from the overflow menu and remembers it', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await page.goto('/list');
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);

  await menuButton(page).click();
  await expect(
    popover(page).getByRole('radio', { name: strings.readingList.newestFirst }),
  ).toBeChecked();
  await expect(
    popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }),
  ).not.toBeChecked();
  await popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES.toReversed());

  await page.reload();
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES.toReversed());
  await menuButton(page).click();
  await expect(
    popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }),
  ).toBeChecked();
  await expect(
    popover(page).getByRole('radio', { name: strings.readingList.newestFirst }),
  ).not.toBeChecked();
});

test('keeps a 2,000-article list virtualized while paging to the oldest item', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/feeds');
  await addFeed(page, MANY_ITEMS);
  await page.goto('/list');

  await expect(titles(page).first()).toHaveText('Item 2000');
  expect(await rows(page).count()).toBeLessThan(100);

  // Each scroll to the bottom loads the next page, until the oldest item is there.
  const oldest = rows(page).filter({ hasText: 'Item 0001' });
  await expect
    .poll(
      async () => {
        await scrollToBottom(page);
        return oldest.count();
      },
      { intervals: [100], timeout: 60_000 },
    )
    .toBe(1);
  await expect(oldest).toBeInViewport();
  expect(await rows(page).count()).toBeLessThan(100);

  // Oldest first starts again from the top.
  await chooseOrder(page, strings.readingList.oldestFirst);
  await expect(titles(page).first()).toHaveText('Item 0001');
  await expect(titles(page).first()).toBeInViewport();
  expect(await rows(page).count()).toBeLessThan(100);
});

test('shows a newly added feed on the List tab and renders titles as text', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);

  // The List tab stays mounted; adding a feed refreshes it without a reload.
  await addFeed(page, MARKUP_TITLE);
  await openList(page);
  const ordinary = rows(page).filter({ hasText: 'An ordinary headline' });
  await expect(ordinary).toHaveCount(1);
  await expect(ordinary.locator('.reading-row-title')).toHaveText('An ordinary headline');
  await expect(ordinary.locator('.reading-row-source')).toHaveText(
    '<img src=x onerror=alert(1)> Markup Daily',
  );
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
});

test('shows the empty state without the overflow menu when no feed exists', async ({ page }) => {
  await page.goto('/list');
  await expect(page.getByText(strings.feeds.empty)).toBeVisible();
  await expect(page.getByRole('button', { name: strings.feeds.addFirst })).toBeVisible();
  await expect(menuButton(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
});
