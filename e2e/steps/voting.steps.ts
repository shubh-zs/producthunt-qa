import { expect, test } from '@playwright/test';
import { asSectionHeading } from '../pages/HomePage';
import { Given, Then, When } from '../support/fixtures';

Given('I am a logged-out visitor', async ({ context }) => {
  await context.clearCookies();
});

Given('vote requests are blocked and recorded', async ({ voteRequests }) => {
  // Requesting the fixture installs the network guard before the page loads.
  expect(voteRequests).toEqual([]);
});

When('I upvote the top launch from {string}', async ({ homePage, scenario }, section: string) => {
  await expect(homePage.signInLink, 'precondition: visitor is logged out').toBeVisible();
  const card = homePage.card(asSectionHeading(section), 0);
  await expect(card.voteButton).toBeVisible();
  scenario.launch = await card.snapshot();
  await card.upvote();
});

Then('I am asked to sign up to vote', async ({ loginModal }) => {
  await expect(loginModal.root).toBeVisible();
  await expect(loginModal.root).toContainText('Sign up to vote');
});

Then('no vote request left the browser', async ({ voteRequests, loginModal }) => {
  // The sign-up prompt is the UI's response to the click: by then a vote call,
  // if the client made one, has been attempted (and aborted by the guard).
  await expect(loginModal.root).toBeVisible();
  expect(voteRequests, `vote mutations attempted while logged out:\n${voteRequests.join('\n')}`).toEqual([]);
});

When('I dismiss the sign-up prompt', async ({ loginModal }) => {
  await expect(loginModal.root).toBeVisible();
  await loginModal.dismiss();
  await expect(loginModal.root).toBeHidden();
});

Then('known bug {string} is expected to fail the next check', async ({}, id: string) => {
  test.info().annotations.push({ type: 'known-bug', description: `${id}: see docs/EXPLORATORY_FINDINGS.md` });
  test.fail(true, `Known bug ${id}`);
});

Then('that launch is not shown as upvoted', async ({ homePage }) => {
  const card = homePage.card("Yesterday's Top Products", 0);
  await expect.poll(() => card.isShownAsUpvoted(), { timeout: 3_000 }).toBe(false);
});

Then('its vote count is unchanged', async ({ homePage, scenario }) => {
  const card = homePage.card("Yesterday's Top Products", 0);
  expect(await card.votes()).toBe(scenario.launch?.votes);
});
