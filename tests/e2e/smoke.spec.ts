import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 412, height: 915 } });

test('shows the app shell in md mode', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('ion-toolbar ion-title')).toHaveText('feed-reader');
  await expect(page.locator('html')).toHaveAttribute('mode', 'md');
});
