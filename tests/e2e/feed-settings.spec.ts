import { expect, type Page, test } from '@playwright/test';
import { format, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const EXAMPLE_DAILY_ROUTE = '**/__fixtures/rss2-utf8-content.xml';
const RDF = 'https://fixtures.local/rdf-rss1.xml';
const EXAMPLE_BLOG = 'https://fixtures.local/atom-xml-base.xml';
const TWO_FEEDS_SITE = 'https://fixtures.local/site-two-feeds.html';
const SUMMARY_ONLY = 'https://fixtures.local/rss2-summary-only.xml';
const HARBOUR = 'Harbour Notes';
const PARK = 'City council approves new park';
const CUP = 'Local team wins the cup';
const BLOG_HELLO = 'Hello world & friends';
const RENAMED = 'Renamed Feed';
const SETTINGS_PATH = /\/feeds\/\d+\/settings$/;
const FEED_PATH = /\/feeds\/\d+$/;
const { feedSettings } = strings;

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
// Ionic keeps the pages it has shown in the DOM; only the one on screen is visible.
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const pageTitle = (page: Page) => shownPage(page).locator('ion-header ion-title');
const feedsContent = (page: Page) => page.locator('ion-content:has(> ion-fab)');
const feedRows = (page: Page) => feedsContent(page).locator('ion-list ion-item');
const feedRow = (page: Page, title: string) =>
  feedRows(page).filter({ has: page.locator('.feed-title', { hasText: title }) });
const rowTitles = (page: Page) => feedRows(page).locator('.feed-title');
const optionsButton = (page: Page, title: string) =>
  page.getByRole('button', { name: format(strings.feeds.row.options, { feed: title }) });
const listRows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const listRow = (page: Page, title: string) =>
  listRows(page).filter({ has: page.getByText(title, { exact: true }) });
const listTitles = (page: Page) => page.locator('.reading-row-title').filter({ visible: true });
const readerTitle = (page: Page) => page.locator('.reader-title').filter({ visible: true });
const readerSource = (page: Page) => page.locator('.reader-source-name').filter({ visible: true });
const backButton = (page: Page) => page.locator('ion-back-button').filter({ visible: true });
const menuButton = (page: Page) =>
  page.getByRole('button', { name: strings.readingList.moreOptions }).filter({ visible: true });
const popover = (page: Page) => page.locator('ion-popover:not(.overlay-hidden)');
const settingsItem = (page: Page) =>
  popover(page).locator('ion-item').filter({ hasText: strings.readingList.feedSettings });
// The toast showing the text; earlier toasts can stay in the DOM once dismissed.
const toast = (page: Page, text: string) =>
  page.locator('ion-toast').filter({ hasText: text }).last();
const tabBar = (page: Page) => page.locator('ion-tab-bar');
const settingsPage = (page: Page) => page.locator('.ion-page:has(.feed-settings-form)');
const nameInput = (page: Page) =>
  settingsPage(page).locator('ion-input').filter({ hasText: feedSettings.nameLabel });
const urlInput = (page: Page) => settingsPage(page).locator('ion-input.feed-settings-url');
// The native button inside IonButton, which carries the disabled state.
const saveButton = (page: Page) =>
  settingsPage(page).locator('ion-button.feed-settings-save button');
const statusValue = (page: Page, label: string) =>
  settingsPage(page)
    .locator('.feed-settings-status ion-item')
    .filter({ hasText: label })
    .locator('ion-note');
const fullArticleToggle = (page: Page) =>
  settingsPage(page).getByRole('switch', { name: feedSettings.fullArticle });
const removeButton = (page: Page) => settingsPage(page).locator('.feed-settings-remove ion-button');
const alert = (page: Page) => page.locator('ion-alert');

// Opens the tab at its root: a tap on the tab shows the page it was left on, a second tap on the
// selected tab pops it back to the root.
async function openTab(page: Page, tab: 'list' | 'saved' | 'feeds') {
  const button = page.locator(`ion-tab-button[tab="${tab}"]`);
  await button.click();
  await expect(button).toHaveClass(/\btab-selected\b/);
  if (!new RegExp(`/${tab}$`).test(new URL(page.url()).pathname)) {
    await button.click();
  }
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
}

// Adds a feed from the Feeds tab, where the add-feed sheet lands.
async function addFeed(page: Page, url: string) {
  await openTab(page, 'feeds');
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(url);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

// Opens a feed's settings from its ⋮ on the Feeds tab.
async function openSettings(page: Page, title: string) {
  await openTab(page, 'feeds');
  await optionsButton(page, title).click();
  await expect(page).toHaveURL(SETTINGS_PATH);
  await expect(pageTitle(page)).toHaveText([feedSettings.title]);
}

async function fill(input: ReturnType<typeof nameInput>, value: string) {
  await input.locator('input').fill(value);
}

// Saves and waits for the toast and for the form to show the saved values.
async function saveChanges(page: Page) {
  await expect(saveButton(page)).toBeEnabled();
  await saveButton(page).click();
  await expect(toast(page, feedSettings.saved)).toBeVisible({ timeout: 30_000 });
  await expect(saveButton(page)).toBeDisabled();
}

async function openArticle(page: Page, title: string) {
  await listRow(page, title).locator('button.reading-row-hit').click();
  await expect(readerTitle(page)).toHaveText([title]);
}

// Goes back from the reader to the list it was opened from.
async function leaveReader(page: Page) {
  await backButton(page).click();
  await expect(page.locator('.reader-page')).toHaveCount(0);
}

test('the ⋮ on a feed row and the feed list menu open Feed settings; All and Saved menus do not', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);

  // A sibling of the row's main button, never inside it, and 48×48.
  const options = optionsButton(page, 'Example Daily');
  await expect(options).toHaveCount(1);
  expect(await options.evaluate((element) => element.closest('button.feed-row-hit') === null)).toBe(
    true,
  );
  await expect(
    feedRow(page, 'Example Daily').locator('button.feed-row-hit ion-button'),
  ).toHaveCount(0);
  await expect(feedRow(page, 'Example Daily')).not.toHaveAttribute('button');
  const box = await feedRow(page, 'Example Daily').locator('ion-button').boundingBox();
  expect(box?.width).toBe(48);
  expect(box?.height).toBe(48);

  await options.click();
  await expect(page).toHaveURL(SETTINGS_PATH);
  const settingsUrl = page.url();
  await expect(pageTitle(page)).toHaveText([feedSettings.title]);
  await expect(backButton(page)).toHaveAttribute('text', strings.common.back);
  await expect(tabBar(page)).toBeVisible();
  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);

  // The row itself still opens the feed's articles, whose menu ends with Feed settings.
  await feedRow(page, 'Example Daily').locator('button.feed-row-hit').click();
  await expect(page).toHaveURL(FEED_PATH);
  await expect(pageTitle(page)).toHaveText(['Example Daily']);
  await menuButton(page).click();
  await expect(popover(page).locator('ion-item').last()).toHaveText(
    strings.readingList.feedSettings,
  );
  await settingsItem(page).click();
  await expect(popover(page)).toHaveCount(0);
  await expect(page).toHaveURL(settingsUrl);
  await expect(pageTitle(page)).toHaveText([feedSettings.title]);

  for (const [tab, title] of [
    ['list', strings.app.name],
    ['saved', strings.tabs.saved],
  ] as const) {
    await openTab(page, tab);
    await expect(pageTitle(page)).toHaveText([title]);
    await shownPage(page).getByRole('button', { name: strings.readingList.moreOptions }).click();
    await expect(popover(page).locator('ion-item').first()).toBeVisible();
    await expect(settingsItem(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(popover(page)).toHaveCount(0);
  }
});

test('renaming shows the new name everywhere, and an empty name brings back the feed title', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openSettings(page, 'Example Daily');
  await expect(nameInput(page).locator('input')).toHaveAttribute('placeholder', 'Example Daily');
  await expect(nameInput(page).getByText(feedSettings.nameHelper)).toBeVisible();
  await expect(nameInput(page).locator('input')).toHaveValue('');
  await expect(urlInput(page).locator('input')).toHaveValue(EXAMPLE_DAILY);
  await expect(saveButton(page)).toBeDisabled();

  await fill(nameInput(page), `  ${RENAMED}  `);
  await saveChanges(page);
  await expect(nameInput(page).locator('input')).toHaveValue(RENAMED);
  // The same values again cannot be saved.
  await fill(nameInput(page), RENAMED);
  await expect(saveButton(page)).toBeDisabled();

  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(rowTitles(page)).toHaveText([RENAMED]);
  await expect(optionsButton(page, RENAMED)).toHaveCount(1);
  await feedRow(page, RENAMED).locator('button.feed-row-hit').click();
  await expect(pageTitle(page)).toHaveText([RENAMED]);
  await expect(listRows(page).locator('.reading-row-source')).toHaveText([RENAMED, RENAMED]);

  await openTab(page, 'list');
  await expect(listRows(page).locator('.reading-row-source')).toHaveText([RENAMED, RENAMED]);
  await openArticle(page, PARK);
  await expect(readerSource(page)).toHaveText([RENAMED]);
  await leaveReader(page);

  await openSettings(page, RENAMED);
  await fill(nameInput(page), '');
  await saveChanges(page);
  await expect(nameInput(page).locator('input')).toHaveValue('');
  await backButton(page).click();
  await expect(rowTitles(page)).toHaveText(['Example Daily']);
  await openTab(page, 'list');
  await expect(listRows(page).locator('.reading-row-source')).toHaveText([
    'Example Daily',
    'Example Daily',
  ]);
  await openArticle(page, PARK);
  await expect(readerSource(page)).toHaveText(['Example Daily']);
});

