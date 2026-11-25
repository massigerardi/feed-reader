import { expect, type Locator, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const SITE_ONE_FEED = 'https://fixtures.local/site-one-feed.html';
const SITE_TWO_FEEDS = 'https://fixtures.local/site-two-feeds.html';
const SITE_NO_FEED = 'https://fixtures.local/site-no-feed.html';
const SITE_MANY_FEEDS = 'https://fixtures.local/site-many-feeds.html';
const { picker } = strings.addFeed;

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
const rows = (page: Page) => page.locator('ion-list ion-item');
const row = (page: Page, title: string) => rows(page).filter({ hasText: title });

async function openSheetFromFeeds(page: Page) {
  await page.locator('ion-fab-button').click();
  await expect(sheet(page).locator('input')).toBeVisible();
}

async function submit(page: Page, url: string) {
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
}

const radios = (page: Page) => sheet(page).locator('ion-radio');
const pickerAdd = (page: Page) =>
  sheet(page).locator('.add-feed-actions ion-button').filter({ hasText: picker.add });

// ion-button renders its own state (aria-disabled) a frame after the prop changes. Waiting for it
// lets it reflect `disabled` again when the add starts; a quick Enter would leave it unreflected.
async function expectEnabled(button: Locator) {
  await expect(button).not.toHaveAttribute('aria-disabled', 'true');
}

type SheetModal = { getCurrentBreakpoint(): Promise<number | undefined> };

function currentBreakpoint(page: Page) {
  return sheet(page).evaluate((modal) => (modal as unknown as SheetModal).getCurrentBreakpoint());
}

// Slows the network so progress states can be seen. (page.route would intercept requests, and
// Chromium then fails fetches of favicon.ico paths.)
async function networkLatency(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (ms: number) =>
    cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: ms,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
}

async function addFromFeeds(page: Page, url: string) {
  await openSheetFromFeeds(page);
  await submit(page, url);
  await expect(sheet(page)).toHaveCount(0);
}

test('the empty List tab links to the add-feed sheet, with the three tabs', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/list$/);
  await expect(page.getByText(strings.emptyStates.firstRun.heading)).toBeVisible();

  await expect(page.locator('ion-tab-button')).toHaveText([
    strings.tabs.list,
    strings.tabs.saved,
    strings.tabs.feeds,
  ]);
  // The gear only: the ⋮ menu waits for a feed.
  await expect(page.locator('ion-header ion-button')).toHaveCount(1);
  await expect(
    page.locator('ion-header').getByRole('button', { name: strings.common.settings }),
  ).toBeVisible();

  await page
    .locator('.empty-state')
    .getByRole('button', { name: strings.emptyStates.firstRun.addFeed })
    .click();
  await expect(sheet(page).locator('input')).toBeVisible();
  await expect(sheet(page).locator('ion-title')).toHaveText(strings.addFeed.title);
});

