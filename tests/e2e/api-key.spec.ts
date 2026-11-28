/// <reference lib="dom" />
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: the page clock starts within 72 hours of them,
// so their articles are still analyzed (MAX_ANALYSIS_AGE_MS).
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const CUP = 'Local team wins the cup';
const CANARY = 'sk-canary-SET02-0000';
const ANTHROPIC = 'https://api.anthropic.com';
const KEY_ENTRY = 'capacitor-storage_ai.apiKey';
const CONSENT_ENTRY = 'capacitor-storage_ai.consent';
const BACKEND_KEY = 'CapacitorStorage.ai.backend';
const CONNECTION_KEY = 'CapacitorStorage.ai.connection';

const CONNECTION = { kind: 'anthropic', model: 'claude-haiku-5-5', hasKey: true };

type Seed = { key?: { origin: string; key: string } };

// Own API key, an Anthropic connection and this phone's consent record, stored once before the
// app first loads; a key entry only when given.
async function seed(page: Page, { key }: Seed = {}) {
  await page.addInitScript(
    ({ connection, entry }) => {
      if (sessionStorage.getItem('seeded') !== null) {
        return;
      }
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
      localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
      localStorage.setItem('capacitor-storage_ai.consent', '1');
      if (entry !== null) {
        localStorage.setItem('capacitor-storage_ai.apiKey', JSON.stringify(entry));
      }
    },
    { connection: CONNECTION, entry: key ?? null },
  );
}

let dialogs: string[] = [];
let foreignRequests: string[] = [];
let consoleMessages: string[] = [];
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
  dialogs = [];
  foreignRequests = [];
  consoleMessages = [];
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
  page.on('console', (message) => consoleMessages.push(message.text()));
  page.on('pageerror', (error) => consoleMessages.push(String(error)));
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const slot = (page: Page) => page.locator('.analysis-status').filter({ visible: true });
const keyField = (page: Page) => shownPage(page).locator('.ai-connect-key ion-input');
const keyInput = (page: Page) => keyField(page).locator('input');
const saveKey = (page: Page) =>
  shownPage(page).locator('ion-button').filter({ hasText: strings.ai.connect.saveKey });
const testKey = (page: Page) => shownPage(page).locator('.ai-connect > ion-button');
const testResult = (page: Page) => shownPage(page).locator('.ai-connect-result');
const removeButton = (page: Page) => shownPage(page).locator('.ai-analysis-remove ion-button');
const alert = (page: Page) => page.locator('ion-alert');
const toast = (page: Page) => page.locator('ion-toast');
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

async function recordedCalls(page: Page): Promise<{ title: string }[][]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake.ai.calls') ?? '[]'));
}

// Every text node, aria-label and aria-description in the page, open shadow roots included.
const pageText = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const parts: string[] = [document.body.textContent ?? ''];
    const walk = (root: Document | ShadowRoot) => {
      for (const element of root.querySelectorAll('*')) {
        for (const name of ['aria-label', 'aria-description', 'aria-valuetext', 'title']) {
          const value = element.getAttribute(name);
          if (value !== null) parts.push(value);
        }
        if (element.shadowRoot) walk(element.shadowRoot);
      }
    };
    walk(document);
    return parts.join('\n');
  });

async function openConnectFromSlot(page: Page) {
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.missingKey);
  await slot(page).locator('ion-button').filter({ hasText: strings.aiStatus.enterKey }).click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await expect(pageTitle(page)).toHaveText([strings.ai.connect.title]);
}

