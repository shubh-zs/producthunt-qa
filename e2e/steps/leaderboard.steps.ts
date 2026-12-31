import { expect, test } from '@playwright/test';
import { hasApiCredentials } from '../../api/config/env';
import { api } from '../../api/core/client';
import { PostsPageData } from '../../api/contracts/post';
import { POSTS_PAGE, type PostsPageVars } from '../../api/queries/posts';
import { addDays, minutesFromPacificMidnight, pacificDateOf, pacificDayExclusive } from '../../api/support/windows';
import { asSectionHeading } from '../pages/HomePage';
import { Given, Then } from '../support/fixtures';

Given('it is not within {int} minutes of the Pacific-time day boundary', async ({}, minutes: number) => {
  // Around midnight PT the homepage's "yesterday" and the API's can disagree for
  // a few minutes (cache rollover): an environment window, not a product bug.
  const distance = minutesFromPacificMidnight();
  test.skip(distance < minutes, `BLOCKED-ENV: ${distance.toFixed(1)} min from PT midnight (day rollover)`);
});

Given("I fetch yesterday's top {int} featured launches from the API", async ({ scenario }, n: number) => {
  test.skip(!hasApiCredentials(), 'NEEDS-SECRETS: PH_CLIENT_ID / PH_CLIENT_SECRET not set (e.g. a fork PR). E8 compares the website with the API');
  const yesterday = addDays(pacificDateOf(), -1);
  const vars: PostsPageVars = { ...pacificDayExclusive(yesterday), featured: true, order: 'RANKING', first: n };
  const res = await api.as('client').query(POSTS_PAGE, vars);
  const { posts } = res.expectStatus(200).expectNoErrors().parse(PostsPageData);
  scenario.apiTop = posts.edges.map((e) => e.node);
  expect(scenario.apiTop, `API returned fewer than ${n} featured launches for ${yesterday}`).toHaveLength(n);
  // The API's own ranking must be internally consistent before we compare surfaces.
  expect(scenario.apiTop.map((p) => p.dailyRank)).toEqual(scenario.apiTop.map((_, i) => i + 1));
});

async function uiTop(homePage: import('../pages/HomePage').HomePage, section: string, n: number) {
  const heading = asSectionHeading(section);
  await expect(homePage.cards(heading).nth(n - 1)).toBeVisible();
  const out = [];
  for (let i = 0; i < n; i += 1) out.push(await homePage.card(heading, i).snapshot());
  return out;
}

Then(
  '{string} lists the same launches in the same order as the API',
  async ({ homePage, scenario }, section: string) => {
    const api = scenario.apiTop ?? [];
    const ui = await uiTop(homePage, section, api.length);
    expect(ui.map((c) => c.rank)).toEqual(api.map((p) => p.dailyRank));
    expect(ui.map((c) => c.name)).toEqual(api.map((p) => p.name));
  },
);

Then('each launch shows the same tagline as the API', async ({ homePage, scenario }) => {
  const api = scenario.apiTop ?? [];
  const ui = await uiTop(homePage, "Yesterday's Top Products", api.length);
  expect(ui.map((c) => c.tagline)).toEqual(api.map((p) => p.tagline));
});

Then("each launch's vote count matches the API within {int}%", async ({ homePage, scenario }, pct: number) => {
  const api = scenario.apiTop ?? [];
  const ui = await uiTop(homePage, "Yesterday's Top Products", api.length);
  // Small tolerance: late votes keep arriving on a closed day, and the two reads are seconds apart.
  const mismatches = ui
    .map((c, i) => ({ name: c.name, ui: c.votes, api: api[i]?.votesCount ?? 0 }))
    .filter((r) => Math.abs(r.ui - r.api) > Math.max(2, Math.ceil((r.api * pct) / 100)));
  expect(mismatches, JSON.stringify(mismatches)).toEqual([]);
});
