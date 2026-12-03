import { expect, type Page, test } from '@playwright/test';
import { CATEGORY_KEYS } from '../../src/core/analysis/categories';
import { format, strings } from '../../src/ui/strings';

// The fixture feeds are dated 5 to 7 January 2026: tests on them start the page clock within 72
// hours of them, so their articles are still analyzed (MAX_ANALYSIS_AGE_MS). The feeds built here
// are dated from the real time instead, as row swipes do not work under the installed clock.
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';

// A feed the dev fake sorts into sport (3), politics, tech and other, newest first.
const CATEGORY_FEED = 'https://fixtures.local/categories.xml';
const SPORT_1 = 'Cup final draws a record crowd';
const POLITICS_1 = 'Parliament passes the budget';
const SPORT_2 = 'Football season opens today';
const TECH_1 = 'New phone app for trains';
const SPORT_3 = 'Match report from the league';
const OTHER_1 = 'Rain expected over the weekend';
const CATEGORY_TITLES = [SPORT_1, POLITICS_1, SPORT_2, TECH_1, SPORT_3, OTHER_1];
const SPORT_TITLES = [SPORT_1, SPORT_2, SPORT_3];

// Nine other articles, then one sport article oldest: with the slow fake, the sport result is
// saved in the second batch, about 3 s after the run starts.
const LATE_SPORT_FEED = 'https://fixtures.local/late-sport.xml';
const LATE_SPORT = 'Cup holders win again';
const LATE_TITLES = [...Array.from({ length: 9 }, (_, i) => `Weather note ${i + 1}`), LATE_SPORT];

function feedBody(name: string, titles: string[]): string {
  const newest = Date.now() - 60 * 60_000;
  const items = titles
    .map(
      (title, i) => `
    <item>
      <title>${title}</title>
      <link>https://fixtures.local/${name}/${i}</link>
      <guid>${name}-${i}</guid>
      <pubDate>${new Date(newest - i * 30 * 60_000).toUTCString()}</pubDate>
    </item>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${name}</title>
    <link>https://fixtures.local/</link>
    <description>Test feed.</description>${items}
  </channel>
</rss>`;
}

const CONNECTION = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: false,
};

// Turns analysis on in the browser dev mode on every load: backend, connection and consent.
async function turnOnAnalysis(page: Page) {
  await page.addInitScript((connection) => {
    localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
    localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
    localStorage.setItem('capacitor-storage_ai.consent', '1');
  }, CONNECTION);
}

