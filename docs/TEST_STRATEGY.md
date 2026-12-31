# Test Strategy — Product Hunt (Web + GraphQL API v2)

Sole-QA coverage of `www.producthunt.com` and GraphQL API v2 on live production (no staging, shared rate limit, real users).

## 1. Risk-ranked scope
| Rank | Area | Confirmed risks (ID + heading) | Layer |
|---|---|---|---|
| 1 | **Ranking & vote integrity** | **A-02** (new-account vote shown publicly, silently removed; un-vote dips below baseline) · **D-18** (RANKING ≠ `latestScore` on closed days) · **F-16** (midnight PT double-counted) | API + E8 + script |
| 2 | **Discovery & navigation** | **W-01** (logged-out upvote looks cast after declining sign-up) · **W-05/W-06** (mid-hydration clicks ignored; duplicate canonical) · **W-03** (removed launch returns HTTP 200) | E2E (E1–E4, E7) |
| 3 | **Auth, session & privacy** | **A-03** (logout doesn't revoke ~4-mo cookie) · **A-01** (redaction bypassed via `post.user`/`makers`) · **F-18** (token accepted in URL/body) · **F-17** (no `WWW-Authenticate` on 401) · **W-08** (pre-ticked newsletters, India) | API + E9 (`@auth`) |
| 4 | **API contract & correctness** | **F-19** (`featured: false` ignored) · **F-20** (null byte → 500, 4/4 args) · **F-21** (`first ≤ 0` loops with no cursor) · **F-22** (conflicting id/slug returns id) · **F-23** (`postsCount` drifted 5–12%) · **F-24** (`url` filter misses own `website`) | API (04–10) |
| 5 | **Security hygiene** | XSS, `javascript:` URLs, reverse tabnabbing, write refusals (all pass); **A-04** (`GET /logout` CSRF) | E3–E5 + API |
| 6 | **Accessibility** | **W-07** (keyboard-only users can't finish signup: hidden checkboxes) · **W-04** (numeric button labels, unmarked dialogs) | Manual DOM audit |

## 2. Layering & tooling
- **Exploratory / repro scripts** (Playwright MCP + `scripts/explore/`): hypothesis → controlled experiment → RCA; also disproves false bugs.
- **API (`api/`):** Bun (`bun test`) + Gherkin adapter + typed fluent client + zod — 49 core + 34 `@extended` scenarios.
- **E2E (`e2e/`):** Playwright (`devices['Desktop Chrome']`) + `playwright-bdd`, hydration-safe (`waitForHydration`, zero fixed waits).
- **Offline gate:** typecheck, Gherkin dry-run, document validation vs `schema/schema.graphql`, transport self-test (no secrets).

## 3. Oracles, CI & known-bug policy
- **Deterministic oracles:** frozen past PT day (`PH_FROZEN_DAY=2026-12-16`), ending 1 s before midnight (**F-16**); invariants (`featured` partition caught **F-19**, `nodes`=`edges`, nested comment counts); cross-surface E8 (homepage = API, **P-01**); schema diff.
- **CI gates:** `api.yml` runs `offline` on every PR/fork, then serial `api` (`concurrency: producthunt-api-budget`) over the shared **6,250 pts / 15 min** budget (**D-12**, flat 100 pts/req; core ≈ 4,500 pts, full daily, waits below 600 pts). `e2e.yml` runs headless Chromium with 1 trace retry; missing secrets → `NEEDS-SECRETS`, Cloudflare → `BLOCKED-ENV`, near PT midnight → E8 skips.
- **Known bugs:** declared *after* preconditions pass (`Then known bug "<ID>" is expected to fail the next check`). Precondition breaks fail loudly; a fix turns the run red. Never use scenario-level `@fail`.

## 4. Ethics & production safety
Read-only by default. E2E aborts every vote request at the network layer. Live vote checks (**A-02**) use last month's launches and always un-vote. Privacy (**A-01**) checks **one** user with anonymous logs. No fake comments/launches, 429 probing, or Cloudflare bypass.

## 5. Blind spots (what we couldn't verify)
Credible-account voting (**A-02** baseline, needs established account) · API write happy paths (no write scope) · OAuth login flows (**H-28/H-29**) · EU newsletter defaults (**W-08**) · non-Chromium/mobile · GitHub-hosted runners blocked by Cloudflare (**BLOCKED-ENV**, run `52917440635`) · launch-day hidden votes (**F-13**) & load/429s · black-box root causes & server-side validation replay.
