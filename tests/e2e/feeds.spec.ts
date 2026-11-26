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
// The ⋮ of the page on screen; the Feeds tab has one too, and stays mounted when hidden.
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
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

// Waits until the tab switch has shown the page titled `title` alone, so a ⋮ found next is not the
// previous page's (the Feeds tab has one too).
async function expectOnlyPageShown(page: Page, title: string) {
  await expect(page.locator('ion-header ion-title').filter({ visible: true })).toHaveText([title]);
}

async function openList(page: Page) {
  await page.locator('ion-tab-button[tab="list"]').click();
  await expect(page).toHaveURL(/\/list$/);
  await expectOnlyPageShown(page, strings.app.name);
}

async function openFeeds(page: Page) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expectOnlyPageShown(page, strings.feeds.title);
}

// Pulls the Feeds tab's content (or the given one) down with the mouse, far enough to start a
// refresh, and waits for the refresher to complete (as in refresh.spec.ts).
async function pull(page: Page, content = feedsContent(page)) {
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

// Browsing by feed (LIST-07). Ionic keeps the pages it has shown in the DOM; only the one on screen
// is visible.
const BLOG_HELLO = 'Hello world & friends';
const BLOG_UPDATED = 'Updated only';
const CUP = 'Local team wins the cup';
const READ = /\breading-row--read\b/;
const FEED_PATH = /\/feeds\/\d+$/;
const FEED_READER_PATH = /\/feeds\/\d+\/article\/\d+$/;
const rowButton = (page: Page, title: string) => row(page, title).locator('button.feed-row-hit');
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const listRows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const listRow = (page: Page, title: string) =>
  listRows(page).filter({ has: page.getByText(title, { exact: true }) });
const listTitles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const backButton = (page: Page) => page.locator('ion-back-button').filter({ visible: true });
const visibleMenuButton = (page: Page) => menuButton(page).filter({ visible: true });
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const footerHost = (page: Page, name: 'previous' | 'next') =>
  page.locator(`.reader-footer-${name}`).filter({ visible: true });
const footerButton = (page: Page, name: 'previous' | 'next') =>
  footerHost(page, name).locator('button');
const tabBar = (page: Page) => page.locator('ion-tab-bar');
const emptyState = (page: Page) => page.locator('.empty-state').filter({ visible: true });
const unreadOnlySwitch = (page: Page) =>
  popover(page).getByRole('switch', { name: strings.readingList.unreadOnly });

// Adds Example Daily and Example Blog, then opens the feed's list from the Feeds tab.
async function withTwoFeeds(page: Page, title: string) {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await addFeed(page, EXAMPLE_BLOG);
  await openFeed(page, title);
}

async function openFeed(page: Page, title: string) {
  await rowButton(page, title).click();
  await expect(page).toHaveURL(FEED_PATH);
  await expect(pageTitle(page)).toHaveText([title]);
}

// Opens the article from its row in the feed's list.
async function openArticle(page: Page, title: string) {
  await listRow(page, title).locator('button.reading-row-hit').click();
  await expect(page).toHaveURL(FEED_READER_PATH);
  await expect(readerTitle(page)).toHaveText([title]);
  // The transition is over once the list's page is hidden.
  await expect(backButton(page)).toHaveCount(1);
}

// Taps Next or Previous once its neighbour is known, and waits for the new article.
async function tapPage(page: Page, name: 'previous' | 'next', title: string) {
  await expect(footerHost(page, name).locator('ion-spinner')).toHaveCount(0);
  await expect(footerButton(page, name)).toBeEnabled();
  await footerHost(page, name).click();
  await expect(page).toHaveURL(FEED_READER_PATH);
  await expect(readerTitle(page)).toHaveText([title]);
}

async function expectAtEnd(page: Page, name: 'previous' | 'next') {
  await expect(footerHost(page, name).locator('ion-spinner')).toHaveCount(0);
  await expect(footerButton(page, name)).toBeDisabled();
}

// Opens ⋮, flips Unread only to `on` and closes the menu, which the switch leaves open.
async function setUnreadOnlyFromMenu(page: Page, on: boolean) {
  await visibleMenuButton(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked({ checked: !on });
  await unreadOnlySwitch(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked({ checked: on });
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
}

test('a tap on a feed opens its own articles under its title, with the tab bar', async ({
  page,
}) => {
  await withTwoFeeds(page, 'Example Blog');
  await expect(backButton(page)).toHaveCount(1);
  await expect(backButton(page)).toHaveAttribute('text', strings.common.back);
  await expect(visibleMenuButton(page)).toBeVisible();
  await expect(listTitles(page)).toHaveText([BLOG_HELLO, BLOG_UPDATED]);
  await expect(listRows(page).locator('.reading-row-source')).toHaveText([
    'Example Blog',
    'Example Blog',
  ]);
  await expect(tabBar(page)).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="feeds"]')).toHaveClass(/\btab-selected\b/);

  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await openFeed(page, 'Example Daily');
  await expect(listTitles(page)).toHaveText([CUP, PARK]);
  await expect(listRows(page).locator('.reading-row-source')).toHaveText([
    'Example Daily',
    'Example Daily',
  ]);
});

test('the reader opens over the feed list, and Back returns to it, then to the Feeds tab', async ({
  page,
}) => {
  await withTwoFeeds(page, 'Example Blog');
  const feedUrl = page.url();
  await openArticle(page, BLOG_HELLO);
  expect(page.url().startsWith(`${feedUrl}/article/`)).toBe(true);
  await expect(tabBar(page)).toBeHidden();

  await backButton(page).click();
  await expect(page).toHaveURL(feedUrl);
  await expect(page.locator('.reader-page')).toHaveCount(0);
  await expect(listTitles(page)).toHaveText([BLOG_HELLO, BLOG_UPDATED]);
  await expect(listRow(page, BLOG_HELLO)).toHaveClass(READ);
  await expect(tabBar(page)).toBeVisible();

  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(pageTitle(page)).toHaveText([strings.feeds.title]);
  await expect(count(page, 'Example Blog')).toHaveText('1');
});

test('Next and Previous walk only the feed, and stop at its ends', async ({ page }) => {
  await withTwoFeeds(page, 'Example Blog');
  const feedUrl = page.url();
  await openArticle(page, BLOG_HELLO);
  await expectAtEnd(page, 'previous');
  await tapPage(page, 'next', BLOG_UPDATED);
  expect(page.url().startsWith(`${feedUrl}/article/`)).toBe(true);
  // Example Daily's articles come next in All, but not in this feed's list.
  await expectAtEnd(page, 'next');
  await tapPage(page, 'previous', BLOG_HELLO);
  expect(page.url().startsWith(`${feedUrl}/article/`)).toBe(true);

  // Paging replaced the reader in history: one Back returns to the feed list.
  await backButton(page).click();
  await expect(page).toHaveURL(feedUrl);
  await expect(page.locator('.reader-page')).toHaveCount(0);
});

test('Mark all as read in a feed list marks only that feed, with Undo', async ({ page }) => {
  await withTwoFeeds(page, 'Example Blog');
  await visibleMenuButton(page).click();
  await expect(popover(page).getByRole('radio')).toHaveText([
    strings.readingList.newestFirst,
    strings.readingList.oldestFirst,
  ]);
  await expect(unreadOnlySwitch(page)).toHaveCount(1);
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await markAllItem(page).click();
  await expect(popover(page)).toHaveCount(0);
  for (const title of [BLOG_HELLO, BLOG_UPDATED]) {
    await expect(listRow(page, title)).toHaveClass(READ);
  }
  await expect(toast(page)).toContainText(plural(strings.readingList.markedAllRead, 2));
  await expect(toast(page).getByRole('button', { name: strings.common.undo })).toBeVisible();

  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(row(page, 'Example Blog').locator('ion-note')).toHaveCount(0);
  await expect(hiddenCount(page, 'Example Blog')).toHaveCount(0);
  await expect(count(page, 'Example Daily')).toHaveText('2');

  // The List tab still shows Example Daily's articles unread.
  await openList(page);
  await expect(pageTitle(page)).toHaveText([strings.app.name]);
  await expect(listRow(page, CUP)).not.toHaveClass(READ);
  await expect(listRow(page, PARK)).not.toHaveClass(READ);
  await expect(listRow(page, BLOG_HELLO)).toHaveClass(READ);
});

test('Undo in a feed list marks its articles unread again', async ({ page }) => {
  await withTwoFeeds(page, 'Example Blog');
  await visibleMenuButton(page).click();
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await markAllItem(page).click();
  await expect(listRow(page, BLOG_HELLO)).toHaveClass(READ);
  await toast(page).getByRole('button', { name: strings.common.undo }).click();
  for (const title of [BLOG_HELLO, BLOG_UPDATED]) {
    await expect(listRow(page, title)).not.toHaveClass(READ);
  }
  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(count(page, 'Example Blog')).toHaveText('2');
});

test('Unread only is shared with the List tab, and a read feed is All caught up', async ({
  page,
}) => {
  await withTwoFeeds(page, 'Example Blog');
  await setUnreadOnlyFromMenu(page, true);
  await visibleMenuButton(page).click();
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await markAllItem(page).click();
  // Wait for this menu to close: while it closes it still matches popover(page), so the List tab's
  // checks would pass on it and Escape would be pressed before that tab's menu has presented.
  await expect(popover(page)).toHaveCount(0);
  // Rows read in place stay, dimmed, until the list loads again (D-13).
  await expect(listRow(page, BLOG_HELLO)).toHaveClass(READ);
  await expect(page.locator('.empty-state')).toHaveCount(0);

  await openList(page);
  await expect(pageTitle(page)).toHaveText([strings.app.name]);
  await visibleMenuButton(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
  await expect(listTitles(page)).toHaveText([CUP, PARK]);

  // The Feeds tab returns to the feed list, which loads again on entry from another tab.
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(FEED_PATH);
  await expect(pageTitle(page)).toHaveText(['Example Blog']);
  await expect(listRows(page)).toHaveCount(0);
  const { allCaughtUp } = strings.emptyStates;
  await expect(emptyState(page).locator('h2')).toHaveText(allCaughtUp.heading);
  await expect(visibleMenuButton(page)).toBeVisible();
  await emptyState(page).getByRole('button', { name: allCaughtUp.showRead }).click();
  await expect(listTitles(page)).toHaveText([BLOG_HELLO, BLOG_UPDATED]);
  await visibleMenuButton(page).click();
  await expect(unreadOnlySwitch(page)).not.toBeChecked();
});

test('a pull in a feed list refreshes every feed', async ({ page }) => {
  await withTwoFeeds(page, 'Example Blog');
  await page.route(EXAMPLE_DAILY_ROUTE, (route) =>
    route.fulfill({ body: FIXTURE_WITH_BRIDGE, contentType: 'application/xml' }),
  );
  await pull(page, page.locator('ion-content:has(.reading-list)').filter({ visible: true }));
  await expect(page).toHaveURL(FEED_PATH);
  // The feed list still shows only its own articles.
  await expect(listTitles(page)).toHaveText([BLOG_HELLO, BLOG_UPDATED]);

  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(count(page, 'Example Daily')).toHaveText('3');
  await expect(count(page, 'Example Blog')).toHaveText('2');
});

for (const path of ['/feeds/999999', '/feeds/abc']) {
  test(`${path} shows Feed not found with Back, and no menu or rows`, async ({ page }) => {
    await page.goto('/feeds');
    await addFeed(page, EXAMPLE_DAILY);
    await page.goto(path);
    const { feedNotFound } = strings.emptyStates;
    await expect(emptyState(page).locator('h2')).toHaveText(feedNotFound.heading);
    await expect(emptyState(page).locator('p')).toHaveText(feedNotFound.body);
    await expect(backButton(page)).toHaveCount(1);
    await expect(menuButton(page)).toHaveCount(0);
    await expect(page.locator('.reading-row')).toHaveCount(0);
    await expect(page.getByText(strings.emptyStates.firstRun.heading)).toHaveCount(0);

    await backButton(page).click();
    await expect(page).toHaveURL(/\/feeds$/);
    await expect(rowTitles(page)).toHaveText(['Example Daily']);
  });
}

test('a reload in the reader keeps walking the feed in the stored order, and Back opens the feed', async ({
  page,
}) => {
  await withTwoFeeds(page, 'Example Daily');
  const feedUrl = page.url();
  await visibleMenuButton(page).click();
  await popover(page).getByRole('radio', { name: strings.readingList.oldestFirst }).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(listTitles(page)).toHaveText([PARK, CUP]);
  await openArticle(page, PARK);
  const readerUrl = page.url();

  await page.reload();
  await expect(page).toHaveURL(readerUrl);
  await expect(readerTitle(page)).toHaveText([PARK]);
  await tapPage(page, 'next', CUP);
  expect(page.url().startsWith(`${feedUrl}/article/`)).toBe(true);
  // Example Blog's newer articles follow in All, oldest first, but not in this feed's list.
  await expectAtEnd(page, 'next');

  await backButton(page).click();
  await expect(page).toHaveURL(feedUrl);
  await expect(pageTitle(page)).toHaveText(['Example Daily']);
  await expect(listTitles(page)).toHaveText([PARK, CUP]);
});

test('a long feed title stays on one line with an ellipsis in the feed list header', async ({
  page,
}) => {
  const long =
    'An extraordinarily long feed title that cannot possibly fit in the header of a phone screen';
  await serve(page, 'long.xml', titled(long));
  await page.goto('/feeds');
  await addFeed(page, 'https://fixtures.local/long.xml');
  await openFeed(page, long);
  const title = pageTitle(page).locator('.toolbar-title');
  await expect(title).toHaveCSS('white-space', 'nowrap');
  await expect(title).toHaveCSS('text-overflow', 'ellipsis');
  expect(await title.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  const box = await title.boundingBox();
  expect(box?.height).toBeLessThan(30);
});

test('a feed row is a native button inside the item, with a focus outline, and Enter opens it', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  const item = row(page, 'Example Daily');
  await expect(item).not.toHaveAttribute('button');
  const button = rowButton(page, 'Example Daily');
  await expect(button).toHaveAttribute('type', 'button');
  await expect(button).toHaveAccessibleName(/^Example Daily\b.*\b2 unread$/);
  for (const part of ['.feed-favicon', '.feed-title', '.feed-health', '.feed-unread-count']) {
    await expect(button.locator(part)).toHaveCount(1);
  }

  // Keyboard focus: Tab from the start of the page until the row's button has it.
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const focused = () => button.evaluate((element) => element === document.activeElement);
  for (let i = 0; i < 10 && !(await focused()); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(button).toBeFocused();
  expect(await button.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
  await expect(button).toHaveCSS('outline-style', 'solid');
  await expect(button).toHaveCSS('outline-width', '2px');

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(FEED_PATH);
  await expect(pageTitle(page)).toHaveText(['Example Daily']);
});
