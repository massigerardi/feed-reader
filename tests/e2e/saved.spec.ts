import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
// Published 08:30 and 10:00 on the same day, so the park is the older one.
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';
const READ = /\breading-row--read\b/;
const { saved: savedState } = strings.emptyStates;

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
const rowButton = (page: Page, title: string) => articleRow(page, title).getByRole('button');
const titles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const backButton = (page: Page) => page.locator('ion-back-button').filter({ visible: true });
const saveHost = (page: Page) => page.locator('.reader-footer-button').filter({ visible: true });
// The native button inside IonButton, which carries the ARIA state.
const saveButton = (page: Page) => saveHost(page).locator('button');
const emptyState = (page: Page) => page.locator('.empty-state').filter({ visible: true });
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const tabBar = (page: Page) => page.locator('ion-tab-bar');
const savedName = new RegExp(`${strings.readingList.row.saved}$`);

// Adds a feed from the Feeds tab, where the add-feed sheet lands.
async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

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

// Leaves the reader with its Back button and waits until the reader is gone, so the next tap never
// lands while Ionic is still popping the page.
async function leaveReader(page: Page, tab: 'list' | 'saved') {
  await backButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(page.locator('.reader-page')).toHaveCount(0);
}

// Opens the article from the List tab, saves it in the reader and goes back.
async function saveFromReader(page: Page, title: string) {
  await articleRow(page, title).locator('button.reading-row-hit').click();
  await expect(readerTitle(page)).toHaveText(title);
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'true');
  await leaveReader(page, 'list');
}

async function withFeed(page: Page) {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(rows(page)).toHaveCount(2);
}

// Runs one Android back press the way Ionic's hardware back button does (see system-ui.spec.ts).
async function pressBack(page: Page) {
  await page.evaluate(() => {
    type Handler = { priority: number; id: number; run: (next: () => void) => unknown };
    let handlers: Handler[] = [];
    let id = 0;
    document.dispatchEvent(
      new CustomEvent('ionBackButton', {
        detail: {
          register(priority: number, run: Handler['run']) {
            handlers.push({ priority, id: id++, run });
          },
        },
      }),
    );
    const next = () => {
      const selected = handlers.reduce<Handler | undefined>(
        (best, h) => (best === undefined || h.priority >= best.priority ? h : best),
        undefined,
      );
      if (selected) {
        handlers = handlers.filter((h) => h.id !== selected.id);
        void selected.run(next);
      }
    };
    next();
  });
}

