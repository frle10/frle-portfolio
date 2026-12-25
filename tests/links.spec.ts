import { expect, pagePaths, test } from './fixtures';

// Internal only. External sites go down for reasons a pull request cannot fix.
test('every internal link and asset resolves', async ({ page, request, baseURL }) => {
  const foundOn = new Map<string, string>();

  for (const path of pagePaths) {
    await page.goto(path);
    const urls = await page.evaluate(() => [
      ...[...document.querySelectorAll('[href]')].map(el => el.getAttribute('href')!),
      ...[...document.querySelectorAll('[src]')].map(el => el.getAttribute('src')!),
      ...[...document.querySelectorAll('[srcset]')].flatMap(el =>
        el
          .getAttribute('srcset')!
          .split(',')
          .map(candidate => candidate.trim().split(/\s+/)[0]),
      ),
      ...[...document.querySelectorAll('meta[property="og:image"]')].map(el =>
        el.getAttribute('content')!,
      ),
    ]);

    for (const raw of urls) {
      const url = new URL(raw, new URL(path, baseURL));
      // Canonical, RSS and og:image URLs name the production origin; check them locally.
      if (url.origin === new URL(baseURL!).origin || url.origin === 'https://frle.dev') {
        foundOn.set(url.pathname, path);
      }
    }
  }

  expect(foundOn.size).toBeGreaterThan(pagePaths.length);
  const broken: string[] = [];
  for (const [url, source] of foundOn) {
    const response = await request.get(url);
    if (!response.ok()) broken.push(`${response.status()} ${url} (on ${source})`);
  }
  expect(broken).toEqual([]);
});

test('sitemap and RSS feed cover the published pages', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap-0.xml')).text();
  const listed = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(
    ([, loc]) => new URL(loc).pathname,
  );
  expect(listed.sort()).toEqual([...pagePaths].sort());

  const feed = await (await request.get('/rss.xml')).text();
  for (const path of pagePaths.filter(path => /^\/work\/.+/.test(path))) {
    expect(feed).toContain(`<link>https://frle.dev${path}</link>`);
  }
});