let dialogs: string[] = [];
let foreignRequests: string[] = [];
test.beforeEach(async ({ page }) => {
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
  await page.route('**/__fixtures/categories.xml', (route) =>
    route.fulfill({
      body: feedBody('categories', CATEGORY_TITLES),
      contentType: 'application/xml',
    }),
  );
  await page.route('**/__fixtures/late-sport.xml', (route) =>
    route.fulfill({ body: feedBody('late', LATE_TITLES), contentType: 'application/xml' }),
  );
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const titles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const articleRow = (page: Page, title: string) =>
  rows(page).filter({ has: page.getByText(title, { exact: true }) });
const tags = (page: Page) => rows(page).locator('.reading-row-category > [aria-hidden="true"]');
const group = (page: Page) =>
  page.getByRole('group', { name: strings.categoryRow.label }).filter({ visible: true });
const anyGroup = (page: Page) => page.getByRole('group', { name: strings.categoryRow.label });
const chip = (page: Page, key: string) => group(page).locator(`[data-chip="${key}"]`);
const chipCount = (page: Page, key: string) => chip(page, key).locator('.category-chip-count');
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const backButton = (page: Page) => shownPage(page).locator('ion-back-button');
const footerHost = (page: Page, name: 'next' | 'previous') =>
  page.locator(`.reader-footer-${name}`).filter({ visible: true });
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const markAllItem = (page: Page) =>
  popover(page).locator('ion-item').filter({ hasText: strings.readingList.markAllRead });
const unreadOnlySwitch = (page: Page) =>
  popover(page).getByRole('switch', { name: strings.readingList.unreadOnly });
const toast = (page: Page) => page.locator('ion-toast');
const emptyState = (page: Page) => page.locator('.empty-state').filter({ visible: true });
const READ = /\breading-row--read\b/;

const TAB_TITLES = {
  list: strings.app.name,
  saved: strings.tabs.saved,
  feeds: strings.feeds.title,
};

async function useFixtureClock(page: Page) {
  await page.clock.install({ time: FIXTURE_CLOCK });
}

async function openTab(page: Page, tab: keyof typeof TAB_TITLES) {
  await page.locator(`ion-tab-button[tab="${tab}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
  await expect(shownPage(page).locator('ion-header ion-title')).toHaveText([TAB_TITLES[tab]]);
}

async function addFeed(page: Page, url: string) {
  await page.locator('ion-tab-button[tab="feeds"]').click();
  await expect(page).toHaveURL(/\/feeds$/);
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

// Adds the feed and waits on the List tab until analysis has tagged every row.
async function withAnalyzedFeed(page: Page, url: string, count: number) {
  await page.goto('/feeds');
  await addFeed(page, url);
  await openTab(page, 'list');
  await expect(tags(page)).toHaveCount(count);
}

async function selectChip(page: Page, key: string) {
  await chip(page, key).click();
  await expect(chip(page, key)).toHaveAttribute('aria-pressed', 'true');
}

// The app coming back to the foreground: in the browser, the page becoming visible again.
async function resume(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

// A full left swipe on a list row, which marks it read (LIST-10).
async function swipeRowRead(page: Page, title: string) {
  const box = await articleRow(page, title).boundingBox();
  if (box === null) {
    throw new Error(`The row "${title}" is not on screen`);
  }
  const y = box.y + box.height / 2;
  await page.mouse.move(300, y);
  await page.mouse.down();
  await page.mouse.move(40, y, { steps: 12 });
  await page.mouse.up();
  await expect(articleRow(page, title)).toHaveClass(READ);
}

async function markAllRead(page: Page) {
  await menuButton(page).click();
  await expect(markAllItem(page)).not.toHaveAttribute('aria-disabled', 'true');
  await markAllItem(page).click();
  await expect(popover(page)).toHaveCount(0);
}

async function setUnreadOnly(page: Page, on: boolean) {
  await menuButton(page).click();
  await unreadOnlySwitch(page).click();
  await expect(unreadOnlySwitch(page)).toBeChecked({ checked: on });
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
}

test.describe('with analysis on', () => {
  test.beforeEach(async ({ page }) => {
    await turnOnAnalysis(page);
  });

  test('lists one category from the chip row, with unread counts (LIST-06)', async ({ page }) => {
    await useFixtureClock(page);
    await withAnalyzedFeed(page, EXAMPLE_DAILY, 2);
    await expect(titles(page)).toHaveText([CUP, PARK]);

    // All, then every category in the fixed order, exactly one pressed.
    const buttons = group(page).getByRole('button');
    await expect(buttons).toHaveCount(14);
    await expect(buttons.locator('.category-chip-label')).toHaveText([
      strings.categoryRow.all,
      ...CATEGORY_KEYS.map((key) => strings.categories[key]),
    ]);
    await expect(group(page).locator('button[aria-pressed="true"]')).toHaveCount(1);
    await expect(chip(page, 'all')).toHaveAttribute('aria-pressed', 'true');

    // Counts after the label, hidden from screen readers, which hear the name instead.
    await expect(chipCount(page, 'all')).toHaveText('2');
    await expect(chipCount(page, 'sport')).toHaveText('1');
    await expect(chipCount(page, 'politics')).toHaveText('1');
    await expect(chipCount(page, 'tech')).toHaveCount(0);
    await expect(chipCount(page, 'sport')).toHaveAttribute('aria-hidden', 'true');
    await expect(chip(page, 'sport')).toHaveAccessibleName('Sport, 1 unread');
    await expect(chip(page, 'tech')).toHaveAccessibleName('Tech, no articles');
    await expect(chip(page, 'tech').locator('ion-chip')).toHaveClass(/category-chip--dimmed/);

    await selectChip(page, 'sport');
    await expect(titles(page)).toHaveText([CUP]);
    await expect(tags(page)).toHaveText([strings.categoriesShort.sport]);
    await expect(group(page).locator('button[aria-pressed="true"]')).toHaveCount(1);
    // The title stays the app name.
    await expect(shownPage(page).locator('ion-header ion-title')).toHaveText([strings.app.name]);

    // The selected chip uses the primary fill.
    const colors = await chip(page, 'sport')
      .locator('ion-chip')
      .evaluate((element) => {
        const style = getComputedStyle(element);
        const root = getComputedStyle(document.documentElement);
        return {
          background: style.backgroundColor,
          primary: root.getPropertyValue('--ion-color-primary-rgb').trim(),
        };
      });
    expect(colors.background).toBe(`rgb(${colors.primary.split(/\s*,\s*/).join(', ')})`);

    // A tab switch keeps the selection; a reload goes back to All.
    await openTab(page, 'feeds');
    await openTab(page, 'list');
    await expect(chip(page, 'sport')).toHaveAttribute('aria-pressed', 'true');
    await expect(titles(page)).toHaveText([CUP]);
    await page.reload();
    await expect(chip(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    await expect(group(page).locator('button[aria-pressed="true"]')).toHaveCount(1);
    await expect(titles(page)).toHaveText([CUP, PARK]);
  });

  test('has no chip row without feeds, on a feed list or on Saved', async ({ page }) => {
    await useFixtureClock(page);
    await page.goto('/list');
    await expect(emptyState(page)).toBeVisible();
    await expect(anyGroup(page)).toHaveCount(0);

    await withAnalyzedFeed(page, EXAMPLE_DAILY, 2);
    await expect(group(page)).toBeVisible();

    await openTab(page, 'saved');
    await expect(group(page)).toHaveCount(0);

    await openTab(page, 'feeds');
    await shownPage(page).locator('.feed-row-hit').first().click();
    await expect(page).toHaveURL(/\/feeds\/\d+$/);
    await expect(titles(page)).toHaveText([CUP, PARK]);
    await expect(group(page)).toHaveCount(0);
  });

  test('turning AI off hides the chip row and lists All again', async ({ page }) => {
    await useFixtureClock(page);
    await withAnalyzedFeed(page, EXAMPLE_DAILY, 2);
    await selectChip(page, 'sport');
    await expect(titles(page)).toHaveText([CUP]);

    await page
      .getByRole('button', { name: strings.common.settings })
      .filter({ visible: true })
      .click();
    await expect(page).toHaveURL(/\/settings$/);
    await shownPage(page).locator('ion-item').filter({ hasText: strings.settings.ai }).click();
    await expect(page).toHaveURL(/\/settings\/ai$/);
    await shownPage(page).locator('ion-radio[value="none"]').click();
    await expect(shownPage(page).locator('ion-radio[value="none"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await backButton(page).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(shownPage(page).locator('ion-header ion-title')).toHaveText([
      strings.settings.title,
    ]);
    await backButton(page).click();
    await expect(page).toHaveURL(/\/list$/);

    await expect(anyGroup(page)).toHaveCount(0);
    await expect(titles(page)).toHaveText([CUP, PARK]);
  });

  test('reading, swiping, Mark all as read and Undo keep the counts current', async ({ page }) => {
    await withAnalyzedFeed(page, CATEGORY_FEED, 6);
    await expect(chipCount(page, 'all')).toHaveText('6');
    await selectChip(page, 'sport');
    await expect(titles(page)).toHaveText(SPORT_TITLES);
    await expect(chipCount(page, 'sport')).toHaveText('3');

    // Opening an article: the row stays, dimmed, and both counts drop by one.
    await articleRow(page, SPORT_1).locator('button.reading-row-hit').click();
    await expect(readerTitle(page)).toHaveText(SPORT_1);
    await backButton(page).click();
    await expect(page).toHaveURL(/\/list$/);
    // The back transition has finished once the reader page is gone.
    await expect(page.locator('.reader-page')).toHaveCount(0);
    await expect(chipCount(page, 'sport')).toHaveText('2');
    await expect(chipCount(page, 'all')).toHaveText('5');
    await expect(titles(page)).toHaveText(SPORT_TITLES);
    await expect(articleRow(page, SPORT_1)).toHaveClass(READ);

    // A swipe.
    await swipeRowRead(page, SPORT_2);
    await expect(chipCount(page, 'sport')).toHaveText('1');
    await expect(chipCount(page, 'all')).toHaveText('4');
    await expect(titles(page)).toHaveText(SPORT_TITLES);

    // Mark all as read marks only Sport.
    await markAllRead(page);
    await expect(toast(page)).toContainText('1');
    await expect(chipCount(page, 'sport')).toHaveCount(0);
    await expect(chip(page, 'sport')).toHaveAccessibleName('Sport');
    await expect(chipCount(page, 'all')).toHaveText('3');
    for (const title of SPORT_TITLES) {
      await expect(articleRow(page, title)).toHaveClass(READ);
    }

    // Undo puts back exactly that one.
    await toast(page).locator('button').filter({ hasText: strings.common.undo }).click();
    await expect(chipCount(page, 'sport')).toHaveText('1');
    await expect(chipCount(page, 'all')).toHaveText('4');
    await expect(articleRow(page, SPORT_3)).not.toHaveClass(READ);

    await selectChip(page, 'all');
    await expect(titles(page)).toHaveText(CATEGORY_TITLES);
    for (const title of [POLITICS_1, TECH_1, OTHER_1, SPORT_3]) {
      await expect(articleRow(page, title)).not.toHaveClass(READ);
    }
  });

  test('an empty category shows its empty state, and Show all articles selects All', async ({
    page,
  }) => {
    await withAnalyzedFeed(page, CATEGORY_FEED, 6);
    await expect(chip(page, 'health')).toHaveAccessibleName('Health, no articles');
    await selectChip(page, 'health');
    const health = strings.categories.health;
    await expect(emptyState(page).locator('.empty-state-heading')).toHaveText(
      format(strings.emptyStates.categoryEmpty.heading, { category: health }),
    );
    await expect(emptyState(page).locator('.empty-state-body')).toHaveText(
      strings.emptyStates.categoryEmpty.body,
    );
    await emptyState(page).getByRole('button', { name: strings.emptyStates.showAll }).click();
    await expect(chip(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    await expect(titles(page)).toHaveText(CATEGORY_TITLES);

    // Unread only on with only read articles in the category: All caught up, and the chip dims.
    await selectChip(page, 'tech');
    await markAllRead(page);
    await setUnreadOnly(page, true);
    await expect(emptyState(page).locator('.empty-state-heading')).toHaveText(
      strings.emptyStates.allCaughtUp.heading,
    );
    await expect(chip(page, 'tech')).toHaveAccessibleName('Tech, no unread articles');
    await expect(chip(page, 'tech').locator('ion-chip')).toHaveClass(/category-chip--dimmed/);
    await setUnreadOnly(page, false);
  });

  test('from the Sport view, Next walks Sport; a reload walks All', async ({ page }) => {
    await withAnalyzedFeed(page, CATEGORY_FEED, 6);
    await selectChip(page, 'sport');
    await expect(titles(page)).toHaveText(SPORT_TITLES);
    await articleRow(page, SPORT_1).locator('button.reading-row-hit').click();
    await expect(readerTitle(page)).toHaveText(SPORT_1);
    await expect(page).toHaveURL(/\/list\/article\/\d+$/);

    for (const title of [SPORT_2, SPORT_3]) {
      await expect(footerHost(page, 'next').locator('ion-spinner')).toHaveCount(0);
      await footerHost(page, 'next').click();
      await expect(readerTitle(page)).toHaveText([title]);
    }
    await expect(footerHost(page, 'next').locator('button')).toBeDisabled();

    // A reload has no stored context: the All route walks All, where the oldest article follows.
    await page.reload();
    await expect(readerTitle(page)).toHaveText([SPORT_3]);
    await expect(footerHost(page, 'next').locator('ion-spinner')).toHaveCount(0);
    await footerHost(page, 'next').click();
    await expect(readerTitle(page)).toHaveText([OTHER_1]);
  });

  test('an empty Sport view says analysis is pending, then fills by itself', async ({ page }) => {
    await page.goto('/feeds');
    // Off while the feed is added, so its articles stay pending until the resume below.
    await page.evaluate(() => localStorage.setItem('CapacitorStorage.ai.backend', 'none'));
    await addFeed(page, LATE_SPORT_FEED);
    await openTab(page, 'list');
    await expect(titles(page).first()).toHaveText(LATE_TITLES[0]);
    await expect(anyGroup(page)).toHaveCount(0);

    await page.evaluate(() => {
      localStorage.setItem('fake.ai.mode', 'slow');
      localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
    });
    await resume(page);
    await selectChip(page, 'sport');
    await expect(emptyState(page).locator('.empty-state-heading')).toHaveText(
      format(strings.emptyStates.categoryPending.heading, { category: strings.categories.sport }),
    );
    await expect(emptyState(page).locator('.empty-state-body')).toHaveText(
      strings.emptyStates.categoryPending.body,
    );
    await expect(
      emptyState(page).getByRole('button', { name: strings.emptyStates.showAll }),
    ).toBeVisible();

    await expect(titles(page)).toHaveText([LATE_SPORT], { timeout: 10_000 });
    await expect(chipCount(page, 'sport')).toHaveText('1');
  });
});

test('has no chip row with AI off', async ({ page }) => {
  await useFixtureClock(page);
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openTab(page, 'list');
  await expect(titles(page)).toHaveText([CUP, PARK]);
  await expect(anyGroup(page)).toHaveCount(0);
});
