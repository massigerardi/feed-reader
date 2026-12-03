/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';
import { SAMPLE_ARTICLES } from '../../src/services/analysis/testConnection';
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
const PAUSE_KEY = 'CapacitorStorage.ai.pause';
const SAMPLE_TITLES = SAMPLE_ARTICLES.map((article) => article.title);
// The fake's slow mode answers after 1.5 s (SLOW_MS).
const SLOW_WAIT_MS = 2_000;
const copy = strings.ai.connect;
const testCopy = strings.ai.test;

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
const testKey = (page: Page) => form(page).locator('.ai-connect-test > ion-button');
const result = (page: Page) => shownPage(page).locator('.ai-connect-result');
const slowNote = (page: Page) => shownPage(page).locator('.ai-connect-slow');
const progress = (page: Page) => shownPage(page).locator('ion-header ion-progress-bar');
const cleartext = (page: Page) => form(page).locator('.ai-connect-cleartext');
const recommendedLine = (page: Page) => form(page).locator('.ai-connect-recommended');
const otherModelNote = (page: Page) => form(page).locator('.ai-connect-other-model');
const recommendedButton = (page: Page) =>
  form(page).locator('ion-button.ai-connect-use-recommended');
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

const recordedTitles = async (page: Page) =>
  (await recordedCalls(page)).map((batch) => batch.map((item) => item.title));

const setMode = (page: Page, mode: string) =>
  page.evaluate((value) => localStorage.setItem('fake.ai.mode', value), mode);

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
  // The key, then the model with its default.
  const fields = form(page).locator('ion-input');
  await expect(fields).toHaveCount(2);
  await expect(fields.nth(0)).toHaveClass(/ai-connect-new-key/);
  await expect(fields.nth(1)).toHaveClass(/ai-connect-model/);
  await expect(modelInput(page)).toHaveValue('claude-haiku-5-5');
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
  // Turn on analysis tested the values first, then the run sent the feed's articles.
  await expect.poll(() => recordedCalls(page)).toHaveLength(2);
  expect(await recordedTitles(page)).toEqual([SAMPLE_TITLES, [CUP, PARK]]);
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
  // The fake ignores the mode, so the first step of the ladder passed and is saved.
  expect(JSON.parse((await stored(page, CONNECTION_KEY)) ?? 'null')).toEqual({
    kind: 'compatible',
    model: 'local',
    baseURL: LAN_URL,
    hasKey: false,
    jsonMode: 'json_schema',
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
  await expect.poll(() => recordedCalls(page)).toHaveLength(2);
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
  // Then the test help, Test key with its result line, and Turn on analysis last.
  await expect(form(page).locator('.ai-connect-limit-note + p')).toHaveText(copy.testHelp);
  await expect(form(page).locator('.ai-connect-test-help')).toHaveCSS('font-size', '14px');
  await expect(form(page).locator('.ai-connect-test-help + .ai-connect-test')).toHaveCount(1);
  await expect(form(page).locator('.ai-connect-test + ion-button')).toHaveClass(
    /ai-connect-turn-on/,
  );
  await expect(testKey(page)).toHaveText(testCopy.button);
  await expect(testKey(page)).toHaveAttribute('fill', 'outline');
  await expect(turnOn(page)).not.toHaveAttribute('fill', 'outline');
  // Test key waits for the same fields as Turn on analysis.
  await expect(testKey(page)).toHaveAttribute('disabled', '');
  await keyInput(page).fill(CANARY);
  await expect(testKey(page)).not.toHaveAttribute('disabled');
  expect((await testKey(page).boundingBox())?.height).toBeGreaterThanOrEqual(48);
});

test('the first-setup note shows the stored limit', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('CapacitorStorage.ai.dailyCap', '50000'));
  await openForm(page);
  await providerRadio(page, 'compatible').click();
  await expect(form(page).locator('.ai-connect-limit-note')).toHaveText(
    'Daily limit: 50,000 tokens. You can change it in AI analysis.',
  );
});

