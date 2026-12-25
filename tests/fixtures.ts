import { readdirSync } from 'node:fs';
import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

// Read from disk so that a new project is covered without touching the tests.
const projectPaths = readdirSync('src/content/work')
  .filter(file => file.endsWith('.md'))
  .map(file => `/work/${file.replace(/\.md$/, '')}/`);

export const pagePaths = ['/', '/work/', '/about/', ...projectPaths];

export const mobile = { width: 390, height: 844 };

export const test = base.extend<{ stubFonts: void }>({
  // Google Fonts is the only third party a page loads. Stub it so that tests do not depend on it.
  stubFonts: [
    async ({ context }, use) => {
      await context.route('https://fonts.googleapis.com/**', route =>
        route.fulfill({ contentType: 'text/css', body: '' }),
      );
      await use();
    },
    { auto: true },
  ],
});
