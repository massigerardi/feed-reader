import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { format, plural, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const EXAMPLE_DAILY_ROUTE = '**/__fixtures/rss2-utf8-content.xml';
const RDF = 'https://fixtures.local/rdf-rss1.xml';
// Its site has no reachable favicon.
const EXAMPLE_BLOG = 'https://fixtures.local/atom-xml-base.xml';
const MANY_ITEMS = 'https://fixtures.local/rss2-many-items.xml';
const FIXTURE = readFileSync(
  new URL('../../fixtures/feeds/rss2-utf8-content.xml', import.meta.url),
  'utf8',
);
const PARK = 'City council approves new park';
// Example Daily with one newer item on top (as in refresh.spec.ts).
const FIXTURE_WITH_BRIDGE = FIXTURE.replace(
  '<item>',
  `<item>
      <title>Bridge reopens after repairs</title>
      <link>https://fixtures.local/news/bridge</link>
      <guid isPermaLink="true">https://fixtures.local/news/bridge</guid>
      <pubDate>Tue, 06 Jan 2026 07:00:00 +0000</pubDate>
      <description>The river bridge is open again.</description>
    </item>
    <item>`,
);
// Example Daily with only its first item.
const ONE_ITEM = FIXTURE.replace(/<\/item>\s*<item>[\s\S]*<\/item>/, '</item>');

// Example Daily under another channel title.
const titled = (title: string, body = FIXTURE) =>
  body.replace('<title>Example Daily</title>', `<title>${title}</title>`);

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
// The Feeds tab's content holds the add FAB.
const feedsContent = (page: Page) => page.locator('ion-content:has(> ion-fab)');
const rows = (page: Page) => feedsContent(page).locator('ion-list ion-item');
const row = (page: Page, title: string) =>
  rows(page).filter({ has: page.locator('.feed-title', { hasText: title }) });
const rowTitles = (page: Page) => rows(page).locator('.feed-title');
const health = (page: Page, title: string) => row(page, title).locator('.feed-health');
// "Updated now" or "Updated 12 seconds ago": a fetch moments before.
const UPDATED_RECENTLY = new RegExp(
  `^${format(strings.feeds.row.updated, { time: '(now|\\d+ seconds? ago)' })}$`,
);
const count = (page: Page, title: string) => row(page, title).locator('ion-note');
const hiddenCount = (page: Page, title: string) => row(page, title).locator('.feed-row-hidden');
const readingRow = (page: Page, title: string) =>
  page.locator('.reading-row').filter({ hasText: title });
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions });
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const markAllItem = (page: Page) =>
  popover(page).locator('ion-item').filter({ hasText: strings.readingList.markAllRead });
const toast = (page: Page) => page.locator('ion-toast');

// Serves `body` for https://fixtures.local/<file>.
async function serve(page: Page, file: string, body: string) {
  await page.route(`**/__fixtures/${file}`, (route) =>
    route.fulfill({ body, contentType: 'application/xml' }),
  );
}

// Adds a feed from the Feeds tab, where the add-feed sheet lands.
async function addFeed(page: Page, url: string) {
  await openFeeds(page);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openList(page: Page) {
  await page.locator('ion-tab-button[tab="list"]').click();
  await expect(page).toHaveURL(/\/list$/);
}

async function openFeeds(page: Page) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
}

// Pulls the Feeds tab's content down with the mouse, far enough to start a refresh, and waits for
// the refresher to complete (as in refresh.spec.ts).
async function pull(page: Page) {
  const content = feedsContent(page);
  const refresher = content.locator('ion-refresher');
  await expect(content.locator('xpath=..')).not.toHaveClass(/ion-page-(hidden|invisible)/);
  await expect(refresher).toHaveClass(/refresher-native/);
  await refresher.evaluate((element) => {
    const events: string[] = [];
    (window as unknown as { refresherEvents: string[] }).refresherEvents = events;
    element.addEventListener('ionRefresh', () => events.push('refresh'), { once: true });
    element.addEventListener(
      'ionPullEnd',
      (event) => events.push(`end:${(event as CustomEvent<{ reason: string }>).detail.reason}`),
      { once: true },
    );
  });
  const box = await content.boundingBox();
  if (box === null) {
    throw new Error('The content is not on screen');
  }
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 440, { steps: 20 });
  await page.mouse.up();
  const events = () =>
    page.evaluate(() => (window as unknown as { refresherEvents: string[] }).refresherEvents);
  await expect.poll(events, { timeout: 15_000 }).toEqual(['refresh', 'end:complete']);
  await expect(refresher).not.toHaveClass(/refresher-refreshing/);
}

