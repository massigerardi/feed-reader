/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: the page clock starts within 72 hours of them,
// so their articles are still analyzed (MAX_ANALYSIS_AGE_MS).
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const CUP = 'Local team wins the cup';
const PARK = 'City council approves new park';
const CANARY = 'sk-canary-AI03-0000';
const LAN_URL = 'http://192.168.1.10:11434/v1';
const BACKEND_KEY = 'CapacitorStorage.ai.backend';
const CONNECTION_KEY = 'CapacitorStorage.ai.connection';
const KEY_ENTRY = 'capacitor-storage_ai.apiKey';
const copy = strings.ai.connect;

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
  // Nothing in the browser reaches a provider or the typed base URL.
  expect(foreignRequests).toEqual([]);
});

// This phone's consent record, stored once before the app first loads.
async function seedConsent(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded') !== null) {
      return;
    }
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('capacitor-storage_ai.consent', '1');
  });
}

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
// Ionic keeps the pages it has shown in the DOM; only the one on screen is visible.
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const form = (page: Page) => shownPage(page).locator('.ai-connect-form');
const providerRadio = (page: Page, value: string) =>
  form(page).locator(`ion-radio[value="${value}"]`);
const addressField = (page: Page) => form(page).locator('ion-input.ai-connect-address');
const addressInput = (page: Page) => addressField(page).locator('input');
const keyField = (page: Page) => form(page).locator('ion-input.ai-connect-new-key');
const keyInput = (page: Page) => keyField(page).locator('input');
const modelField = (page: Page) => form(page).locator('ion-input.ai-connect-model');
const modelInput = (page: Page) => modelField(page).locator('input');
const turnOn = (page: Page) => form(page).locator('ion-button.ai-connect-turn-on');
const cleartext = (page: Page) => form(page).locator('.ai-connect-cleartext');
const toast = (page: Page) => page.locator('ion-toast');
const slot = (page: Page) => page.locator('.analysis-status').filter({ visible: true });
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const tag = (page: Page, title: string) =>
  rows(page).filter({ hasText: title }).locator('.reading-row-category > [aria-hidden="true"]');

async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openTab(page: Page, tab: 'list' | 'feeds') {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
}

const stored = (page: Page, key: string) =>
  page.evaluate((name) => localStorage.getItem(name), key);

const allStorage = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(() => {
    const entries: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const name = localStorage.key(i) ?? '';
      entries[name] = localStorage.getItem(name) ?? '';
    }
    return entries;
  });

// Storage without the automatic refresh's stamp, which the start-up refresh writes on its own.
async function storageWithoutRefresh(page: Page): Promise<Record<string, string>> {
  const { 'CapacitorStorage.refresh.lastSuccessAt': _stamp, ...rest } = await allStorage(page);
  return rest;
}

async function recordedCalls(page: Page): Promise<{ title: string }[][]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake.ai.calls') ?? '[]'));
}

// The connect page after Agree and continue, opened directly.
async function openForm(page: Page) {
  await seedConsent(page);
  await page.goto('/settings/ai/connect');
  await expect(form(page)).toHaveCount(1);
}

// Types the base URL and leaves the field, which checks it.
async function enterAddress(page: Page, url: string) {
  await addressInput(page).fill(url);
  await addressInput(page).blur();
}

