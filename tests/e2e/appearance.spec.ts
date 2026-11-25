/// <reference lib="dom" />
import { expect, type Locator, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const WIDE_BLOCKS = 'https://fixtures.local/rss2-wide-blocks.xml';
const WIDE = 'Release notes with wide blocks';
const THEME_KEY = 'CapacitorStorage.appearance.theme';
const TEXT_SIZE_KEY = 'CapacitorStorage.reader.textSize';
const DARK = 'ion-palette-dark';
const LAST_STEP = 4;
const STEP_BODY_PX = ['14px', '16px', '18px', '20px', '24px'];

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
// Ionic keeps the pages it has shown in the DOM; only the one on screen is visible.
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const toolbar = (page: Page) => shownPage(page).locator('ion-header ion-toolbar').first();
const gear = (page: Page) =>
  page.getByRole('button', { name: strings.common.settings }).filter({ visible: true });
const backButton = (page: Page) => page.locator('ion-back-button').filter({ visible: true });
const tabBar = (page: Page) => page.locator('ion-tab-bar');
const html = (page: Page) => page.locator('html');
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const readerBody = (page: Page) => page.locator('.reader-body').filter({ visible: true });
const readerByline = (page: Page) => page.locator('.reader-byline').filter({ visible: true });
const listTitle = (page: Page, title: string) =>
  page.locator('.reading-row-title').filter({ visible: true, hasText: title });
const aaButton = (page: Page) =>
  page.getByRole('button', { name: strings.reader.textSettings }).filter({ visible: true });
const themeRadio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const settingsSlider = (page: Page) =>
  page.getByRole('slider', { name: strings.settings.readerTextSize });
const sheetSlider = (page: Page) =>
  sheet(page).getByRole('slider', { name: strings.textSheet.textSize });
const segmentButton = (page: Page, name: string) =>
  sheet(page).locator('ion-segment-button').filter({ hasText: name });
const preview = (page: Page) => page.getByText(strings.settings.textPreview, { exact: true });

const fontSize = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).fontSize);

// Perceived brightness (0-255) of the header toolbar's background, as system-ui.spec.ts reads it.
async function toolbarBrightness(page: Page): Promise<number> {
  const color = await toolbar(page).evaluate((el) => {
    const background = el.shadowRoot?.querySelector('.toolbar-background');
    return background ? getComputedStyle(background).backgroundColor : '';
  });
  const [r, g, b] = (color.match(/\d+/g) ?? []).map(Number);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

// Moves a range to the step with the keyboard, one arrow press per step, as a user would.
async function setStep(slider: Locator, step: number) {
  const now = Number(await slider.getAttribute('aria-valuenow'));
  await slider.focus();
  const key = step > now ? 'ArrowRight' : 'ArrowLeft';
  for (let i = 0; i < Math.abs(step - now); i += 1) {
    await slider.press(key);
  }
  await expect(slider).toHaveAttribute('aria-valuenow', String(step));
}

const TAB_TITLES = {
  list: strings.app.name,
  saved: strings.tabs.saved,
  feeds: strings.feeds.title,
};

// Switches tabs and waits until the tab's page is the only one shown.
async function openTab(page: Page, tab: keyof typeof TAB_TITLES) {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(pageTitle(page)).toHaveText([TAB_TITLES[tab]]);
}

async function addFeed(page: Page, url = WIDE_BLOCKS) {
  await page.goto('/feeds');
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openReader(page: Page, title = WIDE) {
  await openTab(page, 'list');
  await page
    .locator('.reading-row')
    .filter({ visible: true, has: page.getByText(title, { exact: true }) })
    .locator('button.reading-row-hit')
    .click();
  await expect(readerTitle(page)).toHaveText(title);
}

async function openSettings(page: Page) {
  await expect(gear(page)).toHaveCount(1);
  await gear(page).click();
  await expect(page).toHaveURL(/\/settings$/);
  // Waits until Settings is the only page shown.
  await expect(pageTitle(page)).toHaveText([strings.settings.title]);
}

async function openAaSheet(page: Page) {
  await aaButton(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByText(strings.textSheet.title, { exact: true })).toBeVisible();
}

async function closeSheet(page: Page) {
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
}

test('every tab root opens Settings from its gear, and Back returns to that tab', async ({
  page,
}) => {
  await addFeed(page);
  for (const tab of ['list', 'saved', 'feeds'] as const) {
    await openTab(page, tab);
    await openSettings(page);
    await expect(tabBar(page)).toBeHidden();
    await expect(
      shownPage(page).locator('ion-list-header').filter({ hasText: strings.settings.appearance }),
    ).toBeVisible();
    await expect(themeRadio(page, strings.settings.themeLight)).toBeVisible();
    await expect(themeRadio(page, strings.settings.themeDark)).toBeVisible();
    await expect(themeRadio(page, strings.settings.themeSystem)).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(settingsSlider(page)).toBeVisible();
    await backButton(page).click();
    await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    await expect(pageTitle(page)).toHaveText([TAB_TITLES[tab]]);
    await expect(tabBar(page)).toBeVisible();
  }

  // A feed's own list has a Back button and no gear.
  await page.locator('button.feed-row-hit').click();
  await expect(page).toHaveURL(/\/feeds\/\d+$/);
  await expect(backButton(page)).toBeVisible();
  await expect(gear(page)).toHaveCount(0);
});

test('Dark and Light apply app-wide at once and persist over the system scheme', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/list');
  await openSettings(page);
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));

  await themeRadio(page, strings.settings.themeDark).click();
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  await expect.poll(() => toolbarBrightness(page)).toBeLessThan(60);
  expect(await stored(page, THEME_KEY)).toBe('dark');
  await page.reload();
  await expect(toolbar(page)).toBeVisible();
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  expect(await toolbarBrightness(page)).toBeLessThan(60);
  await expect(themeRadio(page, strings.settings.themeDark)).toHaveAttribute(
    'aria-checked',
    'true',
  );

  await page.emulateMedia({ colorScheme: 'dark' });
  await themeRadio(page, strings.settings.themeLight).click();
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));
  await expect.poll(() => toolbarBrightness(page)).toBeGreaterThan(200);
  expect(await stored(page, THEME_KEY)).toBe('light');
  await page.reload();
  await expect(toolbar(page)).toBeVisible();
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));
  expect(await toolbarBrightness(page)).toBeGreaterThan(200);
});