test('one tap on Test key confirms the typed key and model and saves nothing', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'anthropic').click();
  await keyInput(page).fill(CANARY);
  await testKey(page).click();
  await expect(result(page)).toHaveText(testCopy.ok);
  await expect(result(page)).toHaveAttribute('role', 'status');
  expect(await recordedTitles(page)).toEqual([SAMPLE_TITLES]);
  expect(await stored(page, CONNECTION_KEY)).toBeNull();
  expect(await stored(page, BACKEND_KEY)).toBeNull();
  expect(await stored(page, KEY_ENTRY)).toBeNull();
  for (const [name, value] of Object.entries(await allStorage(page))) {
    expect(`${name}=${value}`).not.toContain(CANARY);
  }
  await expect(page.locator('body')).not.toContainText(CANARY);

  // The values passed: Turn on analysis saves them with no further test.
  await turnOn(page).click();
  await expect(toast(page)).toHaveText(copy.turnedOn);
  expect(JSON.parse((await stored(page, CONNECTION_KEY)) ?? 'null')).toEqual({
    kind: 'anthropic',
    model: 'claude-haiku-5-5',
    hasKey: true,
  });
  expect(await recordedCalls(page)).toHaveLength(1);
});

test('the saved connection is tested with the two samples, and a pass clears its pause', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded') !== null) {
      return;
    }
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('capacitor-storage_ai.consent', '1');
    localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
    localStorage.setItem(
      'CapacitorStorage.ai.connection',
      JSON.stringify({ kind: 'anthropic', model: 'claude-haiku-5-5', hasKey: true }),
    );
    localStorage.setItem(
      'capacitor-storage_ai.apiKey',
      JSON.stringify({ origin: 'https://api.anthropic.com', key: 'sk-fake' }),
    );
    localStorage.setItem(
      'CapacitorStorage.ai.pause',
      JSON.stringify({
        reason: 'auth',
        until: null,
        strikes: 0,
        barren: 0,
        barrenIds: [],
        rejectedInRow: 0,
      }),
    );
  });
  await page.goto('/settings/ai/connect');
  await setMode(page, 'slow');
  await shownPage(page).locator('.ai-connect > ion-button').click();
  // Locked while it runs: the key field, Save key and Test key.
  await expect(progress(page)).toHaveClass(/progress-bar-indeterminate/);
  await expect(result(page)).toHaveText(testCopy.running);
  const disabled = await shownPage(page)
    .locator('.ai-connect ion-input, .ai-connect ion-button')
    .evaluateAll((elements) => elements.map((element) => (element as HTMLInputElement).disabled));
  expect(disabled).toEqual([true, true, true]);
  await expect(result(page)).toHaveText(testCopy.ok);
  await expect(progress(page)).toHaveCount(0);
  expect(await recordedTitles(page)).toEqual([SAMPLE_TITLES]);
  await expect
    .poll(async () => JSON.parse((await stored(page, PAUSE_KEY)) ?? 'null')?.reason)
    .toBeNull();
});

test('a failed test saves nothing and says why; a passing one then saves', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'anthropic').click();
  await keyInput(page).fill(CANARY);

  await setMode(page, 'auth');
  await testKey(page).click();
  await expect(page.getByRole('alert')).toHaveText(testCopy.errors.auth);
  await expect(result(page).locator('ion-icon')).toHaveCount(1);

  await setMode(page, 'bad-request');
  await turnOn(page).click();
  await expect(page.getByRole('alert')).toHaveText(testCopy.errors.badRequest);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  expect(await stored(page, CONNECTION_KEY)).toBeNull();
  expect(await stored(page, BACKEND_KEY)).toBeNull();
  expect(await stored(page, KEY_ENTRY)).toBeNull();
  await expect(page.locator('body')).not.toContainText(CANARY);

  await setMode(page, 'ok');
  await turnOn(page).click();
  await expect(toast(page)).toHaveText(copy.turnedOn);
  await expect(page).toHaveURL(/\/settings\/ai$/);
  expect(await stored(page, BACKEND_KEY)).toBe('own-key');
  expect(await recordedCalls(page)).toHaveLength(3);
});

test('editing a field clears the result, and Turn on analysis tests again', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'compatible').click();
  await enterAddress(page, LAN_URL);
  await modelInput(page).fill('local');
  for (const edit of [
    () => keyInput(page).fill('sk-other'),
    () => modelInput(page).fill('local-2'),
    () => addressInput(page).fill('http://192.168.1.11:11434/v1'),
  ]) {
    await testKey(page).click();
    await expect(result(page)).toHaveText(testCopy.ok);
    await edit();
    await expect(result(page)).toHaveCount(0);
  }
  await testKey(page).click();
  await expect(result(page)).toHaveText(testCopy.ok);
  await providerRadio(page, 'openai').click();
  await expect(result(page)).toHaveCount(0);
  expect(await recordedCalls(page)).toHaveLength(4);

  await keyInput(page).fill(CANARY);
  await turnOn(page).click();
  await expect(toast(page)).toHaveText(copy.turnedOn);
  expect(await recordedTitles(page)).toEqual(Array(5).fill(SAMPLE_TITLES));
});

