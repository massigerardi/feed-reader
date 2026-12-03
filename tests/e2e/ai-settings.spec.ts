/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: the page clock starts within 72 hours of them,
// so their articles are still analyzed (MAX_ANALYSIS_AGE_MS).
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';
const GAZZETTA = 'https://fixtures.local/rss2-italian-country.xml';
const GAZZETTA_TITLES = [
  'Una nuova app per i treni regionali',
  'Derby di domenica: il match finisce in parità',
  'Il consiglio comunale approva il bilancio',
];
const BACKEND_KEY = 'CapacitorStorage.ai.backend';
const CONNECTION_KEY = 'CapacitorStorage.ai.connection';

const CONNECTION = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: false,
};

type Seed = { backend?: string; connection?: boolean; consent?: boolean };

// Stores analysis settings once, before the app first loads.
async function seed(page: Page, { backend, connection = false, consent = false }: Seed) {
  await page.addInitScript(
    ({ storedBackend, storedConnection, withConsent }) => {
      if (sessionStorage.getItem('seeded') !== null) {
        return;
      }
      sessionStorage.setItem('seeded', '1');
      if (storedBackend !== undefined) {
        localStorage.setItem('CapacitorStorage.ai.backend', storedBackend);
      }
      if (storedConnection !== null) {
        localStorage.setItem('CapacitorStorage.ai.connection', storedConnection);
      }
      if (withConsent) {
        localStorage.setItem('capacitor-storage_ai.consent', '1');
      }
    },
    {
      storedBackend: backend,
      storedConnection: connection ? JSON.stringify(CONNECTION) : null,
      withConsent: consent,
    },
  );
}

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
// Ionic keeps the pages it has shown in the DOM; only the one on screen is visible.
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const gear = (page: Page) =>
  page.getByRole('button', { name: strings.common.settings }).filter({ visible: true });
const backButton = (page: Page) =>
  shownPage(page).locator('ion-back-button').filter({ visible: true });
const aiEntry = (page: Page) =>
  shownPage(page).locator('ion-item').filter({ hasText: strings.settings.ai });
const aiNote = (page: Page) => aiEntry(page).locator('ion-note');
const radio = (page: Page, value: 'none' | 'own-key') =>
  shownPage(page).locator(`ion-radio[value="${value}"]`);
const slot = (page: Page) => page.locator('.analysis-status').filter({ visible: true });
const alerts = (page: Page) => page.locator('ion-alert');
const toast = (page: Page) => page.locator('ion-toast');

async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

const TAB_TITLES = { list: strings.app.name, feeds: strings.feeds.title };

async function openTab(page: Page, tab: keyof typeof TAB_TITLES) {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(pageTitle(page)).toHaveText([TAB_TITLES[tab]]);
}

async function openSettings(page: Page) {
  await gear(page).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(pageTitle(page)).toHaveText([strings.settings.title]);
}

async function openAiAnalysis(page: Page) {
  await aiEntry(page).click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await expect(pageTitle(page)).toHaveText([strings.ai.title]);
}

// Back, then waits until the page it returns to is the only one shown.
async function goBack(page: Page, title: string) {
  await backButton(page).click();
  await expect(pageTitle(page)).toHaveText([title]);
}

// The checked option, and the group still named by its header: Ionic re-renders the group on every
// value change, so the name must survive switches, returns and direct loads.
async function expectChecked(page: Page, value: 'none' | 'own-key') {
  const other = value === 'none' ? 'own-key' : 'none';
  await expect(shownPage(page).locator('ion-radio-group')).toHaveAccessibleName(
    strings.ai.backend.header,
  );
  await expect(radio(page, value)).toHaveAttribute('aria-checked', 'true');
  await expect(radio(page, other)).toHaveAttribute('aria-checked', 'false');
}

const stored = (page: Page, key: string) =>
  page.evaluate((name) => localStorage.getItem(name), key);

async function recordedCalls(page: Page): Promise<{ title: string }[][]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake.ai.calls') ?? '[]'));
}

