# CLAUDE.md — Product Hunt QA suite

> Project guide for Claude Code sessions. **Public-safe**: no secrets or personal data.
> Private state (accounts, pending steps, where credentials live) is in `CLAUDE.local.md`, which is gitignored. Read it too.
> This project is standalone. It is **not** part of the `virtual-sdet` framework, and that framework's role routing, Jira/Slack flows and report registry do not apply here.

## What this is
A take-home QA assignment. The candidate acts as sole QA for **Product Hunt** (www.producthunt.com + the public GraphQL API v2).

| Part | Deliverable | Where | Status |
|---|---|---|---|
| 1 | Test strategy, max 1 page, markdown | `docs/TEST_STRATEGY.md` | **Not written yet** |
| 2 | Exploratory testing + security assessment | `docs/EXPLORATORY_AND_SECURITY_FINDINGS.md` (curated), `docs/EXPLORATORY_FINDINGS.md` (full log) | Done; keep it current |
| 3a | E2E (Playwright): 5–8 scenarios, CI-ready, headless, no flaky waits | `e2e/` | Done: 8 CI + 1 local-only |
| 3b | API (TypeScript + Bun): 5–8 tests, typed, isolated, structured | `api/` | Done: 8 core areas (49 scenarios) + 34 `@extended` (2 more areas) |

Constraints from the brief: **Bun** (runtime and package manager), **Playwright** (E2E), **TypeScript**, any TS HTTP library for the API.

## Layout
| Path | What |
|---|---|
| `api/features/*.feature` | API Gherkin: `01-authentication` … `10-invariants` |
| `api/steps/*.steps.ts` | API step definitions (`common`, `auth`, `privacy`, `contract`, `listing`, `errors`, `extended`) |
| `api/bdd/` | **Gherkin → `bun:test` adapter**: `runner.ts` (compile, tags, dry-run, known bugs, pacing), `registry.ts` (Cucumber Expressions), `report.ts` (CI annotations and job summary) |
| `api/core/` | `client.ts` (fluent typed GraphQL client), `http.ts` (send, one transport retry, redacted curl on failure), `auth.ts` (client-credentials token), `budget.ts` (rate-limit ledger) |
| `api/contracts/` | zod contracts (`post.ts`, `extended.ts` with the `CONTRACTS` registry) |
| `api/support/` | `world.ts` (per-scenario state), `windows.ts` (Pacific-day windows, `FROZEN_DAY`), `frozen.ts` (cached frozen-day facts), `documents.ts` (every GraphQL document, validated by API-04), `path.ts`, `matchers.ts`, `setup.ts` (preload) |
| `api/tests/` | `features.test.ts` (entry), `00-smoke.test.ts`, `transport.test.ts` (offline harness self-test) |
| `e2e/features/`, `e2e/steps/`, `e2e/pages/`, `e2e/support/fixtures.ts` | E2E via `playwright-bdd`: page objects, `voteRequests` guard, `scenario` state |
| `schema/schema.graphql` | Introspected schema snapshot: the baseline for breaking-change detection (`bun run schema:snapshot`) |
| `scripts/` | `gql.ts` (ad-hoc GraphQL), `auth-login.ts` (saves a login session), `schema-snapshot.ts`, `docs-pdf.ts`, `explore/` (repro scripts: `canonical-race.ts`, `vote-accounting.ts`) |
| `docs/` | `EXPLORATORY_AND_SECURITY_FINDINGS.md` (**start here**), `EXPLORATORY_FINDINGS.md`, `API_WALKTHROUGH.md` (docs vs reality + hypotheses), `API_TEST_PLAN.md`, `SESSION_LOG.md`, `evidence/` |
| `.github/workflows/` | `e2e.yml` (E2E), `api.yml` (offline gate + budget-aware API runs) |