test('saves an article in the reader and lists it on the Saved tab', async ({ page }) => {
  await withFeed(page);
  await saveFromReader(page, PARK);
  await expect(page).toHaveURL(/\/list$/);

  await openTab(page, 'saved');
  await expect(page).toHaveURL(/\/saved$/);
  await expect(titles(page)).toHaveText([PARK]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`shows the empty Saved tab with a sort-only menu (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/saved');
    await expect(page.locator('ion-tab-button')).toHaveText([
      strings.tabs.list,
      strings.tabs.saved,
      strings.tabs.feeds,
    ]);
    await expect(page.locator('ion-tab-button[tab="saved"]')).toHaveClass(/tab-selected/);
    await expect(page.locator('ion-header ion-title').filter({ visible: true })).toHaveText(
      strings.tabs.saved,
    );
    await expect(emptyState(page).locator('h2')).toHaveText(savedState.heading);
    await expect(emptyState(page).locator('p')).toHaveText(savedState.body);
    await expect(emptyState(page).locator('ion-button')).toHaveCount(0);

    await menuButton(page).click();
    await expect(popover(page).locator('ion-radio')).toHaveText([
      strings.readingList.newestFirst,
      strings.readingList.oldestFirst,
    ]);
    await expect(popover(page).getByRole('switch')).toHaveCount(0);
    await expect(popover(page).getByText(strings.readingList.markAllRead)).toHaveCount(0);
    await expect(popover(page).locator('ion-item')).toHaveCount(2);
  });

  test(`toggles Save in the reader footer and marks the list row (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await withFeed(page);
    await articleRow(page, PARK).locator('button.reading-row-hit').click();
    await expect(readerTitle(page)).toHaveText(PARK);

    const save = saveButton(page);
    await expect(save).toHaveAttribute('aria-label', strings.reader.save);
    await expect(save).toHaveAttribute('aria-pressed', 'false');
    await expect(saveHost(page)).toHaveCSS('width', '48px');
    await expect(saveHost(page)).toHaveCSS('height', '48px');
    await save.click();
    await expect(save).toHaveAttribute('aria-label', strings.reader.unsave);
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    const primary = await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--ion-color-primary').trim(),
    );
    const primaryRgb = await page.evaluate((hex) => {
      const probe = document.createElement('span');
      probe.style.color = hex;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, primary);
    await expect(saveHost(page).locator('ion-icon')).toHaveCSS('color', primaryRgb);
    // No toast for a save.
    await page.waitForTimeout(500);
    await expect(page.locator('ion-toast')).toHaveCount(0);

    // Unread again, so the row's name ends with the saved state rather than "Read".
    await page.getByRole('button', { name: strings.reader.markUnread }).click();
    await leaveReader(page, 'list');

    const bookmark = articleRow(page, PARK).locator('.reading-row-saved');
    await expect(bookmark).toBeVisible();
    await expect(bookmark).toHaveAttribute('aria-hidden', 'true');
    await expect(bookmark).toHaveCSS('color', primaryRgb);
    await expect(bookmark).toHaveCSS('font-size', '16px');
    await expect(bookmark).toHaveCSS('margin-inline-start', '8px');
    await expect(rowButton(page, PARK)).toHaveAccessibleName(savedName);
    await expect(articleRow(page, CUP).locator('.reading-row-saved')).toHaveCount(0);
    await expect(rowButton(page, CUP)).not.toHaveAccessibleName(
      new RegExp(strings.readingList.row.saved),
    );
    await expect(articleRow(page, PARK)).toHaveCSS('height', '112px');
    await expect(articleRow(page, CUP)).toHaveCSS('height', '112px');
  });
}

test('opens a saved article inside the Saved tab, and Back returns there', async ({ page }) => {
  await withFeed(page);
  await saveFromReader(page, PARK);
  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText([PARK]);

  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(page).toHaveURL(/\/saved\/article\/\d+$/);
  await expect(readerTitle(page)).toHaveText(PARK);
  await expect(tabBar(page)).toBeHidden();
  const readerUrl = page.url();
  await leaveReader(page, 'saved');
  await expect(tabBar(page)).toBeVisible();

  // Opened directly, the reader's Back goes to its own tab.
  await page.goto(new URL(readerUrl).pathname);
  await expect(readerTitle(page)).toHaveText(PARK);
  await leaveReader(page, 'saved');
  await expect(titles(page)).toHaveText([PARK]);
});

test('keeps an article unsaved from the Saved reader until the tab is entered again', async ({
  page,
}) => {
  await withFeed(page);
  await saveFromReader(page, PARK);
  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText([PARK]);

  await articleRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(readerTitle(page)).toHaveText(PARK);
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(saveButton(page)).toHaveAttribute('aria-label', strings.reader.save);
  await leaveReader(page, 'saved');

  // Still there, without its bookmark: the list was patched, not loaded again (D-13).
  await expect(titles(page)).toHaveText([PARK]);
  await expect(articleRow(page, PARK).locator('.reading-row-saved')).toHaveCount(0);
  await expect(rowButton(page, PARK)).not.toHaveAccessibleName(
    new RegExp(strings.readingList.row.saved),
  );

  await openTab(page, 'list');
  await openTab(page, 'saved');
  await expect(emptyState(page).locator('h2')).toHaveText(savedState.heading);
  await expect(rows(page)).toHaveCount(0);
});

test('keeps saved articles across a reload, and saving keeps the read state', async ({ page }) => {
  await withFeed(page);
  // Read first, then saved on a second visit.
  await articleRow(page, CUP).locator('button.reading-row-hit').click();
  await expect(readerTitle(page)).toHaveText(CUP);
  await leaveReader(page, 'list');
  await expect(articleRow(page, CUP)).toHaveClass(READ);
  await saveFromReader(page, CUP);

  await expect(page).toHaveURL(/\/list$/);
  await expect(articleRow(page, CUP)).toHaveClass(READ);
  await expect(articleRow(page, CUP).locator('.reading-row-saved')).toBeVisible();
  await expect(rowButton(page, CUP)).toHaveAccessibleName(
    new RegExp(`${strings.readingList.row.saved} ${strings.readingList.row.read}$`),
  );

  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText([CUP]);
  await expect(articleRow(page, CUP)).toHaveClass(READ);

  await page.reload();
  await expect(page).toHaveURL(/\/saved$/);
  await expect(titles(page)).toHaveText([CUP]);
  await expect(articleRow(page, CUP).locator('.reading-row-saved')).toBeVisible();
  await openTab(page, 'list');
  await expect(articleRow(page, CUP)).toHaveClass(READ);
});

test('shares the sort order between the Saved and List tabs', async ({ page }) => {
  await withFeed(page);
  await saveFromReader(page, PARK);
  await saveFromReader(page, CUP);
  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText([CUP, PARK]);

  await menuButton(page).click();
  await popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText([PARK, CUP]);

  await openTab(page, 'list');
  await expect(titles(page)).toHaveText([PARK, CUP]);
  await menuButton(page).click();
  await expect(
    popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }),
  ).toBeChecked();
});

test('back on the Saved root leaves the tab alone, so the app goes to the background', async ({
  page,
}) => {
  await page.goto('/list');
  for (const tab of ['saved', 'feeds', 'saved'] as const) {
    await openTab(page, tab);
  }
  await pressBack(page);
  // A pop or tab switch would happen within a frame or two; give it time to show.
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/saved$/);
  await expect(page.locator('ion-tab-button[tab="saved"]')).toHaveClass(/tab-selected/);
});