test('while a test runs, the page is locked and shows its progress', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'compatible').click();
  await enterAddress(page, LAN_URL);
  await modelInput(page).fill('local');
  await setMode(page, 'slow');
  await expect(progress(page)).toHaveCount(0);
  await testKey(page).click();

  await expect(progress(page)).toHaveClass(/progress-bar-indeterminate/);
  await expect(result(page)).toHaveText(testCopy.running);
  await expect(result(page)).toHaveAttribute('role', 'status');
  await expect(slowNote(page)).toHaveText(testCopy.slow);
  const disabled = await form(page)
    .locator('ion-input, ion-radio, ion-button')
    .evaluateAll((elements) => elements.map((element) => (element as HTMLInputElement).disabled));
  expect(disabled).toEqual(Array(8).fill(true));

  await expect(result(page)).toHaveText(testCopy.ok);
  await expect(progress(page)).toHaveCount(0);
  await expect(slowNote(page)).toHaveCount(0);
  await expect(turnOn(page)).not.toHaveAttribute('disabled');

  // A named provider gets no local-model note.
  await providerRadio(page, 'openai').click();
  await keyInput(page).fill(CANARY);
  await testKey(page).click();
  await expect(result(page)).toHaveText(testCopy.running);
  await expect(slowNote(page)).toHaveCount(0);
  await expect(result(page)).toHaveText(testCopy.ok);
});

test('leaving during a save-initiated test saves nothing', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'anthropic').click();
  await keyInput(page).fill(CANARY);
  await setMode(page, 'slow');
  await turnOn(page).click();
  await expect(result(page)).toHaveText(testCopy.running);
  await shownPage(page).locator('ion-back-button').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/list$/);
  await page.waitForTimeout(SLOW_WAIT_MS);
  expect(await recordedCalls(page)).toHaveLength(1);
  expect(await stored(page, CONNECTION_KEY)).toBeNull();
  expect(await stored(page, BACKEND_KEY)).toBeNull();
  expect(await stored(page, KEY_ENTRY)).toBeNull();
  await expect(toast(page)).toHaveCount(0);
});

test('the test needs both refs back: one attempt for Anthropic, the three-step ladder for a compatible server', async ({
  page,
}) => {
  await openForm(page);
  await setMode(page, 'unusable');
  await providerRadio(page, 'anthropic').click();
  await keyInput(page).fill(CANARY);
  await testKey(page).click();
  await expect(page.getByRole('alert')).toHaveText(testCopy.errors.unusable);
  expect(await recordedCalls(page)).toHaveLength(1);

  await providerRadio(page, 'compatible').click();
  await enterAddress(page, LAN_URL);
  await modelInput(page).fill('local');
  await testKey(page).click();
  await expect(page.getByRole('alert')).toHaveText(testCopy.errors.unusable);
  expect(await recordedCalls(page)).toHaveLength(4);
});

test('offline, Test key says so and sends nothing', async ({ page, context }) => {
  await openForm(page);
  await providerRadio(page, 'openai').click();
  await keyInput(page).fill(CANARY);
  await context.setOffline(true);
  await testKey(page).click();
  await expect(page.getByRole('alert')).toHaveText(testCopy.errors.offline);
  expect(await recordedCalls(page)).toEqual([]);
  await context.setOffline(false);
});

test('Anthropic connects with the model typed over its default', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'anthropic').click();
  await expect(modelInput(page)).toHaveValue('claude-haiku-5-5');
  await modelInput(page).fill('claude-other-model');
  await keyInput(page).fill(CANARY);
  await turnOn(page).click();
  await expect(toast(page)).toHaveText(copy.turnedOn);
  expect(JSON.parse((await stored(page, CONNECTION_KEY)) ?? 'null')).toEqual({
    kind: 'anthropic',
    model: 'claude-other-model',
    hasKey: true,
  });
});

test('OpenAI pre-fills its default, and a compatible server starts with an empty model', async ({
  page,
}) => {
  await openForm(page);
  await providerRadio(page, 'openai').click();
  await expect(modelInput(page)).toHaveValue('gpt-6-luna');
  await providerRadio(page, 'compatible').click();
  await expect(modelInput(page)).toHaveValue('');
  await expect(modelInput(page)).toHaveAttribute('placeholder', copy.modelPlaceholder);
  await expect(recommendedLine(page)).toHaveCount(0);
});