test('a key typed on the connect page is saved masked, bound to its origin and kept out of everything else', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  expect(await recordedCalls(page)).toEqual([]);

  await openConnectFromSlot(page);
  await expect(keyField(page)).toHaveCount(1);
  await expect(keyInput(page)).toHaveAttribute('type', 'password');
  await expect(keyInput(page)).toHaveAttribute('autocomplete', 'off');
  await expect(keyInput(page)).toHaveAttribute('autocorrect', 'off');
  await expect(keyInput(page)).toHaveAttribute('spellcheck', 'false');
  await expect(keyField(page).locator('ion-input-password-toggle')).toHaveCount(0);
  await expect(keyField(page).locator('button')).toHaveCount(0);
  await expect(keyField(page)).not.toContainText(strings.ai.connect.keepKey);
  await expect(saveKey(page)).toHaveAttribute('disabled', '');
  for (const target of [keyField(page), saveKey(page)]) {
    expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  }
  // A blank value cannot be saved.
  await keyInput(page).fill('   ');
  await expect(saveKey(page)).toHaveAttribute('disabled', '');

  await keyInput(page).fill(CANARY);
  await expect(saveKey(page)).not.toHaveAttribute('disabled');
  await saveKey(page).click();
  await expect(toast(page)).toHaveText(strings.ai.connect.keySaved);
  await expect(keyInput(page)).toHaveValue('');
  await expect(keyField(page)).toContainText(strings.ai.connect.keepKey);
  await expect.poll(() => recordedCalls(page)).toHaveLength(1);

  expect(JSON.parse((await stored(page, KEY_ENTRY)) ?? 'null')).toEqual({
    origin: ANTHROPIC,
    key: CANARY,
  });
  const others = Object.entries(await allStorage(page)).filter(([name]) => name !== KEY_ENTRY);
  expect(others.map(([name]) => name)).toContain('fake.ai.calls');
  for (const [name, value] of others) {
    expect(`${name}=${value}`).not.toContain(CANARY);
  }
  expect(await pageText(page)).not.toContain(CANARY);

  // The status slot clears once the key is there.
  await page.locator('ion-back-button').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(slot(page)).toHaveCount(0);
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);
  expect(await pageText(page)).not.toContain(CANARY);

  // Reopened, the field is empty again and says the saved key is kept.
  await page.goto('/settings/ai/connect');
  await expect(keyField(page)).toContainText(strings.ai.connect.keepKey);
  await expect(keyInput(page)).toHaveValue('');
  await expect(saveKey(page)).toHaveAttribute('disabled', '');
  expect(await pageText(page)).not.toContain(CANARY);

  // The OPML export carries no key.
  await page.goto('/feeds');
  await page
    .getByRole('button', { name: strings.readingList.moreOptions })
    .filter({ visible: true })
    .click();
  const download = page.waitForEvent('download');
  await page
    .locator('ion-popover:not(.overlay-hidden) ion-item')
    .filter({ hasText: strings.feeds.menu.exportOpml })
    .click();
  const text = await readFile(await (await download).path(), 'utf8');
  expect(text).toContain(EXAMPLE_DAILY);
  expect(text).not.toContain(CANARY);

  for (const message of consoleMessages) {
    expect(message).not.toContain(CANARY);
  }
});

test('a typed key is dropped when the page is left unsaved', async ({ page }) => {
  await seed(page);
  await page.goto('/list');
  await openConnectFromSlot(page);
  await keyInput(page).fill(CANARY);
  await page.locator('ion-back-button').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/list$/);
  await slot(page).locator('ion-button').click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await expect(keyInput(page)).toHaveValue('');
  expect(await stored(page, KEY_ENTRY)).toBeNull();
});

test('saving a new key clears the last test result, both a failure and a pass', async ({
  page,
}) => {
  await seed(page, { key: { origin: ANTHROPIC, key: 'sk-old' } });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('moded') === null) {
      sessionStorage.setItem('moded', '1');
      localStorage.setItem('fake.ai.mode', 'auth');
    }
  });
  await page.goto('/settings/ai/connect');
  await expect(keyField(page)).toHaveCount(1);
  expect((await testKey(page).boundingBox())?.height).toBeGreaterThanOrEqual(48);

  await testKey(page).click();
  await expect(testResult(page)).toHaveText(strings.ai.test.errors.auth);
  await keyInput(page).fill(CANARY);
  await saveKey(page).click();
  await expect(toast(page)).toHaveText(strings.ai.connect.keySaved);
  await expect(testResult(page)).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('fake.ai.mode', 'ok'));
  await testKey(page).click();
  await expect(testResult(page)).toHaveText(strings.ai.test.ok);
  await keyInput(page).fill('sk-another');
  await saveKey(page).click();
  await expect(testResult(page)).toHaveCount(0);
});

