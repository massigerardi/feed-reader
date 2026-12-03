import { expect, type Page, test } from '@playwright/test';
import { requestEstimate } from '../../src/core/analysis/batching';
import type { PromptArticle } from '../../src/core/analysis/payload';
import { format, strings } from '../../src/ui/strings';

test.use({ viewport: { width: 412, height: 915 } });

// rss2-utf8-content.xml's two items are dated 5 January 2026: this clock is within 72 hours of
// them, so both are analyzed. On 28 November 2026 both are too old to be sent.
const FIXTURE_CLOCK = Date.UTC(2026, 0, 7, 12, 0);
const TODAY = Date.UTC(2026, 10, 28, 12, 0);

const EXAMPLE_DAILY = 'https://fixtures.local/rss2-utf8-content.xml';
const CUP = 'Local team wins the cup';

// More articles than one batch of a compatible server (8), served in place of a fixture.
const MANY_FEED = 'https://fixtures.local/cap-many.xml';
const MANY_COUNT = 20;
const MANY_BODY = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Many Stories</title>
    <link>https://fixtures.local/</link>
    <description>More than one batch.</description>
${Array.from(
  { length: MANY_COUNT },
  (_, i) => `    <item>
      <title>Story number ${String(i).padStart(2, '0')}</title>
      <link>https://fixtures.local/many/${i}</link>
      <guid>many-${i}</guid>
      <pubDate>${new Date(Date.UTC(2026, 0, 7, 9, 0) - i * 60_000).toUTCString()}</pubDate>
    </item>`,
).join('\n')}
  </channel>