test('changing the URL validates it like a new feed', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await addFeed(page, RDF);
  await openSettings(page, 'Example Daily');

  // An empty URL cannot be saved.
  await fill(urlInput(page), '');
  await expect(urlInput(page).getByText(feedSettings.urlRequired)).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();

  // Another followed feed's URL is refused inline.
  await fill(urlInput(page), RDF);
  await saveButton(page).click();
  const error = settingsPage(page).getByRole('alert');
  await expect(error).toHaveText(strings.addFeed.alreadyFollowing);
  await expect(error.locator('xpath=..')).toHaveClass(/\bion-color-danger\b/);
  await page.reload();
  await expect(urlInput(page).locator('input')).toHaveValue(EXAMPLE_DAILY);

  // A site with two feeds opens the picker; Change URL closes it.
  await fill(urlInput(page), TWO_FEEDS_SITE);
  await saveButton(page).click();
  const radios = sheet(page).locator('ion-radio');
  await expect(radios).toHaveCount(2, { timeout: 30_000 });
  await expect(radios.locator('.feed-picker-name')).toHaveText([
    'Example RSS',
    strings.addFeed.picker.untitled,
  ]);
  await sheet(page).getByRole('button', { name: strings.addFeed.picker.changeUrl }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(urlInput(page).locator('input')).toHaveValue(TWO_FEEDS_SITE);

  // Picking the Atom feed points the feed at it.
  await saveButton(page).click();
  await expect(radios).toHaveCount(2, { timeout: 30_000 });
  await radios.nth(1).click();
  await sheet(page)
    .locator('.add-feed-actions ion-button')
    .filter({ hasText: strings.addFeed.picker.add })
    .click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(toast(page, feedSettings.saved)).toBeVisible();
  await expect(urlInput(page).locator('input')).toHaveValue(EXAMPLE_BLOG);
  await expect(saveButton(page)).toBeDisabled();

  // Back to the old URL, then the Atom URL typed: the feed keeps every article it had.
  await fill(urlInput(page), EXAMPLE_DAILY);
  await saveChanges(page);
  await fill(urlInput(page), EXAMPLE_BLOG);
  await saveChanges(page);
  await expect(urlInput(page).locator('input')).toHaveValue(EXAMPLE_BLOG);
  await page.reload();
  await expect(urlInput(page).locator('input')).toHaveValue(EXAMPLE_BLOG);

  await openTab(page, 'feeds');
  await expect(rowTitles(page)).toHaveText(['Example Daily', 'RDF Science Notes']);
  await feedRow(page, 'Example Daily').locator('button.feed-row-hit').click();
  await expect(pageTitle(page)).toHaveText(['Example Daily']);
  await expect(listTitles(page)).toContainText([BLOG_HELLO]);
  await expect(listTitles(page)).toContainText([CUP, PARK]);
});

