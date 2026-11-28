import { expect, type Page, test } from '@playwright/test';
import { format, strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: the page clock starts within 72 hours of them,
// so their articles are still analyzed (MAX_ANALYSIS_AGE_MS).
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

test.use({ viewport: { width: 412, height: 915 } });

const ITALIAN = 'https://fixtures.local/rss2-italian-country.xml';
const ITALIAN_NAME = 'Gazzetta di Collina';
const ITALIAN_TITLES = [
  'Una nuova app per i treni regionali',
  'Derby di domenica: il match finisce in parità',
  'Il consiglio comunale approva il bilancio',
];
const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const SETTINGS_PATH = /\/feeds\/\d+\/settings$/;
const LONGEST_NAME = 'South Georgia & South Sandwich Islands';
const { feedSettings } = strings;
const { countryPicker } = feedSettings;

const CONNECTION = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: false,
};

// The stored values that turn analysis on in the browser dev mode.
async function turnOnAnalysis(page: Page) {
  await page.evaluate((connection) => {
    localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
    localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
    localStorage.setItem('capacitor-storage_ai.consent', '1');
  }, CONNECTION);
}

// Any alert/confirm/prompt fails the test. Nothing may contact a host other than the dev server.
let dialogs: string[] = [];
let foreignRequests: string[] = [];
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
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
const picker = (page: Page) => page.locator('ion-modal.country-picker.show-modal');
const pickerItems = (page: Page) => picker(page).locator('ion-radio');
const pickerItem = (page: Page, name: string) => pickerItems(page).filter({ hasText: name });
const searchInput = (page: Page) => picker(page).locator('ion-searchbar input');
const settingsPage = (page: Page) => page.locator('.ion-page:has(.feed-settings-form)');
const countryRow = (page: Page) => settingsPage(page).locator('ion-item.feed-settings-country');
const countryName = (page: Page) => countryRow(page).locator('.feed-settings-country-name');
const suggested = (page: Page) => countryRow(page).locator('.feed-settings-country-suggested');
const helpers = (page: Page) => settingsPage(page).locator('.feed-settings-country-helper');
const saveButton = (page: Page) =>
  settingsPage(page).locator('ion-button.feed-settings-save button');
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const tags = (page: Page) => rows(page).locator('.reading-row-category > [aria-hidden="true"]');
const toast = (page: Page, text: string) =>
  page.locator('ion-toast').filter({ hasText: text }).last();

async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openSettings(page: Page, name: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page
    .getByRole('button', { name: format(strings.feeds.row.options, { feed: name }) })
    .click();
  await expect(page).toHaveURL(SETTINGS_PATH);
  await expect(countryRow(page)).toBeVisible();
}

async function resume(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

async function recordedCalls(page: Page): Promise<Record<string, string>[][]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake.ai.calls') ?? '[]'));
}

async function runOnDatabase(page: Page, statement: string): Promise<void> {
  await page.evaluate(async (text) => {
    const path = '/src/services/database.ts';
    const { appDatabase } = await import(/* @vite-ignore */ path);
    const db = await appDatabase();
    await db.session.client(text, [], 'run');
  }, statement);
}

// Opens the picker from the Country row, searches and taps the country.
async function choose(page: Page, search: string, name: string) {
  await countryRow(page).click();
  await expect(picker(page)).toBeVisible();
  await searchInput(page).fill(search);
  await pickerItem(page, name).click();
  await expect(picker(page)).toHaveCount(0);
}

test('sends the suggested country with every article, and none for a feed without one', async ({
  page,
}) => {
  await page.goto('/feeds');
  await turnOnAnalysis(page);
  await addFeed(page, ITALIAN);
  await resume(page);
  await expect.poll(() => recordedCalls(page)).toHaveLength(1);
  const [italian] = await recordedCalls(page);
  expect(italian.map((article) => article.title)).toEqual(ITALIAN_TITLES);
  for (const article of italian) {
    expect(Object.keys(article).sort()).toEqual(['country', 'link', 'ref', 'title']);
    expect(article.country).toBe('IT');
  }

  await addFeed(page, EXAMPLE_DAILY);
  await resume(page);
  await expect.poll(() => recordedCalls(page)).toHaveLength(2);
  const [, daily] = await recordedCalls(page);
  expect(daily).toHaveLength(2);
  for (const article of daily) {
    expect(Object.keys(article).sort()).toEqual(['link', 'ref', 'title']);
  }
});

