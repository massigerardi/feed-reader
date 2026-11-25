import { expect, type Page, test } from '@playwright/test';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const FEED_URL = 'https://fixtures.local/images-article.xml';
const TITLE = 'Herons at dawn';
const INLINE_TITLE = 'Inline and linked';
const IMAGE = 'image-b.png';
const MISSING = 'image-missing.png';
const TRACKER = 'pixel.gif';
const EMOJI = 'emoji.png';
// An 8×6 PNG, made once with node's zlib; no binary fixture is committed.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEUlEQVR4nGPQqt+AFTEMpAQA3BRAsdX0PDQAAAAASUVORK5CYII=';
// Items with no link (so nothing is extracted). The first: a real image, a 1×1 tracker and an image
// that does not exist (the dev server answers 404). The second: an emoji image inside a sentence and
// an image inside a link.
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Bird Notes</title>
    <link>https://fixtures.local/</link>
    <description>A feed with images.</description>
    <item>
      <title>${TITLE}</title>
      <guid isPermaLink="false">images-herons</guid>
      <pubDate>Sat, 10 Jan 2026 09:00:00 +0000</pubDate>
      <content:encoded><![CDATA[
        <p>The herons came back to the marsh before sunrise.</p>
        <p><img src="https://fixtures.local/${IMAGE}" width="400" height="300" alt="A heron in the reeds"></p>
        <img src="https://fixtures.local/${TRACKER}" width="1" height="1">
        <p>Later the fog lifted over the water.</p>
        <p><img src="https://fixtures.local/${MISSING}" width="400" height="200" alt="The marsh at noon"></p>
      ]]></content:encoded>
    </item>
    <item>
      <title>${INLINE_TITLE}</title>
      <guid isPermaLink="false">images-inline</guid>
      <pubDate>Fri, 09 Jan 2026 09:00:00 +0000</pubDate>
      <content:encoded><![CDATA[
        <p>Inline <img src="https://fixtures.local/${EMOJI}" width="20" height="20" alt="smile"> emoji in a sentence.</p>
        <p><a href="https://fixtures.local/post"><img src="https://fixtures.local/${IMAGE}" width="400" height="300" alt="A linked heron"></a></p>
      ]]></content:encoded>
    </item>
  </channel>
