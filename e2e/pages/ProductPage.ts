import type { Locator, Response } from '@playwright/test';
import { BasePage } from './BasePage';

export class ProductPage extends BasePage {
  get heading(): Locator {
    return this.page.locator('h1').first();
  }

  get visitWebsiteLink(): Locator {
    return this.page.getByTestId('visit-website-button');
  }

  /**
   * During client-side navigation the <head> updates AFTER the body renders, so for a
   * moment the old page's canonical and the new one coexist (see W-06). Assert on
   * this locator with web-first expectations so they retry until the head settles.
   */
  get canonical(): Locator {
    return this.page.locator('link[rel="canonical"]');
  }
}

/** Any path, for routing / status-code checks (404s, redirects). */
export class AppPage extends BasePage {
  open(path: string): Promise<Response | null> {
    return this.navigate(path);
  }
}
