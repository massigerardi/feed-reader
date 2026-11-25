import { expect, type Page, test } from '@playwright/test';
import type { ReaderNode } from '../../src/services/reader/sanitize';
import { strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

const HOSTILE = 'https://fixtures.local/rss2-hostile-content.xml';
const BASE = 'https://ex.com/post/1';
// Served by the Vite dev server, so the sanitizer runs in the real browser DOM.
const SANITIZER = '/src/services/reader/sanitize.ts';

// Any alert/confirm/prompt fails the test: feed text must never execute. Nothing may contact a
// host other than the dev server: fixture feeds come through it, and reader images never load.
let dialogs: string[] = [];
let foreignRequests: string[] = [];
test.beforeEach(({ page }) => {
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
});
test.afterEach(() => {
  expect(dialogs).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

type Sanitizer = typeof import('../../src/services/reader/sanitize');

// sanitizeArticleHtml(html, baseUrl) run in the page.
function sanitize(page: Page, html: string, baseUrl: string | null = BASE): Promise<ReaderNode[]> {
  return page.evaluate(
    async ({ path, html, baseUrl }) => {
      const sanitizer: Sanitizer = await import(/* @vite-ignore */ path);
      return sanitizer.sanitizeArticleHtml(html, baseUrl);
    },
    { path: SANITIZER, html, baseUrl },
  );
}

const text = (value: string): ReaderNode => ({ type: 'text', text: value });
const element = (
  tag: string,
  children: ReaderNode[],
  attrs: Record<string, string> = {},
): ReaderNode => ({ type: 'element', tag, attrs, children });

test.describe('sanitizeArticleHtml', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/feeds');
  });

  test('resolves relative links and drops unsafe targets', async ({ page }) => {
    expect(await sanitize(page, '<a href="/a">x</a>')).toEqual([
      element('a', [text('x')], { href: 'https://ex.com/a' }),
    ]);
    for (const href of [
      'javascript:alert(1)',
      ' JaVaScRiPt:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'http://[bad',
    ]) {
      expect(await sanitize(page, `<a href="${href}">x</a>`)).toEqual([element('a', [text('x')])]);
    }
    expect(await sanitize(page, '<a href="mailto:me@ex.com">m</a>')).toEqual([
      element('a', [text('m')], { href: 'mailto:me@ex.com' }),
    ]);
    // Without a base URL a relative link cannot resolve.
    expect(await sanitize(page, '<a href="/a">x</a>', null)).toEqual([element('a', [text('x')])]);
  });

  test('turns images into image nodes with a resolved http(s) source', async ({ page }) => {
    expect(await sanitize(page, '<img src="/i.png">')).toEqual([
      { type: 'image', src: 'https://ex.com/i.png', width: null, height: null, alt: '' },
    ]);
    expect(
      await sanitize(page, '<img src="/i.png" width="600" height="400px" alt=" A cat ">'),
    ).toEqual([
      { type: 'image', src: 'https://ex.com/i.png', width: 600, height: 400, alt: 'A cat' },
    ]);
    expect(await sanitize(page, '<img data-src="lazy.jpg">')).toEqual([
      { type: 'image', src: 'https://ex.com/post/lazy.jpg', width: null, height: null, alt: '' },
    ]);
    expect(await sanitize(page, '<img data-lazy-src="//cdn.ex.com/l.jpg">')).toEqual([
      { type: 'image', src: 'https://cdn.ex.com/l.jpg', width: null, height: null, alt: '' },
    ]);
    expect(await sanitize(page, '<img srcset="/s1.jpg 1x, /s2.jpg 2x">')).toEqual([
      { type: 'image', src: 'https://ex.com/s1.jpg', width: null, height: null, alt: '' },
    ]);
    // A data: placeholder gives way to the lazy-loaded source.
    expect(
      await sanitize(page, '<img src="data:image/gif;base64,R0lGOD" data-src="/real.jpg">'),
    ).toEqual([
      { type: 'image', src: 'https://ex.com/real.jpg', width: null, height: null, alt: '' },
    ]);
    expect(await sanitize(page, '<img src="data:image/png;base64,AAAA">')).toEqual([]);
    expect(await sanitize(page, '<img src="javascript:alert(1)">')).toEqual([]);
  });

  test('removes tracking pixels, and only them', async ({ page }) => {
    for (const html of [
      '<img src="/a.gif" width="1" height="1">',
      '<img src="/a.gif" width="0">',
      '<img src="/a.gif" height="2px">',
      '<img src="https://pixel.wp.com/g.gif?blog=1">',
      '<img src="https://stats.wordpress.com/b.gif">',
      '<img src="https://ad.doubleclick.net/x.png">',
      '<img src="https://feeds.feedburner.com/~r/site/~4/abc">',
      '<img src="https://feeds.feedburner.com/~ff/site?d=yIl2AUoC8zA">',
      '<img src="https://ex.com/pixel/open">',
      '<img src="https://ex.com/track.gif?u=1">',
      '<img src="https://ex.com/tracking/123">',
    ]) {
      expect(await sanitize(page, html), html).toEqual([]);
    }
    expect(
      await sanitize(
        page,
        '<img src="/pixel.gif" width="1" height="1"><img src="/real.jpg" width="600" height="400">',
      ),
    ).toEqual([
      { type: 'image', src: 'https://ex.com/real.jpg', width: 600, height: 400, alt: '' },
    ]);
    // Not trackers: a path that only contains the words, and a wide image.
    expect(
      await sanitize(page, '<img src="/pixels/art.jpg"><img src="/a.jpg" width="100%">'),
    ).toEqual([
      { type: 'image', src: 'https://ex.com/pixels/art.jpg', width: null, height: null, alt: '' },
      { type: 'image', src: 'https://ex.com/a.jpg', width: null, height: null, alt: '' },
    ]);
  });

  test('exports the tracker patterns and pixel check', async ({ page }) => {
    const result = await page.evaluate(async (path) => {
      const sanitizer: Sanitizer = await import(/* @vite-ignore */ path);
      const img = (attrs: string) =>
        new DOMParser().parseFromString(`<img ${attrs}>`, 'text/html').body
          .firstElementChild as Element;
      return {
        patterns: sanitizer.TRACKER_PATTERNS.length,
        pixel: sanitizer.isTrackingPixel(img('width="1" height="1"'), 'https://ex.com/a.jpg'),
        tracker: sanitizer.isTrackingPixel(img(''), 'https://pixel.wp.com/g.gif'),
        photo: sanitizer.isTrackingPixel(img('width="600"'), 'https://ex.com/a.jpg'),
      };
    }, SANITIZER);
    expect(result).toEqual({ patterns: 5, pixel: true, tracker: true, photo: false });
  });

  test('replaces embedded media with media nodes', async ({ page }) => {
    expect(
      await sanitize(
        page,
        [
          '<iframe src="https://www.youtube.com/embed/x"></iframe>',
          '<video controls><source src="/clip.mp4"></video>',
          '<video src="/own.mp4"><source src="/other.mp4"></video>',
          '<audio src="https://ex.com/a.mp3"></audio>',
          '<embed src="/e.swf">',
          '<object data="/o.swf"><embed src="/inner.swf"></object>',
          '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
          '<iframe src="javascript:alert(1)"></iframe>',
        ].join(''),
      ),
    ).toEqual([
      { type: 'media', url: 'https://www.youtube.com/embed/x' },
      { type: 'media', url: 'https://ex.com/clip.mp4' },
      { type: 'media', url: 'https://ex.com/own.mp4' },
      { type: 'media', url: 'https://ex.com/a.mp3' },
      { type: 'media', url: 'https://ex.com/e.swf' },
      { type: 'media', url: 'https://ex.com/o.swf' },
      { type: 'media', url: null },
      { type: 'media', url: null },
    ]);
  });

  test('removes forms and document-level tags with their contents', async ({ page }) => {
    expect(
      await sanitize(
        page,
        [
          '<form action="https://evil.example"><p>Inside the form</p><input name="a"></form>',
          '<button>Press</button><select><option>One</option></select><textarea>Typed</textarea>',
          '<input value="x"><style>p { color: red }</style><noscript>No script</noscript>',
          '<font color="red">Font text</font><link rel="stylesheet" href="/x.css">',
          '<p>Kept</p><meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/">',
        ].join(''),
      ),
    ).toEqual([element('p', [text('Kept')])]);
  });

  test('drops scripts, svg, math, handlers and presentation attributes', async ({ page }) => {
    expect(
      await sanitize(
        page,
        [
          '<script>alert(1)</script><svg onload="alert(1)"><circle r="4"></circle></svg>',
          '<math><mi>x</mi></math><template><p>T</p></template>',
          '<p style="color:red" class="c" id="i" onclick="alert(1)" data-x="1" title="T">Styled</p>',
          '<div><section><b onmouseover="alert(1)">Bold</b></section></div>',
        ].join(''),
      ),
    ).toEqual([
      element('p', [text('Styled')], { title: 'T' }),
      element('div', [element('b', [text('Bold')])]),
    ]);
  });

  test('keeps table spans and datetime values', async ({ page }) => {
    expect(
      await sanitize(
        page,
        '<table><tbody><tr><td colspan="2" rowspan="3">Cell</td></tr></tbody></table><time datetime="2026-01-05">Jan 5</time>',
      ),
    ).toEqual([
      element('table', [
        element('tbody', [
          element('tr', [element('td', [text('Cell')], { colspan: '2', rowspan: '3' })]),
        ]),
      ]),
      element('time', [text('Jan 5')], { datetime: '2026-01-05' }),
    ]);
  });

  test('ignores markers smuggled in by the feed', async ({ page }) => {
    expect(
      await sanitize(
        page,
        '<reader-image data-reader-src="https://evil.example/t.gif"></reader-image><reader-media data-reader-url="https://evil.example/v"></reader-media><p data-reader-src="https://evil.example/x">Text</p>',
      ),
    ).toEqual([element('p', [text('Text')])]);
  });

  test('gives deep-equal output for the same input', async ({ page }) => {
    const html =
      '<p>A <a href="/a">link</a></p><img src="/i.png" width="4" height="3"><iframe src="/v"></iframe><script>x</script>';
    const [first, second] = await Promise.all([sanitize(page, html), sanitize(page, html)]);
    expect(first.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
  });

  test('returns nothing for HTML made only of removed content', async ({ page }) => {
    expect(await sanitize(page, '<script>alert(1)</script>')).toEqual([]);
    expect(await sanitize(page, '\n<style>p{}</style>\n<img src="/p.gif" width="1">\n')).toEqual(
      [],
    );
    expect(await sanitize(page, '')).toEqual([]);
  });

  test('never touches the live document', async ({ page }) => {
    const before = await page.evaluate(() => ({
      baseURI: document.baseURI,
      bases: document.querySelectorAll('base').length,
    }));
    await sanitize(page, '<base href="https://evil.example/"><a href="/a">x</a>');
    expect(
      await page.evaluate(() => ({
        baseURI: document.baseURI,
        bases: document.querySelectorAll('base').length,
      })),
    ).toEqual(before);
  });
});

test.describe('the reader on hostile feed content', () => {
  const sheet = (page: Page) => page.locator('ion-modal.show-modal');
  const actionSheet = (page: Page) => page.locator('ion-action-sheet.link-sheet');
  const body = (page: Page) => page.locator('.reader-body');

  async function addHostileFeed(page: Page) {
    await page.goto('/feeds');
    await page.locator('ion-fab-button').click();
    await sheet(page).locator('input').fill(HOSTILE);
    await sheet(page).locator('ion-button[type="submit"]').click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 30_000 });
    await page.locator('ion-tab-button[tab="list"]').click();
    await expect(page).toHaveURL(/\/list$/);
  }

  async function openItem(page: Page, title: string) {
    await page
      .locator('.reading-row')
      .filter({ hasText: title })
      .locator('button.reading-row-hit')
      .click();
    await expect(page).toHaveURL(/\/list\/article\/\d+$/);
    await expect(page.locator('.reader-title')).toHaveText(title);
  }

  async function back(page: Page) {
    await page.locator('ion-back-button').click();
    await expect(page).toHaveURL(/\/list$/);
  }

  // Attributes and elements that must never reach the reader body.
  async function leftovers(page: Page) {
    return body(page).evaluate((root) => {
      const found: string[] = [];
      for (const el of root.querySelectorAll('*')) {
        for (const { name, value } of el.attributes) {
          const ownClass =
            name === 'class' &&
            (el.localName === 'ion-icon' ||
              value.split(/\s+/).every((token) => token.startsWith('reader-')));
          if (
            name.startsWith('on') ||
            name === 'style' ||
            name === 'id' ||
            (name === 'class' && !ownClass)
          ) {
            found.push(`${el.localName}[${name}]`);
          }
        }
      }
      for (const el of root.querySelectorAll(
        'script, svg, iframe, form, input, meta, video, audio, img, embed, object, style, select, textarea',
      )) {
        found.push(el.localName);
      }
      return found;
    });
  }

  test('no script runs and no handler, presentation attribute or active element survives', async ({
    page,
  }) => {
    await addHostileFeed(page);
    for (const title of ['Links', 'Scripts', 'Trackers', 'Media']) {
      await openItem(page, title);
      await expect(body(page)).toBeVisible();
      expect(await leftovers(page), title).toEqual([]);
      await back(page);
    }

    await openItem(page, 'Scripts');
    await expect(body(page).locator('p')).toHaveText([
      'Before the scripts.',
      'Styled paragraph.',
      'After the scripts.',
    ]);
    await back(page);

    await openItem(page, 'Empty');
    await expect(page.locator('.reader-message')).toHaveText(strings.reader.noText);
    await expect(body(page)).toHaveCount(0);
  });

  test('a link opens the share sheet and never navigates', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await addHostileFeed(page);
    await openItem(page, 'Links');
    const url = page.url();

    await body(page).getByText('relative link').click();
    await expect(actionSheet(page)).toBeVisible();
    await expect(actionSheet(page).locator('.action-sheet-title')).toHaveText(
      'https://fixtures.local/a',
    );
    await expect(actionSheet(page).locator('button.action-sheet-button')).toHaveText([
      strings.linkSheet.share,
      strings.linkSheet.copy,
    ]);
    expect(page.url()).toBe(url);

    await actionSheet(page).getByRole('button', { name: strings.linkSheet.copy }).click();
    await expect(page.locator('ion-toast')).toHaveText(strings.linkSheet.copied);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'https://fixtures.local/a',
    );
    expect(page.url()).toBe(url);

    // The javascript: link lost its href: its text is inert.
    await expect(body(page).locator('a')).toHaveCount(2);
    await body(page).getByText('script link').click();
    await expect(actionSheet(page)).toHaveCount(0);
    expect(page.url()).toBe(url);
  });

  test('tracking pixels leave no placeholder, the real image does', async ({ page }) => {
    await addHostileFeed(page);
    await openItem(page, 'Trackers');
    await expect(body(page).locator('.reader-image')).toHaveCount(1);
    await expect(
      body(page).getByRole('button', { name: strings.reader.images.tapToLoad }),
    ).toHaveAccessibleDescription('A real photo');
  });

  test('embedded media become placeholders that open the share sheet', async ({ page }) => {
    await addHostileFeed(page);
    await openItem(page, 'Media');
    const url = page.url();

    const media = body(page).locator('.reader-media');
    await expect(media).toHaveCount(2);
    await expect(media.nth(0)).toContainText(strings.reader.embeddedMedia);
    await expect(media.nth(0).locator('.reader-media-host')).toHaveText('www.youtube.com');
    await expect(media.nth(1).locator('.reader-media-host')).toHaveText('fixtures.local');
    await expect(body(page).locator('input, select, textarea, form')).toHaveCount(0);
    await expect(body(page).locator('button:not(.reader-media)')).toHaveCount(0);

    await media.nth(0).click();
    await expect(actionSheet(page)).toBeVisible();
    await expect(actionSheet(page).locator('.action-sheet-title')).toHaveText(
      'https://www.youtube.com/embed/x',
    );
    await expect(actionSheet(page).locator('button.action-sheet-button')).toHaveText([
      strings.linkSheet.share,
      strings.linkSheet.copy,
    ]);
    expect(page.url()).toBe(url);
  });
});
