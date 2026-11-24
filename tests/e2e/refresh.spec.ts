import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { plural, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const FIXTURE_ROUTE = '**/__fixtures/rss2-utf8-content.xml';
const FIXTURE = readFileSync(
  new URL('../../fixtures/feeds/rss2-utf8-content.xml', import.meta.url),
  'utf8',
);
const EXAMPLE_TITLES = ['Local team wins the cup', 'City council approves new park'];
const BRIDGE = 'Bridge reopens after repairs';
// The fixture with one newer item on top.
const FIXTURE_WITH_BRIDGE = FIXTURE.replace(
  '<item>',
  `<item>
      <title>${BRIDGE}</title>
      <link>https://fixtures.local/news/bridge</link>
      <guid isPermaLink="true">https://fixtures.local/news/bridge</guid>
      <pubDate>Tue, 06 Jan 2026 07:00:00 +0000</pubDate>
      <description>The river bridge is open again.</description>
    </item>
    <item>`,
);

// Any alert/confirm/prompt fails the test, and so does a request to a host other than the dev
// server. Every fixture request is recorded.
let dialogs: string[] = [];
let foreignRequests: string[] = [];
let fixtureRequests: string[] = [];
test.beforeEach(({ page }) => {
  dialogs = [];
  foreignRequests = [];
  fixtureRequests = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') {
      foreignRequests.push(request.url());
    }
    if (url.pathname.startsWith('/__fixtures/')) {
      fixtureRequests.push(url.pathname);
    }
  });
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const titles = (page: Page) => page.locator('.reading-row-title');
const toast = (page: Page) => page.locator('ion-toast');
const toastMessage = (page: Page) => toast(page).locator('.toast-message');
const toastView = (page: Page) => toast(page).getByRole('button', { name: strings.common.view });
// Each tab's IonContent: the Feeds tab's holds the add FAB.
const tabContent = (page: Page, tab: 'list' | 'feeds') =>
  page.locator(tab === 'feeds' ? 'ion-content:has(> ion-fab)' : 'ion-content:not(:has(> ion-fab))');
// The progress bar in a tab page's own header, not in the add-feed sheet's.
const headerBar = (page: Page, tab: 'list' | 'feeds') =>
  tabContent(page, tab).locator('xpath=..').locator(':scope > ion-header ion-progress-bar');

const STAMP_KEY = 'CapacitorStorage.refresh.lastSuccessAt';
const MINUTE = 60 * 1000;

// The time of the last completed refresh, as Preferences stores it in the browser.
const readStamp = (page: Page) => page.evaluate((key) => localStorage.getItem(key), STAMP_KEY);

async function setStamp(page: Page, ago: number) {
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [STAMP_KEY, String(Date.now() - ago)],
  );
}