test('another model shows the cost note and Use recommended model, which restores the default', async ({
  page,
}) => {
  await openForm(page);
  for (const [provider, model] of [
    ['anthropic', 'claude-haiku-5-5'],
    ['openai', 'gpt-6-luna'],
  ]) {
    await providerRadio(page, provider).click();
    await expect(recommendedLine(page)).toHaveText(`Recommended low-cost model: ${model}`);
    await expect(recommendedLine(page)).toBeVisible();
    await expect(otherModelNote(page)).toHaveCount(0);
    await expect(recommendedButton(page)).toHaveCount(0);

    await modelInput(page).fill('another-model');
    await expect(otherModelNote(page)).toHaveText(copy.otherModel);
    await expect(otherModelNote(page)).toHaveCSS('font-size', '14px');
    await expect(recommendedButton(page)).toHaveText(copy.useRecommended);
    await expect(recommendedButton(page)).toHaveAttribute('fill', 'clear');

    await recommendedButton(page).click();
    await expect(modelInput(page)).toHaveValue(model);
    await expect(otherModelNote(page)).toHaveCount(0);
    await expect(recommendedButton(page)).toHaveCount(0);
  }
});

test('each provider keeps its own typed model while the page is open', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'anthropic').click();
  await modelInput(page).fill('claude-typed');
  await providerRadio(page, 'openai').click();
  await expect(modelInput(page)).toHaveValue('gpt-6-luna');
  await providerRadio(page, 'compatible').click();
  await expect(modelInput(page)).toHaveValue('');
  await modelInput(page).fill('local');
  await providerRadio(page, 'anthropic').click();
  await expect(modelInput(page)).toHaveValue('claude-typed');
  await providerRadio(page, 'compatible').click();
  await expect(modelInput(page)).toHaveValue('local');
  // Kept only in the form, never stored.
  for (const [name, value] of Object.entries(await allStorage(page))) {
    expect(`${name}=${value}`).not.toContain('claude-typed');
  }
});

test('an empty model blocks Test key and Turn on analysis for a cloud provider', async ({
  page,
}) => {
  await openForm(page);
  await providerRadio(page, 'openai').click();
  await expect(modelInput(page)).toHaveValue('gpt-6-luna');
  await modelInput(page).fill(' ');
  await modelInput(page).blur();
  await expect(modelField(page).getByText(copy.errors.modelRequired)).toBeVisible();
  await expect(otherModelNote(page)).toHaveCount(0);
  // The key is there: only the model blocks them.
  await keyInput(page).fill(CANARY);
  await expect(testKey(page)).toHaveAttribute('disabled', '');
  await expect(turnOn(page)).toHaveAttribute('disabled', '');
  await modelInput(page).fill('gpt-6-luna');
  await expect(turnOn(page)).not.toHaveAttribute('disabled');
});

test('editing the model or using the recommended one clears a passed test', async ({ page }) => {
  await openForm(page);
  await providerRadio(page, 'anthropic').click();
  await keyInput(page).fill(CANARY);
  await testKey(page).click();
  await expect(result(page)).toHaveText(testCopy.ok);
  await modelInput(page).fill('claude-other-model');
  await expect(result(page)).toHaveCount(0);

  await testKey(page).click();
  await expect(result(page)).toHaveText(testCopy.ok);
  await recommendedButton(page).click();
  await expect(result(page)).toHaveCount(0);

  // Locked like every other control while a test runs.
  await modelInput(page).fill('claude-other-model');
  await setMode(page, 'slow');
  await testKey(page).click();
  await expect(result(page)).toHaveText(testCopy.running);
  expect(
    await recommendedButton(page).evaluate((element) => (element as HTMLButtonElement).disabled),
  ).toBe(true);
  await expect(result(page)).toHaveText(testCopy.ok);
  await expect(recommendedButton(page)).not.toHaveAttribute('disabled');

  // Turn on analysis tests the edited values again before it saves them.
  await recommendedButton(page).click();
  await turnOn(page).click();
  await expect(toast(page)).toHaveText(copy.turnedOn);
  expect(await recordedCalls(page)).toHaveLength(4);
  expect(JSON.parse((await stored(page, CONNECTION_KEY)) ?? 'null')).toEqual({
    kind: 'anthropic',
    model: 'claude-haiku-5-5',
    hasKey: true,
  });
});
