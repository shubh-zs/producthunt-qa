import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

// The Playwright runner executes on Node, which (unlike Bun) does not auto-load .env.
if (existsSync('.env')) process.loadEnvFile('.env');

const isCI = Boolean(process.env.CI);

/** Gherkin features → generated Playwright specs in .features-gen (run `bddgen` first). */
const testDir = defineBddConfig({
  features: 'e2e/features/**/*.feature',
  steps: ['e2e/steps/**/*.ts', 'e2e/support/fixtures.ts'],
});

export default defineConfig({
  testDir,
  fullyParallel: true,
  forbidOnly: isCI,
  // A retry is a signal, not a fix: traces are captured on the retry so flakes are diagnosable.
  retries: isCI ? 1 : 0,
  // Low parallelism on purpose: this is production, and bursts look like bots to Cloudflare.
  workers: 2,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  // Fixed paths so CI uploads exactly these: HTML report, traces/videos/screenshots, JUnit.
  outputDir: 'test-results',
  reporter: isCI
    ? [['github'], ['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }], ['junit', { outputFile: 'reports/e2e-junit.xml' }]]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: 'https://www.producthunt.com',
    testIdAttribute: 'data-test',
    // Product Hunt's launch day is defined in Pacific time — pin it for determinism.
    timezoneId: 'America/Los_Angeles',
    locale: 'en-US',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
