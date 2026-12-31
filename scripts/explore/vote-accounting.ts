/**
 * A-02 demonstration: "Our new account's upvote is shown publicly, then silently removed;
 * removing it briefly pushes the count below where it started."
 *
 *   bun scripts/explore/vote-accounting.ts                     # headless, prints a timeline
 *   bun scripts/explore/vote-accounting.ts --headed            # watch the voter's browser
 *   bun scripts/explore/vote-accounting.ts --headed --video docs/evidence/video
 *                                                              # record the voter's browser with a live panel
 *   bun scripts/explore/vote-accounting.ts --index 2           # which "Last Month's Top Products" card (0-based)
 *
 * Needs .auth/user.json (the voter). Votes on a launch from LAST MONTH (a closed competition),
 * then removes the vote. Records four views of the same number:
 *   server = latestScore returned by the vote/unvote mutation itself
 *   public = what a fresh, logged-out browser shows
 *   api    = votesCount from the public GraphQL API
 *   you    = what the voter's own (logged-in) page shows, and whether it shows "voted"
 * Observed 2026-12-31 (3 runs): public +1 for ~1–1.5 min, then retracted while the vote stands;
 * the unvote response goes 1 below baseline (public dip < 30 s); the API never moves.
 * Product Hunt staff have said new accounts with no history count 0 points: the weighting is
 * by design. The display/accounting around it is the finding.
 */
import { renameSync } from 'node:fs';
import { chromium, devices, selectors, type Browser, type Page } from '@playwright/test';
import { api } from '../../api/core/client';

// Standalone scripts don't read playwright.config.ts: set Product Hunt's test-id attribute here too.
selectors.setTestIdAttribute('data-test');

const argv = process.argv.slice(2);
const flag = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const headed = argv.includes('--headed');
const index = Number(flag('--index') ?? 3);
const videoDir = flag('--video');
const SECTION = '[data-test="homepage-section-last-month"]';
const t = () => new Date().toISOString().slice(11, 19);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)); // demo pacing only (not a test)

interface Row { time: string; event: string; server: string; public: string; api: string; you: string }

const cardIn = (page: Page, name?: string) => {
  const cards = page.locator(`${SECTION} section`).filter({ has: page.locator('[data-test="vote-button"]') });
  return name ? cards.filter({ hasText: name }).first() : cards.nth(index);
};

async function publicCount(browser: Browser, name: string): Promise<string> {
  const ctx = await browser.newContext({ ...devices['Desktop Chrome'] });
  try {
    const p = await ctx.newPage();
    await p.goto('https://www.producthunt.com/', { waitUntil: 'domcontentloaded' });
    const btn = cardIn(p, name).locator('[data-test="vote-button"]');
    await btn.waitFor({ timeout: 20_000 });
    return (await btn.innerText()).trim();
  } catch {
    return 'n/a';
  } finally {
    await ctx.close();
  }
}

async function apiCount(postId: string | null): Promise<string> {
  if (!postId) return '-';
  const res = await api.as('client').query('query($id: ID!) { post(id: $id) { votesCount } }', { id: postId });
  return String((res.data as { post?: { votesCount?: number } })?.post?.votesCount ?? 'n/a');
}

/** Show the voter's page on the card, outlined, and report what the voter sees. */
async function voterView(voter: Page, name: string, reload: boolean): Promise<string> {
  if (reload) await voter.goto('https://www.producthunt.com/', { waitUntil: 'domcontentloaded' });
  const card = cardIn(voter, name);
  const btn = card.locator('[data-test="vote-button"]');
  await btn.waitFor();
  await card.scrollIntoViewIfNeeded();
  await card.evaluate((el) => { (el as HTMLElement).style.outline = '4px solid #ff6154'; (el as HTMLElement).style.borderRadius = '12px'; });
  const count = (await btn.innerText()).trim();
  const voted = (await btn.locator('[data-filled]').first().getAttribute('data-filled')) === 'true';
  return `${count}${voted ? ' ✔ voted' : ''}`;
}

