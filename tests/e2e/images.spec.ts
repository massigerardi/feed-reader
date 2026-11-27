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

// List thumbnails (LIST-02): two routed feeds. (With routes in place Chromium fails the favicon.ico
// fetches, so the favicon image is checked in reading-list.spec.ts.) Photo Desk's items have a
// thumbnail that loads, one that is missing (404), one whose response is held back, and none (also
// undated). The long feed's site is on a host with no
// favicon, its title is 200 characters long, and one of its items has a thumbnail.
test.describe('list thumbnails', () => {
  const PHOTO_URL = 'https://fixtures.local/thumbs.xml';
  const LONG_URL = 'https://fixtures.local/long-source.xml';
  const THUMB = 'thumb-a.png';
  const SLOW = 'thumb-slow.png';
  const LONG_NAME = `${'Long source name '.repeat(12)}end`.slice(0, 200);
  const PICTURED = 'Pictured heron';
  const BROKEN = 'Broken picture';
  const LOADING = 'Picture on its way';
  const UNDATED = 'Undated without a picture';
  const LONG_PICTURED = 'Long source with a picture';
  const LONG_PLAIN = 'Long source without a picture';
  const item = (title: string, extra: string, date: string | null = '10 Jan 2026 09:00:00') =>
    `<item><title>${title}</title><guid isPermaLink="false">${title}</guid>${
      date === null ? '' : `<pubDate>Sat, ${date} +0000</pubDate>`
    }${extra}</item>`;
  const thumbnail = (name: string) => `<media:thumbnail url="https://fixtures.local/${name}"/>`;
  const feed = (title: string, link: string, items: string[]) =>
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>${title}</title>
<link>${link}</link><description>Thumbnails.</description>${items.join('')}</channel></rss>`;
  const PHOTO_FEED = feed('Photo Desk', 'https://fixtures.local/', [
    item(PICTURED, thumbnail(THUMB), '10 Jan 2026 09:00:00'),
    item(BROKEN, thumbnail('thumb-missing.png'), '10 Jan 2026 08:00:00'),
    item(LOADING, thumbnail(SLOW), '10 Jan 2026 07:00:00'),
    item(UNDATED, '', null),
  ]);
  const LONG_FEED = feed(LONG_NAME, 'https://elsewhere.example/', [
    item(LONG_PICTURED, thumbnail(THUMB), '09 Jan 2026 09:00:00'),
    item(LONG_PLAIN, '', '09 Jan 2026 08:00:00'),
  ]);

  let releaseSlow: () => void = () => {};
  test.beforeEach(async ({ page }) => {
    const slow = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    await page.route('**/__fixtures/thumbs.xml', (route) =>
      route.fulfill({ body: PHOTO_FEED, contentType: 'application/xml' }),
    );
    await page.route('**/__fixtures/long-source.xml', (route) =>
      route.fulfill({ body: LONG_FEED, contentType: 'application/xml' }),
    );
    await page.route(`**/__fixtures/${THUMB}`, (route) =>
      route.fulfill({ body: Buffer.from(PNG_BASE64, 'base64'), contentType: 'image/png' }),
    );
    await page.route(`**/__fixtures/${SLOW}`, async (route) => {
      await slow;
      await route.fulfill({ body: Buffer.from(PNG_BASE64, 'base64'), contentType: 'image/png' });
    });
  });
  test.afterEach(() => releaseSlow());

  const row = (page: Page, title: string) =>
    rows(page).filter({ has: page.locator('.reading-row-title', { hasText: title }) });
  const thumbOf = (page: Page, title: string) => row(page, title).locator('.reading-row-thumb');

  async function addFeeds(page: Page) {
    for (const url of [PHOTO_URL, LONG_URL]) {
      await page.goto('/feeds');
      await page.locator('ion-fab-button').click();
      await sheet(page).locator('input').fill(url);
      await sheet(page).locator('ion-button[type="submit"]').click();
      await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
    }
    await page.locator('ion-tab-button[tab="list"]').click();
    await expect(page).toHaveURL(/\/list$/);
    await expect(rows(page)).toHaveCount(6);
  }

  async function turnOnLoadImages(page: Page) {
    await page
      .getByRole('button', { name: strings.common.settings })
      .filter({ visible: true })
      .click();
    await expect(page).toHaveURL(/\/settings$/);
    await loadToggle(page).click();
    await expect(loadToggle(page)).toBeChecked();
    await page.locator('ion-back-button').filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/list$/);
  }

  async function heightOf(page: Page, title: string): Promise<number | undefined> {
    return (await row(page, title).boundingBox())?.height;
  }

  test('shows no thumbnail and fetches none while Load images automatically is off, then loads them', async ({
    page,
  }) => {
    await addFeeds(page);
    fixtureRequests = [];
    await expect(rows(page).locator('.reading-row-hit')).toHaveCount(6);
    await page.waitForTimeout(500);
    await expect(page.locator('.reading-row-thumb')).toHaveCount(0);
    expect(fixtureRequests.filter((name) => name.startsWith('thumb-'))).toEqual([]);

    await turnOnLoadImages(page);
    const image = thumbOf(page, PICTURED).locator('img');
    await expect(image).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
    await expect(image).toHaveAttribute('alt', '');
    await expect(image).toHaveCSS('object-fit', 'cover');
    await expect(image).toHaveCSS('border-radius', '8px');
    const box = await thumbOf(page, PICTURED).boundingBox();
    const rowBox = await row(page, PICTURED).boundingBox();
    expect(box && { width: box.width, height: box.height }).toEqual({ width: 72, height: 72 });
    // At the end, 16px in from the row's edge, and centred in the 112px row (less its 1px border).
    expect(box && rowBox && rowBox.x + rowBox.width - (box.x + box.width)).toBe(16);
    expect(box && rowBox && box.y - rowBox.y).toBe(19.5);

    // A 404 removes the box; a held response keeps the empty box on the secondary surface.
    await expect(thumbOf(page, BROKEN)).toHaveCount(0);
    await expect(thumbOf(page, LOADING)).toHaveCount(1);
    await expect(thumbOf(page, LOADING).locator('img')).toHaveCount(0);
    await expect(thumbOf(page, LOADING)).toHaveCSS('border-radius', '8px');
    const surface = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.background = 'var(--ion-background-color-step-50, #f2f2f2)';
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    });
    await expect(thumbOf(page, LOADING)).toHaveCSS('background-color', surface);
    await expect(thumbOf(page, UNDATED)).toHaveCount(0);
    for (const title of [PICTURED, BROKEN, LOADING, UNDATED, LONG_PICTURED, LONG_PLAIN]) {
      expect(await heightOf(page, title)).toBe(112);
    }
    releaseSlow();
    await expect(thumbOf(page, LOADING).locator('img')).toHaveAttribute('src', /^data:image\/jpeg/);
    expect(await heightOf(page, LOADING)).toBe(112);
  });

  test('shows the RSS icon, the source, the time and an empty category slot', async ({ page }) => {
    await addFeeds(page);
    const meta = row(page, PICTURED).locator('.reading-row-meta');
    const favicon = meta.locator('ion-icon.reading-row-favicon');
    await expect(favicon).toHaveAttribute('aria-hidden', 'true');
    const faviconBox = await favicon.boundingBox();
    expect(faviconBox && { width: faviconBox.width, height: faviconBox.height }).toEqual({
      width: 16,
      height: 16,
    });
    // In order: favicon, source, time, category slot.
    expect(
      await meta.evaluate((element) =>
        [...element.children].map((child) => child.className.split(' ')[0]),
      ),
    ).toEqual([
      'reading-row-favicon',
      'reading-row-source',
      'reading-row-time',
      'reading-row-category',
    ]);
    const sourceBox = await meta.locator('.reading-row-source').boundingBox();
    expect(faviconBox && sourceBox && sourceBox.x - (faviconBox.x + faviconBox.width)).toBe(8);
    await expect(meta.locator('.reading-row-source')).toHaveText('Photo Desk');
    await expect(meta.locator('.reading-row-time')).toHaveAttribute(
      'datetime',
      '2026-01-10T09:00:00.000Z',
    );

    const slot = meta.locator('.reading-row-category[data-slot="category"]');
    await expect(slot).toHaveCount(1);
    await expect(slot).toBeEmpty();
    expect(await slot.evaluate((element) => element.getBoundingClientRect().width)).toBe(0);
    await expect(rows(page).locator('.reading-row-category[data-slot="category"]')).toHaveCount(6);

    // A feed on a host with no favicon shows the RSS icon in its place.
    const icon = row(page, LONG_PLAIN).locator('.reading-row-meta ion-icon.reading-row-favicon');
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    await expect(row(page, LONG_PLAIN).locator('img.reading-row-favicon')).toHaveCount(0);
    const iconBox = await icon.boundingBox();
    expect(iconBox && { width: iconBox.width, height: iconBox.height }).toEqual({
      width: 16,
      height: 16,
    });

    // An undated article shows no time and so no dot.
    await expect(row(page, UNDATED).locator('.reading-row-time')).toHaveCount(0);
    await expect(row(page, UNDATED).locator('.reading-row-meta')).toHaveText('Photo Desk');

    // The 4px spacing: title to meta, and the dot's sides.
    await expect(row(page, PICTURED).locator('.reading-row-text')).toHaveCSS('row-gap', '4px');
    expect(
      await meta
        .locator('.reading-row-time')
        .evaluate((element) => getComputedStyle(element, '::before').marginLeft),
    ).toBe('4px');

    // The favicon and the empty slot add nothing to the row's name (the dot is the time's ::before),
    // and the time is named in its long form.
    const time = await meta.locator('.reading-row-time > .reading-row-hidden').textContent();
    await expect(row(page, PICTURED).locator('.reading-row-hit')).toHaveAccessibleName(
      `${PICTURED} Photo Desk · ${time}`,
    );
  });

  test('a long source name never runs into the time, with or without a thumbnail', async ({
    page,
  }) => {
    await addFeeds(page);
    await turnOnLoadImages(page);
    await expect(thumbOf(page, LONG_PICTURED).locator('img')).toHaveCount(1);
    for (const title of [LONG_PICTURED, LONG_PLAIN]) {
      const meta = row(page, title).locator('.reading-row-meta');
      const source = await meta.locator('.reading-row-source').boundingBox();
      const time = await meta.locator('.reading-row-time').boundingBox();
      const rowBox = await row(page, title).boundingBox();
      if (source === null || time === null || rowBox === null) {
        throw new Error(`${title} is not laid out`);
      }
      expect(source.x + source.width).toBeLessThanOrEqual(time.x);
      expect(source.x).toBeGreaterThanOrEqual(rowBox.x);
      expect(time.x + time.width).toBeLessThanOrEqual(rowBox.x + rowBox.width - 16);
      expect(
        await meta.locator('.reading-row-source').evaluate((e) => e.scrollWidth > e.clientWidth),
      ).toBe(true);
      expect(rowBox.height).toBe(112);
    }
    const thumb = await thumbOf(page, LONG_PICTURED).boundingBox();
    const time = await row(page, LONG_PICTURED).locator('.reading-row-time').boundingBox();
    expect(thumb && time && time.x + time.width + 16).toBeLessThanOrEqual(thumb?.x ?? 0);
  });

  test('offline, cached thumbnails render and an uncached one leaves no box', async ({
    page,
    context,
  }) => {
    await addFeeds(page);
    await turnOnLoadImages(page);
    await expect(thumbOf(page, PICTURED).locator('img')).toHaveCount(1);
    await expect(thumbOf(page, BROKEN)).toHaveCount(0);
    // Off again, so after the reload no thumbnail query runs until the setting is on, offline.
    await page
      .getByRole('button', { name: strings.common.settings })
      .filter({ visible: true })
      .click();
    await loadToggle(page).click();
    await expect(loadToggle(page)).not.toBeChecked();
    await page.locator('ion-back-button').filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/list$/);
    // The held route would answer even offline; without it the request fails as a network error.
    await page.unroute(`**/__fixtures/${SLOW}`);
    await page.reload();
    await expect(rows(page)).toHaveCount(6);
    await context.setOffline(true);
    fixtureRequests = [];

    await turnOnLoadImages(page);
    // Cached: the loaded thumbnails show, and the cached failure has no box.
    await expect(thumbOf(page, PICTURED).locator('img')).toHaveAttribute(
      'src',
      /^data:image\/jpeg;base64,/,
    );
    await expect(thumbOf(page, LONG_PICTURED).locator('img')).toHaveCount(1);
    await expect(thumbOf(page, BROKEN)).toHaveCount(0);
    // Never loaded (its response was held): no box once it fails offline.
    await expect(thumbOf(page, LOADING)).toHaveCount(0);
    // The cached ones (loaded and failed) were answered from the cache, with no request.
    expect(requestsFor(THUMB)).toEqual([]);
    expect(requestsFor('thumb-missing.png')).toEqual([]);
    await context.setOffline(false);
  });

  test('a read row dims its favicon and thumbnail, and every state stays 112px tall', async ({
    page,
  }) => {
    await addFeeds(page);
    await turnOnLoadImages(page);
    await expect(thumbOf(page, PICTURED).locator('img')).toHaveCount(1);
    await expect(thumbOf(page, LONG_PICTURED).locator('img')).toHaveCount(1);
    await expect(row(page, PICTURED).locator('.reading-row-favicon')).toHaveCSS('opacity', '1');
    await expect(thumbOf(page, PICTURED)).toHaveCSS('opacity', '1');

    // Read one row and save another from the reader.
    await row(page, PICTURED).locator('button.reading-row-hit').click();
    await expect(page).toHaveURL(/\/list\/article\/\d+$/);
    await page.locator('ion-back-button').filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/list$/);
    await row(page, LONG_PICTURED).locator('button.reading-row-hit').click();
    await expect(page).toHaveURL(/\/list\/article\/\d+$/);
    await page.locator('.reader-footer-save').filter({ visible: true }).click();
    await page.getByRole('button', { name: strings.reader.markUnread }).click();
    await page.locator('ion-back-button').filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/list$/);

    await expect(row(page, PICTURED)).toHaveClass(/reading-row--read/);
    await expect(row(page, PICTURED).locator('.reading-row-favicon')).toHaveCSS('opacity', '0.6');
    await expect(thumbOf(page, PICTURED)).toHaveCSS('opacity', '0.6');
    await expect(row(page, LONG_PICTURED)).not.toHaveClass(/reading-row--read/);
    await expect(row(page, LONG_PICTURED).locator('.reading-row-saved')).toHaveCount(1);
    await expect(row(page, LONG_PICTURED).locator('.reading-row-favicon')).toHaveCSS(
      'opacity',
      '1',
    );
    await expect(thumbOf(page, LONG_PICTURED)).toHaveCSS('opacity', '1');
    for (const title of [PICTURED, BROKEN, LOADING, UNDATED, LONG_PICTURED, LONG_PLAIN]) {
      expect(await heightOf(page, title)).toBe(112);
    }
  });
});

test('a transparent image becomes a thumbnail on a white matte', async ({ page }) => {
  await page.goto('/list');
  const pixel = await page.evaluate(async (path) => {
    const { makeThumbnail } = await import(/* @vite-ignore */ path);
    // A fully transparent 8×8 PNG.
    const source = document.createElement('canvas');
    source.width = 8;
    source.height = 8;
    const thumb: string | null = await makeThumbnail(source.toDataURL('image/png'));
    if (thumb === null) {
      return null;
    }
    const image = new Image();
    image.src = thumb;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0);
    return {
      type: thumb.slice(0, 'data:image/jpeg'.length),
      size: [image.naturalWidth, image.naturalHeight],
      rgb: [...(context?.getImageData(72, 72, 1, 1).data ?? [])].slice(0, 3),
    };
  }, '/src/services/images/thumbnail.ts');
  expect(pixel?.type).toBe('data:image/jpeg');
  expect(pixel?.size).toEqual([144, 144]);
  for (const channel of pixel?.rgb ?? [0]) {
    expect(channel).toBeGreaterThan(245);
  }
});
