/**
 * Create or refresh the saved login used by local-only @auth checks (E9) and explore scripts.
 *
 *   bun run auth:login
 *
 * Opens a real Chrome window (Google sign-in tends to refuse bundled test browsers).
 * Log in to Product Hunt by hand. The script waits up to 5 minutes for the logged-in
 * header, then writes .auth/user.json (gitignored).
 *
 * ⚠️ The file is a live credential. Because logout doesn't invalidate sessions (A-03),
 *    it stays valid for the cookie's lifetime (~4 months) even after you log out.
 *    Delete it when you're done.
 */
import { mkdirSync } from 'node:fs';
import { chromium, selectors } from '@playwright/test';

selectors.setTestIdAttribute('data-test');
mkdirSync('.auth', { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: false });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
await page.goto('https://www.producthunt.com/', { waitUntil: 'domcontentloaded' });
console.log('Log in in the Chrome window (top right "Sign in"). Waiting up to 5 minutes…');
await page.getByTestId('header-nav-link-my-profile').waitFor({ timeout: 300_000 });
await context.storageState({ path: '.auth/user.json' });
const profile = await page.getByTestId('header-nav-link-my-profile').locator('xpath=ancestor-or-self::a[1]').getAttribute('href').catch(() => null);
console.log(`Saved .auth/user.json${profile ? ` for ${profile}` : ''}. Delete it when you're done testing.`);
await browser.close();