// What the app sees as a resume in the browser: the page becoming visible again.
async function resume(page: Page) {
  expect(await page.evaluate(() => document.visibilityState)).toBe('visible');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

// Opens the app on the Feeds tab and waits for the first launch's automatic refresh (no stamp
// yet, no feeds) to record its time, so it cannot overlap what the test does next.
async function start(page: Page) {
  await page.goto('/feeds');
  await expect.poll(() => readStamp(page)).not.toBeNull();
}

// Holds every request to the fixture until `release` is called, then serves `body`.
function holdFixture(page: Page, body: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const routed = page.route(FIXTURE_ROUTE, async (route) => {
    await held;
    await route.fulfill({ body, contentType: 'application/xml' });
  });
  return { routed, release: () => release() };
}

// Lets the page settle after a check that should do nothing visible.
const settle = (page: Page) => page.waitForTimeout(1500);

// Adds a feed from the Feeds tab, where the add-feed sheet lands.
async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openList(page: Page) {
  await page.locator('ion-tab-button[tab="list"]').click();
  await expect(page).toHaveURL(/\/list$/);
}

// Pulls the tab's content down with the mouse, far enough to start a refresh, and waits for the
// refresher to start refreshing and then complete.
async function pull(page: Page, tab: 'list' | 'feeds') {
  const content = tabContent(page, tab);
  const refresher = content.locator('ion-refresher');
  // Right after a tab switch the other tab's page is still on screen, and a page just shown sets
  // up its md refresher gesture asynchronously.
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
  // ionPullEnd with reason "complete" follows the refresher's complete().
  await expect.poll(events, { timeout: 15_000 }).toEqual(['refresh', 'end:complete']);
  await expect(refresher).not.toHaveClass(/refresher-refreshing/);
}

test('a pull on the List tab adds the new articles and says how many', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);

  await page.route(FIXTURE_ROUTE, (route) =>
    route.fulfill({ body: FIXTURE_WITH_BRIDGE, contentType: 'application/xml' }),
  );
  fixtureRequests = [];
  await pull(page, 'list');

  await expect(titles(page)).toHaveText([BRIDGE, ...EXAMPLE_TITLES]);
  await expect(toastMessage(page)).toHaveText('1 new article');
  await expect(toastMessage(page)).toHaveText(plural(strings.refresh.newArticles, 1));
  await expect(toastView(page)).toHaveCount(0);
  expect(fixtureRequests).toEqual(['/__fixtures/rss2-utf8-content.xml']);

  // Nothing new: the refresher completes without a toast. The hook shows its toast before the
  // refresher completes, so none can follow.
  await expect(toast(page)).toHaveCount(0, { timeout: 10_000 });
  await pull(page, 'list');
  await expect(toast(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText([BRIDGE, ...EXAMPLE_TITLES]);
});

test('a pull while offline fetches nothing and says so', async ({ page, context }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);

  await context.setOffline(true);
  fixtureRequests = [];
  await pull(page, 'list');

  await expect(toastMessage(page)).toHaveText(
    "You're offline. Connect to the internet to check for new articles.",
  );
  await expect(toastMessage(page)).toHaveText(strings.refresh.offline);
  await expect(toastView(page)).toHaveCount(0);
  expect(fixtureRequests).toEqual([]);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
});

test('a failed feed gets a toast whose View opens the Feeds tab', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);

  await page.route(FIXTURE_ROUTE, (route) => route.abort());
  await pull(page, 'list');

  await expect(toastMessage(page)).toHaveText('1 feed failed to update');
  await expect(toastView(page)).toBeVisible();
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  await toastView(page).click();
  await expect(page).toHaveURL(/\/feeds$/);

  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
});

test('a pull on the Feeds tab refreshes every feed too', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await expect(page).toHaveURL(/\/feeds$/);

  await page.route(FIXTURE_ROUTE, (route) =>
    route.fulfill({ body: FIXTURE_WITH_BRIDGE, contentType: 'application/xml' }),
  );
  await pull(page, 'feeds');
  await expect(toastMessage(page)).toHaveText('1 new article');

  await openList(page);
  await expect(titles(page)).toHaveText([BRIDGE, ...EXAMPLE_TITLES]);
});

test('a pull with no feeds completes without a toast, on both tabs', async ({ page }) => {
  await page.goto('/list');
  await expect(page.getByText(strings.emptyStates.firstRun.heading)).toBeVisible();
  await pull(page, 'list');
  await expect(toast(page)).toHaveCount(0);

  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await pull(page, 'feeds');
  await expect(toast(page)).toHaveCount(0);
  expect(fixtureRequests).toEqual([]);
});

test('opening the app with data over 15 minutes old refreshes it, with a header progress bar', async ({
  page,
}) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  const fixture = holdFixture(page, FIXTURE_WITH_BRIDGE);
  await fixture.routed;
  await setStamp(page, 16 * MINUTE);
  fixtureRequests = [];
  await page.goto('/list');

  await expect(headerBar(page, 'list')).toBeVisible();
  // The list stays on screen and usable while the refresh runs.
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  fixture.release();

  await expect(titles(page)).toHaveText([BRIDGE, ...EXAMPLE_TITLES]);
  await expect(toastMessage(page)).toHaveText('1 new article');
  await expect(headerBar(page, 'list')).toHaveCount(0);
  expect(fixtureRequests).toEqual(['/__fixtures/rss2-utf8-content.xml']);
});