test('each feed shows its favicon or the generic icon, its title and its unread count', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await addFeed(page, RDF);
  await addFeed(page, EXAMPLE_BLOG);

  await expect(rowTitles(page)).toHaveText(['Example Blog', 'Example Daily', 'RDF Science Notes']);
  for (const title of ['Example Daily', 'RDF Science Notes']) {
    await expect(row(page, title).locator('img.feed-favicon')).toHaveAttribute(
      'src',
      /^data:image\//,
    );
    await expect(row(page, title).locator('img.feed-favicon')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(count(page, title)).toHaveText('2');
    await expect(count(page, title)).toHaveAttribute('slot', 'end');
    await expect(count(page, title)).toHaveAttribute('aria-hidden', 'true');
    await expect(hiddenCount(page, title)).toHaveText('2 unread');
  }
  const blog = 'Example Blog';
  await expect(row(page, blog).locator('img')).toHaveCount(0);
  await expect(row(page, blog).locator('ion-icon[slot="start"]')).toHaveCount(1);
  await expect(count(page, blog)).toHaveText('2');

  // Plain medium text: no badge, not the accent colour.
  await expect(feedsContent(page).locator('ion-badge')).toHaveCount(0);
  const note = count(page, 'Example Daily');
  await expect(note).toHaveClass(/\bion-color-medium\b/);
  const colors = await note.evaluate((element) => {
    const style = getComputedStyle(document.documentElement);
    const rgb = (hex: string) =>
      `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.trim().slice(i, i + 2), 16)).join(', ')})`;
    return {
      note: getComputedStyle(element).color,
      size: getComputedStyle(element).fontSize,
      medium: rgb(style.getPropertyValue('--ion-color-medium')),
      primary: rgb(style.getPropertyValue('--ion-color-primary')),
    };
  });
  expect(colors.note).toBe(colors.medium);
  expect(colors.note).not.toBe(colors.primary);
  expect(colors.size).toBe('14px');
});

test('the count follows reading on the List tab', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await expect(count(page, 'Example Daily')).toHaveText('2');

  await openList(page);
  await readingRow(page, PARK).locator('button.reading-row-hit').click();
  await expect(page.locator('.reader-title')).toHaveText(PARK);
  await page.locator('ion-back-button').click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(page.locator('.reader-title')).toHaveCount(0);
  await openFeeds(page);
  await expect(count(page, 'Example Daily')).toHaveText('1');
  await expect(hiddenCount(page, 'Example Daily')).toHaveText('1 unread');
  await expect(hiddenCount(page, 'Example Daily')).toHaveText(plural(strings.feeds.row.unread, 1));

  await openList(page);
  await menuButton(page).click();
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await markAllItem(page).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(toast(page)).toBeVisible();
  await openFeeds(page);
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(feedsContent(page).locator('ion-note')).toHaveCount(0);
  await expect(feedsContent(page).locator('.feed-row-hidden')).toHaveCount(0);
});

test('a pull on the Feeds tab raises the count of the feed with a new article', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await addFeed(page, RDF);
  await expect(count(page, 'Example Daily')).toHaveText('2');

  await page.route(EXAMPLE_DAILY_ROUTE, (route) =>
    route.fulfill({ body: FIXTURE_WITH_BRIDGE, contentType: 'application/xml' }),
  );
  await pull(page);
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(count(page, 'Example Daily')).toHaveText('3');
  await expect(hiddenCount(page, 'Example Daily')).toHaveText('3 unread');
  await expect(count(page, 'RDF Science Notes')).toHaveText('2');
});

test('counts are exact and grouped, never truncated', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, MANY_ITEMS);
  await expect(count(page, 'Many Items Weekly')).toHaveText('2,000');
  await expect(feedsContent(page).getByText('2,000 unread')).toHaveCount(1);
  await expect(hiddenCount(page, 'Many Items Weekly')).toHaveText(
    plural(strings.feeds.row.unread, 2000),
  );
});

test('two feeds with the same title are two rows with their own counts', async ({ page }) => {
  await serve(page, 'same-two.xml', FIXTURE);
  await serve(page, 'same-one.xml', ONE_ITEM);
  await page.goto('/feeds');
  await addFeed(page, 'https://fixtures.local/same-two.xml');
  await addFeed(page, 'https://fixtures.local/same-one.xml');

  await expect(rowTitles(page)).toHaveText(['Example Daily', 'Example Daily']);
  // Same title: the first added (lower id) comes first.
  await expect(rows(page).locator('ion-note')).toHaveText(['2', '1']);
  await expect(rows(page).locator('.feed-row-hidden')).toHaveText(['2 unread', '1 unread']);
});

