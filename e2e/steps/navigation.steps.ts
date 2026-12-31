import { expect } from '@playwright/test';
import { Then, When } from '../support/fixtures';

When('I open {string}', async ({ app, scenario }, path: string) => {
  scenario.response = await app.open(path);
});

Then('the server responds with HTTP {int}', async ({ scenario }, status: number) => {
  expect(scenario.response, 'no navigation response captured').toBeTruthy();
  expect(scenario.response?.status()).toBe(status);
});

Then('I see the heading {string}', async ({ page }, heading: string) => {
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();
});

Then('there is a link back to the homepage', async ({ page }) => {
  await expect(page.locator('a[href="/"]').first()).toBeVisible();
});