test('connecting Anthropic with a key turns analysis on through that connection', async ({
  page,
}) => {
  await page.goto('/list');
  await page
    .getByRole('button', { name: strings.common.settings })
    .filter({ visible: true })
    .click();
  await shownPage(page).locator('ion-item').filter({ hasText: strings.settings.ai }).click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await shownPage(page).locator('ion-radio[value="own-key"]').click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await shownPage(page).getByRole('button', { name: strings.ai.disclosure.agree }).click();

  // Provider first, with nothing chosen and no other field.
  await expect(form(page).locator('ion-radio-group')).toHaveAccessibleName(copy.providerHeader);
  for (const value of ['anthropic', 'openai', 'compatible']) {
    await expect(providerRadio(page, value)).toHaveAttribute('aria-checked', 'false');
  }
  await expect(providerRadio(page, 'compatible')).toContainText(copy.compatibleHelp);
  await expect(form(page).locator('ion-input')).toHaveCount(0);
  await expect(form(page).locator('ion-button')).toHaveCount(0);

  await providerRadio(page, 'anthropic').click();
  await expect(form(page).locator('ion-input')).toHaveCount(1);
  await expect(keyField(page)).toContainText(copy.keyLabel);
  await expect(keyInput(page)).toHaveAttribute('type', 'password');
  await expect(keyInput(page)).toHaveAttribute('autocomplete', 'off');
  await expect(keyInput(page)).toHaveAttribute('autocorrect', 'off');
  await expect(keyInput(page)).toHaveAttribute('spellcheck', 'false');
  await expect(keyField(page).locator('button')).toHaveCount(0);
  await expect(turnOn(page)).toHaveAttribute('disabled', '');
  await keyInput(page).fill('   ');
  await keyInput(page).blur();
  await expect(keyField(page).getByText(copy.errors.keyRequired)).toBeVisible();
  await expect(turnOn(page)).toHaveAttribute('disabled', '');
  expect((await turnOn(page).boundingBox())?.height).toBeGreaterThanOrEqual(48);

  await keyInput(page).fill(CANARY);
  await expect(turnOn(page)).not.toHaveAttribute('disabled');
  await turnOn(page).click();

  // Back on the page that opened it, with analysis on.
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await expect(toast(page)).toHaveText(copy.turnedOn);
  await expect(pageTitle(page)).toHaveText([strings.ai.title]);
  await expect(shownPage(page).locator('ion-radio[value="own-key"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await shownPage(page).locator('ion-back-button').filter({ visible: true }).click();
  await expect(pageTitle(page)).toHaveText([strings.settings.title]);
  await expect(
    shownPage(page)
      .locator('ion-item')
      .filter({ hasText: strings.settings.ai })
      .locator('ion-note'),
  ).toHaveText(strings.ai.providers.anthropic);

  expect(await stored(page, BACKEND_KEY)).toBe('own-key');
  expect(JSON.parse((await stored(page, CONNECTION_KEY)) ?? 'null')).toEqual({
    kind: 'anthropic',
    model: 'claude-haiku-5-5',
    hasKey: true,
  });
  expect(JSON.parse((await stored(page, KEY_ENTRY)) ?? 'null')).toEqual({
    origin: 'https://api.anthropic.com',
    key: CANARY,
  });
  for (const [name, value] of Object.entries(await allStorage(page))) {
    if (name !== KEY_ENTRY) expect(`${name}=${value}`).not.toContain(CANARY);
  }

  // Analysis runs through the saved connection: the dev fake in the browser.
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect.poll(() => recordedCalls(page)).toHaveLength(1);
  expect((await recordedCalls(page))[0].map((item) => item.title)).toEqual([CUP, PARK]);
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);
  await expect(tag(page, PARK)).toHaveText(strings.categoriesShort.politics);
  await expect(slot(page)).toHaveCount(0);

  // The connect page now shows the saved connection's key field, empty.
  await page.goto('/settings/ai/connect');
  await expect(shownPage(page).locator('.ai-connect-key ion-input')).toHaveCount(1);
  await expect(form(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(CANARY);
});

test('a keyless compatible server on the local network connects with a cleartext warning', async ({
  page,
}) => {
  await openForm(page);
  await providerRadio(page, 'compatible').click();
  // Base URL, then the optional key, then the model.
  const fields = form(page).locator('ion-input');
  await expect(fields).toHaveCount(3);
  await expect(fields.nth(0)).toHaveClass(/ai-connect-address/);
  await expect(fields.nth(1)).toHaveClass(/ai-connect-new-key/);
  await expect(fields.nth(2)).toHaveClass(/ai-connect-model/);
  await expect(addressInput(page)).toHaveAttribute('type', 'url');
  await expect(addressInput(page)).toHaveAttribute('placeholder', copy.addressPlaceholder);
  await expect(keyField(page)).toContainText(copy.keyOptionalLabel);
  await expect(modelInput(page)).toHaveAttribute('placeholder', copy.modelPlaceholder);
  await expect(turnOn(page)).toHaveAttribute('disabled', '');

  // The warning shows while the local address is typed, before the field is left.
  await addressInput(page).fill(LAN_URL);
  await expect(cleartext(page)).toHaveText(copy.cleartext);
  await expect(cleartext(page)).toHaveAttribute('role', 'status');
  await addressInput(page).blur();
  await expect(cleartext(page)).toHaveText(copy.cleartext);
  await expect(cleartext(page).locator('ion-icon')).toHaveCount(1);
  await expect(turnOn(page)).toHaveAttribute('disabled', '');
  await modelInput(page).fill('local');
  await expect(turnOn(page)).not.toHaveAttribute('disabled');
  // The keyboard's action key submits.
  await modelInput(page).press('Enter');

  await expect(toast(page)).toHaveText(copy.turnedOn);
  await expect(page).toHaveURL(/\/settings\/ai$/);
  expect(await stored(page, BACKEND_KEY)).toBe('own-key');
  expect(JSON.parse((await stored(page, CONNECTION_KEY)) ?? 'null')).toEqual({
    kind: 'compatible',
    model: 'local',
    baseURL: LAN_URL,
    hasKey: false,
  });
  expect(await stored(page, KEY_ENTRY)).toBeNull();

  // No key to enter for a keyless server, only its test.
  await page.goto('/settings/ai/connect');
  await expect(shownPage(page).locator('.ai-connect > ion-button')).toHaveText(
    strings.ai.test.button,
  );
  await expect(shownPage(page).locator('ion-input')).toHaveCount(0);

  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect.poll(() => recordedCalls(page)).toHaveLength(1);
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);
});

test('a disallowed base URL or a missing model saves nothing', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'compatible').click();
  await modelInput(page).fill('local');
  const before = await storageWithoutRefresh(page);

  for (const [url, error] of [
    ['http://example.com/v1', copy.errors.addressHttp],
    ['https://user:pw@example.com/v1', copy.errors.addressExtras],
    ['https://example.com/v1?x=1', copy.errors.addressExtras],
    ['not a url', copy.errors.addressInvalid],
  ]) {
    await enterAddress(page, url);
    await expect(addressField(page).getByText(error)).toBeVisible();
    await expect(cleartext(page)).toHaveCount(0);
    await expect(turnOn(page)).toHaveAttribute('disabled', '');
    await modelInput(page).press('Enter');
    await expect(form(page)).toHaveCount(1);
  }

  // Editing hides the error until the next check.
  await addressInput(page).fill('https://openrouter.ai/api/v1');
  await expect(addressField(page).getByText(copy.errors.addressInvalid)).toHaveCount(0);
  await addressInput(page).blur();
  await expect(cleartext(page)).toHaveCount(0);
  await expect(turnOn(page)).not.toHaveAttribute('disabled');

  // An empty model blocks the save too.
  await modelInput(page).fill('  ');
  await modelInput(page).blur();
  await expect(modelField(page).getByText(copy.errors.modelRequired)).toBeVisible();
  await expect(turnOn(page)).toHaveAttribute('disabled', '');
  await modelInput(page).press('Enter');

  await page.waitForTimeout(300);
  expect(await storageWithoutRefresh(page)).toEqual(before);
  expect(await stored(page, CONNECTION_KEY)).toBeNull();
  expect(await stored(page, BACKEND_KEY)).toBeNull();
  await expect(toast(page)).toHaveCount(0);
});