test('feeds are listed by title, ignoring case, also after a reload', async ({ page }) => {
  await serve(page, 'beta.xml', titled('beta'));
  await serve(page, 'alpha.xml', titled('Alpha'));
  await page.goto('/feeds');
  await addFeed(page, 'https://fixtures.local/beta.xml');
  await addFeed(page, 'https://fixtures.local/alpha.xml');

  await expect(rowTitles(page)).toHaveText(['Alpha', 'beta']);
  await page.reload();
  await expect(rowTitles(page)).toHaveText(['Alpha', 'beta']);
});

test('a long title stays on one line with an ellipsis, and its count stays visible', async ({
  page,
}) => {
  const long =
    'An extraordinarily long feed title that cannot possibly fit on the row of a phone screen';
  await serve(page, 'long.xml', titled(long));
  await serve(page, 'short.xml', titled('Short', ONE_ITEM));
  await page.goto('/feeds');
  await addFeed(page, 'https://fixtures.local/long.xml');
  await addFeed(page, 'https://fixtures.local/short.xml');

  const label = row(page, long).locator('.feed-title');
  await expect(label).toHaveCSS('text-overflow', 'ellipsis');
  await expect(label).toHaveCSS('white-space', 'nowrap');
  expect(await label.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await expect(health(page, long)).toHaveCSS('white-space', 'nowrap');
  const longBox = await row(page, long).boundingBox();
  const shortBox = await row(page, 'Short').boundingBox();
  expect(longBox?.height).toBe(shortBox?.height);
  expect(longBox?.height).toBeGreaterThanOrEqual(72);

  await expect(count(page, long)).toHaveText('2');
  await expect(count(page, long)).toBeVisible();
  await expect(count(page, long)).toBeInViewport({ ratio: 1 });
  await expect(count(page, 'Short')).toHaveText('1');
});

test('a new feed reads Updated, and a failed refresh marks only its own row until it recovers', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await addFeed(page, RDF);
  for (const title of ['Example Daily', 'RDF Science Notes']) {
    await expect(health(page, title)).toHaveText(UPDATED_RECENTLY);
    await expect(health(page, title)).toHaveCSS('font-size', '14px');
    await expect(health(page, title).locator('ion-icon')).toHaveCount(0);
  }

  await page.route(EXAMPLE_DAILY_ROUTE, (route) => route.abort());
  await pull(page);
  const failed = health(page, 'Example Daily');
  await expect(failed).toHaveText(strings.feeds.row.failed);
  const icon = failed.locator('ion-icon');
  await expect(icon).toHaveCount(1);
  await expect(icon).toHaveClass(/\bion-color-danger\b/);
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
  await expect(icon).toHaveCSS('font-size', '16px');
  const colors = await failed.evaluate((element) => {
    const style = getComputedStyle(document.documentElement);
    const rgb = (hex: string) =>
      `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.trim().slice(i, i + 2), 16)).join(', ')})`;
    return {
      text: getComputedStyle(element).color,
      danger: rgb(style.getPropertyValue('--ion-color-danger')),
    };
  });
  expect(colors.text).toBe(colors.danger);
  await expect(health(page, 'RDF Science Notes')).toHaveText(UPDATED_RECENTLY);
  await expect(health(page, 'RDF Science Notes').locator('ion-icon')).toHaveCount(0);
  // The count stays as it was.
  await expect(count(page, 'Example Daily')).toHaveText('2');

  await page.unroute(EXAMPLE_DAILY_ROUTE);
  await pull(page);
  await expect(health(page, 'Example Daily')).toHaveText(UPDATED_RECENTLY);
  await expect(health(page, 'Example Daily').locator('ion-icon')).toHaveCount(0);
  await expect(health(page, 'RDF Science Notes')).toHaveText(UPDATED_RECENTLY);
});

test('a feed with no new articles for 31 days says so', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await expect(health(page, 'Example Daily')).toHaveText(UPDATED_RECENTLY);

  // 31 days and an hour later. The reload refreshes the feed automatically, and its fixture brings
  // no new article.
  await page.clock.setFixedTime(Date.now() + 31 * 86_400_000 + 3_600_000);
  await page.reload();
  const stale = health(page, 'Example Daily');
  await expect(stale).toHaveText(plural(strings.feeds.row.stale, 31));
  await expect(stale).toHaveText('No new articles in 31 days');
  const icon = stale.locator('ion-icon');
  await expect(icon).toHaveClass(/\bion-color-medium\b/);
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
  await expect(count(page, 'Example Daily')).toHaveText('2');
});