test('Settings opens with AI analysis first, and its page lists No AI then Own API key with their helpers', async ({
  page,
}) => {
  await page.goto('/list');
  await openSettings(page);
  await expect(shownPage(page).locator('ion-list-header').first()).toHaveText(strings.settings.ai);
  await expect(aiEntry(page).locator('ion-icon[slot="start"][aria-hidden="true"]')).toHaveCount(1);
  // A fresh profile: No AI.
  await expect(aiNote(page)).toHaveText(strings.settings.aiOff);
  await expect(aiNote(page)).toHaveCSS('font-size', '14px');
  const box = await aiEntry(page).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(48);

  await openAiAnalysis(page);
  await expect(page.locator('ion-tab-bar')).toBeHidden();
  await expect(shownPage(page).locator('ion-list-header')).toHaveText([
    strings.ai.backend.header,
    strings.ai.disclosure.sectionTitle,
  ]);
  await expect(
    shownPage(page).getByRole('radiogroup', { name: strings.ai.backend.header }),
  ).toBeVisible();
  await expect(shownPage(page).locator('ion-radio')).toHaveCount(2);
  await expect(shownPage(page).locator('.ai-backend-name')).toHaveText(['No AI', 'Own API key']);
  await expect(shownPage(page).locator('.ai-backend-help')).toHaveText([
    'Plain reader. No articles are sent to an AI provider. No cost.',
    'Article titles, links and feed country codes are sent to the provider you choose. The provider bills your key.',
  ]);
  await expectChecked(page, 'none');
  for (const value of ['none', 'own-key'] as const) {
    const radioBox = await radio(page, value).boundingBox();
    expect(radioBox?.height).toBeGreaterThanOrEqual(48);
  }

  await goBack(page, strings.settings.title);
  await expect(page).toHaveURL(/\/settings$/);
  await goBack(page, strings.app.name);
  await expect(page).toHaveURL(/\/list$/);
});

for (const [name, seeded] of [
  ['an unrecognised backend', { backend: 'garbage' }],
  ['own-key with no saved connection', { backend: 'own-key', consent: true }],
] as const) {
  test(`${name} reads as No AI`, async ({ page }) => {
    await seed(page, seeded);
    await page.goto('/list');
    await openSettings(page);
    await expect(aiNote(page)).toHaveText(strings.settings.aiOff);
    await openAiAnalysis(page);
    await expectChecked(page, 'none');
    // The stored value is left as it was.
    expect(await stored(page, BACKEND_KEY)).toBe(seeded.backend);
  });
}

test('with a saved connection the switch applies at once both ways, keeping the connection', async ({
  page,
}) => {
  await seed(page, { backend: 'own-key', connection: true, consent: true });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await expect.poll(() => recordedCalls(page)).toHaveLength(1);
  await openTab(page, 'list');
  await openSettings(page);
  await expect(aiNote(page)).toHaveText(strings.ai.providers.compatible);
  await openAiAnalysis(page);
  await expectChecked(page, 'own-key');

  await radio(page, 'none').click();
  await expectChecked(page, 'none');
  await expect.poll(() => stored(page, BACKEND_KEY)).toBe('none');
  expect(await stored(page, CONNECTION_KEY)).toBe(JSON.stringify(CONNECTION));
  await expect(alerts(page)).toHaveCount(0);

  // Off: the Settings note says so, a new feed's articles are not sent and the List tab has no slot.
  await goBack(page, strings.settings.title);
  await expect(aiNote(page)).toHaveText(strings.settings.aiOff);
  await goBack(page, strings.app.name);
  await expect(page).toHaveURL(/\/list$/);
  await addFeed(page, GAZZETTA);
  await openTab(page, 'list');
  await expect(page.locator('.reading-row').filter({ visible: true })).toHaveCount(5);
  await expect(slot(page)).toHaveCount(0);
  expect(await recordedCalls(page)).toHaveLength(1);

  // Back on, with no confirmation: the pending articles are analyzed.
  await openSettings(page);
  await openAiAnalysis(page);
  await expectChecked(page, 'none');
  await radio(page, 'own-key').click();
  await expectChecked(page, 'own-key');
  await expect(alerts(page)).toHaveCount(0);
  await expect.poll(() => stored(page, BACKEND_KEY)).toBe('own-key');
  await expect.poll(() => recordedCalls(page)).toHaveLength(2);
  const batches = (await recordedCalls(page)).map((batch) => batch.map((item) => item.title));
  expect(batches[0]).toEqual([CUP, PARK]);
  expect(batches[1]).toEqual(GAZZETTA_TITLES);
  expect(await stored(page, CONNECTION_KEY)).toBe(JSON.stringify(CONNECTION));
  await goBack(page, strings.settings.title);
  await expect(aiNote(page)).toHaveText(strings.ai.providers.compatible);
});

