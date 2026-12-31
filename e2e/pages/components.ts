import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Wait until React has hydrated this element (attached its event handlers).
 * Product Hunt server-renders the page; clicks that land before hydration are
 * silently ignored (exploration finding W-05). This is a condition, not a sleep:
 * React stamps `__reactProps$<id>` onto every hydrated DOM node.
 */
export async function waitForHydration(target: Locator, what: string): Promise<void> {
  await expect
    .poll(() => target.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__reactProps'))), {
      message: `${what} never hydrated (no React props on the element)`,
      timeout: 20_000,
    })
    .toBe(true);
}

/** "193" → 193, "1.2K" → 1200 */
export function parseCount(text: string): number {
  const t = text.trim().toUpperCase();
  const m = /^([\d.]+)\s*([KM]?)$/.exec(t);
  if (!m) throw new Error(`Unparseable count: "${text}"`);
  const base = Number(m[1]);
  return Math.round(m[2] === 'K' ? base * 1_000 : m[2] === 'M' ? base * 1_000_000 : base);
}

export interface LaunchSnapshot {
  rank: number;
  name: string;
  tagline: string;
  votes: number;
  /** Product page the card links to, e.g. /products/claude */
  href: string;
}

/**
 * One launch on a leaderboard. The card shows the LAUNCH (post) name and tagline
 * but links to the PRODUCT page, whose <h1> is the product name (found in exploration).
 */
export class LaunchCard {
  constructor(readonly root: Locator) {}

  get voteButton(): Locator {
    return this.root.getByTestId('vote-button');
  }

  /** The name link reads "1. Claude Saved Logins": rank prefix + launch name. */
  get nameLink(): Locator {
    return this.root.locator('a[href^="/products/"]').filter({ hasText: /^\s*\d+\.\s/ }).first();
  }

  async snapshot(): Promise<LaunchSnapshot> {
    const lines = (await this.root.innerText())
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const head = /^(\d+)\.\s+(.+)$/.exec(lines[0] ?? '');
    if (!head) throw new Error(`Launch card did not start with "<rank>. <name>": ${JSON.stringify(lines.slice(0, 3))}`);
    const href = await this.nameLink.getAttribute('href');
    return {
      rank: Number(head[1]),
      name: head[2] as string,
      tagline: lines[1] ?? '',
      votes: await this.votes(),
      href: href ?? '',
    };
  }

  /**
   * Open the launch once the link is hydrated. Clicking mid-hydration intermittently
   * leaves the previous page's <link rel=canonical> behind (W-06, ~1 in 5); that race is
   * reproduced by scripts/explore/canonical-race.ts rather than left to flake this journey.
   */
  async open(): Promise<void> {
    await waitForHydration(this.nameLink, 'launch name link');
    await this.nameLink.click();
  }

  /** One deliberate click, only once the button is interactive (no retry: a 2nd click would toggle). */
  async upvote(): Promise<void> {
    await waitForHydration(this.voteButton, 'vote button');
    await this.voteButton.click();
  }

  async votes(): Promise<number> {
    return parseCount(await this.voteButton.innerText());
  }

  /** The vote button's inner badge carries data-filled="true" once the UI considers the vote cast. */
  async isShownAsUpvoted(): Promise<boolean> {
    return (await this.voteButton.locator('[data-filled]').first().getAttribute('data-filled')) === 'true';
  }
}

/** The header search box is a read-only trigger; typing happens in the spotlight overlay. */
export class SearchSpotlight {
  constructor(private readonly page: Page) {}

  get trigger(): Locator {
    return this.page.getByTestId('header-search-input');
  }

  get input(): Locator {
    return this.page.getByTestId('spotlight-search-input');
  }

  get productSuggestions(): Locator {
    return this.page.locator('[data-test^="spotlight-result-product-"]');
  }

  async search(text: string): Promise<void> {
    await waitForHydration(this.trigger, 'header search trigger');
    await this.trigger.click();
    await this.input.fill(text);
  }

  async submit(): Promise<void> {
    await this.input.press('Enter');
  }
}

/** "Sign up to vote" overlay. Note: it has no role="dialog"/aria-modal (accessibility finding). */
export class LoginModal {
  constructor(private readonly page: Page) {}

  get root(): Locator {
    return this.page.getByTestId('login-screen');
  }

  async dismiss(): Promise<void> {
    await this.page.keyboard.press('Escape');
  }
}