test('opening the app with data under 15 minutes old leaves it alone', async ({ page }) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  await page.route(FIXTURE_ROUTE, (route) =>
    route.fulfill({ body: FIXTURE_WITH_BRIDGE, contentType: 'application/xml' }),
  );
  await setStamp(page, 14 * MINUTE);
  fixtureRequests = [];
  await page.goto('/list');

  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  await settle(page);
  expect(fixtureRequests).toEqual([]);
  await expect(headerBar(page, 'list')).toHaveCount(0);
  await expect(toast(page)).toHaveCount(0);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
});

test('a resume runs the same 15-minute check', async ({ page }) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  await page.route(FIXTURE_ROUTE, (route) =>
    route.fulfill({ body: FIXTURE_WITH_BRIDGE, contentType: 'application/xml' }),
  );

  await setStamp(page, 16 * MINUTE);
  fixtureRequests = [];
  await resume(page);
  await expect(titles(page)).toHaveText([BRIDGE, ...EXAMPLE_TITLES]);
  await expect(toastMessage(page)).toHaveText('1 new article');
  expect(fixtureRequests).toEqual(['/__fixtures/rss2-utf8-content.xml']);

  await expect(toast(page)).toHaveCount(0, { timeout: 10_000 });
  await setStamp(page, MINUTE);
  fixtureRequests = [];
  await resume(page);
  await settle(page);
  expect(fixtureRequests).toEqual([]);
  await expect(toast(page)).toHaveCount(0);
});

test('an automatic refresh while offline is silent and records nothing', async ({
  page,
  context,
}) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);

  await setStamp(page, 16 * MINUTE);
  const stamp = await readStamp(page);
  await context.setOffline(true);
  fixtureRequests = [];
  await resume(page);
  await settle(page);

  expect(fixtureRequests).toEqual([]);
  await expect(toast(page)).toHaveCount(0);
  await expect(headerBar(page, 'list')).toHaveCount(0);
  expect(await readStamp(page)).toBe(stamp);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
});

test('a completed pull records its time, even when the feed fails', async ({ page }) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  const recent = async () => Date.now() - Number(await readStamp(page));

  await setStamp(page, 10 * MINUTE);
  await pull(page, 'list');
  expect(await recent()).toBeGreaterThanOrEqual(0);
  expect(await recent()).toBeLessThan(MINUTE);

  await expect(toast(page)).toHaveCount(0, { timeout: 10_000 });
  await page.route(FIXTURE_ROUTE, (route) => route.abort());
  await setStamp(page, 10 * MINUTE);
  await pull(page, 'list');
  await expect(toastMessage(page)).toHaveText('1 feed failed to update');
  expect(await recent()).toBeGreaterThanOrEqual(0);
  expect(await recent()).toBeLessThan(MINUTE);
});

test('an automatic refresh with a failed feed gets the toast whose View opens the Feeds tab', async ({
  page,
}) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  await page.route(FIXTURE_ROUTE, (route) => route.abort());
  await setStamp(page, 16 * MINUTE);
  await page.goto('/list');

  await expect(toastMessage(page)).toHaveText('1 feed failed to update');
  await expect(toastView(page)).toBeVisible();
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  await toastView(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
});

test('the Feeds tab shows the header progress bar during an automatic refresh', async ({
  page,
}) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  const fixture = holdFixture(page, FIXTURE_WITH_BRIDGE);
  await fixture.routed;
  await setStamp(page, 16 * MINUTE);
  await page.goto('/feeds');

  await expect(headerBar(page, 'feeds')).toBeVisible();
  fixture.release();
  await expect(toastMessage(page)).toHaveText('1 new article');
  await expect(headerBar(page, 'feeds')).toHaveCount(0);
});