test('no key can be saved while a key test runs', async ({ page }) => {
  await seed(page, { key: { origin: ANTHROPIC, key: 'sk-old' } });
  await page.goto('/settings/ai/connect');
  await expect(keyField(page)).toHaveCount(1);
  await page.evaluate(() => localStorage.setItem('fake.ai.mode', 'slow'));
  await keyInput(page).fill(CANARY);
  await testKey(page).click();
  await expect(testResult(page)).toHaveText(strings.ai.test.running);
  await expect(saveKey(page)).toHaveAttribute('disabled', '');
  await keyInput(page).press('Enter');
  await expect(testResult(page)).toHaveText(strings.ai.test.ok);
  // Nothing was saved during the test: the old key is still there.
  expect(JSON.parse((await stored(page, KEY_ENTRY)) ?? 'null')).toEqual({
    origin: ANTHROPIC,
    key: 'sk-old',
  });
  await expect(saveKey(page)).not.toHaveAttribute('disabled');
});

test("the keyboard's action key saves the key", async ({ page }) => {
  await seed(page);
  await page.goto('/settings/ai/connect');
  await keyInput(page).fill(CANARY);
  await keyInput(page).press('Enter');
  await expect(toast(page)).toHaveText(strings.ai.connect.keySaved);
  await expect(keyInput(page)).toHaveValue('');
  expect(JSON.parse((await stored(page, KEY_ENTRY)) ?? 'null')).toEqual({
    origin: ANTHROPIC,
    key: CANARY,
  });
  expect(await page.evaluate(() => location.pathname)).toBe('/settings/ai/connect');
});

test('a failed save says so and keeps the typed key in the field only', async ({ page }) => {
  await seed(page);
  await page.goto('/settings/ai/connect');
  await expect(keyField(page)).toHaveCount(1);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'capacitor-storage_ai.apiKey') {
        throw new Error('QuotaExceededError');
      }
      original.call(this, key, value);
    };
  });
  await keyInput(page).fill(CANARY);
  await saveKey(page).click();
  await expect(toast(page)).toHaveText(strings.ai.connect.keySaveFailed);
  await expect(keyInput(page)).toHaveValue(CANARY);
  expect(await stored(page, KEY_ENTRY)).toBeNull();
  for (const message of consoleMessages) {
    expect(message).not.toContain(CANARY);
  }
});

test('a key saved for another origin counts as missing, and nothing is sent', async ({ page }) => {
  await seed(page, { key: { origin: 'https://api.openai.com', key: CANARY } });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.missingKey);
  await page.waitForTimeout(300);
  expect(await recordedCalls(page)).toEqual([]);
  // The connect page offers no "keep" for a key of another origin.
  await slot(page).locator('ion-button').click();
  await expect(keyField(page)).toHaveCount(1);
  await expect(keyField(page)).not.toContainText(strings.ai.connect.keepKey);
});

