import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: the page clock starts within 72 hours of them,
// so their articles are still analyzed (MAX_ANALYSIS_AGE_MS).
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';

// A feed long enough to scroll, served in place of a fixture.
const MANY_FEED = 'https://fixtures.local/status-many.xml';
const MANY_COUNT = 30;
const manyTitle = (i: number) => `Story number ${String(i).padStart(2, '0')}`;
const MANY_BODY = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Many Stories</title>
    <link>https://fixtures.local/</link>
    <description>Enough rows to scroll.</description>
${Array.from(
  { length: MANY_COUNT },
  (_, i) => `    <item>
      <title>${manyTitle(i)}</title>
      <link>https://fixtures.local/many/${i}</link>
      <guid>many-${i}</guid>
      <pubDate>${new Date(Date.UTC(2026, 0, 7, 9, 0) - i * 60_000).toUTCString()}</pubDate>
    </item>`,
).join('\n')}
  </channel>
</rss>`;

const CONNECTION = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: false,
};

type Seed = { consent?: boolean; mode?: string; on?: boolean };

// Stores analysis settings before the app loads: the backend, a keyless connection, this phone's
// consent record and the dev fake's mode.
async function seed(page: Page, { consent = true, mode, on = true }: Seed = {}) {
  await page.addInitScript(
    ({ connection, withConsent, fakeMode, turnOn }) => {
      if (sessionStorage.getItem('seeded') !== null) {
        return;
      }
      sessionStorage.setItem('seeded', '1');
      if (turnOn) {
        localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
        localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
      }
      if (withConsent) {
        localStorage.setItem('capacitor-storage_ai.consent', '1');
      }
      if (fakeMode !== undefined) {
        localStorage.setItem('fake.ai.mode', fakeMode);
      }
    },
    { connection: CONNECTION, withConsent: consent, fakeMode: mode, turnOn: on },
  );
}

async function turnOnNow(page: Page, mode?: string) {
  await page.evaluate(
    ({ connection, fakeMode }) => {
      localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
      localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
      localStorage.setItem('capacitor-storage_ai.consent', '1');
      if (fakeMode !== undefined) {
        localStorage.setItem('fake.ai.mode', fakeMode);
      }
    },
    { connection: CONNECTION, fakeMode: mode },
  );
}

const setMode = (page: Page, mode: string) =>
  page.evaluate((value) => localStorage.setItem('fake.ai.mode', value), mode);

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
  await page.route('**/__fixtures/status-many.xml', (route) =>
    route.fulfill({ body: MANY_BODY, contentType: 'application/xml' }),
  );
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const row = (page: Page, title: string) => rows(page).filter({ hasText: title });
const tag = (page: Page, title: string) => row(page, title).locator('.reading-row-category');
const tags = (page: Page) => rows(page).locator('.reading-row-category > [aria-hidden="true"]');
const slot = (page: Page) => page.locator('.analysis-status').filter({ visible: true });
const readerCategory = (page: Page) => page.locator('.reader-category').filter({ visible: true });
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const backButton = (page: Page) => page.locator('ion-back-button').filter({ visible: true });
const readerBack = (page: Page) =>
  page.locator('.reader-page ion-back-button').filter({ visible: true });

async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openTab(page: Page, tab: 'list' | 'saved' | 'feeds') {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
}

async function resume(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

async function recordedCalls(page: Page): Promise<{ title: string }[][]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake.ai.calls') ?? '[]'));
}

async function queryDatabase(page: Page, query: string): Promise<unknown[][]> {
  return page.evaluate(async (text) => {
    const path = '/src/services/database.ts';
    const { appDatabase } = await import(/* @vite-ignore */ path);
    const db = await appDatabase();
    return (await db.session.client(text, [], 'all')).rows;
  }, query);
}

// The List tab's scroll element.
const scroller = (page: Page) =>
  page.locator('ion-content:has(.reading-list)').filter({ visible: true });

async function scrollListTo(page: Page, top: number) {
  await scroller(page).evaluate(async (content, y) => {
    const element = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    element.scrollTop = y;
  }, top);
}

test('a rejected key shows one slot with Check key on the lists only, until a key test passes', async ({
  page,
}) => {
  await seed(page, { mode: 'auth' });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(slot(page)).toHaveCount(1);
  await expect(slot(page)).toHaveAttribute('role', 'status');
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.auth);
  await expect(slot(page).locator('ion-button')).toHaveText(strings.aiStatus.checkKey);
  // Rows carry no pending or failed label, and no tag before a stored result.
  await expect(tags(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
  for (const title of [CUP, PARK]) {
    await expect(tag(page, title)).toBeEmpty();
  }
  expect(await recordedCalls(page)).toHaveLength(1);
  const box = await slot(page).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(48);

  // A feed's own list shows it too; Saved and Feeds never do.
  await openTab(page, 'saved');
  await expect(slot(page)).toHaveCount(0);
  await openTab(page, 'feeds');
  await expect(slot(page)).toHaveCount(0);
  await page.locator('.feed-row-hit').first().click();
  await expect(page).toHaveURL(/\/feeds\/\d+$/);
  await expect(slot(page)).toHaveText(new RegExp(strings.aiStatus.auth));

  // The pause survives a reload: nothing more is sent.
  await page.goto('/list');
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.auth);
  await resume(page);
  await page.waitForTimeout(300);
  expect(await recordedCalls(page)).toHaveLength(1);

  // Check key opens the consent step, already agreed, with its key test. A failing test changes
  // nothing; a passing one clears the pause and analysis resumes.
  await slot(page).locator('ion-button').click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  const testButton = page.getByRole('button', { name: strings.ai.test.button });
  await testButton.click();
  await expect(page.getByRole('alert')).toHaveText(strings.ai.test.errors.auth);
  await setMode(page, 'ok');
  await testButton.click();
  await expect(page.locator('.ai-connect-result')).toHaveText(strings.ai.test.ok);
  await backButton(page).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(tag(page, CUP)).toContainText(strings.categoriesShort.sport);
  await expect(tag(page, PARK)).toContainText(strings.categoriesShort.politics);
  // Idle: no slot.
  await expect(slot(page)).toHaveCount(0);
  // The provider never saw the key test as an article.
  const batches = (await recordedCalls(page)).map((batch) => batch.map((item) => item.title));
  expect(batches.at(-1)).toEqual([CUP, PARK]);
});

test('without consent on this phone, the exact banner shows and Review opens the consent step; nothing is sent before Agree', async ({
  page,
}) => {
  await seed(page, { consent: false });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(
    'Analysis paused: agree again to what is sent from this phone.',
  );
  await expect(slot(page).locator('ion-button')).toHaveText('Review');
  await resume(page);
  await page.waitForTimeout(300);
  expect(await recordedCalls(page)).toEqual([]);
  expect(await queryDatabase(page, 'SELECT count(*) FROM analysis_state')).toEqual([[0]]);

  await slot(page).locator('ion-button').click();
  await expect(page).toHaveURL(/\/settings\/ai\/connect$/);
  await expect(
    page.getByRole('heading', { name: strings.ai.disclosure.consentTitle }),
  ).toBeVisible();
  await expect(page.getByText(strings.ai.disclosure.itemLink)).toBeVisible();
  expect(await recordedCalls(page)).toEqual([]);

  // Not now leaves without storing anything.
  await page.getByRole('button', { name: strings.ai.disclosure.decline }).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.consent);
  expect(await recordedCalls(page)).toEqual([]);

  await slot(page).locator('ion-button').click();
  await page.getByRole('button', { name: strings.ai.disclosure.agree }).click();
  await expect(page.getByRole('button', { name: strings.ai.test.button })).toBeVisible();
  await backButton(page).click();
  await expect(tag(page, CUP)).toContainText(strings.categoriesShort.sport);
  await expect(slot(page)).toHaveCount(0);
  expect(await recordedCalls(page)).toHaveLength(1);
});

test('the analyzing count shows on a scrolled list, and the rows on screen stay put as the slot comes and goes', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, MANY_FEED);
  await openTab(page, 'list');
  await expect(row(page, manyTitle(0))).toBeVisible();
  await scrollListTo(page, 600);
  const anchor = row(page, manyTitle(8));
  await expect(anchor).toBeVisible();
  const top = async () => (await anchor.boundingBox())?.y ?? Number.NaN;
  const before = await top();

  await turnOnNow(page, 'slow');
  await resume(page);
  await expect(slot(page)).toHaveText(`Analyzing articles · ${MANY_COUNT} left`);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  await expect(slot(page)).toHaveText(`Analyzing articles · ${MANY_COUNT - 8} left`);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);

  // The slot leaves when the run ends; the rows stay put again.
  await expect(slot(page)).toHaveCount(0, { timeout: 20_000 });
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  await expect(tag(page, manyTitle(8))).toContainText(strings.categoriesShort.other);
});

test('the open reader shows Waiting for a category, then the category in place', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await row(page, CUP).locator('button.reading-row-hit').click();
  await expect(readerTitle(page)).toHaveText(CUP);
  // AI off and no category: no line.
  await expect(readerCategory(page)).toHaveCount(0);
  // The page has finished sliding in and its extraction has settled.
  await expect(page.locator('.reader-notice').filter({ visible: true })).toBeVisible();
  const body = page.locator('.reader-column > div').filter({ visible: true }).last();
  const y = async () => (await body.boundingBox())?.y;
  await expect
    .poll(async () => {
      const first = await y();
      await page.waitForTimeout(200);
      return first === (await y());
    })
    .toBe(true);

  await turnOnNow(page, 'slow');
  await resume(page);
  await expect(readerCategory(page)).toHaveText(strings.reader.category.pending);
  const before = await y();
  await expect(readerCategory(page).locator('span[aria-hidden="true"]')).toHaveText(
    strings.categories.sport,
  );
  expect(await y()).toBe(before);
  // Plain text: nothing to tap, no retry.
  await expect(readerCategory(page).locator('button, ion-button, a')).toHaveCount(0);
});

test('a refused article shows Not categorized after 3 attempts, with no retry and no list pause', async ({
  page,
}) => {
  await seed(page, { mode: 'refused' });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  const attempts = () =>
    queryDatabase(page, 'SELECT attempts FROM analysis_state ORDER BY article_id');
  await expect.poll(attempts).toEqual([[1], [1]]);

  await page.clock.fastForward('05:00');
  await expect.poll(attempts).toEqual([[2], [2]]);
  await page.clock.fastForward('02:00:00');
  await expect.poll(attempts).toEqual([[3], [3]]);
  expect(await recordedCalls(page)).toHaveLength(4);

  await expect(slot(page)).toHaveCount(0);
  await expect(tags(page)).toHaveCount(0);
  await row(page, CUP).locator('button.reading-row-hit').click();
  await expect(readerCategory(page)).toHaveText(strings.reader.category.failed);
  await expect(readerCategory(page).locator('button, ion-button, a')).toHaveCount(0);
  await backButton(page).click();
  await expect(slot(page)).toHaveCount(0);
});

// The top of a row on screen, once two reads 200ms apart agree (a page transition may be running).
async function settledTop(page: Page, title: string): Promise<number> {
  const read = async () => (await row(page, title).boundingBox())?.y ?? Number.NaN;
  let last = Number.NaN;
  await expect
    .poll(async () => {
      const first = await read();
      await page.waitForTimeout(200);
      last = await read();
      return Math.abs(first - last) < 0.5;
    })
    .toBe(true);
  return last;
}

async function readerRoundTrip(page: Page, title: string) {
  await row(page, title).locator('button.reading-row-hit').click();
  await expect(readerTitle(page)).toHaveText(title);
  await readerBack(page).click();
  await expect(readerTitle(page)).toHaveCount(0);
}

test('a scrolled list with a status slot keeps its rows through tab switches and reader trips', async ({
  page,
}) => {
  await seed(page, { mode: 'auth' });
  await page.goto('/feeds');
  await addFeed(page, MANY_FEED);
  await openTab(page, 'list');
  await expect(slot(page)).toHaveCount(1);
  await scrollListTo(page, 600);
  const anchor = manyTitle(8);
  const before = await settledTop(page, anchor);

  for (let i = 0; i < 3; i += 1) {
    await openTab(page, 'saved');
    await openTab(page, 'list');
    expect(Math.abs((await settledTop(page, anchor)) - before)).toBeLessThanOrEqual(1);
    await readerRoundTrip(page, anchor);
    await expect(page).toHaveURL(/\/list$/);
    expect(Math.abs((await settledTop(page, anchor)) - before)).toBeLessThanOrEqual(1);
  }

  // A feed's own list too.
  await openTab(page, 'feeds');
  await page.locator('.feed-row-hit').first().click();
  await expect(page).toHaveURL(/\/feeds\/\d+$/);
  await expect(slot(page)).toHaveCount(1);
  await scrollListTo(page, 600);
  const feedBefore = await settledTop(page, anchor);
  for (let i = 0; i < 2; i += 1) {
    await readerRoundTrip(page, anchor);
    await expect(page).toHaveURL(/\/feeds\/\d+$/);
    expect(Math.abs((await settledTop(page, anchor)) - feedBefore)).toBeLessThanOrEqual(1);
  }
});

test('a slot that leaves while the reader is open leaves the rows where they were', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, MANY_FEED);
  await openTab(page, 'list');
  await expect(row(page, manyTitle(0))).toBeVisible();
  await scrollListTo(page, 600);
  await turnOnNow(page, 'slow');
  await resume(page);
  await expect(slot(page)).toContainText('Analyzing articles');
  const anchor = manyTitle(8);
  const before = await settledTop(page, anchor);

  await row(page, anchor).locator('button.reading-row-hit').click();
  await expect(readerTitle(page)).toHaveText(anchor);
  await expect
    .poll(() => queryDatabase(page, 'SELECT count(*) FROM article_classification'), {
      timeout: 20_000,
    })
    .toEqual([[MANY_COUNT]]);
  await backButton(page).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(slot(page)).toHaveCount(0);
  expect(Math.abs((await settledTop(page, anchor)) - before)).toBeLessThanOrEqual(1);
});
