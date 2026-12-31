import { expect } from '@playwright/test';
import { Then, When } from '../support/fixtures';

When('I search for {string}', async ({ spotlight, scenario }, text: string) => {
  scenario.searchText = text;
  await spotlight.search(text);
});

When('I submit the search', async ({ spotlight }) => {
  await spotlight.submit();
});

Then(
  'the first search suggestion is {string} with tagline {string}',
  async ({ spotlight }, name: string, tagline: string) => {
    const first = spotlight.productSuggestions.first();
    await expect(first).toBeVisible();
    await expect(first).toContainText(name);
    await expect(first).toContainText(tagline);
  },
);

When('I choose the first search suggestion', async ({ spotlight }) => {
  await spotlight.productSuggestions.first().click();
});

Then('I land on {string} with the heading {string}', async ({ page, productPage }, path: string, heading: string) => {
  // Client-side navigation: wait on the URL, not on a load event.
  await expect(page).toHaveURL(new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?|$)`));
  await expect(productPage.heading).toHaveText(heading);
});

Then('the search box holds my text literally', async ({ spotlight, scenario }) => {
  await expect(spotlight.input).toHaveValue(scenario.searchText ?? '');
});

Then('no {string} element was injected into the page', async ({ page }, id: string) => {
  // The probe only becomes an element if the text were interpreted as HTML.
  await expect(page.locator(`[id="${id}"]`)).toHaveCount(0);
  await expect(page.locator('b').filter({ hasText: /^x$/ })).toHaveCount(0);
});

Then('I am on the search results page for my text', async ({ page, scenario }) => {
  await expect(page).toHaveURL(/\/search\?q=/);
  const q = new URL(page.url()).searchParams.get('q');
  expect(q).toBe(scenario.searchText);
});