test('adds a valid feed after validating it, with its title and favicon', async ({ page }) => {
  await page.goto('/feeds');
  await expect(page.getByText(strings.emptyStates.firstRun.heading)).toBeVisible();
  await openSheetFromFeeds(page);

  const latency = await networkLatency(page);
  await latency(1500);
  await sheet(page).locator('input').fill(EXAMPLE_DAILY);
  await expectEnabled(sheet(page).locator('ion-button[type="submit"]'));
  await sheet(page).locator('input').press('Enter');

  await expect(sheet(page).getByRole('status')).toHaveText(strings.addFeed.adding);
  await expect(sheet(page).locator('ion-progress-bar')).toBeVisible();
  await expect(sheet(page).locator('input')).toBeDisabled();
  await expect(sheet(page).locator('ion-button[type="submit"]')).toHaveAttribute('disabled', '');
  await latency(0);

  await expect(sheet(page)).toHaveCount(0);
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(row(page, 'Example Daily').locator('img')).toHaveAttribute('src', /^data:image\//);

  await page.reload();
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(rows(page)).toHaveCount(1);
});

test('rejects invalid feeds with their own messages and saves nothing', async ({ page }) => {
  await page.goto('/feeds');
  await openSheetFromFeeds(page);
  const cases = [
    // Its only feed link is missing, and that link's own error shows.
    ['https://fixtures.local/not-a-feed.html', strings.addFeed.errors.notFound],
    ['https://fixtures.local/missing.xml', strings.addFeed.errors.notFound],
    ['https://example.invalid/feed.xml', strings.addFeed.errors.network],
    ['not a url', strings.addFeed.errors.invalidUrl],
  ];
  for (const [url, message] of cases) {
    await submit(page, url);
    await expect(sheet(page).getByRole('alert')).toHaveText(message);
    await expect(sheet(page)).toHaveCount(1);
    await expect(sheet(page).locator('input')).toHaveValue(url);
  }
  await sheet(page).getByRole('button', { name: strings.addFeed.cancel }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(strings.emptyStates.firstRun.heading)).toBeVisible();
});

test('catches a duplicate that differs in scheme, host case and trailing slash', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFromFeeds(page, EXAMPLE_DAILY);
  await expect(row(page, 'Example Daily')).toHaveCount(1);

  await openSheetFromFeeds(page);
  await submit(page, 'http://FIXTURES.local/rss2-utf8-content.xml/');
  await expect(page.getByText('You already follow this feed')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(rows(page)).toHaveCount(1);
});

test('saves a feed whose favicon is unreachable, with the generic icon', async ({ page }) => {
  await page.goto('/feeds');
  await addFromFeeds(page, 'https://fixtures.local/atom-xml-base.xml');
  await expect(row(page, 'Example Blog')).toHaveCount(1);
  // The start icon; the row's ⋮ holds an icon of its own.
  await expect(row(page, 'Example Blog').locator('ion-icon[slot="start"]')).toHaveCount(1);
  await expect(row(page, 'Example Blog').locator('img')).toHaveCount(0);
});

test('renders a title containing markup as literal text', async ({ page }) => {
  await page.goto('/feeds');
  await addFromFeeds(page, 'https://fixtures.local/rss2-markup-title.xml');
  const markup = row(page, 'Markup Daily');
  await expect(markup.locator('.feed-title')).toHaveText(
    '<img src=x onerror=alert(1)> Markup Daily',
  );
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(markup.locator('img')).toHaveCount(1);
  await expect(markup.locator('img')).toHaveAttribute('src', /^data:image\//);
});

test('shows the URL step copy and keeps Add feed disabled while the field is empty', async ({
  page,
}) => {
  await page.goto('/feeds');
  await openSheetFromFeeds(page);
  const input = sheet(page).locator('ion-input');
  await expect(input.locator('label')).toContainText(strings.addFeed.urlLabel);
  await expect(sheet(page).locator('input')).toHaveAttribute(
    'placeholder',
    strings.addFeed.urlPlaceholder,
  );
  await expect(sheet(page).locator('.add-feed-actions ion-button')).toHaveText([
    strings.addFeed.cancel,
    strings.addFeed.add,
  ]);
  const submitButton = sheet(page).locator('ion-button[type="submit"]');
  await expect(submitButton).toHaveAttribute('disabled', '');

  await sheet(page).locator('input').fill('   ');
  await expect(submitButton).toHaveAttribute('disabled', '');
  await sheet(page).locator('input').fill(SITE_ONE_FEED);
  await expect(submitButton).not.toHaveAttribute('disabled');
});

test('adds the only feed a website declares, with no picker', async ({ page }) => {
  await page.goto('/feeds');
  await addFromFeeds(page, SITE_ONE_FEED);
  await expect(row(page, 'Example Daily')).toHaveCount(1);
  await expect(row(page, 'Example Daily').locator('img')).toHaveAttribute('src', /^data:image\//);
  await expect(rows(page)).toHaveCount(1);

  // The stored feed is the feed URL the site declares, not the site URL.
  await openSheetFromFeeds(page);
  await submit(page, EXAMPLE_DAILY);
  await expect(page.getByText(strings.addFeed.alreadyFollowing)).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
});

test('shows an inline error when a website declares no feed', async ({ page }) => {
  await page.goto('/feeds');
  await openSheetFromFeeds(page);
  await submit(page, SITE_NO_FEED);
  await expect(sheet(page).getByRole('alert')).toHaveText(
    "No feed found on this site. Paste the feed's RSS or Atom URL instead.",
  );
  await expect(sheet(page).locator('input')).toHaveValue(SITE_NO_FEED);
  await sheet(page).getByRole('button', { name: strings.addFeed.cancel }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
});

test('lets the user pick one of the feeds a website declares', async ({ page }) => {
  await page.goto('/feeds');
  await openSheetFromFeeds(page);

  const latency = await networkLatency(page);
  await latency(1500);
  await submit(page, SITE_TWO_FEEDS);
  await expect(sheet(page).getByRole('status')).toHaveText('Looking for a feed…');
  await expect(sheet(page).locator('ion-progress-bar')).toBeVisible();
  await expect(sheet(page).locator('input')).toBeDisabled();
  await expect(sheet(page).locator('ion-button[type="submit"]')).toHaveAttribute('disabled', '');
  await latency(0);

  await expect(sheet(page).getByText('Choose a feed')).toBeVisible();
  await expect(sheet(page).getByText('2 feeds found on fixtures.local')).toBeVisible();
  await expect(radios(page)).toHaveCount(2);
  await expect(sheet(page)).not.toContainText('Example JSON');
  await expect(sheet(page)).not.toContainText('Hostile');
  await expect(sheet(page)).not.toContainText('javascript:');

  const [first, second] = [radios(page).nth(0), radios(page).nth(1)];
  await expect(first.locator('.feed-picker-name')).toHaveText('Example RSS');
  await expect(first.locator('.feed-picker-line')).toHaveText(
    'RSS · https://fixtures.local/rss2-utf8-content.xml',
  );
  await expect(first).toHaveAttribute('aria-checked', 'true');
  await expect(second.locator('.feed-picker-name')).toHaveText(picker.untitled);
  await expect(second.locator('.feed-picker-line')).toHaveText(/^Atom · /);
  await expect(second).toHaveAttribute('aria-checked', 'false');
  await expect.poll(() => currentBreakpoint(page)).toBe(0.75);

  await second.click();
  await expect(second).toHaveAttribute('aria-checked', 'true');
  await pickerAdd(page).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(row(page, 'Example Blog')).toHaveCount(1);
  await expect(rows(page)).toHaveCount(1);
});

test('Change URL returns to the URL step with the URL kept', async ({ page }) => {
  await page.goto('/feeds');
  await openSheetFromFeeds(page);
  await submit(page, SITE_TWO_FEEDS);
  await expect(sheet(page).getByText(picker.title)).toBeVisible();

  await sheet(page).getByRole('button', { name: picker.changeUrl }).click();
  await expect(sheet(page).locator('input')).toHaveValue(SITE_TWO_FEEDS);
  await expect(radios(page)).toHaveCount(0);
  await expect.poll(() => currentBreakpoint(page)).toBe(0.5);

  // Closing resets the sheet to an empty URL step.
  await sheet(page).getByRole('button', { name: strings.addFeed.cancel }).click();
  await expect(sheet(page)).toHaveCount(0);
  await openSheetFromFeeds(page);
  await expect(sheet(page).locator('input')).toHaveValue('');
});

test('keeps the picker actions in view and truncates long lines for many feeds', async ({
  page,
}) => {
  await page.goto('/feeds');
  await openSheetFromFeeds(page);
  await submit(page, SITE_MANY_FEEDS);
  await expect(sheet(page).getByText('14 feeds found on fixtures.local')).toBeVisible();
  await expect.poll(() => currentBreakpoint(page)).toBe(0.75);

  await expect(pickerAdd(page)).toBeInViewport();
  await expect(sheet(page).getByRole('button', { name: picker.changeUrl })).toBeInViewport();

  const list = sheet(page).locator('.feed-picker-list');
  const { scrollHeight, clientHeight } = await list.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  expect(scrollHeight).toBeGreaterThan(clientHeight);
  await expect(radios(page).last()).not.toBeInViewport();
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(radios(page).last()).toBeInViewport();
  await expect(pickerAdd(page)).toBeInViewport();

  // The first feed has a long title and the third a long URL.
  for (const [index, line] of [
    [0, '.feed-picker-name'],
    [2, '.feed-picker-line'],
  ] as const) {
    const style = await radios(page)
      .nth(index)
      .locator(line)
      .evaluate((el) => {
        const computed = getComputedStyle(el);
        return {
          whiteSpace: computed.whiteSpace,
          textOverflow: computed.textOverflow,
          truncated: el.scrollWidth > el.clientWidth,
        };
      });
    expect(style).toEqual({ whiteSpace: 'nowrap', textOverflow: 'ellipsis', truncated: true });
  }
});