test('with no saved connection there is no Remove button, and a keyless one has no key field and a Remove connection button', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('capacitor-storage_ai.consent', '1');
  });
  await page.goto('/settings/ai/connect');
  await expect(shownPage(page).locator('.ai-connect-form ion-radio')).toHaveCount(3);
  await expect(shownPage(page).locator('ion-button')).toHaveCount(0);
  await expect(keyField(page)).toHaveCount(0);
  await page.goto('/settings/ai');
  await expect(pageTitle(page)).toHaveText([strings.ai.title]);
  await expect(shownPage(page).locator('ion-radio')).toHaveCount(2);
  await expect(removeButton(page)).toHaveCount(0);

  await page.evaluate(() =>
    localStorage.setItem(
      'CapacitorStorage.ai.connection',
      JSON.stringify({
        kind: 'compatible',
        baseURL: 'http://localhost:1234/v1',
        model: 'local-model',
        hasKey: false,
      }),
    ),
  );
  await page.goto('/settings/ai/connect');
  await expect(shownPage(page).locator('.ai-connect > ion-button')).toHaveCount(1);
  await expect(keyField(page)).toHaveCount(0);

  // With no key to delete, the removal speaks of the connection.
  const copy = strings.ai.removeConnection;
  await page.goto('/settings/ai');
  await expect(removeButton(page)).toHaveText(copy.button);
  await removeButton(page).click();
  await expect(alert(page).locator('.alert-title')).toHaveText(copy.header);
  await expect(alert(page).locator('.alert-message')).toHaveText(copy.message);
  await expect(alert(page).locator('button')).toHaveText([copy.keep, copy.confirm]);
  await alert(page).locator('button').filter({ hasText: copy.confirm }).click();
  await expect(toast(page)).toHaveText(copy.done);
  await expect(removeButton(page)).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem('CapacitorStorage.ai.connection')),
  ).toBeNull();
});

test('Remove API key asks first, then deletes the key and the connection and turns analysis off', async ({
  page,
}) => {
  await seed(page, { key: { origin: ANTHROPIC, key: CANARY } });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);

  await page.goto('/settings/ai');
  await expect(pageTitle(page)).toHaveText([strings.ai.title]);
  await expect(shownPage(page).locator('ion-radio[value="own-key"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(removeButton(page)).toHaveText(strings.ai.remove.button);
  await expect(removeButton(page)).toHaveAttribute('color', 'danger');
  await expect(removeButton(page)).toHaveAttribute('fill', 'outline');
  expect((await removeButton(page).boundingBox())?.height).toBeGreaterThanOrEqual(48);
  const before = await allStorage(page);

  await removeButton(page).click();
  await expect(alert(page).locator('.alert-title')).toHaveText(strings.ai.remove.header);
  await expect(alert(page).locator('.alert-message')).toHaveText(strings.ai.remove.message);
  await expect(alert(page).locator('button.alert-button')).toHaveText([
    strings.ai.remove.keep,
    strings.ai.remove.confirm,
  ]);
  await alert(page).locator('button').filter({ hasText: strings.ai.remove.keep }).click();
  await expect(alert(page)).toHaveCount(0);
  expect(await allStorage(page)).toEqual(before);

  await removeButton(page).click();
  await alert(page).locator('button').filter({ hasText: strings.ai.remove.confirm }).click();
  await expect(toast(page)).toHaveText(strings.ai.remove.done);
  await expect(page).toHaveURL(/\/settings\/ai$/);
  expect(await stored(page, KEY_ENTRY)).toBeNull();
  expect(await stored(page, CONNECTION_KEY)).toBeNull();
  expect(await stored(page, BACKEND_KEY)).toBe('none');
  expect(await stored(page, CONSENT_ENTRY)).toBe('1');
  await expect(shownPage(page).locator('ion-radio[value="none"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(removeButton(page)).toHaveCount(0);

  await page.goto('/list');
  await expect(tag(page, CUP)).toHaveText(strings.categoriesShort.sport);
  await expect(slot(page)).toHaveCount(0);
});

test('a failed removal says so and leaves the page as it was', async ({ page }) => {
  await seed(page, { key: { origin: ANTHROPIC, key: CANARY } });
  await page.goto('/settings/ai');
  await expect(removeButton(page)).toHaveCount(1);
  await page.evaluate(() => {
    const original = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key: string) {
      if (key === 'capacitor-storage_ai.apiKey') {
        throw new Error('blocked');
      }
      original.call(this, key);
    };
  });
  await removeButton(page).click();
  await alert(page).locator('button').filter({ hasText: strings.ai.remove.confirm }).click();
  await expect(toast(page)).toHaveText(strings.ai.remove.failed);
  await expect(removeButton(page)).toHaveCount(1);
  await expect(shownPage(page).locator('ion-radio[value="own-key"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  expect(await stored(page, BACKEND_KEY)).toBe('own-key');
  expect(await stored(page, CONNECTION_KEY)).not.toBeNull();
});
