import { defineConfig, devices } from '@playwright/test';

// Not 4321: a running `pnpm dev` must never be what gets tested.
const port = 4322;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    trace: 'on-first-retry',
  },
  webServer: {
    // Tests run against the production build, since that is what Netlify serves. `--ignore-lock`
    // lets this coexist with a `pnpm preview` that is already running on another port.
    command: `pnpm build && pnpm exec astro preview --port ${port} --ignore-lock`,
    url: baseURL,
    // Reusing a server would silently test a stale build.
    reuseExistingServer: false,
  },
});
