import type { RateLimit } from './http';

/**
 * Tracks how much of Product Hunt's shared rate-limit quota the suite consumed.
 * We test production, so being a polite client is part of the deliverable.
 */
class RateLimitLedger {
  private requests = 0;
  private first: RateLimit | undefined;
  private last: RateLimit | undefined;

  record(rl: RateLimit): void {
    this.requests += 1;
    if (rl.remaining === null) return; // e.g. /oauth/token carries no complexity headers
    this.first ??= rl;
    this.last = rl;
  }

  private windowsWaited = 0;

  /** Latest known remaining complexity points in the current window (null until observed). */
  remaining(): number | null {
    return this.last?.remaining ?? null;
  }

  /** Seconds until the current window resets, as last reported by the API. */
  resetSeconds(): number | null {
    return this.last?.reset ?? null;
  }

  /** After waiting out a window: forget its numbers until the next response reports new ones. */
  forget(): void {
    this.windowsWaited += 1;
    this.first = undefined;
    this.last = undefined;
  }

  summary(): string {
    const waited = this.windowsWaited ? `; paused for ${this.windowsWaited} rate-limit window reset(s)` : '';
    if (!this.first || !this.last) return `[rate-limit] ${this.requests} request(s); no rate-limit headers observed${waited}`;
    const used = (this.first.remaining ?? 0) - (this.last.remaining ?? 0);
    return (
      `[rate-limit] ${this.requests} request(s); remaining ${this.first.remaining} → ${this.last.remaining}` +
      ` of ${this.last.limit} (≈${used} complexity points in the last window, reset in ${this.last.reset}s)${waited}`
    );
  }
}

export const budget = new RateLimitLedger();