</rss>`;

// Any alert/confirm/prompt fails the test. Nothing may contact a host other than the dev server.
// Every fixture request is recorded by file name.
let dialogs: string[] = [];
let foreignRequests: string[] = [];
let fixtureRequests: string[] = [];
test.beforeEach(async ({ page }) => {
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
      fixtureRequests.push(decodeURIComponent(url.pathname.slice('/__fixtures/'.length)));
    }
  });
  await page.route('**/__fixtures/images-article.xml', (route) =>
    route.fulfill({ body: FEED, contentType: 'application/xml' }),
  );
  for (const name of [IMAGE, EMOJI]) {
    await page.route(`**/__fixtures/${name}`, (route) =>
      route.fulfill({ body: Buffer.from(PNG_BASE64, 'base64'), contentType: 'image/png' }),
    );
  }
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const rows = (page: Page) => page.locator('.reading-row');
const reader = (page: Page) => page.locator('.reader-column').filter({ visible: true });
const body = (page: Page) => reader(page).locator('.reader-body');
const bar = (page: Page) => reader(page).locator('.reader-images-bar');
const barButton = (page: Page) =>
  bar(page).getByRole('button', { name: strings.reader.images.load });
const placeholders = (page: Page) => body(page).locator('.reader-image');
const tapToLoad = (page: Page) =>
  body(page).getByRole('button', { name: strings.reader.images.tapToLoad });
const unavailable = (page: Page) =>
  body(page).getByRole('button', { name: strings.reader.images.failed });
const loadedImage = (page: Page) => body(page).locator('img[alt="A heron in the reeds"]');
const imageRequests = () =>
  fixtureRequests.filter((name) => [IMAGE, MISSING, TRACKER].includes(name));
const requestsFor = (name: string) => fixtureRequests.filter((request) => request === name);
const loadToggle = (page: Page) => page.getByRole('switch', { name: strings.settings.loadImages });

async function addFeed(page: Page) {
  await page.goto('/feeds');
  await page.locator('ion-fab-button').click();
  await sheet(page).locator('input').fill(FEED_URL);
  await sheet(page).locator('ion-button[type="submit"]').click();
  await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
}

async function openList(page: Page) {
  await page.locator('ion-tab-button[tab="list"]').click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(rows(page)).toHaveCount(2);
}

async function openArticle(page: Page, title = TITLE) {
  await rows(page)
    .filter({ has: page.locator('.reading-row-title', { hasText: title }) })
    .locator('button.reading-row-hit')
    .click();
  await expect(page).toHaveURL(/\/list\/article\/\d+$/);
  await expect(reader(page).locator('.reader-title')).toHaveText(title);
}

async function back(page: Page) {
  await page.locator('ion-back-button').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/list$/);
}

async function setup(page: Page) {
  await addFeed(page);
  await openList(page);
  fixtureRequests = [];
}

const pngSrc = /^data:image\/png;base64,/;

test('opening an article loads no image; the bar loads them all', async ({ page }) => {
  await setup(page);
  await openArticle(page);
  await expect(bar(page)).toContainText(strings.reader.images.bar);
  // One placeholder per real image; the tracker has none.
  await expect(tapToLoad(page)).toHaveCount(2);
  await expect(placeholders(page)).toHaveCount(2);
  await expect(body(page).locator('img')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(imageRequests()).toEqual([]);

  // The bar sits right under the byline, above the body.
  const byline = await reader(page).locator('.reader-byline').boundingBox();
  const barBox = await bar(page).boundingBox();
  const bodyBox = await body(page).boundingBox();
  expect(byline && barBox && Math.round(barBox.y - (byline.y + byline.height))).toBe(24);
  expect(Math.round(barBox?.height ?? 0)).toBe(48);
  expect(barBox && bodyBox && barBox.y + barBox.height <= bodyBox.y).toBe(true);

  await barButton(page).click();
  await expect(loadedImage(page)).toHaveAttribute('src', pngSrc);
  await expect(loadedImage(page)).toHaveAttribute('width', '400');
  await expect(loadedImage(page)).toHaveAttribute('height', '300');
  await expect(bar(page)).toHaveCount(0);
  await expect(unavailable(page)).toHaveCount(1);
  expect(requestsFor(IMAGE)).toEqual([IMAGE]);
  expect(requestsFor(MISSING)).toEqual([MISSING]);
  expect(requestsFor(TRACKER)).toEqual([]);
});

test('tapping one placeholder loads every image of the article', async ({ page }) => {
  await setup(page);
  await openArticle(page);
  await tapToLoad(page).first().click();
  await expect(loadedImage(page)).toHaveAttribute('src', pngSrc);
  await expect(unavailable(page)).toHaveCount(1);
  await expect(tapToLoad(page)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  expect(requestsFor(IMAGE)).toEqual([IMAGE]);
  expect(requestsFor(MISSING)).toEqual([MISSING]);
});

test('a failed image stays failed until tapped, and a tap retries only it', async ({ page }) => {
  await setup(page);
  await openArticle(page);
  await barButton(page).click();
  await expect(unavailable(page)).toHaveCount(1);
  await expect(loadedImage(page)).toHaveAttribute('src', pngSrc);

  await back(page);
  await openArticle(page);
  await expect(unavailable(page)).toHaveCount(1);
  await expect(loadedImage(page)).toHaveAttribute('src', pngSrc);
  await expect(bar(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(requestsFor(MISSING)).toEqual([MISSING]);
  expect(requestsFor(IMAGE)).toEqual([IMAGE]);

  await unavailable(page).click();
  await expect.poll(() => requestsFor(MISSING).length).toBe(2);
  await expect(unavailable(page)).toHaveCount(1);
  await page.waitForTimeout(500);
  expect(requestsFor(MISSING)).toEqual([MISSING, MISSING]);
  expect(requestsFor(IMAGE)).toEqual([IMAGE]);
});

test('loaded images render offline after a reload, from the cache', async ({ page, context }) => {
  await setup(page);
  await openArticle(page);
  await barButton(page).click();
  await expect(loadedImage(page)).toHaveAttribute('src', pngSrc);
  await back(page);

  await page.reload();
  await expect(rows(page)).toHaveCount(2);
  fixtureRequests = [];
  await context.setOffline(true);
  await openArticle(page);
  await expect(loadedImage(page)).toHaveAttribute('src', pngSrc);
  await expect(bar(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(requestsFor(IMAGE)).toEqual([]);
});

test('Load images automatically is off by default, loads images when on, and persists', async ({
  page,
}) => {
  await setup(page);
  await page
    .getByRole('button', { name: strings.common.settings })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByText(strings.settings.loadImagesHelper)).toBeVisible();
  await expect(loadToggle(page)).not.toBeChecked();
  await loadToggle(page).click();
  await expect(loadToggle(page)).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('CapacitorStorage.images.autoLoad'))).toBe(
    'true',
  );

  await page.getByRole('radio', { name: strings.settings.themeDark, exact: true }).click();
  await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);
  await expect(loadToggle(page)).toBeChecked();

  await page.reload();
  await expect(loadToggle(page)).toBeChecked();
  await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);

  await page.locator('ion-back-button').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(rows(page)).toHaveCount(2);
  fixtureRequests = [];
  await openArticle(page);
  await expect(loadedImage(page)).toHaveAttribute('src', pngSrc);
  await expect(unavailable(page)).toHaveCount(1);
  await expect(bar(page)).toHaveCount(0);
  expect(requestsFor(IMAGE)).toEqual([IMAGE]);
});

test('the bar button is a 48px target, and the bar wraps instead of squeezing large text', async ({
  page,
}) => {
  await setup(page);
  await openArticle(page);
  const height = async (locator: ReturnType<typeof bar>) =>
    Math.round((await locator.boundingBox())?.height ?? 0);
  await expect.poll(() => height(barButton(page))).toBe(48);
  await expect.poll(() => height(bar(page))).toBe(48);

  // Large system text on a small phone.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addStyleTag({
    content: '.reader-images-bar-text, .reader-images-bar-button { font-size: 28px; }',
  });
  const layout = async () => {
    const text = await bar(page).locator('.reader-images-bar-text').boundingBox();
    const button = await barButton(page).boundingBox();
    const box = await bar(page).boundingBox();
    if (text === null || button === null || box === null) {
      return null;
    }
    return {
      // The text keeps a readable width instead of breaking every letter or two.
      readable: text.width >= 150,
      // The button drops to its own line, below the text and still at the end.
      buttonBelow: Math.round(button.y) >= Math.round(text.y + text.height),
      endInset: Math.round(box.x + box.width - (button.x + button.width)),
      buttonHeight: Math.round(button.height),
    };
  };
  await expect
    .poll(layout)
    .toEqual({ readable: true, buttonBelow: true, endInset: 8, buttonHeight: 48 });
});

test('an inline image stays in its sentence, and a linked placeholder is not underlined', async ({
  page,
}) => {
  await setup(page);
  await openArticle(page, INLINE_TITLE);
  const linked = body(page).locator('a .reader-image');
  await expect(linked).toHaveCSS('display', 'inline-grid');
  // The underline of a link does not reach into an atomic inline box: its label has none drawn.
  await expect(linked).toHaveAccessibleName(strings.reader.images.tapToLoad);

  await barButton(page).click();
  const emoji = body(page).locator('img[alt="smile"]');
  await expect(emoji).toHaveAttribute('src', pngSrc);
  await expect(body(page).locator('img[alt="A linked heron"]')).toHaveAttribute('src', pngSrc);
  // One line: the image sits between the words instead of breaking the sentence.
  const paragraph = await body(page).locator('p').first().boundingBox();
  expect(paragraph && paragraph.height < 40).toBe(true);
  const emojiBox = await emoji.boundingBox();
  expect(emojiBox?.width).toBe(20);
});
