import { existsSync, readFileSync } from 'node:fs';
import { devices, expect, test } from '@playwright/test';
import { HomePage } from '../pages/HomePage';
import { Given, Then, When } from '../support/fixtures';

const SESSION_FILE = '.auth/user.json';

Given('I am logged in with the saved session', async ({ context, homePage }) => {
  test.skip(!existsSync(SESSION_FILE), `LOCAL-ONLY: needs ${SESSION_FILE} (log in once; see README)`);
  const state = JSON.parse(readFileSync(SESSION_FILE, 'utf8')) as { cookies: Parameters<typeof context.addCookies>[0] };
  await context.addCookies(state.cookies);
  await homePage.open();
  await expect(homePage.profileLink, `saved session in ${SESSION_FILE} is not valid any more: log in again`).toBeVisible();
});

Given('I keep a copy of my session cookies', async ({ context, scenario }) => {
  // What an attacker would hold after stealing the cookie jar (malware, shared PC, leaked logs).
  scenario.savedCookies = await context.cookies();
  expect(scenario.savedCookies.some((c) => c.name === '_producthunt_session_production')).toBe(true);
});

When('I log out', async ({ homePage }) => {
  await homePage.logout();
});

Then('the site shows me as logged out', async ({ homePage }) => {
  await expect(homePage.signInLink).toBeVisible();
  await expect(homePage.profileLink).toBeHidden();
});

Then('my copied session no longer logs in', async ({ browser, scenario, baseURL }) => {
  // A brand-new browser that only has the pre-logout cookies.
  const ctx = await browser.newContext({ ...devices['Desktop Chrome'], baseURL });
  try {
    await ctx.addCookies(scenario.savedCookies ?? []);
    const home = new HomePage(await ctx.newPage());
    await home.open();
    await expect(home.signInLink, 'pre-logout cookie still authenticates (A-03)').toBeVisible({ timeout: 5_000 });
  } finally {
    await ctx.close();
  }
});
