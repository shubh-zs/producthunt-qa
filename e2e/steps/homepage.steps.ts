import { expect } from '@playwright/test';
import { Given, Then } from '../support/fixtures';

Given('I open the Product Hunt homepage', async ({ homePage }) => {
  const response = await homePage.open();
  expect(response?.ok(), `homepage HTTP status ${response?.status()}`).toBeTruthy();
});

Then('I see the {string} section', async ({ homePage }, heading: string) => {
  await expect(homePage.sectionHeading(heading)).toBeVisible();
});

Then("today's section lists at least {int} product(s) with a vote button", async ({ homePage }, min: number) => {
  // Web-first + polling: no fixed sleeps. The feed hydrates client-side.
  await expect(homePage.todayVoteButtons.first()).toBeVisible();
  await expect.poll(() => homePage.todayVoteButtons.count()).toBeGreaterThanOrEqual(min);
});

Then('the page raised no uncaught JavaScript errors', async ({ consoleErrors }) => {
  // Only uncaught exceptions: console.error noise (e.g. third-party sign-in SDKs,
  // the 403 manifest, F-02) is tracked as findings, not as a hard gate.
  const uncaught = consoleErrors.filter((e) => e.type === 'pageerror');
  expect(uncaught, JSON.stringify(uncaught, null, 2)).toEqual([]);
});
