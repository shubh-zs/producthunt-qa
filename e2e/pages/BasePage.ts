import { test, type Page, type Response } from '@playwright/test';

export abstract class BasePage {
  constructor(protected readonly page: Page) {}

  /**
   * Navigate, then distinguish an ENVIRONMENT block from a PRODUCT failure:
   * a Cloudflare bot challenge (403 + `cf-mitigated: challenge`) marks the test
   * skipped with a BLOCKED-ENV reason instead of reporting a false product bug.
   * We never try to get around the challenge.
   */
  protected async navigate(path: string): Promise<Response | null> {
    const response = await this.page.goto(path, { waitUntil: 'domcontentloaded' });
    if (response?.status() === 403 && (await response.headerValue('cf-mitigated')) === 'challenge') {
      test.info().annotations.push({ type: 'BLOCKED-ENV', description: `Cloudflare challenge on ${path}` });
      test.info().skip(true, 'BLOCKED-ENV: Cloudflare bot challenge — environment, not product, failure');
    }
    return response;
  }
}