test('a country chosen in Feed settings is kept and sent; No country later re-sends nothing', async ({
  page,
}) => {
  // Analysis off: the setting shows anyway.
  await page.goto('/feeds');
  await addFeed(page, ITALIAN);
  await openSettings(page, ITALIAN_NAME);
  await expect(countryRow(page).locator('ion-label')).toHaveText(feedSettings.countryLabel);
  await expect(countryName(page)).toHaveText('Italy');
  await expect(suggested(page)).toHaveText(feedSettings.countrySuggested);
  await expect(suggested(page)).toHaveCSS('font-size', '14px');
  await expect(helpers(page)).toHaveText([feedSettings.countryHelp]);

  await choose(page, 'fran', 'France');
  await expect(countryName(page)).toHaveText('France');
  await expect(suggested(page)).toHaveCount(0);
  await expect(saveButton(page)).toBeDisabled();
  // Saved at once, with no toast.
  await expect(page.locator('ion-toast')).toHaveCount(0);

  await page.reload();
  await expect(countryName(page)).toHaveText('France');
  await expect(suggested(page)).toHaveCount(0);

  // Turned on: the start analyzes the feed with the chosen country.
  await turnOnAnalysis(page);
  await page.reload();
  await expect.poll(() => recordedCalls(page)).toHaveLength(1);
  const [sent] = await recordedCalls(page);
  expect(sent.map((article) => article.country)).toEqual(['FR', 'FR', 'FR']);

  // No country applies only to later analyses (D-09): nothing is sent again.
  await expect(countryName(page)).toHaveText('France');
  // No country is listed first while the search is empty.
  await countryRow(page).click();
  await pickerItem(page, feedSettings.countryNone).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(countryName(page)).toHaveText(feedSettings.countryNone);
  await expect(helpers(page)).toHaveText([feedSettings.countryHelp, feedSettings.countryNoneHelp]);
  await resume(page);
  await page.reload();
  await expect(countryName(page)).toHaveText(feedSettings.countryNone);
  await page.waitForTimeout(500);
  expect(await recordedCalls(page)).toHaveLength(1);

  await page.locator('ion-tab-button[tab="list"]').click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(tags(page)).toHaveText([
    strings.categoriesShort.tech,
    strings.categoriesShort.sport,
    strings.categoriesShort.other,
  ]);
});

test('the picker searches ignoring case and accents, and says when nothing matches', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, ITALIAN);
  await openSettings(page, ITALIAN_NAME);
  await countryRow(page).click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).locator('ion-title')).toHaveText(countryPicker.title);
  await expect(picker(page).locator('ion-searchbar input')).toHaveAttribute(
    'placeholder',
    countryPicker.search,
  );
  // No country first, then the countries by name; the current one checked.
  await expect(pickerItems(page).first()).toHaveText(feedSettings.countryNone);
  await expect(pickerItems(page).nth(1)).toHaveText('Afghanistan');
  await expect(pickerItems(page)).toHaveCount(250);
  await expect(pickerItem(page, 'Italy')).toHaveAttribute('aria-checked', 'true');

  await searchInput(page).fill('REUNION');
  await expect(pickerItems(page)).toHaveText(['Réunion']);
  await searchInput(page).fill('cote d');
  await expect(pickerItems(page)).toHaveText(['Côte d’Ivoire']);
  // A typed straight apostrophe finds the typographic one.
  await searchInput(page).fill("cote d'iv");
  await expect(pickerItems(page)).toHaveText(['Côte d’Ivoire']);
  await searchInput(page).fill('Zzyzx');
  await expect(pickerItems(page)).toHaveCount(0);
  await expect(picker(page).locator('.country-picker-no-match')).toHaveText(
    format(countryPicker.noMatch, { query: 'Zzyzx' }),
  );

  // Keep current country closes it without a change.
  await picker(page).getByRole('button', { name: countryPicker.keep }).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(countryName(page)).toHaveText('Italy');
  await expect(suggested(page)).toHaveText(feedSettings.countrySuggested);
});

test('a tap on the checked suggestion confirms it as the choice, country or none', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, ITALIAN);
  await addFeed(page, EXAMPLE_DAILY);

  await openSettings(page, ITALIAN_NAME);
  await expect(suggested(page)).toHaveText(feedSettings.countrySuggested);
  await countryRow(page).click();
  await searchInput(page).fill('ital');
  await expect(pickerItem(page, 'Italy')).toHaveAttribute('aria-checked', 'true');
  // One tap is one click on the radio, so the choice is saved once.
  await page.evaluate(() => {
    const counted = window as unknown as { radioClicks: number };
    counted.radioClicks = 0;
    for (const radio of document.querySelectorAll('ion-modal.show-modal ion-radio')) {
      radio.addEventListener('click', () => {
        counted.radioClicks += 1;
      });
    }
  });
  await pickerItem(page, 'Italy').click();
  await expect(picker(page)).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { radioClicks: number }).radioClicks),
  ).toBe(1);
  await expect(countryName(page)).toHaveText('Italy');
  await expect(suggested(page)).toHaveCount(0);
  await page.reload();
  await expect(countryName(page)).toHaveText('Italy');
  await expect(suggested(page)).toHaveCount(0);

  // Example Daily has no suggested country: No country is checked, and a tap confirms it.
  await openSettings(page, 'Example Daily');
  await expect(countryName(page)).toHaveText(feedSettings.countryNone);
  await expect(suggested(page)).toHaveText(feedSettings.countrySuggested);
  await countryRow(page).click();
  await expect(pickerItem(page, feedSettings.countryNone)).toHaveAttribute('aria-checked', 'true');
  await pickerItem(page, feedSettings.countryNone).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(suggested(page)).toHaveCount(0);
  await page.reload();
  await expect(countryName(page)).toHaveText(feedSettings.countryNone);
  await expect(suggested(page)).toHaveCount(0);
});