test('the Status section shows when the feed was checked and its last error', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openSettings(page, 'Example Daily');
  await expect(settingsPage(page).locator('.feed-settings-status ion-list-header')).toHaveText(
    feedSettings.statusHeader,
  );
  const checked = statusValue(page, feedSettings.lastChecked);
  await expect(checked).toHaveText(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s?[AP]M$/);
  await expect(statusValue(page, feedSettings.lastNewArticle)).toHaveText(
    /^(now|\d+ seconds? ago)$/,
  );
  await expect(statusValue(page, feedSettings.lastError)).toHaveText(feedSettings.none);
  await expect(settingsPage(page).locator('.feed-settings-stale')).toHaveCount(0);

  await page.route(EXAMPLE_DAILY_ROUTE, (route) => route.fulfill({ status: 503, body: '' }));
  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  // A reload refreshes every feed automatically once the last refresh is 15 minutes old.
  await page.clock.setFixedTime(Date.now() + 16 * 60_000);
  await page.reload();
  await expect(feedRow(page, 'Example Daily').locator('.feed-health')).toHaveText(
    strings.feeds.row.failed,
  );
  await optionsButton(page, 'Example Daily').click();
  const lastError = statusValue(page, feedSettings.lastError);
  await expect(lastError).toHaveText('The server returned an error (503).');
  await expect(lastError).toHaveClass(/\bion-color-danger\b/);
  await expect(lastError).toHaveCSS('text-overflow', 'ellipsis');
  await expect(lastError).toHaveCSS('white-space', 'nowrap');
});

