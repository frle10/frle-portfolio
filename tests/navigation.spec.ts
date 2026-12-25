import { expect, mobile, test } from './fixtures';

test('links navigate without a full page load', async ({ page }) => {
  await page.goto('/');
  // A window property is lost on a full load and kept across a ClientRouter swap.
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await page.locator('nav').getByRole('link', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL('/about/');
  await expect(page.locator('h1')).toHaveText('About');
  await expect(page.locator('nav [aria-current="page"]')).toHaveText('About');
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  // Lazy backgrounds are gated on this class, which every swap would otherwise drop.
  await expect(page.locator('html')).toHaveClass(/loaded/);
});

test('desktop shows the menu and no menu button', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#menu-content')).toBeVisible();
  await expect(page.locator('menu-button button')).toBeHidden();
});

test.describe('mobile menu', () => {
  test.use({ viewport: mobile });

  test('opens on click, and Escape closes it and restores focus', async ({ page }) => {
    await page.goto('/');
    const menu = page.locator('#menu-content');
    const button = page.locator('menu-button button');

    await expect(menu).toBeHidden();
    await button.click();
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');

    await menu.getByRole('link', { name: 'Work', exact: true }).focus();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
  });

  test('still works after a soft navigation', async ({ page }) => {
    await page.goto('/');
    const menu = page.locator('#menu-content');
    await page.locator('menu-button button').click();
    await menu.getByRole('link', { name: 'Work', exact: true }).click();
    await expect(page).toHaveURL('/work/');
    await expect(menu).toBeHidden();
    await page.locator('menu-button button').click();
    await expect(menu).toBeVisible();
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('is open, so the links stay reachable', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('#menu-content')).toBeVisible();
    });
  });
});