</rss>`;

const CONNECTION = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: false,
};

// Stores the backend, a keyless connection, this phone's consent record and the fake's mode once,
// before the app first loads.
async function seed(
  page: Page,
  { mode, on = true, cap }: { mode?: string; on?: boolean; cap?: string } = {},
) {
  await page.addInitScript(
    ({ connection, fakeMode, turnOn, dailyCap }) => {
      if (sessionStorage.getItem('seeded') !== null) {
        return;
      }
      sessionStorage.setItem('seeded', '1');
      if (turnOn) {
        localStorage.setItem('CapacitorStorage.ai.backend', 'own-key');
        localStorage.setItem('CapacitorStorage.ai.connection', JSON.stringify(connection));
        localStorage.setItem('capacitor-storage_ai.consent', '1');
      }
      if (fakeMode !== undefined) {
        localStorage.setItem('fake.ai.mode', fakeMode);
      }
      if (dailyCap !== undefined) {
        localStorage.setItem('CapacitorStorage.ai.dailyCap', dailyCap);
      }
    },
    { connection: CONNECTION, fakeMode: mode, turnOn: on, dailyCap: cap },
  );
}

const setMode = (page: Page, mode: string) =>
  page.evaluate((value) => localStorage.setItem('fake.ai.mode', value), mode);

let dialogs: string[] = [];
let foreignRequests: string[] = [];
test.beforeEach(async ({ page }) => {
  await page.route('**/__fixtures/cap-many.xml', (route) =>
    route.fulfill({ body: MANY_BODY, contentType: 'application/xml' }),
  );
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

const sheet = (page: Page) => page.locator('ion-modal.show-modal');
const shownPage = (page: Page) =>
  page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
const rows = (page: Page) => page.locator('.reading-row').filter({ visible: true });
const tags = (page: Page) => rows(page).locator('.reading-row-category > [aria-hidden="true"]');
const usage = (page: Page) => shownPage(page).locator('.ai-usage');
const group = (page: Page, index: 0 | 1) => usage(page).locator('.ai-usage-group').nth(index);
const articlesValue = (page: Page, index: 0 | 1) =>
  group(page, index).locator('ion-item').nth(0).locator('.ai-usage-value');
const tokensValue = (page: Page, index: 0 | 1) =>
  group(page, index).locator('ion-item').nth(1).locator('.ai-usage-value ion-note');
const estimated = (page: Page, index: 0 | 1) => group(page, index).locator('.ai-usage-estimated');
const removeButton = (page: Page) => shownPage(page).locator('.ai-analysis-remove ion-button');
const alert = (page: Page) => page.locator('ion-alert');
const slot = (page: Page) => page.locator('.analysis-status').filter({ visible: true });
const limitSection = (page: Page) => shownPage(page).locator('.ai-limit');
const limitField = (page: Page) => limitSection(page).locator('ion-input');
const limitInput = (page: Page) => limitField(page).locator('input');
const saveLimit = (page: Page) => limitSection(page).locator('ion-button');
const limitProgress = (page: Page) => group(page, 0).locator('.ai-usage-limit');
const toast = (page: Page) => page.locator('ion-toast');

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
  await expect(
    page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden) ion-header ion-title'),
  ).toHaveText([strings.app.name]);
}

// Opens the AI analysis page from Settings, without a reload.
async function openAiPage(page: Page) {
  await page
    .getByRole('button', { name: strings.common.settings })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
  await shownPage(page).locator('ion-item').filter({ hasText: strings.ai.title }).click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
}

async function recordedCalls(page: Page): Promise<PromptArticle[][]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake.ai.calls') ?? '[]'));
}

// What the fake reports in ok mode for a batch of n: 100 + 50n input and 20n output tokens.
const okTokens = (calls: PromptArticle[][]) =>
  calls.reduce((sum, batch) => sum + 100 + 50 * batch.length + 20 * batch.length, 0);

const shown = (value: number) => new Intl.NumberFormat('en').format(value);

async function expectFigures(
  page: Page,
  index: 0 | 1,
  figures: { articles: number; tokens: number; estimated?: number },
) {
  await expect(articlesValue(page, index)).toHaveText(shown(figures.articles));
  await expect(tokensValue(page, index)).toHaveText(shown(figures.tokens));
  if (figures.estimated === undefined) {
    await expect(estimated(page, index)).toHaveCount(0);
  } else {
    await expect(estimated(page, index)).toHaveText(
      format(strings.ai.usage.estimated, { count: figures.estimated }),
    );
  }
}

test('after analyzing, the AI analysis page shows the articles analyzed and tokens used for Today and This month', async ({
  page,
}) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
  await seed(page);
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(tags(page)).toHaveCount(2);

  // A key test is a billed request too: 240 tokens for its two sample articles, no article stored.
  await page.goto('/settings/ai/connect');
  await page.getByRole('button', { name: strings.ai.test.button }).click();
  await expect(shownPage(page).locator('.ai-connect-result')).toHaveText(strings.ai.test.ok);

  await page.goto('/settings/ai');
  const calls = await recordedCalls(page);
  expect(calls.map((batch) => batch.length)).toEqual([2, 2]);
  await expect(usage(page).locator('ion-list-header')).toHaveText(strings.ai.usage.header);
  await expect(usage(page).locator('.ai-usage-group-title')).toHaveText([
    strings.ai.usage.today,
    strings.ai.usage.month,
  ]);
  await expect(group(page, 0).locator('ion-item ion-label')).toHaveText([
    strings.ai.usage.articles,
    strings.ai.usage.tokens,
  ]);
  const figures = { articles: 2, tokens: okTokens(calls) };
  expect(figures.tokens).toBe(240 + 240);
  await expectFigures(page, 0, figures);
  // This month equals Today.
  await expectFigures(page, 1, figures);
  await expect(usage(page).locator('.ai-usage-help')).toHaveText(strings.ai.usage.help);
  await expect(group(page, 0)).toHaveAccessibleName(strings.ai.usage.today);
});

test('a billed timeout counts its booking as estimated, and the figures update after a run without leaving the page', async ({
  page,
}) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
  await seed(page, { mode: 'timeout' });
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await expect.poll(async () => (await recordedCalls(page)).length).toBe(1);

  await openList(page);
  await openAiPage(page);
  const [failed] = await recordedCalls(page);
  // The fake has no output headroom.
  const booking = requestEstimate(failed, 0);
  await expectFigures(page, 0, { articles: 0, tokens: booking, estimated: booking });
  await expectFigures(page, 1, { articles: 0, tokens: booking, estimated: booking });

  // The hold ends after a minute and the articles are due again after 5: the next run succeeds
  // while the page stays open.
  await setMode(page, 'ok');
  await page.clock.fastForward('05:01');
  await expect.poll(async () => (await recordedCalls(page)).length).toBe(2);
  const [, ok] = await recordedCalls(page);
  const tokens = booking + okTokens([ok]);
  await expectFigures(page, 0, { articles: 2, tokens, estimated: booking });
  await expect(page).toHaveURL(/\/settings\/ai$/);
});

test('ok mode shows no estimated line', async ({ page }) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
  await seed(page);
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(tags(page)).toHaveCount(2);
  await openAiPage(page);
  await expectFigures(page, 0, { articles: 2, tokens: okTokens(await recordedCalls(page)) });
  await expect(usage(page).locator('.ai-usage-estimated')).toHaveCount(0);
});

test('the sections are in order: backend picker, Usage, Daily token limit, What is sent, Remove API key; Usage stays after the removal', async ({
  page,
}) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
  await seed(page);
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(tags(page)).toHaveCount(2);
  await page.goto('/settings/ai');
  await expect(usage(page)).toHaveCount(1);
  const order: string[] = await shownPage(page)
    .locator('ion-content > *')
    .evaluateAll((sections) => sections.map((section) => section.className));
  expect(order.map((name) => name.split(' ').find((part) => part.startsWith('ai-')))).toEqual([
    'ai-analysis-list',
    'ai-analysis-list',
    'ai-limit',
    'ai-analysis-list',
    'ai-analysis-remove',
  ]);
  expect(order[1]).toContain('ai-usage');

  await removeButton(page).click();
  await alert(page)
    .locator('button')
    .filter({ hasText: strings.ai.removeConnection.confirm })
    .click();
  await expect(toast(page)).toHaveText(strings.ai.removeConnection.done);
  await expect(removeButton(page)).toHaveCount(0);
  await expect(limitSection(page)).toHaveCount(0);
  // The ledger has rows, so Usage stays.
  await expectFigures(page, 0, { articles: 2, tokens: 240 });
});

test('a fresh profile with no connection and no ledger rows shows no Usage section', async ({
  page,
}) => {
  await page.goto('/settings/ai');
  await expect(shownPage(page).locator('ion-radio-group')).toHaveCount(1);
  await expect(shownPage(page).locator('ion-radio[value="none"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(usage(page)).toHaveCount(0);
  await expect(limitSection(page)).toHaveCount(0);
});

test('a saved connection with no ledger rows yet shows 0 everywhere', async ({ page }) => {
  await seed(page);
  await page.goto('/settings/ai');
  await expect(usage(page)).toHaveCount(1);
  await expectFigures(page, 0, { articles: 0, tokens: 0 });
  await expectFigures(page, 1, { articles: 0, tokens: 0 });
});

test('articles older than 72 hours are never sent, get no category or reader line, and cost nothing', async ({
  page,
}) => {
  await page.clock.install({ time: TODAY });
  await seed(page);
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(rows(page)).toHaveCount(2);
  // A resume asks for another run; neither finds anything to send.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  expect(await recordedCalls(page)).toEqual([]);
  await expect(tags(page)).toHaveCount(0);

  await rows(page).filter({ hasText: CUP }).locator('button.reading-row-hit').click();
  await expect(page.locator('.reader-title').filter({ visible: true })).toHaveText(CUP);
  await expect(page.locator('.reader-category').filter({ visible: true })).toHaveCount(0);

  await page.goto('/settings/ai');
  await expectFigures(page, 0, { articles: 0, tokens: 0 });
  expect(await recordedCalls(page)).toEqual([]);
});

// The fake's expensive mode reports far more than the first batch's estimate, so the day ends that
// batch above a 20,000 cap and the next booking is refused.
async function reachCap(page: Page) {
  await page.clock.install({ time: FIXTURE_CLOCK });
  await seed(page, { mode: 'expensive', cap: '20000' });
  await page.goto('/feeds');
  await addFeed(page, MANY_FEED);
  await expect.poll(async () => (await recordedCalls(page)).length).toBe(1);
  await openList(page);
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.cap);
}

test('at the daily cap analysis pauses after one batch, says so with Change limit, and stays paused after a reload', async ({
  page,
}) => {
  await reachCap(page);
  const [first] = await recordedCalls(page);
  expect(first).toHaveLength(8);
  await expect(slot(page).locator('ion-button')).toHaveText(strings.aiStatus.changeLimit);

  // A reload starts a run, which the cap gate stops before anything is sent.
  await page.reload();
  await expect(slot(page).locator('.analysis-status-text')).toHaveText(strings.aiStatus.cap);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  expect(await recordedCalls(page)).toHaveLength(1);
  await expect(slot(page).locator('ion-button')).toHaveText(strings.aiStatus.changeLimit);

  await page
    .getByRole('button', { name: strings.common.settings })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(
    shownPage(page).locator('ion-item').filter({ hasText: strings.ai.title }).locator('ion-note'),
  ).toHaveText(strings.settings.aiPaused);
});

test('Change limit opens the Daily token limit focused, and a raised limit resumes analysis at once', async ({
  page,
}) => {
  await reachCap(page);
  await slot(page).locator('ion-button').click();
  await expect(page).toHaveURL(/\/settings\/ai\?focus=limit$/);
  await expect(limitInput(page)).toBeFocused();
  await expect(limitField(page)).toBeInViewport();
  await expect(limitInput(page)).toHaveValue('20000');

  await setMode(page, 'ok');
  await limitInput(page).fill('100000000');
  await expect(saveLimit(page)).not.toHaveAttribute('disabled');
  await saveLimit(page).click();
  await expect(toast(page)).toHaveText(strings.ai.limit.saved);
  // No reload or other trigger: the save itself starts the run.
  await expect.poll(async () => (await recordedCalls(page)).length).toBeGreaterThanOrEqual(2);
  await expect(saveLimit(page)).toHaveAttribute('disabled', '');

  // Every article is sent once, and the cap message leaves.
  await expect
    .poll(async () => (await recordedCalls(page)).flat().length, { timeout: 15_000 })
    .toBe(MANY_COUNT);
  await page.goto('/list');
  await expect(rows(page).first()).toBeVisible();
  await expect(slot(page)).toHaveCount(0);

  await page.goto('/settings/ai');
  await expect(limitInput(page)).toHaveValue('100000000');
  expect(await page.evaluate(() => localStorage.getItem('CapacitorStorage.ai.dailyCap'))).toBe(
    '100000000',
  );
});

test('the Daily token limit shows 200000 by default, refuses anything below 20,000 or not a whole number, and shows today against it', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/settings/ai');
  await expect(limitField(page)).toContainText(strings.ai.limit.label);
  await expect(limitInput(page)).toHaveAttribute('inputmode', 'numeric');
  await expect(limitInput(page)).toHaveValue('200000');
  // Only the focus marker focuses the field.
  await expect(limitInput(page)).not.toBeFocused();
  await expect(limitField(page).getByText(strings.ai.limit.help)).toBeVisible();
  await expect(saveLimit(page)).toHaveText(strings.ai.limit.save);
  await expect(saveLimit(page)).toHaveAttribute('disabled', '');
  expect((await saveLimit(page).boundingBox())?.height).toBeGreaterThanOrEqual(48);

  const invalid = format(strings.ai.limit.invalid, { min: 20_000 });
  expect(invalid).toBe('Enter a whole number of at least 20,000.');
  for (const value of ['19999', '1.5', '200,000', '']) {
    await limitInput(page).fill(value);
    await expect(limitField(page).getByText(invalid)).toBeVisible();
    await expect(saveLimit(page)).toHaveAttribute('disabled', '');
  }
  await limitInput(page).fill('200000');
  await expect(limitField(page).getByText(invalid)).toBeHidden();
  await expect(saveLimit(page)).toHaveAttribute('disabled', '');
  await limitInput(page).fill('50000');
  await expect(saveLimit(page)).not.toHaveAttribute('disabled');

  await expect(limitProgress(page).locator('ion-progress-bar')).toHaveCount(1);
  await expect(limitProgress(page).locator('.ai-usage-limit-text')).toHaveText(
    '0 of 200,000 tokens today',
  );

  // The sections are in order: backend picker, Usage, Daily token limit, What is sent, Remove.
  const order: string[] = await shownPage(page)
    .locator('ion-content > *')
    .evaluateAll((sections) => sections.map((section) => section.className));
  expect(order.map((name) => name.split(' ').find((part) => part.startsWith('ai-')))).toEqual([
    'ai-analysis-list',
    'ai-analysis-list',
    'ai-limit',
    'ai-analysis-list',
    'ai-analysis-remove',
  ]);
});

test('the keyboard action key saves the limit, and the Today line follows it', async ({ page }) => {
  await page.clock.install({ time: FIXTURE_CLOCK });
  await seed(page);
  await page.goto('/feeds');
  await addFeed(page, EXAMPLE_DAILY);
  await openList(page);
  await expect(tags(page)).toHaveCount(2);
  await openAiPage(page);
  const used = okTokens(await recordedCalls(page));
  await expect(limitProgress(page).locator('.ai-usage-limit-text')).toHaveText(
    format(strings.ai.usage.ofLimit, { used, limit: 200_000 }),
  );
  await expect(limitProgress(page).locator('ion-progress-bar')).toHaveJSProperty(
    'value',
    used / 200_000,
  );
  await limitInput(page).fill(' 30000 ');
  await limitInput(page).press('Enter');
  await expect(toast(page)).toHaveText(strings.ai.limit.saved);
  await expect(limitProgress(page).locator('.ai-usage-limit-text')).toHaveText(
    format(strings.ai.usage.ofLimit, { used, limit: 30_000 }),
  );
});

test('a direct load with the focus marker focuses the Daily token limit', async ({ page }) => {
  await seed(page);
  await page.goto('/settings/ai?focus=limit');
  await expect(limitInput(page)).toBeFocused();
  await expect(limitField(page)).toBeInViewport();
});