test('Always fetch full article sits between Feed and Status, and saves as soon as it is toggled', async ({
  page,
}) => {
  await page.goto('/feeds');
  await addFeed(page, SUMMARY_ONLY);
  await openSettings(page, HARBOUR);

  // The page's sections in order: Feed, Source country, Full article, Status.
  await expect(settingsPage(page).locator('ion-content ion-list > ion-list-header')).toHaveText([
    HARBOUR,
    feedSettings.countryHeader,
    feedSettings.fullArticleHeader,
    feedSettings.statusHeader,
  ]);
  const section = settingsPage(page)
    .locator('ion-list')
    .filter({ has: page.locator('ion-list-header', { hasText: feedSettings.fullArticleHeader }) });
  await expect(section.locator('ion-item ion-toggle')).toHaveText(feedSettings.fullArticle);
  const helper = section.locator('.feed-settings-full-article-helper');
  await expect(helper).toHaveText(feedSettings.fullArticleHelper);
  await expect(helper).toHaveCSS('font-size', '14px');
  await expect(fullArticleToggle(page)).not.toBeChecked();
  await expect(saveButton(page)).toBeDisabled();

  // At a large text size on a narrow screen the label wraps instead of ending in an ellipsis, and
  // the switch stays at the end of a row at least 48px high.
  await page.setViewportSize({ width: 360, height: 915 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const toggle = section.locator('ion-toggle');
  const label = toggle.locator('[part="label"]');
  await expect(label).toHaveCSS('white-space', 'normal');
  expect(await label.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const row = await section.locator('ion-item').boundingBox();
  const track = await toggle.locator('[part="track"]').boundingBox();
  expect(row && row.height >= 48).toBe(true);
  expect(row && track && row.x + row.width - (track.x + track.width) <= 24).toBe(true);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await page.setViewportSize({ width: 412, height: 915 });

  // On at once, without Save changes, which stays disabled.
  await fullArticleToggle(page).click();
  await expect(fullArticleToggle(page)).toBeChecked();
  await expect(saveButton(page)).toBeDisabled();
  await expect(toast(page, feedSettings.saved)).toHaveCount(0);

  // Still on when the page opens again, and after a reload.
  await backButton(page).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await openSettings(page, HARBOUR);
  await expect(fullArticleToggle(page)).toBeChecked();
  await expect(saveButton(page)).toBeDisabled();
  await page.reload();
  await expect(fullArticleToggle(page)).toBeChecked();
  await expect(saveButton(page)).toBeDisabled();

  // And off again the same way.
  await fullArticleToggle(page).click();
  await expect(fullArticleToggle(page)).not.toBeChecked();
  await page.reload();
  await expect(fullArticleToggle(page)).not.toBeChecked();
  await expect(saveButton(page)).toBeDisabled();
});

test('Remove feed asks first, then removes the feed and its articles', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await addFeed(page, RDF);
  await openSettings(page, 'Example Daily');

  await expect(removeButton(page)).toHaveText(feedSettings.remove);
  await expect(removeButton(page)).toHaveClass(/\bion-color-danger\b/);
  // Remove feed and Save changes share the same edges.
  const removeBox = await removeButton(page).boundingBox();
  const saveBox = await settingsPage(page).locator('ion-button.feed-settings-save').boundingBox();
  expect(removeBox?.x).toBe(saveBox?.x);
  expect(removeBox?.width).toBe(saveBox?.width);
  await removeButton(page).click();
  await expect(alert(page).locator('.alert-title')).toHaveText(feedSettings.removeHeader);
  await expect(alert(page).locator('.alert-message')).toHaveText(
    'Remove Example Daily? Its articles will be deleted; saved articles are kept.',
  );
  const buttons = alert(page).locator('.alert-button');
  await expect(buttons).toHaveText([feedSettings.keepFeed, feedSettings.removeConfirm]);
  const colors = await buttons.nth(1).evaluate((element) => {
    const style = getComputedStyle(document.documentElement);
    const hex = style.getPropertyValue('--ion-color-danger').trim();
    const rgb = `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
    return { button: getComputedStyle(element).color, danger: rgb };
  });
  expect(colors.button).toBe(colors.danger);

  // Keep feed changes nothing.
  await buttons.nth(0).click();
  await expect(alert(page)).toHaveCount(0);
  await expect(page).toHaveURL(SETTINGS_PATH);
  await openTab(page, 'feeds');
  await expect(rowTitles(page)).toHaveText(['Example Daily', 'RDF Science Notes']);

  await openSettings(page, 'Example Daily');
  await removeButton(page).click();
  await alert(page).locator('.alert-button').nth(1).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(toast(page, format(feedSettings.removed, { feed: 'Example Daily' }))).toBeVisible();
  await expect(rowTitles(page)).toHaveText(['RDF Science Notes']);
  await expect(backButton(page)).toHaveCount(0);

  await openTab(page, 'list');
  await expect(listRows(page)).toHaveCount(2);
  await expect(listRow(page, PARK)).toHaveCount(0);
  await expect(listRow(page, CUP)).toHaveCount(0);
  await page.reload();
  await expect(listRows(page)).toHaveCount(2);
  await expect(listRow(page, PARK)).toHaveCount(0);
});

test('saved articles survive their feed, which can then be added again', async ({ page }) => {
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openSettings(page, 'Example Daily');
  await fill(nameInput(page), RENAMED);
  await saveChanges(page);

  await openTab(page, 'list');
  await openArticle(page, PARK);
  await page.locator('.reader-footer-save').filter({ visible: true }).click();
  await expect(
    page.locator('.reader-footer-save').filter({ visible: true }).locator('button'),
  ).toHaveAttribute('aria-pressed', 'true');
  await leaveReader(page);

  await openSettings(page, RENAMED);
  await removeButton(page).click();
  await alert(page).locator('.alert-button').nth(1).click();
  await expect(page).toHaveURL(/\/feeds$/);
  await expect(toast(page, format(feedSettings.removed, { feed: RENAMED }))).toBeVisible();
  await expect(feedRows(page)).toHaveCount(0);

  await openTab(page, 'saved');
  await expect(listTitles(page)).toHaveText([PARK]);
  await expect(listRows(page).locator('.reading-row-source')).toHaveText([RENAMED]);
  await openArticle(page, PARK);
  await expect(readerSource(page)).toHaveText([RENAMED]);
  await leaveReader(page);

  // The List tab has nothing from the removed feed.
  await openTab(page, 'list');
  await expect(listRows(page)).toHaveCount(0);

  await addFeed(page, EXAMPLE_DAILY);
  await expect(toast(page, strings.addFeed.alreadyFollowing)).toHaveCount(0);
  await expect(rowTitles(page)).toHaveText(['Example Daily']);
  await openTab(page, 'saved');
  await expect(listTitles(page)).toHaveText([PARK]);
  await expect(listRows(page).locator('.reading-row-source')).toHaveText([RENAMED]);
});
