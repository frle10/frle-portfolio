import { expect, mobile, pagePaths, test } from './fixtures';

for (const path of pagePaths) {
  test(`${path} loads without errors`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') problems.push(message.text());
    });
    page.on('response', response => {
      if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
    });

    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);

    // Scroll to each image, since most are lazy, and check that it really decoded.
    for (const image of await page.locator('img').all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }

    expect(problems).toEqual([]);
  });

  test(`${path} fits a mobile screen`, async ({ page }) => {
    await page.setViewportSize(mobile);
    await page.goto(path);
    // global.css clips horizontal overflow, so content that is too wide is cut off rather than
    // scrollable and the <html> width never changes. The <body> scroll width still shows it.
    const contentWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(contentWidth).toBeLessThanOrEqual(mobile.width);
  });
}

test('unknown URLs get the 404 page, which is not indexable', async ({ page }) => {
  const response = await page.goto('/no-such-page/');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page Not Found');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});
