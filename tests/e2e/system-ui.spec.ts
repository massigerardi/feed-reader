/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';

test.use({ viewport: { width: 412, height: 915 } });

// Perceived brightness (0-255) of a computed `rgb(r, g, b)` colour.
function brightness(color: string): number {
  const [r, g, b] = (color.match(/\d+/g) ?? []).map(Number);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

async function themeColors(page: Page) {
  await page.goto('/');
  const toolbar = page.locator('ion-header ion-toolbar');
  await expect(toolbar).toBeVisible();
  const primary = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--ion-color-primary').trim(),
  );
  const toolbarBackground = await toolbar.evaluate((el) => {
    const background = el.shadowRoot?.querySelector('.toolbar-background');
    return background ? getComputedStyle(background).backgroundColor : '';
  });
  return { primary, toolbarBackground };
}

test('the header reaches under the status bar and its title clears it', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() =>
    document.documentElement.style.setProperty('--ion-safe-area-top', '24px'),
  );
  const toolbar = page.locator('ion-header ion-toolbar');
  const toolbarBox = await toolbar.boundingBox();
  expect(toolbarBox?.y).toBe(0);
  const background = await toolbar.evaluate((el) => {
    const rect = el.shadowRoot?.querySelector('.toolbar-background')?.getBoundingClientRect();
    return rect ? { top: rect.top, bottom: rect.bottom } : null;
  });
  expect(background?.top).toBeLessThanOrEqual(0);
  expect(background?.bottom).toBeGreaterThanOrEqual(24);
  const titleBox = await page.locator('ion-header ion-title').boundingBox();
  expect(titleBox?.y).toBeGreaterThanOrEqual(24);
});

test('the tab bar clears the navigation bar and the content ends on it, padded once', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() =>
    document.documentElement.style.setProperty('--ion-safe-area-bottom', '48px'),
  );
  const tabBar = page.locator('ion-tab-bar');
  await expect(tabBar).toHaveCSS('padding-bottom', '48px');
  const tabBarBox = await tabBar.boundingBox();
  const tabBarTop = tabBarBox?.y ?? 0;
  expect(tabBarTop + (tabBarBox?.height ?? 0)).toBe(915);

  const content = page.locator('ion-content');
  await content.evaluate(async (el) => {
    const tall = document.createElement('div');
    tall.id = 'tall';
    tall.style.height = '2000px';
    el.append(tall);
    await (el as HTMLElement & { scrollToBottom(duration: number): Promise<void> }).scrollToBottom(
      0,
    );
  });
  const tallBox = await page.locator('#tall').boundingBox();
  const bottom = (tallBox?.y ?? 0) + (tallBox?.height ?? 0);
  // Scrolled to the end, the content sits right on the tab bar: the inset is not added again.
  expect(bottom).toBeLessThanOrEqual(tabBarTop);
  expect(bottom).toBeGreaterThan(tabBarTop - 1);
});

test('light mode uses the brand primary and a light toolbar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const { primary, toolbarBackground } = await themeColors(page);
  expect(primary.toLowerCase()).toBe('#c2410c');
  expect(brightness(toolbarBackground)).toBeGreaterThan(200);
});

test('dark mode uses the dark brand primary and a dark toolbar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const { primary, toolbarBackground } = await themeColors(page);
  expect(primary.toLowerCase()).toBe('#fb923c');
  expect(brightness(toolbarBackground)).toBeLessThan(60);
});

test('the app starts without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('ion-header ion-title')).toBeVisible();
  expect(errors).toEqual([]);
});