test('Space or Enter on a focused country saves it and closes the picker', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, ITALIAN);
  await openSettings(page, ITALIAN_NAME);

  for (const [key, search, name] of [
    ['Space', 'fran', 'France'],
    ['Enter', 'spai', 'Spain'],
  ] as const) {
    await countryRow(page).click();
    await searchInput(page).fill(search);
    await pickerItem(page, name).focus();
    // The key alone saves: no click reaches the radio, so the choice is saved once.
    await page.evaluate(() => {
      const counted = window as unknown as { radioClicks: number };
      counted.radioClicks = 0;
      for (const radio of document.querySelectorAll('ion-modal.show-modal ion-radio')) {
        radio.addEventListener('click', () => {
          counted.radioClicks += 1;
        });
      }
    });
    await page.keyboard.press(key);
    await expect(picker(page)).toHaveCount(0);
    expect(
      await page.evaluate(() => (window as unknown as { radioClicks: number }).radioClicks),
    ).toBe(0);
    await expect(countryName(page)).toHaveText(name);
    await expect(suggested(page)).toHaveCount(0);
  }

  // Arrow keys move the selection without saving.
  await countryRow(page).click();
  await searchInput(page).fill('ger');
  await pickerItem(page, 'Germany').focus();
  await page.keyboard.press('ArrowDown');
  await expect(picker(page)).toBeVisible();
  await picker(page).getByRole('button', { name: countryPicker.keep }).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(countryName(page)).toHaveText('Spain');

  await page.reload();
  await expect(countryName(page)).toHaveText('Spain');
});

test('a failed country write restores the previous value and says so', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, ITALIAN);
  await openSettings(page, ITALIAN_NAME);
  await expect(countryName(page)).toHaveText('Italy');
  await runOnDatabase(
    page,
    "CREATE TRIGGER fail_country BEFORE UPDATE OF source_country_chosen ON feeds BEGIN SELECT RAISE(ABORT, 'boom'); END",
  );
  await choose(page, 'germ', 'Germany');
  await expect(toast(page, feedSettings.countrySaveFailed)).toBeVisible();
  await expect(countryName(page)).toHaveText('Italy');
  await expect(suggested(page)).toHaveText(feedSettings.countrySuggested);
});

test('the longest country name fits the row and wraps in the picker at 360px', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/feeds');
  await addFeed(page, ITALIAN);
  await openSettings(page, ITALIAN_NAME);
  await choose(page, 'sandwich', LONGEST_NAME);
  await expect(countryName(page)).toHaveText(LONGEST_NAME);
  const label = await countryRow(page).locator('ion-label').boundingBox();
  const value = await countryName(page).boundingBox();
  const rowBox = await countryRow(page).boundingBox();
  expect(label && value && label.x + label.width).toBeLessThanOrEqual(value?.x ?? 0);
  expect(value && rowBox && value.x + value.width).toBeLessThanOrEqual(
    (rowBox?.x ?? 0) + (rowBox?.width ?? 0),
  );
  await page.screenshot({ path: testInfo.outputPath('country-row-360.png') });

  await countryRow(page).click();
  // The title wraps beside the long end button instead of being cut, and does not run into it.
  const title = picker(page).locator('.country-picker-title');
  await expect(title).toHaveText(countryPicker.title);
  expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const titleBox = await title.boundingBox();
  const keepBox = await picker(page)
    .getByRole('button', { name: countryPicker.keep })
    .boundingBox();
  expect(titleBox && keepBox && titleBox.x + titleBox.width).toBeLessThanOrEqual(keepBox?.x ?? 0);
  expect(
    await picker(page)
      .locator('ion-title .toolbar-title')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await searchInput(page).fill('sandwich');
  const item = pickerItem(page, LONGEST_NAME);
  await expect(item).toHaveAttribute('aria-checked', 'true');
  const itemBox = await item.boundingBox();
  expect(itemBox && itemBox.x + itemBox.width).toBeLessThanOrEqual(360);
  await page.screenshot({ path: testInfo.outputPath('country-picker-360.png') });
});
