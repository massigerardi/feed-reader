import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const MANY_ITEMS = 'https://fixtures.local/rss2-many-items.xml';
const WIDE_BLOCKS = 'https://fixtures.local/rss2-wide-blocks.xml';
const WIDE = 'Release notes with wide blocks';
const GUID_LINK = 'https://fixtures.local/rss2-guid-link.xml';
const READ = /\breading-row--read\b/;
const ROW_HEIGHT = 112;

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
const articleRow = (page: Page, title: string) =>
  rows(page).filter({ has: page.getByText(title, { exact: true }) });
const titles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const backButton = (page: Page) => page.locator('ion-back-button').filter({ visible: true });
type FooterName = 'previous' | 'share' | 'text' | 'save' | 'next';
const footerHost = (page: Page, name: FooterName) =>
  page.locator(`.reader-footer-${name}`).filter({ visible: true });
// The native button inside IonButton, which carries the disabled state.
const footerButton = (page: Page, name: FooterName) => footerHost(page, name).locator('button');
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');

const TAB_TITLES = {
  list: strings.app.name,
  saved: strings.tabs.saved,
  feeds: strings.feeds.title,
};

// Switches tabs and waits until the tab's page is the only one shown.
async function openTab(page: Page, tab: keyof typeof TAB_TITLES) {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(
    page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden) ion-header ion-title'),
  ).toHaveText([TAB_TITLES[tab]]);
}

async function withFeed(page: Page, url = MANY_ITEMS) {
  await page.goto('/feeds');
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
  await openTab(page, 'list');
}

// The reader shows this article, and only this one, once any paging transition is over.
async function expectReader(page: Page, title: string, tab: 'list' | 'saved' = 'list') {
  await expect(page).toHaveURL(new RegExp(`/${tab}/article/\\d+$`));
  await expect(readerTitle(page)).toHaveText([title]);
}

async function open(page: Page, title: string, tab: 'list' | 'saved' = 'list') {
  await articleRow(page, title).locator('button.reading-row-hit').click();
  await expectReader(page, title, tab);
}

// Taps Next or Previous once its neighbour is known, and waits for the new article.
async function tapPage(
  page: Page,
  name: 'previous' | 'next',
  title: string,
  tab: 'list' | 'saved' = 'list',
) {
  await expect(footerHost(page, name).locator('ion-spinner')).toHaveCount(0);
  await expect(footerButton(page, name)).toBeEnabled();
  await footerHost(page, name).click();
  await expectReader(page, title, tab);
}

async function leaveReader(page: Page, tab: 'list' | 'saved') {
  await backButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(page.locator('.reader-page')).toHaveCount(0);
}

// The List tab's scroll element, moved to the row at this index.
async function scrollListTo(page: Page, index: number) {
  await page
    .locator('ion-content:has(.reading-list)')
    .filter({ visible: true })
    .evaluate(async (content, top) => {
      const scroller = await (
        content as unknown as { getScrollElement(): Promise<HTMLElement> }
      ).getScrollElement();
      scroller.scrollTop = top;
    }, index * ROW_HEIGHT);
}

async function chooseOrder(page: Page, label: string) {
  await menuButton(page).click();
  await popover(page).getByRole('radio', { name: label }).click();
  await expect(popover(page)).toHaveCount(0);
}

// A full left swipe on a list row, which marks it read (LIST-10).
async function swipeRowRead(page: Page, title: string) {
  const box = await articleRow(page, title).boundingBox();
  if (box === null) {
    throw new Error(`The row "${title}" is not on screen`);
  }
  const y = box.y + box.height / 2;
  await page.mouse.move(300, y);
  await page.mouse.down();
  await page.mouse.move(40, y, { steps: 12 });
  await page.mouse.up();
  await expect(articleRow(page, title)).toHaveClass(READ);
}

test('pages Next, Next and Previous through the list, and Back returns to it in one tap', async ({
  page,
}) => {
  await withFeed(page);
  await expect(titles(page).nth(2)).toHaveText('Item 1998');
  await open(page, 'Item 1998');
  await tapPage(page, 'next', 'Item 1997');
  await tapPage(page, 'next', 'Item 1996');
  await tapPage(page, 'previous', 'Item 1997');

  await backButton(page).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(page.locator('.reader-page')).toHaveCount(0);
  await expect(titles(page).first()).toHaveText('Item 2000');
});

test('Next from the last row of the first page opens one the list had not loaded', async ({
  page,
}) => {
  await withFeed(page);
  await scrollListTo(page, 45);
  await expect(articleRow(page, 'Item 1951')).toBeVisible();
  await open(page, 'Item 1951');
  await tapPage(page, 'next', 'Item 1950');
});