/** Live narration panel drawn into the recorded page (client-side only, never sent anywhere). */
async function panel(voter: Page, title: string, rows: Row[], note = '') {
  await voter.evaluate(({ title, rows, note }) => {
    document.getElementById('qa-panel')?.remove();
    const d = document.createElement('div');
    d.id = 'qa-panel';
    d.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;width:620px;background:rgba(15,23,42,.94);color:#e2e8f0;font:12px/1.45 Menlo,monospace;padding:12px 14px;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.4)';
    const cell = (s: string, w: number, bold = false) => `<td style="padding:2px 6px;width:${w}px;${bold ? 'font-weight:700;color:#fbbf24' : ''}">${s}</td>`;
    d.innerHTML =
      `<div style="font:700 14px -apple-system,sans-serif;color:#ff8a65;margin-bottom:6px">${title}</div>` +
      `<table style="border-collapse:collapse;width:100%"><tr style="color:#94a3b8">${cell('time', 70)}${cell('event', 150)}${cell('server', 60)}${cell('public', 60)}${cell('API', 50)}${cell('you see', 110)}</tr>` +
      rows.slice(-12).map((r) => `<tr>${cell(r.time, 70)}${cell(r.event, 150, r.event.includes('VOTE'))}${cell(r.server, 60, !!r.server)}${cell(r.public, 60)}${cell(r.api, 50)}${cell(r.you, 110)}</tr>`).join('') +
      `</table>` +
      (note ? `<div style="margin-top:8px;color:#fde68a;font:12px -apple-system,sans-serif">${note}</div>` : '');
    document.body.appendChild(d);
  }, { title, rows, note });
}

/** Closing caption computed from THIS run's numbers, so the video never claims more than it shows. */
function summarize(all: Row[]): string {
  const num = (s: string) => Number.parseInt(s, 10);
  const secs = (hms: string) => hms.split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
  const base = num(all[0]?.public ?? '');
  const vi = all.findIndex((r) => r.event.startsWith('VOTE'));
  const ui = all.findIndex((r) => r.event.startsWith('UNVOTE'));
  if (!Number.isFinite(base) || vi < 0 || ui < 0) return 'Incomplete run: see the table.';
  const during = all.slice(vi, ui);
  const after = all.slice(ui);
  const window = (rs: Row[], pick: (r: Row) => number, test: (n: number) => boolean) => {
    const hits = rs.filter((r) => Number.isFinite(pick(r)) && test(pick(r)));
    if (!hits.length) return null;
    const firstMiss = rs.slice(rs.indexOf(hits.at(-1) as Row) + 1)[0];
    return firstMiss ? `~${secs(firstMiss.time) - secs((hits[0] as Row).time)} s` : 'until the end';
  };
  const pubPlus = window(during, (r) => num(r.public), (n) => n > base);
  const youPlus = window(during, (r) => num(r.you), (n) => n > base);
  const pubDip = window(after, (r) => num(r.public), (n) => n < base);
  const apiMoved = all.some((r) => Number.isFinite(num(r.api)) && num(r.api) !== base);
  const sv = num(all[vi]?.server ?? ''), su = num(all[ui]?.server ?? '');
  return [
    `Baseline ${base}. Server answered the vote with ${sv} (${sv - base >= 0 ? '+' : ''}${sv - base}).`,
    pubPlus ? `Public showed the +1 for ${pubPlus}, then dropped back while the vote still stood.` : 'Public never showed the +1.',
    youPlus ? `The voter saw the +1 for ${youPlus}, then it vanished from their own view too (still marked voted).` : 'The voter never saw the +1 after reload.',
    `Un-vote: server answered ${su} (${su - base >= 0 ? '+' : ''}${su - base} vs baseline).`,
    pubDip ? `Public dipped below baseline for ${pubDip}.` : 'No public dip observed (polled every 30 s).',
    apiMoved ? 'The API count moved.' : 'The API count never moved.',
  ].join(' ');
}