test('without a saved connection, Own API key opens the connect page and stores nothing', async ({
  page,
}) => {
  await page.goto('/list');
  await openSettings(page);
  await openAiAnalysis(page);
  await expectChecked(page, 'none');
  await radio(page, 'own-key').click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await expect(pageTitle(page)).toHaveText([strings.ai.connect.title]);
  expect(await stored(page, BACKEND_KEY)).toBeNull();

  // After agreeing comes the connect form, with no Test key that can only fail.
  await shownPage(page).getByRole('button', { name: strings.ai.disclosure.agree }).click();
  await expect(shownPage(page).locator('.ai-connect-form ion-radio')).toHaveCount(3);
  await expect(shownPage(page).locator('ion-button')).toHaveCount(0);
  await expect(shownPage(page).locator('ion-input')).toHaveCount(0);
  expect(await stored(page, BACKEND_KEY)).toBeNull();

  await goBack(page, strings.ai.title);
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await expectChecked(page, 'none');
  expect(await stored(page, BACKEND_KEY)).toBeNull();
});

test('choosing the option already checked writes nothing and starts no run', async ({ page }) => {
  await seed(page, { backend: 'own-key', connection: true, consent: true });
  await page.goto('/list');
  await openSettings(page);
  await openAiAnalysis(page);
  await expectChecked(page, 'own-key');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as unknown as { backendWrites: number }).backendWrites = 0;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'CapacitorStorage.ai.backend') {
        (window as unknown as { backendWrites: number }).backendWrites += 1;
      }
      original.call(this, key, value);
    };
  });
  await radio(page, 'own-key').click();
  await page.waitForTimeout(300);
  await expectChecked(page, 'own-key');
  expect(
    await page.evaluate(() => (window as unknown as { backendWrites: number }).backendWrites),
  ).toBe(0);
  expect(await stored(page, BACKEND_KEY)).toBe('own-key');
  expect(await recordedCalls(page)).toEqual([]);
});

test('a failed write puts the previous choice back and says so', async ({ page }) => {
  await seed(page, { backend: 'own-key', connection: true, consent: true });
  await page.goto('/list');
  await openSettings(page);
  await openAiAnalysis(page);
  await expectChecked(page, 'own-key');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'CapacitorStorage.ai.backend') {
        throw new Error('QuotaExceededError');
      }
      original.call(this, key, value);
    };
  });
  await radio(page, 'none').click();
  await expect(toast(page)).toHaveText(strings.ai.saveFailed);
  await expectChecked(page, 'own-key');
  expect(await stored(page, BACKEND_KEY)).toBe('own-key');
});

test('the Settings note reads Paused while analysis is stopped', async ({ page }) => {
  // Own API key and a connection, but no consent on this phone.
  await seed(page, { backend: 'own-key', connection: true });
  await page.goto('/list');
  await openSettings(page);
  await expect(aiNote(page)).toHaveText(strings.settings.aiPaused);
  await openAiAnalysis(page);
  await expectChecked(page, 'own-key');
});

test('both helpers wrap in full at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/settings/ai');
  await expect(pageTitle(page)).toHaveText([strings.ai.title]);
  await expectChecked(page, 'none');
  const helpers = shownPage(page).locator('.ai-backend-help');
  await expect(helpers).toHaveCount(2);
  for (const helper of await helpers.all()) {
    const fit = await helper.evaluate((el) => ({
      fits: el.scrollWidth <= el.clientWidth,
      overflow: getComputedStyle(el).textOverflow,
      // The radio's own label box, which Ionic cuts with an ellipsis by default.
      label: (() => {
        const wrapper = el.closest('ion-radio')?.shadowRoot?.querySelector('[part="label"]');
        if (!(wrapper instanceof HTMLElement)) {
          return null;
        }
        const style = getComputedStyle(wrapper);
        return {
          fits: wrapper.scrollWidth <= wrapper.clientWidth,
          overflow: style.textOverflow,
          whiteSpace: style.whiteSpace,
        };
      })(),
    }));
    expect(fit.fits).toBe(true);
    expect(fit.overflow).not.toBe('ellipsis');
    expect(fit.label).toEqual({ fits: true, overflow: 'clip', whiteSpace: 'normal' });
    // The whole helper is inside the page width.
    const box = await helper.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    expect(box?.height).toBeGreaterThan(20);
  }
});
