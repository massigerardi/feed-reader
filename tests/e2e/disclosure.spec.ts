/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const copy = strings.ai.disclosure;
// The disclosure from intro through terms, in the order both places show it (SET-07).
const DISCLOSURE = [
  copy.intro,
  copy.listHeader,
  copy.itemTitle,
  copy.itemLink,
  copy.itemCountry,
  copy.itemRef,
  copy.notSent,
  copy.linkNote,
  copy.when,
  copy.cost,
  copy.terms,
];

const CONNECTION = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: false,
};

// Stores a connection and consent once, before the app first loads, with the given backend.
async function seedConnection(page: Page, backend: 'own-key' | 'none') {
  await page.addInitScript(
    ({ storedBackend, storedConnection }) => {
      if (sessionStorage.getItem('seeded') !== null) {
        return;
      }
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('CapacitorStorage.ai.backend', storedBackend);
      localStorage.setItem('CapacitorStorage.ai.connection', storedConnection);
      localStorage.setItem('capacitor-storage_ai.consent', '1');
    },
    { storedBackend: backend, storedConnection: JSON.stringify(CONNECTION) },
  );
}

// Ionic keeps the pages it has shown in the DOM; only the one on screen is visible.
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const section = (page: Page) => shownPage(page).locator('.disclosure-section');
const block = (page: Page) => section(page).locator('.disclosure-block');
const lines = (page: Page) => block(page).locator('p, li');
const removeButton = (page: Page) =>
  shownPage(page).locator('ion-button').filter({ hasText: strings.ai.removeConnection.button });

const recordedCalls = (page: Page) => page.evaluate(() => localStorage.getItem('fake.ai.calls'));

async function openAiPage(page: Page) {
  await page.goto('/settings/ai');
  await expect(pageTitle(page)).toHaveText([strings.ai.title]);
}

async function expectDisclosureSection(page: Page) {
  await expect(section(page).locator('ion-list-header')).toHaveText(copy.sectionTitle);
  await expect(block(page)).toBeVisible();
  await expect(lines(page)).toHaveText(DISCLOSURE);
}

test('What is sent shows on a fresh profile with No AI, on the secondary-surface block', async ({
  page,
}) => {
  await openAiPage(page);
  await expect(shownPage(page).locator('ion-radio[value="none"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expectDisclosureSection(page);
  await expect(shownPage(page).locator('ion-list-header')).toHaveText([
    strings.ai.backend.header,
    copy.sectionTitle,
  ]);
  await expect(block(page)).toHaveCSS('border-radius', '8px');
  await expect(block(page)).toHaveCSS('padding', '16px');
  const pageBox = await shownPage(page).boundingBox();
  const blockBox = await block(page).boundingBox();
  expect(blockBox?.x).toBe(16);
  expect((blockBox?.x ?? 0) + (blockBox?.width ?? 0)).toBe((pageBox?.width ?? 0) - 16);
  expect(await recordedCalls(page)).toBeNull();
});

test('with a connection, What is sent follows Usage and the daily limit and sits above Remove API key', async ({
  page,
}) => {
  await seedConnection(page, 'own-key');
  await openAiPage(page);
  await expect(removeButton(page)).toBeVisible();
  await expectDisclosureSection(page);
  await expect(shownPage(page).locator('ion-list-header')).toHaveText([
    strings.ai.backend.header,
    strings.ai.usage.header,
    copy.sectionTitle,
  ]);
  const order: string[] = await shownPage(page)
    .locator('ion-content > *')
    .evaluateAll((sections) => sections.map((element) => element.className));
  expect(order.map((name) => name.split(' ').find((part) => part.startsWith('ai-')))).toEqual([
    'ai-analysis-list',
    'ai-analysis-list',
    'ai-limit',
    'ai-analysis-list',
    'ai-analysis-remove',
  ]);
  expect(order[3]).toContain('disclosure-section');
  const sectionBox = await section(page).boundingBox();
  const removeBox = await removeButton(page).boundingBox();
  expect(removeBox?.y).toBeGreaterThan((sectionBox?.y ?? 0) + (sectionBox?.height ?? 0));
});

test('What is sent shows with No AI while a connection is saved', async ({ page }) => {
  await seedConnection(page, 'none');
  await openAiPage(page);
  await expect(shownPage(page).locator('ion-radio[value="none"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(removeButton(page)).toBeVisible();
  await expectDisclosureSection(page);
});

test('every disclosure line wraps in full at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openAiPage(page);
  await expect(lines(page)).toHaveCount(DISCLOSURE.length);
  for (const line of await lines(page).all()) {
    await line.scrollIntoViewIfNeeded();
    const fit = await line.evaluate((el) => ({
      fitsWidth: el.scrollWidth <= el.clientWidth,
      fitsHeight: el.scrollHeight <= el.clientHeight,
      overflow: getComputedStyle(el).textOverflow,
      whiteSpace: getComputedStyle(el).whiteSpace,
    }));
    expect(fit).toEqual({
      fitsWidth: true,
      fitsHeight: true,
      overflow: 'clip',
      whiteSpace: 'normal',
    });
    const box = await line.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360 - 32);
    expect(box?.height).toBeGreaterThanOrEqual(24);
  }
  // The longest lines take more than one line of text.
  const when = await lines(page).filter({ hasText: copy.when }).boundingBox();
  expect(when?.height).toBeGreaterThan(24);
});

test('the consent step shows its heading, the same disclosure, then Agree and Not now; Not now stores and sends nothing', async ({
  page,
}) => {
  await page.goto('/settings/ai/connect');
  await expect(pageTitle(page)).toHaveText([strings.ai.connect.title]);
  const step = shownPage(page).locator('.ai-connect');
  await expect(step.locator('h2, p, li, ion-button')).toHaveText([
    copy.consentTitle,
    ...DISCLOSURE,
    copy.agree,
    copy.decline,
  ]);
  await expect(page.getByRole('heading', { name: copy.consentTitle })).toBeVisible();
  expect(await recordedCalls(page)).toBeNull();

  await shownPage(page).getByRole('button', { name: copy.decline }).click();
  await expect(page).toHaveURL(/\/list$/);
  expect(
    await page.evaluate(() => localStorage.getItem('capacitor-storage_ai.consent')),
  ).toBeNull();
  expect(await recordedCalls(page)).toBeNull();
});