test('disables Previous at the start and Next at the end of the list', async ({ page }) => {
  await withFeed(page);
  await open(page, 'Item 2000');
  await expect(footerHost(page, 'next').locator('ion-spinner')).toHaveCount(0);
  await expect(footerButton(page, 'previous')).toBeDisabled();
  await expect(footerButton(page, 'next')).toBeEnabled();
  await expect(footerHost(page, 'previous')).toHaveCSS('opacity', '0.38');
  await leaveReader(page, 'list');

  await chooseOrder(page, strings.readingList.oldestFirst);
  await expect(titles(page).first()).toHaveText('Item 0001');
  await open(page, 'Item 0001');
  await expect(footerButton(page, 'previous')).toBeDisabled();
  await tapPage(page, 'next', 'Item 0002');
  await leaveReader(page, 'list');

  // One saved article: nothing before or after it on the Saved tab.
  await chooseOrder(page, strings.readingList.newestFirst);
  await open(page, 'Item 1999');
  await footerHost(page, 'save').click();
  await expect(footerButton(page, 'save')).toHaveAttribute('aria-pressed', 'true');
  await leaveReader(page, 'list');
  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText(['Item 1999']);
  await open(page, 'Item 1999', 'saved');
  await expect(footerButton(page, 'previous')).toBeDisabled();
  await expect(footerButton(page, 'next')).toBeDisabled();
});

test('walks the Saved list from the Saved tab', async ({ page }) => {
  await withFeed(page);
  for (const title of ['Item 1999', 'Item 1997']) {
    await open(page, title);
    await footerHost(page, 'save').click();
    await expect(footerButton(page, 'save')).toHaveAttribute('aria-pressed', 'true');
    await leaveReader(page, 'list');
  }
  await openTab(page, 'saved');
  await expect(titles(page)).toHaveText(['Item 1999', 'Item 1997']);
  await open(page, 'Item 1999', 'saved');
  await tapPage(page, 'next', 'Item 1997', 'saved');
  await expect(footerButton(page, 'next')).toBeDisabled();
  await expect(footerButton(page, 'previous')).toBeEnabled();
});

test('with Unread only, skips rows read before the list loaded but keeps ones read since', async ({
  page,
}) => {
  await withFeed(page);
  await swipeRowRead(page, 'Item 1999');
  await menuButton(page).click();
  await popover(page).getByRole('switch', { name: strings.readingList.unreadOnly }).click();
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
  await expect(titles(page).first()).toHaveText('Item 2000');
  await expect(titles(page).nth(1)).toHaveText('Item 1998');

  await open(page, 'Item 2000');
  await tapPage(page, 'next', 'Item 1998');
  // Read during this visit, after the list loaded, so it still counts.
  await tapPage(page, 'previous', 'Item 2000');
});

test('marks paged-to articles read in the list without reloading it', async ({ page }) => {
  await withFeed(page);
  const before = await titles(page).allTextContents();
  await open(page, 'Item 1998');
  await tapPage(page, 'next', 'Item 1997');
  await leaveReader(page, 'list');

  await expect(articleRow(page, 'Item 1998')).toHaveClass(READ);
  await expect(articleRow(page, 'Item 1997')).toHaveClass(READ);
  await expect(articleRow(page, 'Item 1999')).not.toHaveClass(READ);
  expect(await titles(page).allTextContents()).toEqual(before);
});

test('after a reload on the reader, Next and Previous still follow the stored order', async ({
  page,
}) => {
  await withFeed(page);
  await chooseOrder(page, strings.readingList.oldestFirst);
  await open(page, 'Item 0003');
  const url = page.url();
  // The row, hidden behind the reader, dims once the mark-read write has been saved to IndexedDB;
  // a reload during that save would lose the database.
  await expect(
    page.locator('.reading-row').filter({ has: page.getByText('Item 0003', { exact: true }) }),
  ).toHaveClass(READ);

  await page.goto(url);
  await expectReader(page, 'Item 0003');
  await tapPage(page, 'next', 'Item 0004');
  await tapPage(page, 'previous', 'Item 0003');
  await tapPage(page, 'previous', 'Item 0002');
});

