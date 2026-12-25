import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const expectTheme = async (page: Page, theme: 'light' | 'dark') => {
  const isDark = theme === 'dark';
  const html = page.locator('html');
  await (isDark ? expect(html) : expect(html).not).toHaveClass(/theme-dark/);
  await expect(page.locator('theme-toggle button')).toHaveAttribute('aria-pressed', String(isDark));
};

for (const [system, other] of [
  ['dark', 'light'],
  ['light', 'dark'],
] as const) {
  test.describe(`with a ${system} system preference`, () => {
    test.use({ colorScheme: system });

    // The first click used to do nothing when the system preference was dark.
    test('follows the system, and the first click switches', async ({ page }) => {
      await page.goto('/');
      await expectTheme(page, system);
      await page.locator('theme-toggle button').click();
      await expectTheme(page, other);
      await page.locator('theme-toggle button').click();
      await expectTheme(page, system);
    });

    test('the choice survives soft navigation and reload', async ({ page }) => {
      await page.goto('/');
      await page.locator('theme-toggle button').click();
      await page.locator('nav').getByRole('link', { name: 'Work', exact: true }).click();
      await expect(page).toHaveURL('/work/');
      await expectTheme(page, other);
      await page.reload();
      await expectTheme(page, other);
    });
  });
}
