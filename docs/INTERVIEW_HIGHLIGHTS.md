# Interview highlights: findings worth presenting

> A curated list taken from `EXPLORATORY_FINDINGS.md`: **only confirmed, reproducible items**, each with its heading, why it matters and how to show it live.
> Severity reflects what the evidence supports, including the by-design checks.

## Lead findings (present these)

### 1 · A-03: Logging out doesn't end the session
- **What happens:** after "Log out", the session cookie the browser had still works. Load it into a fresh browser and you're logged straight back in. The cookie lives about 4 months.
- **Why it matters:** a stolen cookie (malware, shared computer, leaked logs) can't be revoked by logging out. That breaks OWASP ASVS V3.3.1.
- **Show it:** `bun run auth:login`, then `bun run test:e2e:auth` (automated E9), or the DevTools steps in `EXPLORATORY_FINDINGS.md`.
- **Severity:** Medium–High · **Confidence:** confirmed ×2 (manual + automated)

### 2 · W-07: A keyboard-only user can't finish signing up
- **What happens:** every onboarding checkbox, including the **required** "I am 16 or older", is a hidden input with no focusable control. Tab skips straight from Email to "Get Started".
- **Why it matters:** people who use a keyboard or screen reader can't create an account. That fails WCAG 2.1.1, Level A, the most basic level.
- **Show it:** needs a brand-new account (onboarding appears only once). Otherwise use the tab-order trace in `SESSION_LOG.md`.
- **Severity:** Medium–High · **Confidence:** confirmed (DOM + tab-order trace)

### 3 · A-01: The API's anti-harvesting redaction is bypassable through posts
- **What happens:** `user(username:)` returns `[REDACTED]`, but the same person reached through `post.user` returns their name, profile and **full upvote history**.
- **Why it matters:** upvotes are public on the website one profile at a time, but `robots.txt` (`Disallow: /@*/*`) and the redaction both show Product Hunt doesn't want them **collected in bulk**. The nested route hands them out in bulk with a free token.
- **Talking point:** severity was **lowered from High to Medium after checking whether it was by design**. That's the judgment worth showing.
- **Show it:** one query (keep the person anonymous). Verified on one user only, deliberately.
- **Severity:** Medium · **Confidence:** confirmed

### 4 · A-02: Our new account's upvote is shown publicly, then silently removed, and removing it briefly pushes the count below where it started
- **What happens:**
  - The server answers the vote with +1, and the public count shows +1 for about 1–1.5 minutes. Then it drops back **while the vote still stands**.
  - The un-vote answer is baseline **−1**.
  - The API never moves.
  - The voter is never told.
- **By design vs bug:** Product Hunt staff have said a new account with no history counts for 0 points, so the *zero* is intended. The *defects* are three:
  - the temporary public +1
  - the un-vote subtracting a point that was never added
  - no disclosure to the voter
- **Show it:** the video `docs/evidence/video/A-02-vote-accounting-*.webm`, or `bun scripts/explore/vote-accounting.ts --headed`.
- **Severity:** Medium · **Confidence:** across 4 runs: vote removed while it still stands **4/4**; +1 visible to the public 2/4 and to the voter 2/2 checked; below-baseline un-vote answer **3/3**; public dip 3/4. The video caption is computed from each run's own numbers

### 5 · W-01: A logged-out upvote looks counted, and stays "counted" after the visitor declines to sign up
- **What happens:** logged out, clicking upvote shows +1 and a highlighted button behind the "Sign up to vote" popup. Closing the popup leaves it that way until a reload.
- **Why it matters:** visitors believe they supported a maker, and the page contradicts itself.
- **Show it:** E2E scenario E6 (automated, expected-fail), or by hand on the homepage.
- **Severity:** Medium · **Confidence:** confirmed ×3

### 6 · F-16: A launch at midnight Pacific is counted in two different days
- **What happens:** the API's date filters include both ends of the window, so a post created at exactly 00:00 PT appears in both the previous day's results and the new day's.
- **Why it matters:** every daily leaderboard or launch count built on the API double-counts. Midnight is exactly when launches cluster (12 posts at `08:00:00Z` on one day).
- **Show it:** the two `bun run gql` commands in `EXPLORATORY_FINDINGS.md`.
- **Severity:** Medium · **Confidence:** confirmed ×2

### 7 · F-18: The API accepts access tokens in the URL
- **What happens:** `…/graphql?access_token=<token>` with no header gets HTTP 200. The same request with no token gets 401.
- **Why it matters:** tokens in URLs leak into server logs, proxies, browser history and referrer headers. RFC 6750 §5.3 advises against it.
- **Show it:** one `curl`.
- **Severity:** Medium · **Confidence:** confirmed ×2 (API session + independent re-check)

### 8 · W-08: All newsletter subscriptions are pre-ticked at signup
- **Why it matters:** under GDPR (CJEU *Planet49*) a pre-ticked box isn't valid consent.
- **Caveat:** seen from India. Product Hunt may show different defaults in the EU (a blind spot).
- **Severity:** Medium · **Confidence:** observed

### 9 · F-17: A rejected token gets no `WWW-Authenticate` header, though the docs show one
- **Why it matters:** standard OAuth clients use that header to tell "token expired, refresh" from other errors. The docs promise behaviour the API doesn't have.
- **Severity:** Medium · **Confidence:** confirmed ×2

