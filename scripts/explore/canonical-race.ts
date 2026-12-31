/**
 * Reproduction for W-06: clicking a launch while the homepage is still hydrating
 * intermittently leaves the homepage's <link rel="canonical"> in the product page's
 * <head>. The product page then declares TWO conflicting canonicals indefinitely.
 *
 *   bun scripts/explore/canonical-race.ts [runs=5]
 *
 * Observed 2026-12-31: 1/5 runs with an immediate click → ["/", "/products/<slug>"] still at +12 s.
 * Control: 5/5 runs clicked AFTER hydration → a single correct canonical.
 * Direct loads (what crawlers see) were always clean.
 */
import { chromium, devices } from '@playwright/test';

const runs = Number(process.argv[2] ?? 5);
const browser = await chromium.launch();
const rows: Record<string, unknown>[] = [];

for (let run = 1; run <= runs; run += 1) {
  const ctx = await browser.newContext({ ...devices['Desktop Chrome'], timezoneId: 'America/Los_Angeles' });
  const page = await ctx.newPage();
  await page.goto('https://www.producthunt.com/', { waitUntil: 'domcontentloaded' });
  const link = page
    .locator('[data-test="homepage-section-yesterday"] a[href^="/products/"]')
    .filter({ hasText: /^\s*1\.\s/ })
    .first();
  await link.waitFor();
  const target = (await link.getAttribute('href')) ?? '';
  await link.click(); // deliberately NOT waiting for hydration: that is the trigger
  await page.waitForURL(`**${target}`);
  const canonicals = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('link[rel="canonical"]')].map(
        (l) => (l.getAttribute('href') ?? '').replace('https://www.producthunt.com', '') || '/',
      ),
    );
  await page.waitForTimeout(12_000); // probe: observe whether the head ever settles
  const final = await canonicals();
  rows.push({ run, target, canonicalsAt12s: JSON.stringify(final), duplicate: final.length > 1 });
  await ctx.close();
}

console.table(rows);
console.log(`duplicates: ${rows.filter((r) => r.duplicate).length}/${runs}`);
await browser.close();