const browser = await chromium.launch({ headless: !headed });
const voterCtx = await browser.newContext({
  ...devices['Desktop Chrome'],
  storageState: '.auth/user.json',
  viewport: { width: 1280, height: 800 },
  ...(videoDir ? { recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } } } : {}),
});
const voter = await voterCtx.newPage();
await voter.goto('https://www.producthunt.com/', { waitUntil: 'domcontentloaded' });
const loggedIn = await voter.getByTestId('header-nav-link-my-profile').waitFor({ timeout: 20_000 }).then(() => true).catch(() => false);
if (!loggedIn) {
  console.error('Not logged in: refresh .auth/user.json first (bun run auth:login).');
  process.exit(2);
}
const first = cardIn(voter);
await first.locator('[data-test="vote-button"]').waitFor();
const name = ((await first.innerText()).split('\n').map((s) => s.trim()).filter(Boolean)[0] ?? '').replace(/^\d+\.\s*/, '');
if ((await first.locator('[data-test="vote-button"] [data-filled]').first().getAttribute('data-filled')) === 'true') {
  console.error(`"${name}" is already upvoted by this account: pick another --index.`);
  process.exit(2);
}

const TITLE = `A-02 · New-account vote accounting · "${name}"`;
const rows: Row[] = [];
let postId: string | null = null;
const sample = async (event: string, server = '', reloadVoter = true, withApi = true) => {
  const row: Row = { time: t(), event, server, public: await publicCount(browser, name), api: withApi ? await apiCount(postId) : '·', you: await voterView(voter, name, reloadVoter) };
  rows.push(row);
  await panel(voter, TITLE, rows);
};

/** One click on the voter's button (after hydration). Returns the server's own latestScore. */
async function toggle(): Promise<{ latestScore: string; id: string | null }> {
  await voter.goto('https://www.producthunt.com/', { waitUntil: 'domcontentloaded' });
  await voterView(voter, name, false);
  await panel(voter, TITLE, rows, 'Clicking the upvote button…');
  await voter.waitForFunction(
    (n) => [...document.querySelectorAll('[data-test="homepage-section-last-month"] section')].some((s) => s.textContent?.includes(n) && Object.keys(s.querySelector('[data-test="vote-button"]') ?? {}).some((k) => k.startsWith('__reactProps'))),
    name,
    { timeout: 20_000 },
  );
  const response = voter.waitForResponse((r) => /frontend\/graphql/.test(r.url()) && /PostVote(Create|Destroy)/.test(r.request().postData() ?? ''), { timeout: 30_000 });
  await cardIn(voter, name).locator('[data-test="vote-button"]').click();
  const body = JSON.stringify(await (await response).json());
  return { latestScore: (body.match(/"latestScore":(\d+)/) ?? [])[1] ?? '?', id: (body.match(/"node":\{"id":"(\d+)"/) ?? [])[1] ?? null };
}

console.log(`Launch: "${name}" (Last Month's Top Products, card ${index})`);
await voterView(voter, name, false);
await panel(voter, TITLE, rows, 'Baseline first: what everyone sees before we vote.');
await sleep(3_000);
await sample('baseline');
// From here on the account has an active vote: ALWAYS remove it, even if the run fails midway.
let voteActive = false;
try {
  const voted = await toggle();
  voteActive = true;
  postId = voted.id;
  await sleep(1_500);
  await sample('VOTE (you)', voted.latestScore, false);
  for (let i = 1; i <= 5; i += 1) { await sleep(30_000); await sample(`+${i * 30}s`, '', true, i === 5); }
  const unvoted = await toggle();
  voteActive = false;
  await sleep(1_500);
  await sample('UNVOTE (you)', unvoted.latestScore, false);
  for (let i = 1; i <= 4; i += 1) { await sleep(30_000); await sample(`+${i * 30}s`, '', true, i === 4); }
} finally {
  if (voteActive) {
    console.error('Run interrupted with the vote still active: removing it now.');
    await toggle().catch((e) => console.error(`CLEANUP FAILED, remove the vote on "${name}" by hand:`, (e as Error).message));
  }
}

const summary = summarize(rows);
console.log(`\nSummary: ${summary}`);
await panel(voter, TITLE, rows, summary);
await sleep(6_000);
console.table(rows);

const video = voter.video();
await voterCtx.close(); // flushes the video file
if (video && videoDir) {
  const out = `${videoDir}/A-02-vote-accounting-${new Date().toISOString().slice(0, 16).replace(/:/g, '')}Z.webm`;
  renameSync(await video.path(), out);
  console.log(`Video: ${out}  (open in Chrome/Firefox/VLC; QuickTime can't play .webm)`);
}
await browser.close();