test('System default follows the system scheme live', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/list');
  await expect(toolbar(page)).toBeVisible();
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  await expect.poll(() => toolbarBrightness(page)).toBeLessThan(60);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));
});

test('the Aa sheet scales the reader body and title only, and the size persists', async ({
  page,
}) => {
  await addFeed(page);
  await openTab(page, 'list');
  const rowTitleBefore = await fontSize(listTitle(page, WIDE));
  await openReader(page);
  await expect(readerBody(page)).toHaveCSS('font-size', '16px');

  await openAaSheet(page);
  await expect(sheet(page).locator('ion-segment')).toBeVisible();
  await expect(segmentButton(page, strings.textSheet.system)).toHaveClass(/segment-button-checked/);
  await expect(sheetSlider(page)).toHaveAttribute('aria-valuenow', '1');
  await expect(sheet(page).getByRole('img', { name: strings.textSheet.smaller })).toBeVisible();
  await expect(sheet(page).getByRole('img', { name: strings.textSheet.larger })).toBeVisible();
  // The article stays on screen above the sheet.
  await expect(readerTitle(page)).toBeInViewport();

  for (const step of [0, 1, 2, 3, 4]) {
    await setStep(sheetSlider(page), step);
    await expect(readerBody(page)).toHaveCSS('font-size', STEP_BODY_PX[step]);
  }
  await expect(readerTitle(page)).toHaveCSS('font-size', '36px');
  await expect(readerByline(page)).toHaveCSS('font-size', '14px');
  await expect(page.locator('.reader-footer')).toBeVisible();
  expect(await stored(page, TEXT_SIZE_KEY)).toBe(String(LAST_STEP));
  await closeSheet(page);

  await backButton(page).click();
  await expect(page).toHaveURL(/\/list$/);
  expect(await fontSize(listTitle(page, WIDE))).toBe(rowTitleBefore);

  await openReader(page);
  await page.reload();
  await expect(readerTitle(page)).toHaveText(WIDE);
  await expect(readerBody(page)).toHaveCSS('font-size', '24px');
  await expect(readerTitle(page)).toHaveCSS('font-size', '36px');
});