test('a pull shows no header progress bar', async ({ page }) => {
  await start(page);
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(titles(page)).toHaveText(EXAMPLE_TITLES);
  await page.route(FIXTURE_ROUTE, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({ body: FIXTURE_WITH_BRIDGE, contentType: 'application/xml' });
  });
  // Records whether a progress bar ever shows in any header during the pull.
  await page.evaluate(() => {
    const seen = window as unknown as { sawHeaderBar: boolean };
    seen.sawHeaderBar = false;
    new MutationObserver(() => {
      if (document.querySelector('ion-header ion-progress-bar') !== null) {
        seen.sawHeaderBar = true;
      }
    }).observe(document.body, { childList: true, subtree: true });
  });

  await pull(page, 'list');
  await expect(toastMessage(page)).toHaveText('1 new article');
  expect(
    await page.evaluate(() => (window as unknown as { sawHeaderBar: boolean }).sawHeaderBar),
  ).toBe(false);
  await expect(headerBar(page, 'list')).toHaveCount(0);
});

const MANY_ITEMS = 'https://fixtures.local/rss2-many-items.xml';
const MANY_ROUTE = '**/__fixtures/rss2-many-items.xml';
// The 2,000-item fixture with 3 newer items on top.
const MANY_PLUS_3 = readFileSync(
  new URL('../../fixtures/feeds/rss2-many-items.xml', import.meta.url),
  'utf8',
).replace(
  '<item>',
  `${[2003, 2002, 2001]
    .map(
      (n, i) => `<item>
      <title>Item ${n}</title>
      <link>https://fixtures.local/many/${n}</link>
      <guid isPermaLink="true">https://fixtures.local/many/${n}</guid>
      <pubDate>Wed, 26 Mar 2025 0${3 - i}:00:00 +0000</pubDate>
    </item>
    `,
    )
    .join('')}<item>`,
);

// The List tab's scroll position and the title of the row at the top of its viewport.
const listPosition = (page: Page) =>
  page.locator('ion-content:has(.reading-list)').evaluate(async (content) => {
    const scroller = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    const top = scroller.getBoundingClientRect().top + 1;
    const row = [...content.querySelectorAll('.reading-row')].find((element) => {
      const box = element.getBoundingClientRect();
      return box.top <= top && box.bottom > top;
    });
    return {
      title: row?.querySelector('.reading-row-title')?.textContent ?? null,
      scrollTop: scroller.scrollTop,
    };
  });

test('rows inserted above a scrolled list keep the rows on screen in place', async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  await addFeed(page, MANY_ITEMS);
  await openList(page);
  await expect(titles(page).first()).toHaveText('Item 2000');

  await page.locator('ion-content:has(.reading-list)').evaluate(async (content) => {
    const scroller = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    scroller.scrollTop = 30 * 112;
  });
  // Scrolled that far, the second page loads; wait for it, so only the refresh changes the rows.
  await expect(page.locator('.reading-list')).toHaveCSS('height', `${100 * 112}px`);
  await expect.poll(async () => (await listPosition(page)).title).toBe('Item 1970');
  const before = await listPosition(page);

  await page.route(MANY_ROUTE, (route) =>
    route.fulfill({ body: MANY_PLUS_3, contentType: 'application/xml' }),
  );
  await setStamp(page, 16 * MINUTE);
  await resume(page);
  await expect(toastMessage(page)).toHaveText('3 new articles', { timeout: 30_000 });
  await expect(headerBar(page, 'list')).toHaveCount(0);

  expect(await listPosition(page)).toEqual({
    title: before.title,
    scrollTop: before.scrollTop + 3 * 112,
  });
  await page.locator('ion-content:has(.reading-list)').evaluate(async (content) => {
    const scroller = await (
      content as unknown as { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    scroller.scrollTop = 0;
  });
  await expect(titles(page).first()).toHaveText('Item 2003');
});