## Commands
| Command | What |
|---|---|
| `bun run typecheck` | Type-check (`bun check`) |
| `bun run test:api` | Core API suite + smoke (≈ one rate-limit window) |
| `bun run test:api:extended` / `test:api:all` | `@extended` only / everything (pauses for window resets) |
| `bun run test:api:dry` | Dry run: every step resolves to exactly one definition; sends nothing |
| `bun run test:api:offline` | `@offline` scenarios only (document validation): no secrets needed |
| `bun run test:api:ci` / `test:api:all:ci` | As CI runs them (JUnit → `reports/api-junit.xml`) |
| `API_TAGS="<cucumber tag expression>" bun test` | Any tag selection; default is `not @extended` |
| `bun run test:e2e` / `test:e2e:ci` / `test:e2e:auth` | E2E / CI mode / the local-only logged-in scenario |
| `bun run gql [--as client\|developer\|none] '<query>'` | Ad-hoc GraphQL with rate-limit info and a curl repro |

## Rules that keep the suite trustworthy
1. **Known-bug policy.** A known bug is declared inside its scenario with `Then known bug "<ID>" is expected to fail the next check`, **after** the preconditions pass. A failure before the marker is a real failure; if nothing fails after it, the run fails with "fixed?". Never use a scenario-level `@fail` tag: it hides wrong-reason failures (this actually happened once).
2. **Frozen data.** Deterministic API assertions use a closed past Pacific-time day (`2026-12-16`, overridable with `PH_FROZEN_DAY`). Both API date bounds are **inclusive** (F-16), so day windows end 1 s before midnight (`pacificDayExclusive`). Without `postedAfter`, `posts` silently defaults to the last month.
3. **Rate limit.** 6,250 points per 15 minutes **per application**, a flat 100 points per request (D-12), shared by CI, local runs and E2E's E8. A core run ≈ 4,500 points. The runner waits out a window below 600 points (`API_PACE=fail` fails fast instead). Never drain the budget to provoke a 429.
4. **No fixed waits** in `e2e/` or `api/`. E2E waits for hydration (`waitForHydration`: React attaches `__reactProps$…`); clicks before hydration are silently ignored (W-05).
5. **Evidence over opinion.** Before calling a failure a bug, rule out the test: several "bugs" were disproved (see `docs/SESSION_LOG.md`). When a hypothesis is refuted, record it as a pass.
6. **Ethics** (production, someone else's site):
   - Read-only by default. Votes only on **last month's** launches, always undone (`vote-accounting.ts` always un-votes, even on failure).
   - E2E aborts every vote request at the network layer.
   - Privacy findings are verified on **one** person only; step messages never print third-party names or ids.
   - No comments, reviews or launches. No Cloudflare bypass: the standard `devices['Desktop Chrome']` profile only, and a challenge = BLOCKED-ENV skip.

## Finding IDs (keep the series; always give the heading with the ID)
| Series | Meaning | Current range |
|---|---|---|
| `F-xx` | API / platform findings | F-01 … F-24 |
| `W-xx` | Web UI findings | W-01 … W-11 |
| `A-xx` | Authenticated, two-account findings | A-01 … A-07 |
| `D-xx` | Docs vs reality (in `API_WALKTHROUGH.md`) | D-01 … D-18 |
| `H-xx` | Hypotheses (in `API_WALKTHROUGH.md` §7) | H-01 … H-29 |
| `S-01` / `O-01` / `P-01` | Security posture / observation (closed) / consistency pass | — |

Check the highest existing ID right before adding one: more than one session has written to these files.

## Gotchas learned the hard way
| Gotcha | Fix |
|---|---|
| Bare headless Chromium (`HeadlessChrome` UA) gets a Cloudflare 403 | Use `devices['Desktop Chrome']`; never stealth |
| Standalone scripts don't read `playwright.config.ts`, so `getByTestId` looks for `data-testid` | Call `selectors.setTestIdAttribute('data-test')`, or use `[data-test=…]` |
| `bun test` would also pick up generated `*.spec.js` | `bunfig.toml` sets `root = "./api"` |
| The Playwright runner runs on **Node**; `api/core/*` is imported by E2E (E8) | No `Bun.*` APIs in shared code (`http.ts` uses `setTimeout`) |
| `.env`: Bun loads it automatically, Node doesn't | `playwright.config.ts` calls `process.loadEnvFile` |
| The `comments` connection is **top-level only**; `commentsCount` counts every reply level | Invariants account for nesting |
| Per-query complexity cap: 500,000 | Keep nested page sizes small |
| zsh aborts on an unmatched glob (`rm reports/x-*`) | Name files explicitly |
| `@playwright/test` `waitFor()` is "visible" by default; `isVisible()` doesn't wait | Wait explicitly |