test('the Settings preview shows the reader size and nothing else scales', async ({ page }) => {
  await page.goto('/list');
  await openSettings(page);
  const themeLabel = shownPage(page)
    .locator('ion-item ion-label')
    .filter({ hasText: strings.settings.theme })
    .first();
  const labelBefore = await fontSize(themeLabel);
  await expect(preview(page)).toHaveCSS('font-size', '16px');
  await expect(preview(page)).toHaveCSS('line-height', `${16 * 1.6}px`);

  await setStep(settingsSlider(page), LAST_STEP);
  await expect(preview(page)).toHaveCSS('font-size', '24px');
  expect(await fontSize(themeLabel)).toBe(labelBefore);
  expect(await stored(page, TEXT_SIZE_KEY)).toBe(String(LAST_STEP));
});

test('the Aa sheet and Settings show the same choices', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await addFeed(page);
  await openReader(page);

  // Aa sheet → Settings.
  await openAaSheet(page);
  await segmentButton(page, strings.textSheet.dark).click();
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  await setStep(sheetSlider(page), 3);
  await closeSheet(page);
  await backButton(page).click();
  await openSettings(page);
  await expect(themeRadio(page, strings.settings.themeDark)).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(settingsSlider(page)).toHaveAttribute('aria-valuenow', '3');

  // Settings → Aa sheet.
  await themeRadio(page, strings.settings.themeLight).click();
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));
  await setStep(settingsSlider(page), 0);
  await backButton(page).click();
  await openReader(page);
  await expect(readerBody(page)).toHaveCSS('font-size', '14px');
  await openAaSheet(page);
  await expect(segmentButton(page, strings.textSheet.light)).toHaveClass(/segment-button-checked/);
  await expect(sheetSlider(page)).toHaveAttribute('aria-valuenow', '0');
});

test('a fresh profile and unknown stored values give System and 16px, each kept apart', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await addFeed(page);
  await openReader(page);
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  await expect(readerBody(page)).toHaveCSS('font-size', '16px');

  await page.evaluate(
    ([themeKey, sizeKey]) => {
      localStorage.setItem(themeKey, 'purple');
      localStorage.setItem(sizeKey, '7');
    },
    [THEME_KEY, TEXT_SIZE_KEY],
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(readerTitle(page)).toHaveText(WIDE);
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  await expect(readerBody(page)).toHaveCSS('font-size', '16px');

  // Changing the theme leaves the stored size alone, and the reverse.
  await openAaSheet(page);
  await segmentButton(page, strings.textSheet.light).click();
  await expect(html(page)).not.toHaveClass(new RegExp(DARK));
  expect(await stored(page, THEME_KEY)).toBe('light');
  expect(await stored(page, TEXT_SIZE_KEY)).toBe('7');
  await setStep(sheetSlider(page), 2);
  expect(await stored(page, TEXT_SIZE_KEY)).toBe('2');
  expect(await stored(page, THEME_KEY)).toBe('light');
});

test('a choice whose write fails stays for the session, over refetches and remounts', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await addFeed(page);
  await openTab(page, 'list');
  await page.evaluate(
    ([themeKey, sizeKey]) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === themeKey || key === sizeKey) {
          throw new Error('quota');
        }
        setItem.call(this, key, value);
      };
    },
    [THEME_KEY, TEXT_SIZE_KEY],
  );
  await openSettings(page);
  await themeRadio(page, strings.settings.themeDark).click();
  await setStep(settingsSlider(page), 3);
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  expect(await stored(page, THEME_KEY)).toBeNull();

  // A focus change refetches stale queries, and a resume re-applies the theme.
  const resume = () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
  await resume();
  await expect(themeRadio(page, strings.settings.themeDark)).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(settingsSlider(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(html(page)).toHaveClass(new RegExp(DARK));

  await backButton(page).click();
  await openReader(page);
  await resume();
  await expect(readerBody(page)).toHaveCSS('font-size', '20px');
  await expect(html(page)).toHaveClass(new RegExp(DARK));
  await openAaSheet(page);
  await expect(segmentButton(page, strings.textSheet.dark)).toHaveClass(/segment-button-checked/);
  await expect(sheetSlider(page)).toHaveAttribute('aria-valuenow', '3');
});

test('the stored text size applies offline', async ({ page, context }) => {
  await addFeed(page);
  await page.evaluate((key) => localStorage.setItem(key, '4'), TEXT_SIZE_KEY);
  await page.reload();
  await openTab(page, 'list');
  await context.setOffline(true);
  await openReader(page);
  await expect(readerBody(page)).toHaveCSS('font-size', '24px');
  await backButton(page).click();
  await openTab(page, 'list');
  await openSettings(page);
  await expect(settingsSlider(page)).toHaveAttribute('aria-valuenow', '4');
  await expect(preview(page)).toHaveCSS('font-size', '24px');
  await context.setOffline(false);
});

