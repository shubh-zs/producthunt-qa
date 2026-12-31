import type { Locator, Response } from '@playwright/test';
import { BasePage } from './BasePage';
import { LaunchCard, waitForHydration } from './components';

/** Visible section heading → the app's own data-test hook for that leaderboard. */
const SECTIONS = {
  'Top Products Launching Today': 'homepage-section-today',
  "Yesterday's Top Products": 'homepage-section-yesterday',
  "Last Week's Top Products": 'homepage-section-last-week',
  "Last Month's Top Products": 'homepage-section-last-month',
} as const;

export type SectionHeading = keyof typeof SECTIONS;

export function asSectionHeading(name: string): SectionHeading {
  if (!(name in SECTIONS)) throw new Error(`Unknown homepage section "${name}". Known: ${Object.keys(SECTIONS).join(', ')}`);
  return name as SectionHeading;
}

/** Homepage launch feed. Locators use the app's own `data-test` hooks (testIdAttribute). */
export class HomePage extends BasePage {
  open(): Promise<Response | null> {
    return this.navigate('/');
  }

  section(heading: SectionHeading): Locator {
    return this.page.getByTestId(SECTIONS[heading]);
  }

  sectionHeading(name: string): Locator {
    return this.page.getByRole('heading', { name, exact: true });
  }

  /** Launch cards are <section> elements that contain a vote button. */
  cards(heading: SectionHeading): Locator {
    return this.section(heading).locator('section').filter({ has: this.page.getByTestId('vote-button') });
  }

  card(heading: SectionHeading, index = 0): LaunchCard {
    return new LaunchCard(this.cards(heading).nth(index));
  }

  get todaySection(): Locator {
    return this.section('Top Products Launching Today');
  }

  get todayVoteButtons(): Locator {
    return this.todaySection.getByTestId('vote-button');
  }

  get signInLink(): Locator {
    return this.page.getByTestId('header-nav-link-sign-in');
  }

  /** Present only when a session is authenticated. */
  get profileLink(): Locator {
    return this.page.getByTestId('header-nav-link-my-profile');
  }

  /** The real user path: profile menu → "Log out" (which is a GET /logout, see A-04). */
  async logout(): Promise<void> {
    await waitForHydration(this.profileLink, 'profile menu');
    await this.profileLink.hover();
    await this.page.getByRole('link', { name: /^log ?out$/i }).click();
  }
}