test('a saved base URL the policy refuses pauses analysis, and nothing is sent', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded') !== null) {
      return;
    }
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
    localStorage.setItem(
      'CapacitorStorage.ai.connection',
      JSON.stringify({
        kind: 'compatible',
        baseURL: 'http://example.com/v1',
        model: 'local',
        hasKey: false,
      }),
    );
    localStorage.setItem('capacitor-storage_ai.consent', '1');
  });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.badAddress);
  await expect(slot(page).locator('ion-button')).toHaveCount(0);
  await page.reload();
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.badAddress);
  await page.waitForTimeout(300);
  expect(await recordedCalls(page)).toEqual([]);
  await expect(tag(page, CUP)).toHaveCount(0);
});

test('a failed save says so and keeps the form as typed', async ({ page }) => {
  await openForm(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'CapacitorStorage.ai.connection') {
        throw new Error('QuotaExceededError');
      }
      original.call(this, key, value);
    };
  });
  await providerRadio(page, 'compatible').click();
  await enterAddress(page, LAN_URL);
  await keyInput(page).fill(CANARY);
  await modelInput(page).fill('local');
  await turnOn(page).click();

  await expect(toast(page)).toHaveText(copy.saveFailed);
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await expect(providerRadio(page, 'compatible')).toHaveAttribute('aria-checked', 'true');
  await expect(addressInput(page)).toHaveValue(LAN_URL);
  await expect(keyInput(page)).toHaveValue(CANARY);
  await expect(modelInput(page)).toHaveValue('local');
  await expect(turnOn(page)).not.toHaveAttribute('disabled');
  expect(await stored(page, CONNECTION_KEY)).toBeNull();
  expect(await stored(page, BACKEND_KEY)).toBeNull();
  await expect(page.locator('body')).not.toContainText(CANARY);
});