test('pages instantly with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withFeed(page);
  await open(page, 'Item 1998');
  await tapPage(page, 'next', 'Item 1997');
  await tapPage(page, 'previous', 'Item 1998');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`lays out the footer: Previous, Share, Aa, Save and Next (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await withFeed(page);
    await open(page, 'Item 1998');

    const toolbar = page.locator('ion-footer.reader-footer ion-toolbar').filter({ visible: true });
    await expect(toolbar).toHaveAttribute('id', 'reader-footer');
    await expect(footerButton(page, 'previous')).toHaveAttribute(
      'aria-label',
      strings.reader.previous,
    );
    await expect(footerButton(page, 'next')).toHaveAttribute('aria-label', strings.reader.next);
    await expect(footerButton(page, 'save')).toHaveAttribute('aria-label', strings.reader.save);
    await expect(footerButton(page, 'share')).toHaveAttribute('aria-label', strings.reader.share);
    await expect(footerButton(page, 'text')).toHaveAttribute(
      'aria-label',
      strings.reader.textSettings,
    );
    await expect(footerHost(page, 'next').locator('ion-spinner')).toHaveCount(0);

    // Five equal positions across 412px: centres at 41.2, 123.6, 206, 288.4 and 370.8.
    const centres: Record<string, number> = {
      previous: 41.2,
      share: 123.6,
      text: 206,
      save: 288.4,
      next: 370.8,
    };
    for (const [name, centre] of Object.entries(centres)) {
      const box = await footerHost(page, name as FooterName).boundingBox();
      expect(box).not.toBeNull();
      if (box !== null) {
        expect(box.width).toBeGreaterThanOrEqual(48);
        expect(box.height).toBeGreaterThanOrEqual(48);
        expect(Math.abs(box.x + box.width / 2 - centre)).toBeLessThan(2);
      }
    }
    await expect(toolbar.locator('ion-button')).toHaveCount(5);
  });
}

test('Share is enabled for an article with a link and changes nothing in the browser', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await withFeed(page);
  await open(page, 'Item 1998');
  const url = page.url();
  await expect(footerButton(page, 'save')).toHaveAttribute('aria-pressed', 'false');
  await expect(footerButton(page, 'share')).toBeEnabled();
  await expect(footerHost(page, 'share')).toHaveCSS('opacity', '1');

  // shareLink is a no-op in the browser: the reader stays on the same article, with no toast.
  await footerHost(page, 'share').click();
  await expect(page).toHaveURL(url);
  await expect(readerTitle(page)).toHaveText(['Item 1998']);
  await expect(footerButton(page, 'save')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('ion-toast')).toHaveCount(0);

  // The row keeps its read state: read, from opening the article, and still not saved.
  await leaveReader(page, 'list');
  await expect(articleRow(page, 'Item 1998')).toHaveClass(READ);
  await expect(articleRow(page, 'Item 1998')).not.toContainText(strings.readingList.row.saved);
  expect(errors).toEqual([]);
});

test('Share is disabled for an article with no link', async ({ page }) => {
  await withFeed(page, GUID_LINK);
  await open(page, 'Opaque guid, no link');
  await expect(footerButton(page, 'share')).toBeDisabled();
  await expect(footerHost(page, 'share')).toHaveClass(/\bbutton-disabled\b/);
  await expect(footerHost(page, 'share')).toHaveCSS('opacity', '0.38');
});

test.describe('swipe paging', () => {
  test.use({ hasTouch: true });

  // A one-finger swipe from (fromX, y) to (toX, y) through Chromium's touch input, once the reader
  // takes touches again: Ionic turns pointer events off on the pages while a transition runs.
  async function swipe(page: Page, fromX: number, toX: number, y: number) {
    await expect(page.locator('.reader-page').first()).toHaveCSS('pointer-events', 'auto');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: fromX, y }],
    });
    for (let step = 1; step <= 8; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: fromX + ((toX - fromX) * step) / 8, y }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }

  // The reader stays on this article: no navigation follows the gesture.
  async function expectStays(page: Page, title: string) {
    const url = page.url();
    await page.waitForTimeout(600);
    expect(page.url()).toBe(url);
    await expectReader(page, title);
  }

  test('a left swipe opens Next and a right swipe Previous; an edge swipe does neither', async ({
    page,
  }) => {
    await withFeed(page);
    await open(page, 'Item 1998');
    await expect(footerHost(page, 'next').locator('ion-spinner')).toHaveCount(0);

    await swipe(page, 300, 100, 457);
    await expectReader(page, 'Item 1997');
    await expect(footerHost(page, 'previous').locator('ion-spinner')).toHaveCount(0);
    await swipe(page, 100, 300, 457);
    await expectReader(page, 'Item 1998');

    await expect(footerHost(page, 'next').locator('ion-spinner')).toHaveCount(0);
    await swipe(page, 10, 210, 457);
    await expectStays(page, 'Item 1998');
  });

  test('a swipe that starts on a wide code block or table belongs to the block', async ({
    page,
  }) => {
    await withFeed(page, WIDE_BLOCKS);
    await open(page, WIDE);
    await expect(footerHost(page, 'next').locator('ion-spinner')).toHaveCount(0);
    await expect(footerButton(page, 'next')).toBeEnabled();

    for (const block of ['pre', 'table']) {
      const target = page.locator(`.reader-body ${block}`).filter({ visible: true });
      await target.scrollIntoViewIfNeeded();
      // The pre scrolls itself (overflow: auto); the table scrolls in its .reader-scroll-x wrapper.
      const wide = await target.evaluate((element) => {
        const scroller = (
          element.tagName === 'PRE' ? element : element.closest('.reader-scroll-x')
        ) as HTMLElement;
        return scroller.scrollWidth > window.innerWidth;
      });
      expect(wide).toBe(true);
      const box = await target.boundingBox();
      if (box === null) {
        throw new Error(`No ${block} on screen`);
      }
      await swipe(page, 300, 100, box.y + Math.min(box.height, 40) / 2);
      await expectStays(page, WIDE);
    }

    // The same swipe below the blocks pages.
    await swipe(page, 300, 100, 820);
    await expectReader(page, 'Plain note before the release');
  });
});
