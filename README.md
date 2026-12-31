# Product Hunt: Quality Suite

This repo covers Product Hunt (web app + GraphQL API v2) as if I were its sole QA engineer:
- a test strategy
- exploratory and security findings
- automated API (Bun) and E2E (Playwright + Gherkin) suites

> **Status:**
> - **E2E: 8 scenarios, green locally** (24/24 over `--repeat-each=3`), including one known-bug scenario (+ 1 local-only `@auth` scenario E9). On GitHub-hosted runners, E1–E8 skip as `BLOCKED-ENV` due to Cloudflare (see CI below).
> - **API: 83 Gherkin scenarios in 10 feature areas** (`api/features/`): 49 core (the brief's 8 areas) + 34 `@extended`, run by `bun test` through a small Cucumber adapter. Every known bug is reproduced at its exact check. CI (`api.yml`) is green: **56 pass, 0 fail**.

## Findings at a glance
Full write-ups: [docs/EXPLORATORY_FINDINGS.md](docs/EXPLORATORY_FINDINGS.md) · curated summary with repros: [docs/EXPLORATORY_AND_SECURITY_FINDINGS.md](docs/EXPLORATORY_AND_SECURITY_FINDINGS.md)

| ID | Finding | Severity | How it's proven |
|---|---|---|---|
| A-03 | Logging out doesn't end the session: the old cookie keeps working for ~4 months (OWASP ASVS V3.3.1) | Medium–High | Automated (E9, local-only) + manual |
| W-07 | A keyboard-only user can't finish signing up: the required age checkbox can't be reached (WCAG 2.1.1, Level A) | Medium–High | Tab-order trace + DOM |
| A-01 | The API's anti-harvesting redaction is bypassable: `user()` redacts, but `post.user` / `post.makers` expose name and full upvote history. Lowered from High after checking it's partly by design | Medium | Automated (API-03) |
| A-02 | A new account's upvote is shown publicly, then silently removed; un-voting briefly pushes the count below where it started | Medium | 4 runs, video, `scripts/explore/vote-accounting.ts` |
| W-01 | A logged-out upvote looks counted, and stays "counted" after declining sign-up | Medium | Automated (E6) |
| F-16 | A launch at midnight Pacific is counted in two different days (inclusive date bounds) | Medium | Automated (API-06) |
| F-18 | The API accepts access tokens in the URL and the body (RFC 6750 §5.3) | Medium | Automated (API-01) |
| F-19 | `featured: false` is ignored: "non-featured" returns every launch | Medium | Automated (API-06): caught by a partition invariant |
| W-08 | All newsletter subscriptions are pre-ticked at signup (GDPR consent; seen from India) | Medium | Observed |
| F-17 | A rejected token gets no `WWW-Authenticate` header, though the docs show one | Medium | Automated (API-01) |
| F-20 · F-21 · F-23 | Null byte → HTTP 500 on every text argument · `first ≤ 0` says "more" with no cursor · topic post counts 5–12% too high | Medium–Low | Automated (API-08, -05, -10) |
| D-12 · D-18 | Rate-limit cost is a flat 100 per request, not "per field" · on a closed day RANKING ≠ current score, contrary to the schema | Docs vs reality | Automated (API-08, -07) |

**Checked and found *not* to be bugs** (recorded as passes or closed, not hidden):
- Comment counts "drifting": replies nest at several levels (30 = 17 + 12 + 1).
- A duplicate canonical tag after navigation: it only happens on a click during hydration (W-06, Low).
- A vote count dropping: it was the tester's own un-vote (O-01).
- Tokens cached by intermediaries, `%` as a SQL wildcard, mutations over GET, `text/plain` CSRF, CORS reflection, `userId` leaking through redaction: all refuted by automated checks.

> **Responsible disclosure.** This assessment ran against production with read-only checks and the tester's own accounts. Everything changed was undone, privacy findings were verified on one person only, and no rate limit was drained or bot protection bypassed. Security-relevant findings (A-03, F-18, A-01, F-20) should be reported to Product Hunt before wider publication.

## E2E scenarios (`e2e/features/*.feature`)
| # | Scenario | Protects |
|---|---|---|
| E1 | Today's launches are listed with votable products, and there are no uncaught JS errors | Discovery: the front door |
| E2 | Search "notion" → suggestion "Notion – The all-in-one workspace" → opens `/products/notion` | Discovery. Several products share the name, so the tagline pins it |
| E3 | Markup typed into search is treated as text, never rendered | Security (reflected XSS guard) |
| E4 | Yesterday's #1 launch → its product page shows the launch, exactly one correct canonical, and a safe "Visit website" link | Integrity, SEO, reverse-tabnabbing |
| E5 | A logged-out upvote asks to sign up, and **no vote request leaves the browser** | Ranking integrity, auth boundary |
| E6 | **Known bug W-01:** declining sign-up leaves the upvote shown as cast | Ranking trust (expected-fail, see policy below) |
| E7 | An unknown product URL returns a real 404 with a way home | Error handling, SEO |
| E8 | The homepage's "Yesterday's Top Products" equals the API's ranking (names, order, taglines, votes) | **Ranking integrity across surfaces** |

## API scenarios (`api/features/*.feature`, run by `bun test`)
| # | Feature | Core checks | `@extended` checks | Known bugs reproduced |
|---|---|---|---|---|
| API-01 | Authentication | Bad/missing/wrong-scheme tokens → 401; tokens only in the header; token-endpoint negatives | Token response `no-store`; form-encoded token request; case-insensitive `bearer` | F-01, F-17, F-18 |
| API-02 | Authorization | Client token has no user context; developer token = owner; writes refused | Viewer flags default to false; un-follow refused | — (holds) |
| API-03 | Privacy | One redaction policy on every route; distinct identities | Makers route | **A-01** (hunter + makers), A-06 |
| API-04 | Contract | No breaking schema changes; all suite documents valid; Post contract; `nodes` = `edges` | Topic and Comment contracts | — (holds) |
| API-05 | Pagination | Frozen day paged without duplicates or skips; page-size validation | Backward = forward; cursors match edges | F-21 |
| API-06 | Filters | Inclusive bound; featured partition; topic discrimination; offsets; 1-month default | `featured: null` ≡ unset; inverted window; AND; url filter; `%` literal | **F-16, F-19**, F-24 |
| API-07 | Ranking | Daily ranks = RANKING order; `latestScore == votesCount`; sort orders; stable; rank nesting | Default = RANKING; RANKING vs VOTES; topic and comment ordering | D-18 |
| API-08 | Errors and limits | Malformed input → clean rejection; null byte; rate-limit headers | GET mutation; `text/plain`; CORS; depth/complexity cap; batching; cost model | F-20, D-12 |
| API-09 | Lookups (extended) | — | id = slug = list; topic slug = id; unknown → null; conflicting/absent arguments; required id | F-22 |
| API-10 | Invariants (extended) | — | Counters; full comment tree; `userId` = `user.id`; timestamps; topic post count | F-23 |

**How the API Gherkin runs on Bun:**
- `api/bdd/` parses `.feature` files with Cucumber's own libraries (`@cucumber/gherkin` and `@cucumber/cucumber-expressions`) and turns each scenario, and each Examples row, into a `bun:test` test with a fresh `ApiWorld`.
- That gives Gherkin specs with Bun as the runtime, as the brief requires, without cucumber-js on Node.

**Running it:**
| Command | What |
|---|---|
| `bun run test:api` | Core suite (everything except `@extended`) + smoke: about one rate-limit window |
| `bun run test:api:extended` | The `@extended` scenarios only: run in the next window |
| `bun run test:api:all` | Everything; pauses by itself while windows reset (about 30 min) |
| `bun run test:api:dry` | Cucumber-style dry run: every step resolves to exactly one definition, sends nothing |
| `API_TAGS="@privacy and not @extended" bun test` | Any Cucumber tag expression |
| `bun test --test-name-pattern "API-07"` | One feature by name |

**Budget:** Product Hunt charges a flat 100 points per request out of 6,250 per 15 minutes (D-12). Below 600 points left, the runner **waits for the window to reset** instead of risking a 429 (`API_PACE=fail` fails fast instead).

**Known-bug policy:**
- A known bug is declared *inside* its scenario (`Then known bug "W-01" is expected to fail the next check`), only after the preconditions pass.
- If an earlier step breaks, the scenario fails for real, never as a "pass by expected failure".
- When the bug is fixed, the run turns red ("expected to fail, but passed"), which tells you to remove the marker.

**Ethics guard:**
- Voting scenarios use a past launch.
- Every vote request is aborted at the network layer and recorded (`voteRequests` fixture), so the suite can never cast a vote or move a live leaderboard.

**Hydration:**
- The site is server-rendered, so clicks that land before React attaches are ignored (W-05).
- Interactions wait for the element to be hydrated (`waitForHydration`). That's a condition check, not a sleep; there's no `waitForTimeout` anywhere in `e2e/` or `api/`.

**Cloudflare:**
- A bare headless Chromium identifies itself as `HeadlessChrome` and gets a 403 challenge.
- With Playwright's standard `devices['Desktop Chrome']` profile (the default in every Playwright template) it passes (S-01). The suite adds no stealth or challenge-solving.
- If a challenge does appear, the scenario is skipped as **BLOCKED-ENV**, not failed.
- For a real team, the right fix is a Cloudflare allowlist rule for the QA runner.

## Contents
| Path | What |
|---|---|
| `docs/TEST_STRATEGY.md` | **Test strategy (1 page)**: risk ranking, layering, oracles, CI gates, ethics, and blind spots |
| `docs/EXPLORATORY_AND_SECURITY_FINDINGS.md` | **Start here**: curated exploratory & security findings with headings, live repros, and blind spots |
| `docs/API_WALKTHROUGH.md` | What the API promises, where it can break, and a hypothesis watch-list |
| `docs/API_TEST_PLAN.md` | API automation plan: 8 scenarios, request budget, what's excluded and why |
| `docs/SESSION_LOG.md` | Dated exploration log, including the hypotheses we disproved, and the account audit trail |
| `docs/EXPLORATORY_FINDINGS.md` | Findings log (bugs, inconsistencies, security observations) |
| `api/` | API suite: typed fluent GraphQL client, zod contracts, `bun:test` |
| `e2e/` | E2E suite: Gherkin features (`playwright-bdd`), page objects, fixtures |
| `schema/schema.graphql` | Introspected schema snapshot, the baseline for breaking-change detection |
| `scripts/gql.ts` | Exploratory runner: `bun run gql '<query>'` |

## Logged-in checks (local only)
A real OAuth login can't run in CI, so logged-in scenarios are tagged `@auth` and **skip themselves** when no saved session exists.
```bash
bun run auth:login        # opens Chrome; log in by hand → writes .auth/user.json (gitignored)
bun run test:e2e:auth     # E9: does logout really end the session? (known bug A-03)
bun scripts/explore/vote-accounting.ts --headed   # A-02 demo: how a new account's vote is counted
```
`.auth/user.json` is a live credential. Because of A-03 it stays valid after logout, so delete it when you're done.

## Setup
```bash
brew install oven-sh/bun/bun          # or: curl -fsSL https://bun.sh/install | bash
bun install
bunx playwright install chromium
cp .env.example .env                  # fill in PH_CLIENT_ID / PH_CLIENT_SECRET (and optionally PH_DEV_TOKEN)
```
Credentials come from an app at https://www.producthunt.com/v2/oauth/applications.

## Run
| Command | What |
|---|---|
| `bun run test:api` | API suite (`bun test`, rooted at `api/`) |
| `bun run test:e2e` | Generate specs from `.feature` files, then run Playwright headless |
| `bun run test` | Both |
| `bun run typecheck` | Type-check everything |
| `bun run gql '<query>'` | Run an ad-hoc GraphQL query (`--as none\|developer`, `--headers`, `--file`, `--vars`) |
| `bun run schema:snapshot` | Refresh the schema baseline (review the diff before committing) |
| `bun run report:e2e` | Open the last Playwright HTML report |
| `bun run test:e2e:ci` | E2E exactly as CI runs it (`CI=true`: 1 retry with trace, GitHub + JUnit reporters, `forbidOnly`) |

### Run the E2E suite yourself
```bash
cd <repo-root>   # wherever you cloned producthunt-qa
bun run test:e2e                                    # all scenarios, headless
bun run test:e2e:headed                             # same, with visible browser windows
bunx bddgen && bunx playwright test --grep "Search" # one feature (matches the Feature/Scenario name)
bunx bddgen && bunx playwright test --grep @smoke   # by tag (@smoke, @security, @api, @auth, @known-bug …)
bunx bddgen && bunx playwright test --ui            # Playwright UI mode: pick, watch and time-travel scenarios
bun run test:e2e:ci                                 # CI mode locally
bun run report:e2e                                  # open the HTML report (traces, screenshots, videos)
```
How to read the result:
- Scenarios **E6 (W-01)** and **E9 (A-03)** show ✘ but count as **passed**: they're known bugs failing exactly where expected.
- **E9** runs only when `.auth/user.json` exists (`bun run auth:login`). Without it, it skips.

## CI (GitHub Actions)
`.github/workflows/e2e.yml` runs on pushes to `main`, pull requests, a daily schedule (17:00 UTC, well away from Pacific midnight) and on demand.

| Step | Detail |
|---|---|
| Toolchain | Bun 1.5.0 (install, scripts, typecheck) + Node 22 (the Playwright runner) |
| Gate | `bun install --frozen-lockfile` → `bun run typecheck` → `bun run test:e2e` with `CI=true` |
| Browsers | Chromium cached by Playwright version; system deps always installed |
| Artifacts | `playwright-report/` (HTML), `test-results/` (traces, videos, screenshots), `reports/e2e-junit.xml`, kept 14 days |
| Secrets | `PH_CLIENT_ID`, `PH_CLIENT_SECRET` for E8. Without them (fork PRs) E8 skips with **NEEDS-SECRETS** |
| Environment guards | Cloudflare challenge → **BLOCKED-ENV** skip; within 10 min of PT midnight → E8 skips; E9 is local-only |

CI is configured and live:
- Secrets `PH_CLIENT_ID`, `PH_CLIENT_SECRET`, and `PH_DEV_TOKEN` are configured on `shubh-zs/producthunt-qa`.
- **API run [`52917440608`](https://github.com/shubh-zs/producthunt-qa/actions/runs/52917440608):** **green (`56 pass, 0 fail`)** — offline checks 12 s, GraphQL API core 22 s (63 requests, ≈4,500 / 6,250 points, zero `NEEDS-SECRETS` skips, all 10 marked known-bug checks annotated: `F-17`, `F-01`, `F-18` ×2, `A-01`, `A-06`, `F-21`, `F-16`, `F-19`, `F-20`).
- **E2E run [`52917440635`](https://github.com/shubh-zs/producthunt-qa/actions/runs/52917440635):** completed `success` (50 s), **9/9 skipped** — **E1–E8** hit Cloudflare's bot challenge (`403` + `cf-mitigated: challenge` → `BLOCKED-ENV`) on GitHub's hosted runner IPs; **E9** skipped `LOCAL-ONLY` (needs `.auth/user.json`). A Cloudflare allowlist rule or staging environment is the fix for hosted CI.

### API workflow (`.github/workflows/api.yml`)
Runs on pushes to `main`, pull requests, daily at 16:00 UTC (before E2E's 17:00 run), and on demand with a choice of suite and frozen day.

| Job | What it does | Needs secrets? |
|---|---|---|
| **offline** | `bun install --frozen-lockfile` → typecheck → step dry-run (83 scenarios resolve) → every GraphQL document validates against `schema/schema.graphql` → transport self-test | **No**: gates fork PRs too |
| **api** (after offline) | Pull requests and pushes run the **core** suite (about one rate-limit window); the schedule runs **everything**, pacing itself across windows; manual runs pick `core`, `extended` or `all` | `PH_CLIENT_ID`, `PH_CLIENT_SECRET` (+ optional `PH_DEV_TOKEN`). Without them, network scenarios **skip with NEEDS-SECRETS** and the job stays green |

| CI behaviour | How |
|---|---|
| One shared budget | `concurrency: producthunt-api-budget` (global, never cancelled): API runs **queue**, never overlap. The runner also waits out a window below 600 points instead of risking a 429 |
| Network blips | One transport retry on 502/503/504 or a network error (2 s), reported as a warning. Never on 500 (F-20 asserts one) or 4xx |
| Known bugs | Pass by design, each failing exactly at its marked check; each emits a `::notice` annotation. **A fixed bug turns the run red** |
| Reports | `reports/api-junit.xml` (artifact, 14 days) + a **job summary**: rate-limit use, skip reasons, every known bug and the check it failed at |
| Data ageing | Every scenario uses a frozen past day; a manual run (or the `PH_FROZEN_DAY` variable) can move the suite to another closed day without code changes |

Local equivalents: `bun run test:api:ci` (core, JUnit) · `bun run test:api:all:ci` · `bun run test:api:offline` · `bun run test:api:dry`.

## What I'd do with more time
| Area | Next step | Why |
|---|---|---|
| Environment | A Cloudflare allowlist rule (or a staging environment) for the QA runner | Removes the `BLOCKED-ENV` skips on GitHub-hosted runners without bypassing anything |
| Voting integrity | Repeat A-02 with an established, credible account | Our only voting account is new (weight 0); we can't yet tell "new-account rule" from "voting mis-accounts" |
| OAuth | Exercise "Sign in with Product Hunt": code reuse, `redirect_uri` matching, `state`, PKCE, implicit flow (H-28, H-29) | Untested auth surface; needs an interactive login and a public-client app |
| Contracts | Consumer-driven contract tests (Pact-style) for the fields real integrations use | Catch breaking changes from the consumer's side, not just the schema diff |
| Production | Synthetic monitoring: E1, E8 and API smoke every 15 min, alerting on drift | Ranking/consistency bugs are time-sensitive (launch day starts at 00:00 PT) |
| Coverage | Firefox/WebKit + mobile viewports; the mobile apps | Only desktop Chromium is covered |
| Compliance | Re-check signup consent defaults from an EU location (W-08) | GDPR applies to EU visitors |
| Accessibility | `axe-core` scans on key pages in CI | W-04 / W-07 show real gaps |
| Performance | A sanctioned load window: never on production | Launch-day spikes are the riskiest moment |

## Design decisions (short)
- **Bun runs the project.** The Playwright runner itself executes on Node (Playwright doesn't officially support the Bun runtime). `playwright.config.ts` loads `.env` because Node doesn't do that automatically.
- **API:**
  - A small typed fluent client (`api.as('client').query(DOC, vars)` → `.expectStatus().expectNoErrors().parse(Contract)`) gives REST-Assured-style readability with compile-time and runtime types.
  - Every failure prints a ready-to-run curl with credentials redacted.
- **Deterministic data:** production data changes constantly, so assertions use **frozen past windows** (Pacific-time launch days) and invariants rather than fixed values. Data-sufficiency preconditions prevent vacuous passes.
- **Rate-limit aware:** each GraphQL query costs about 100 of 6,250 points per 15 minutes. The suite prints its consumption after each run and never probes for 429s.
- **E2E:**
  - Gherkin for readable journeys, `data-test` locators, web-first assertions only, and the timezone pinned to `America/Los_Angeles`.
- **Cloudflare policy:** a challenge (`403` + `cf-mitigated: challenge`) marks a scenario **BLOCKED-ENV** and skips it. It's never reported as a product failure and never bypassed (no stealth, no challenge-solving). The standard `devices['Desktop Chrome']` profile is the only accommodation. On GitHub-hosted runners (run `52917440635`), Cloudflare challenged all 8 public scenarios (`BLOCKED-ENV`), confirming a QA allowlist rule or staging environment is the right next step.
