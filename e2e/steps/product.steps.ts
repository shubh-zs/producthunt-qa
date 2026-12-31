import { expect } from '@playwright/test';
import { asSectionHeading } from '../pages/HomePage';
import { Then, When } from '../support/fixtures';

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

When('I open the top launch from {string}', async ({ homePage, scenario }, section: string) => {
  const card = homePage.card(asSectionHeading(section), 0);
  await expect(card.voteButton).toBeVisible();
  scenario.launch = await card.snapshot();
  expect(scenario.launch.rank, 'top card should be rank 1').toBe(1);
  await card.open();
});

Then("I am on that launch's product page", async ({ page, productPage, scenario }) => {
  const href = scenario.launch?.href ?? '';
  expect(href).toMatch(/^\/products\//);
  // SPA navigation completes after domcontentloaded: wait on the URL itself.
  await expect(page).toHaveURL(new RegExp(`${escapeRegExp(href)}(\\?|$)`));
  await expect(productPage.heading).toBeVisible();
});

Then('the product page shows the launch name and tagline from the card', async ({ page, scenario }) => {
  const { name = '', tagline = '' } = scenario.launch ?? {};
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(tagline).first()).toBeVisible();
});

Then('the product page declares itself as the canonical URL', async ({ productPage, scenario, baseURL }) => {
  const expected = new URL(scenario.launch?.href ?? '/', baseURL).toString();
  // Exactly one canonical once the head settles. Two conflicting canonicals that never
  // resolve would be a real SEO defect, so the count is asserted, not just the value.
  await expect(productPage.canonical).toHaveCount(1);
  await expect(productPage.canonical).toHaveAttribute('href', expected);
});

Then('the "Visit website" link opens an external site in a new tab safely', async ({ productPage }) => {
  const link = productPage.visitWebsiteLink;
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('target', '_blank');
  // Without noopener/noreferrer the opened site could navigate this tab (reverse tabnabbing).
  await expect(link).toHaveAttribute('rel', /noopener|noreferrer/);
  const href = await link.getAttribute('href');
  expect(new URL(href ?? '').hostname).not.toMatch(/(^|\.)producthunt\.com$/);
});