test('the typed key is emptied when the page is left', async ({ page }) => {
  await seedConsent(page);
  await page.goto('/settings/ai');
  await shownPage(page).locator('ion-radio[value="own-key"]').click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await providerRadio(page, 'openai').click();
  await keyInput(page).fill(CANARY);
  await shownPage(page).locator('ion-back-button').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await shownPage(page).locator('ion-radio[value="own-key"]').click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await expect(form(page)).toHaveCount(1);
  expect(
    await page
      .locator('input[type="password"]')
      .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value)),
  ).not.toContain(CANARY);
  expect(await stored(page, KEY_ENTRY)).toBeNull();
});

test('a key typed for one provider is emptied when another provider is chosen', async ({
  page,
}) => {
  await openForm(page);
  await providerRadio(page, 'anthropic').click();
  await keyInput(page).fill(CANARY);
  await expect(turnOn(page)).not.toHaveAttribute('disabled');

  await providerRadio(page, 'openai').click();
  await expect(keyInput(page)).toHaveValue('');
  await expect(turnOn(page)).toHaveAttribute('disabled', '');
  // The field starts over: no error before it is touched.
  await expect(keyField(page).getByText(copy.errors.keyRequired)).toHaveCount(0);

  await keyInput(page).fill(CANARY);
  await providerRadio(page, 'compatible').click();
  await expect(keyInput(page)).toHaveValue('');
  await enterAddress(page, 'https://openrouter.ai/api/v1');
  await modelInput(page).fill('m');
  await turnOn(page).click();
  await expect(toast(page)).toHaveText(copy.turnedOn);
  expect(JSON.parse((await stored(page, CONNECTION_KEY)) ?? 'null')).toMatchObject({
    kind: 'compatible',
    hasKey: false,
  });
  expect(await stored(page, KEY_ENTRY)).toBeNull();
});

test('the first-setup form names the daily token limit above Turn on analysis once a provider is chosen', async ({
  page,
}) => {
  await openForm(page);
  const note = form(page).locator('.ai-connect-limit-note');
  await expect(note).toHaveCount(0);
  await providerRadio(page, 'openai').click();
  await expect(note).toHaveText('Daily limit: 200,000 tokens. You can change it in AI analysis.');
  await expect(note).toHaveCSS('font-size', '14px');
  // Directly above Turn on analysis.
  await expect(form(page).locator('.ai-connect-limit-note + ion-button')).toHaveClass(
    /ai-connect-turn-on/,
  );
});

test('the first-setup note shows the stored limit', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('CapacitorStorage.ai.dailyCap', '50000'));
  await openForm(page);
  await providerRadio(page, 'compatible').click();
  await expect(form(page).locator('.ai-connect-limit-note')).toHaveText(
    'Daily limit: 50,000 tokens. You can change it in AI analysis.',
  );
});