### 10 · F-19: `featured: false` is ignored, so "non-featured launches" returns every launch
- **What happens:** `featured: true` gives 29 launches; `featured: false` gives **1,807, the whole day**, and its top results *are* featured (`dailyRank` 1–3).
- **Why it matters:** a filter that silently does nothing returns wrong data with no error. Any dashboard of "launches that didn't get featured" is simply wrong. It's the textbook **false vs absent** bug: `false` is handled as if the argument wasn't sent.
- **Found by:** the automated API suite (API-06), whose "the two parts must add up" invariant caught it. Then confirmed directly.
- **Show it:** `bun test --test-name-pattern "split the day"`, or one `bun run gql` with three aliases.
- **Severity:** Medium · **Confidence:** confirmed ×3

## Supporting findings (Low: mention briefly)
| ID | Heading |
|---|---|
| F-20 | **(Medium–Low)** A null byte in any text argument crashes the API with HTTP 500 (4/4 arguments: systemic) |
| F-23 | **(Low–Medium)** A topic's `postsCount` is 5–12% higher than the posts you can list under it (3/3 topics): a drifted stored counter |
| F-22 | **(Low)** A lookup with a conflicting id and slug silently returns the id's launch; no arguments → silent `null` |
| F-24 | **(Low)** The `url` filter can't find a launch by the `website` URL the API itself returns |
| D-12 | **(Medium)** Rate-limit pricing is a flat 100 points per request, not "based on fields requested"; complexity only enforces a 500,000 cap |
| D-18 | **(Low–Medium)** On a closed day, RANKING follows the frozen daily rank, not `latestScore`, contrary to the schema description |
| F-21 | **(Medium–Low)** `first: 0` or `-1` returns an empty page that says "there's more" with no cursor, so paging clients loop forever |
| F-01 | API error objects lack the `message` field the GraphQL spec requires |
| F-12 | Pagination cursors are plain offsets ("Mg" = "2"), so they can be forged and drift on live data |
| W-04 | Upvote and comment buttons are announced as just a number ("290"); popups aren't marked as dialogs |
| W-09 | The headline counter counts each emoji twice, so 25 emoji are rejected as "too long" |
| W-10 | Inconsistent and raw validation messages ("Required" vs "Name is required", "Username duplicated") |
| A-04 | Logout is a plain link (`GET /logout`), so any site can log you out |
| A-05 | The deprecated `followers` list says 0 while `followersCount` says 1 |
| A-06 | All redacted users share `id: "0"` (a cache collision), and redaction still leaks follower counts |
| W-03 | A launch removed by moderation returns HTTP 200 (a soft 404) |
| W-05 / W-06 | Clicks before the page is ready are ignored; clicking too fast can leave two canonical URLs |
| D-13 | The docs' "API Explorer" link is dead (404) |
| D-01…D-17 | 17 places where the docs disagree with the real API |

## What holds up (positive results: shows balance)
- ✅ The homepage leaderboard and the API ranking agree (P-01, automated as E8).
- ✅ The API refuses writes from both tokens (write scope not granted).
- ✅ HTML typed into search or a profile headline is shown as text (no XSS).
- ✅ `javascript:` and wrong-site URLs are rejected in profile links; taken usernames are blocked by the server.
- ✅ Unknown pages return a real 404.

## How we worked (talking points)
- **Hypothesis → controlled experiment → conclusion, including proving ourselves wrong:**
  - "Clicking always leaves a duplicate canonical" → disproved; the real trigger is a click mid-hydration (W-06).
  - "Un-voting permanently drains votes" → disproved; the count recovers (A-02).
  - A vote count going down → the tester's own vote (O-01, closed).
  - "The header shows neither state" → my selector bug (retracted).
  - A-01 severity lowered after the by-design check.
- **Two accounts** (one via API, one in the browser) to prove cross-account privacy behaviour.
- **Known-bug policy:** the expected failure is declared *after* preconditions pass, so a broken selector can't hide as an "expected" failure. We saw that risk happen and designed around it.
- **Ethics guards:**
  - Votes only on past launches, always undone.
  - E2E blocks any vote request at the network level.
  - Privacy verified on one person only.
  - Never drained the rate limit.

## What we could and couldn't test (blind spots)
| Area | What we did | What we couldn't, and why | What it would take |
|---|---|---|---|
| **Voting** | New-account vote and un-vote, 3 runs | **Whether normal votes work correctly**: our only voting account is brand-new (weight 0), so we can't tell "new-account rule" apart from "voting itself mis-accounts" | An established, credible account |
| Hidden votes on launch day (F-13) | One observation at night | Exact behaviour at 00:00 PT; whether "0" means hidden or zero | A run timed for 00:00–04:00 PT |
| Writes via API | Proved writes are refused | Happy-path mutations (follow/unfollow via API) | Product Hunt granting write scope |
| OAuth "Sign in with Product Hunt" | Docs reviewed | Code reuse, `redirect_uri` checks, `state`, PKCE, implicit flow (H-28, H-29) | An interactive OAuth run plus a "public" client app |
| Maker features | — | Submitting or scheduling a launch, maker replies | A real product to launch; we won't create fake launches |
| Comments, reviews, forums | Read-only | Posting: these are public content on other people's pages | A sandbox, or Product Hunt's permission |
| Consent / GDPR (W-08) | Seen from India | EU defaults | An EU vantage point |
| Browsers / devices | Desktop Chromium | Safari, Firefox, mobile web, the mobile apps | Extra Playwright projects and devices |
| CI | Local headless passes Cloudflare | Whether GitHub's machines get through Cloudflare | A GitHub repo and one CI run |
| Performance / rate limits | Cost per query observed (~100) | Heavy-query pricing (H-08); behaviour under load; 429s | A sanctioned load window; never on production |
| Root causes (A-03, A-02, W-06) | Behaviour proven from outside | Server code and configuration | Access to the code or engineering |
| Server-side validation | Client-side checks observed | Whether the server enforces the same rules (e.g. an empty name sent directly) | A replay of the onboarding request; feasible, not yet done |
