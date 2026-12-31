import type { Cookie, Response } from '@playwright/test';
import { createBdd, test as base } from 'playwright-bdd';
import type { PostCore } from '../../api/contracts/post';
import { HomePage } from '../pages/HomePage';
import { AppPage, ProductPage } from '../pages/ProductPage';
import { LoginModal, SearchSpotlight, type LaunchSnapshot } from '../pages/components';

export interface ConsoleEntry {
  type: 'console-error' | 'pageerror';
  text: string;
  url: string;
}

/** Per-scenario scratch space shared between steps (fresh for every scenario). */
export interface ScenarioState {
  response?: Response | null;
  launch?: LaunchSnapshot;
  apiTop?: PostCore[];
  searchText?: string;
  savedCookies?: Cookie[];
}

interface Fixtures {
  homePage: HomePage;
  productPage: ProductPage;
  app: AppPage;
  spotlight: SearchSpotlight;
  loginModal: LoginModal;
  /** Collected browser errors; scenarios assert on them explicitly. */
  consoleErrors: ConsoleEntry[];
  /**
   * Ethics guard: any vote mutation the page tries to send is ABORTED and recorded.
   * The suite can therefore never cast a vote or influence a leaderboard, even if
   * the product had a bug that let logged-out votes through.
   */
  voteRequests: string[];
  scenario: ScenarioState;
}

// operationName contains "vote" but is not a read such as "NotableVoters".
const VOTE_MUTATION = /"operationName"\s*:\s*"(?![^"]*Voters)[^"]*vote[^"]*"|mutation\s+\w*vote/i;

export const test = base.extend<Fixtures>({
  consoleErrors: async ({ page }, use) => {
    const entries: ConsoleEntry[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') entries.push({ type: 'console-error', text: msg.text(), url: msg.location().url });
    });
    page.on('pageerror', (err) => entries.push({ type: 'pageerror', text: err.message, url: page.url() }));
    await use(entries);
  },
  voteRequests: async ({ page }, use) => {
    const attempts: string[] = [];
    await page.route('**/*graphql*', async (route) => {
      const req = route.request();
      const body = req.method() === 'POST' ? (req.postData() ?? '') : '';
      if (VOTE_MUTATION.test(body)) {
        attempts.push(body.slice(0, 200));
        return route.abort('blockedbyclient');
      }
      return route.fallback();
    });
    await use(attempts);
  },
  homePage: async ({ page }, use) => use(new HomePage(page)),
  productPage: async ({ page }, use) => use(new ProductPage(page)),
  app: async ({ page }, use) => use(new AppPage(page)),
  spotlight: async ({ page }, use) => use(new SearchSpotlight(page)),
  loginModal: async ({ page }, use) => use(new LoginModal(page)),
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture signature
  scenario: async ({}, use) => use({}),
});

export const { Given, When, Then } = createBdd(test);