test('every Aa control can be reached in landscape and on a small phone', async ({ page }) => {
  await addFeed(page);
  await openReader(page);
  for (const viewport of [
    { width: 915, height: 412 },
    { width: 360, height: 640 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() =>
      document.documentElement.style.setProperty('--ion-safe-area-bottom', '48px'),
    );
    await openAaSheet(page);
    const slider = sheetSlider(page);
    // Once the sheet has stopped moving at its 0.4 breakpoint.
    const content = sheet(page).locator('ion-content');
    await expect
      .poll(() =>
        content.evaluate(async (el) => {
          const before = el.getBoundingClientRect().top;
          await new Promise((resolve) => setTimeout(resolve, 100));
          return el.getBoundingClientRect().top - before;
        }),
      )
      .toBe(0);
    await content.evaluate((el) =>
      (el as HTMLElement & { scrollToBottom(duration: number): Promise<void> }).scrollToBottom(0),
    );
    const box = await slider.boundingBox();
    expect(box).not.toBeNull();
    if (box !== null) {
      // Above the navigation bar.
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 48);
    }
    await setStep(slider, 2);
    await expect(readerBody(page)).toHaveCSS('font-size', '18px');
    await setStep(slider, 1);
    await closeSheet(page);
  }
});

test('the Aa sheet sits on the secondary surface', async ({ page }) => {
  for (const [scheme, surface] of [
    ['light', 'rgb(242, 242, 242)'],
    ['dark', 'rgb(30, 30, 30)'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    if (scheme === 'light') {
      await addFeed(page);
      await openReader(page);
    }
    await openAaSheet(page);
    const background = await sheet(page)
      .locator('ion-content')
      .evaluate((el) => {
        const inner = el.shadowRoot?.querySelector('#background-content');
        return inner ? getComputedStyle(inner).backgroundColor : '';
      });
    expect(background).toBe(surface);
    await closeSheet(page);
  }
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the largest step never scrolls the reader sideways (${scheme})`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await addFeed(page);
    await openReader(page);
    await openAaSheet(page);
    await setStep(sheetSlider(page), LAST_STEP);
    await closeSheet(page);
    if (scheme === 'dark') {
      await expect(html(page)).toHaveClass(new RegExp(DARK));
    } else {
      await expect(html(page)).not.toHaveClass(new RegExp(DARK));
    }
    await expect(readerBody(page)).toHaveCSS('font-size', '24px');

    const content = page.locator('.reader-page ion-content').filter({ visible: true });
    const scroll = await content.evaluate(async (el) => {
      const scrollEl = await (
        el as HTMLElement & { getScrollElement(): Promise<HTMLElement> }
      ).getScrollElement();
      return { scrollWidth: scrollEl.scrollWidth, clientWidth: scrollEl.clientWidth };
    });
    expect(scroll.scrollWidth).toBeLessThanOrEqual(scroll.clientWidth);

    // The title wraps onto several lines in full, with nothing cut off.
    const title = await readerTitle(page).evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: el.getBoundingClientRect().height,
      lineHeight: Number.parseFloat(getComputedStyle(el).lineHeight),
    }));
    expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
    expect(title.height).toBeGreaterThan(title.lineHeight * 1.5);

    const buttons = page.locator('.reader-footer-button').filter({ visible: true });
    await expect(buttons).toHaveCount(5);
    for (const button of await buttons.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({ path: testInfo.outputPath(`reader-largest-${scheme}.png`) });
  });
}

test('a stored Dark theme is in place before the first screen', async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(
    ([key, dark]) => {
      localStorage.setItem(key, 'dark');
      // Records the palette at the moment the first header reaches the DOM.
      const record = window as unknown as { darkAtFirstHeader?: boolean };
      const observer = new MutationObserver(() => {
        if (document.querySelector('ion-header') !== null) {
          record.darkAtFirstHeader = document.documentElement.classList.contains(dark);
          observer.disconnect();
        }
      });
      observer.observe(document, { childList: true, subtree: true });
    },
    [THEME_KEY, DARK],
  );
  await page.goto('/');
  await expect(toolbar(page)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('first-screen-dark.png') });
  expect(await toolbarBrightness(page)).toBeLessThan(60);
  expect(
    await page.evaluate(
      () => (window as unknown as { darkAtFirstHeader?: boolean }).darkAtFirstHeader,
    ),
  ).toBe(true);
});
