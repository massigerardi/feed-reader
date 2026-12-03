import { expect, type Page, test } from '@playwright/test';
import { CATEGORY_KEYS } from '../../src/core/analysis/categories';
import { strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: the page clock starts within 72 hours of them,
// so their articles are still analyzed (MAX_ANALYSIS_AGE_MS).
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
// Published 08:30 and 10:00 on the same day, so the cup is the newer one.
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';
const LONG_FEED = 'https://fixtures.local/long-source.xml';
const LONG_SOURCE =
  'The Extremely Long Name of a Regional Evening Newspaper and Its Weekly Supplements';
const LONG_TITLE = 'Council elects a new mayor after a long night of counting';
const PLAIN_TITLE = 'Rain expected over the weekend';
const LONG_FEED_BODY = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${LONG_SOURCE}</title>
    <link>https://fixtures.local/</link>
    <description>A feed with a very long name.</description>
    <item>
      <title>${LONG_TITLE}</title>
      <link>https://fixtures.local/long/mayor</link>
      <guid>long-mayor</guid>
      <pubDate>Wed, 07 Jan 2026 09:00:00 +0000</pubDate>
    </item>
    <item>
      <title>${PLAIN_TITLE}</title>
      <link>https://fixtures.local/long/rain</link>
      <guid>long-rain</guid>
      <pubDate>Wed, 07 Jan 2026 08:00:00 +0000</pubDate>
    </item>
  </channel>
</rss>`;

// What turns analysis on in the browser dev mode: the stored backend and connection, and this
// phone's consent record in secure storage (its web build keeps it in localStorage).
const CONNECTION = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: false,
};

async function turnOnAnalysis(page: Page, { consent = true } = {}) {
  await page.addInitScript(
    ({ connection, withConsent }) => {
      localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
      localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
      if (withConsent) {
        localStorage.setItem('capacitor-storage_ai.consent', '1');
      }
    },
    { connection: CONNECTION, withConsent: consent },
  );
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
  await page.route('**/__fixtures/long-source.xml', (route) =>
    route.fulfill({ body: LONG_FEED_BODY, contentType: 'application/xml' }),
  );
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
// Ionic keeps the pages of every visited tab in the DOM; only the one on screen is visible.
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const row = (page: Page, title: string) => rows(page).filter({ hasText: title });
const titles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const tag = (page: Page, title: string) => row(page, title).locator('.reading-row-category');
const tags = (page: Page) => rows(page).locator('.reading-row-category > [aria-hidden="true"]');
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const backButton = (page: Page) => page.locator('ion-back-button').filter({ visible: true });
const statusSlot = (page: Page) => page.locator('.analysis-status').filter({ visible: true });
const readerCategory = (page: Page) => page.locator('.reader-category').filter({ visible: true });
const saveButton = (page: Page) =>
  page.locator('.reader-footer-save').filter({ visible: true }).locator('button');

const TAB_TITLES = {
  list: strings.app.name,
  saved: strings.tabs.saved,
  feeds: strings.feeds.title,
};

async function openTab(page: Page, tab: keyof typeof TAB_TITLES) {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(
    page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden) ion-header ion-title'),
  ).toHaveText([TAB_TITLES[tab]]);
}

async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

// The app coming back to the foreground: in the browser, the page becoming visible again.
async function resume(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

type RecordedArticle = Record<string, string>;

// Every batch the dev fake provider received, in order.
async function recordedCalls(page: Page): Promise<RecordedArticle[][]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake.ai.calls') ?? '[]'));
}

// Runs a statement on the app's own browser database, through the connection the app uses: 'all'
// returns the rows, 'run' writes and persists.
async function queryDatabase(
  page: Page,
  query: string,
  method: 'all' | 'run' = 'all',
): Promise<unknown[][]> {
  return page.evaluate(
    async ({ text, how }) => {
      const path = '/src/services/database.ts';
      const { appDatabase } = await import(/* @vite-ignore */ path);
      const db = await appDatabase();
      return (await db.session.client(text, [], how)).rows;
    },
    { text: query, how: method },
  );
}

// Each visible row's title and its top edge on screen.
async function positions(page: Page) {
  return Promise.all(
    (await rows(page).all()).map(async (element) => ({
      title: await element.locator('.reading-row-title').textContent(),
      top: (await element.boundingBox())?.y,
    })),
  );
}

test.describe('with analysis on', () => {
  test.beforeEach(async ({ page }) => {
    await turnOnAnalysis(page);
  });

  test('categorizes every article once, newest first, sending only ref, title and link', async ({
    page,
  }) => {
    await page.goto('/feeds');
    await addFeed(page, EXAMPLE_DAILY);
    await openTab(page, 'list');
    await expect(titles(page)).toHaveText([CUP, PARK]);
    // Adding the feed asked for a run: the tags arrive without a reload, and only once stored.
    await expect(tag(page, CUP).locator('[aria-hidden="true"]')).toHaveText(
      strings.categoriesShort.sport,
    );
    await expect(tag(page, PARK).locator('[aria-hidden="true"]')).toHaveText(
      strings.categoriesShort.politics,
    );
    await expect(statusSlot(page)).toHaveCount(0);

    const calls = await recordedCalls(page);
    expect(calls).toHaveLength(1);
    expect(calls[0].map((article) => article.title)).toEqual([CUP, PARK]);
    for (const article of calls[0]) {
      expect(Object.keys(article).sort()).toEqual(['link', 'ref', 'title']);
      expect(article.ref).toMatch(/^[0-9a-f]{8}$/);
    }
    expect(calls[0].map((article) => article.link)).toEqual([
      'https://fixtures.local/news/cup',
      'https://fixtures.local/news/park',
    ]);

    // Exactly one stored result per article, each a key of the taxonomy.
    const stored = await queryDatabase(
      page,
      'SELECT a.title, c.category_key, c.provider_id, c.model_id, c.source_country FROM articles a JOIN article_classification c ON c.article_id = a.id ORDER BY a.id',
    );
    expect(stored).toEqual([
      [PARK, 'politics', 'compatible', 'local-model', null],
      [CUP, 'sport', 'compatible', 'local-model', null],
    ]);
    for (const [, key] of stored) {
      expect(CATEGORY_KEYS).toContain(key);
    }
    expect(await queryDatabase(page, 'SELECT count(*) FROM articles')).toEqual([[2]]);

    // Stored, so they show after a reload and nothing is sent again.
    await page.reload();
    await expect(titles(page)).toHaveText([CUP, PARK]);
    await expect(tag(page, CUP)).toContainText(strings.categoriesShort.sport);
    await expect(tag(page, PARK)).toContainText(strings.categoriesShort.politics);
    await page.reload();
    await expect(tag(page, CUP)).toContainText(strings.categoriesShort.sport);
    await resume(page);
    await expect.poll(() => recordedCalls(page)).toHaveLength(1);
  });

  test('a categorized, saved row keeps its 112px and fits its tag at 360px', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/feeds');
    // Off while the feed is added, so its rows stay uncategorized until the resume below.
    await page.evaluate(() => localStorage.setItem('CapacitorStorage.ai.backend', 'none'));
    await addFeed(page, LONG_FEED);
    await openTab(page, 'list');
    await expect(titles(page)).toHaveText([LONG_TITLE, PLAIN_TITLE]);

    // Uncategorized: an empty slot with no width.
    const slot = tag(page, LONG_TITLE);
    await expect(slot).toBeEmpty();
    expect(await slot.evaluate((element) => element.getBoundingClientRect().width)).toBe(0);

    await page.evaluate(() => localStorage.setItem('CapacitorStorage.ai.backend', 'own-key'));
    await resume(page);
    await expect(slot.locator('[aria-hidden="true"]')).toHaveText(strings.categoriesShort.politics);
    await expect(tag(page, PLAIN_TITLE).locator('[aria-hidden="true"]')).toHaveText(
      strings.categoriesShort.other,
    );

    // Saved (and so read) through the reader.
    await row(page, LONG_TITLE).locator('button.reading-row-hit').click();
    await expect(readerTitle(page)).toHaveText(LONG_TITLE);
    await saveButton(page).click();
    await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'true');
    await backButton(page).click();
    await expect(page).toHaveURL(/\/list$/);
    await expect(page.locator('.reader-page')).toHaveCount(0);

    const target = row(page, LONG_TITLE);
    await expect(target.locator('.reading-row-saved')).toBeVisible();
    expect((await target.boundingBox())?.height).toBe(112);
    const meta = target.locator('.reading-row-meta');
    const box = async (selector: string) => {
      const found = await meta.locator(selector).boundingBox();
      if (found === null) {
        throw new Error(`${selector} is not laid out`);
      }
      return found;
    };
    const source = await box('.reading-row-source');
    const time = await box('.reading-row-time');
    const bookmark = await box('.reading-row-saved');
    const category = await box('.reading-row-category');
    const rowBox = await target.boundingBox();
    // In order along the line, without overlap, and inside the row's padding.
    expect(source.x + source.width).toBeLessThanOrEqual(time.x);
    expect(time.x + time.width).toBeLessThanOrEqual(bookmark.x);
    expect(bookmark.x + bookmark.width).toBeLessThanOrEqual(category.x);
    expect(category.x + category.width).toBeLessThanOrEqual(
      (rowBox?.x ?? 0) + (rowBox?.width ?? 0) - 16,
    );
    expect(source.width).toBeGreaterThanOrEqual(40);
    expect(category.height).toBe(20);
    // The tag is laid out as specified and not dimmed on the read row.
    const tagBox = meta.locator('.reading-row-category');
    await expect(tagBox).toHaveCSS('border-radius', '4px');
    await expect(tagBox).toHaveCSS('padding-left', '4px');
    await expect(tagBox).toHaveCSS('margin-inline-start', '8px');
    await expect(tagBox).toHaveCSS('font-size', '14px');
    await expect(tagBox).toHaveCSS('opacity', '1');
    // The visible time is the narrow form; the row's name has the long one and the full category.
    await expect(meta.locator('.reading-row-time > [aria-hidden="true"]')).toHaveText(/^\S+ ago$/);
    const longTime = await meta.locator('.reading-row-time > .reading-row-hidden').textContent();
    await expect(target.locator('.reading-row-hit')).toHaveAccessibleName(
      `${LONG_TITLE} ${LONG_SOURCE} · ${longTime} ${strings.categories.politics} ${strings.readingList.row.saved} ${strings.readingList.row.read}`,
    );
    await page.screenshot({ path: testInfo.outputPath('row-tag-360.png') });

    // The tag shows in Saved and in the feed's own list too.
    await openTab(page, 'saved');
    await expect(tag(page, LONG_TITLE)).toContainText(strings.categoriesShort.politics);
    await openTab(page, 'feeds');
    await page.locator('ion-item').filter({ hasText: LONG_SOURCE }).first().click();
    await expect(page).toHaveURL(/\/feeds\/\d+$/);
    await expect(tag(page, LONG_TITLE)).toContainText(strings.categoriesShort.politics);
    await expect(tag(page, PLAIN_TITLE)).toContainText(strings.categoriesShort.other);
  });

  test('the full category name is in the row name for the two-part categories', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('fake.ai.mode', 'auth'));
    await page.goto('/feeds');
    await addFeed(page, EXAMPLE_DAILY);
    await openTab(page, 'list');
    // Stand in for a stored result the fake never gives, once its run has stopped on the
    // rejected key without storing anything.
    await expect(statusSlot(page)).toContainText(strings.aiStatus.auth);
    await queryDatabase(
      page,
      `INSERT INTO article_classification (article_id, category_key, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at)
         SELECT id, 'entertainment', 'compatible', 'local-model', 1, 1, 0 FROM articles WHERE title = '${CUP}'`,
      'run',
    );
    await page.reload();
    await expect(tag(page, CUP).locator('[aria-hidden="true"]')).toHaveText(
      strings.categoriesShort.entertainment,
    );
    await expect(row(page, CUP).locator('.reading-row-hit')).toHaveAccessibleName(
      new RegExp(`${strings.categories.entertainment}$`),
    );
  });

  test('a stored music result shows the Music tag', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fake.ai.mode', 'auth'));
    await page.goto('/feeds');
    await addFeed(page, EXAMPLE_DAILY);
    await openTab(page, 'list');
    // Stand in for a stored result the fake never gives, once its run has stopped on the
    // rejected key without storing anything.
    await expect(statusSlot(page)).toContainText(strings.aiStatus.auth);
    await queryDatabase(
      page,
      `INSERT INTO article_classification (article_id, category_key, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at)
         SELECT id, 'music', 'compatible', 'local-model', 1, 1, 0 FROM articles WHERE title = '${CUP}'`,
      'run',
    );
    await page.reload();
    await expect(tag(page, CUP).locator('[aria-hidden="true"]')).toHaveText('Music');
    await expect(row(page, CUP).locator('.reading-row-hit')).toHaveAccessibleName(/Music$/);
  });
});

test('sends nothing without this phone consent record, and shows no tag', async ({ page }) => {
  await turnOnAnalysis(page, { consent: false });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await resume(page);
  await page.reload();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await resume(page);
  // Give a run the time it would take, then check nothing was sent or stored.
  await page.waitForTimeout(500);
  expect(await recordedCalls(page)).toEqual([]);
  await expect(tags(page)).toHaveCount(0);
  expect(await queryDatabase(page, 'SELECT count(*) FROM analysis_state')).toEqual([[0]]);
});

test('sends nothing with analysis off, and shows no tag', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await resume(page);
  await page.reload();
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await page.waitForTimeout(500);
  expect(await recordedCalls(page)).toEqual([]);
  await expect(tags(page)).toHaveCount(0);
  await expect(rows(page).locator('.reading-row-category:empty')).toHaveCount(2);
});

test('the next resume after adding a feed with analysis off tags its rows in place, and the reader shows each category', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(tags(page)).toHaveCount(0);
  const before = await positions(page);

  // Analysis turned on by its stored settings: the next resume categorizes the pending rows,
  // which carry no pending label and do not move.
  await page.evaluate((connection) => {
    localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
    localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
    localStorage.setItem('capacitor-storage_ai.consent', '1');
  }, CONNECTION);
  await resume(page);
  await expect(tag(page, CUP)).toContainText(strings.categoriesShort.sport);
  await expect(tag(page, PARK)).toContainText(strings.categoriesShort.politics);
  await expect(statusSlot(page)).toHaveCount(0);
  // With AI on the header gains the category chip row (LIST-06); at the top of the list the rows
  // move down with the header by exactly its height, and not against each other (A-8).
  const chipRow = page.locator('.category-chips-toolbar').filter({ visible: true });
  await expect(chipRow).toBeVisible();
  const chipRowHeight = (await chipRow.boundingBox())?.height ?? 0;
  expect(chipRowHeight).toBe(56);
  expect(await positions(page)).toEqual(
    before.map(({ title, top }) => ({ title, top: (top ?? 0) + chipRowHeight })),
  );

  for (const [title, key] of [
    [CUP, 'sport'],
    [PARK, 'politics'],
  ] as const) {
    await row(page, title).locator('button.reading-row-hit').click();
    await expect(readerTitle(page)).toHaveText(title);
    await expect(readerCategory(page).locator('span[aria-hidden="true"]')).toHaveText(
      strings.categories[key],
    );
    await expect(readerCategory(page).locator('.reader-category-hidden')).toHaveText(
      `Category: ${strings.categories[key]}`,
    );
    await expect(readerCategory(page).locator('ion-icon')).toHaveAttribute('aria-hidden', 'true');
    await backButton(page).click();
    await expect(page).toHaveURL(/\/list$/);
  }
});

test('going back online tags the pending rows without a reload', async ({ page, context }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(titles(page)).toHaveText([CUP, PARK]);

  // The browser stand-in for secure storage loads its web code on first use, which fails offline,
  // so it is loaded first, as the app on a device would have it.
  await page.evaluate(async () => {
    const path = '/src/platform/secretStore.ts';
    await (await import(/* @vite-ignore */ path)).readDeviceConsent();
  });
  await context.setOffline(true);
  await page.evaluate((connection) => {
    localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
    localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
    localStorage.setItem('capacitor-storage_ai.consent', '1');
  }, CONNECTION);
  await resume(page);
  await expect(statusSlot(page)).toHaveText(strings.aiStatus.offline);
  expect(await recordedCalls(page)).toEqual([]);
  await expect(tags(page)).toHaveCount(0);

  await context.setOffline(false);
  await expect(tag(page, CUP)).toContainText(strings.categoriesShort.sport);
  await expect(tag(page, PARK)).toContainText(strings.categoriesShort.politics);
  await expect(statusSlot(page)).toHaveCount(0);
  expect(await recordedCalls(page)).toHaveLength(1);
});
