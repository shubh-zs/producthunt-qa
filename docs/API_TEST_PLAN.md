# API automation plan (Part 3: GraphQL API v2)

> Inputs: the schema (`schema/schema.graphql`), the docs walkthrough (`API_WALKTHROUGH.md`), the findings (`EXPLORATORY_FINDINGS.md`) and the site inventory (2026-12-31).
> **Implemented** as Gherkin: `api/features/01…08-*.feature` → `api/bdd/` adapter → `bun test`. Steps: `api/steps/*.steps.ts`. Client: `api/core/client.ts` (typed, fluent, prints a redacted curl on failure).
> **First full run (2026-12-31):** 47 pass, 3 fail. The 3 failures were new bugs (F-19, F-20, F-21), now marked as known bugs. Cost: about 4,300 points.

## 1. What the API covers, and what it doesn't (from the site inventory)
| Website feature (link pattern) | In the public API? | Test focus |
|---|---|---|
| Launches `/products/:slug/launches/:slug` | ✅ `Post` | Contract, ranking, filters, pagination |
| Leaderboards `/leaderboard/:period/…` | ⚠️ Only as `daily/weekly/monthly/yearlyRank` fields + `order: RANKING` | Ranking integrity |
| Topics `/topics/:slug` | ✅ `Topic`, `posts(topic:)` | Filter discrimination, counters |
| Users `/@:username` (+ upvotes, followers, …) | ✅ `User` (redacted) | **Privacy contract** (A-01, A-06) |
| Collections | ✅ `Collection` | Light contract only |
| Comments | ✅ `Comment` (+ votes) | Counter invariants |
| Products `/products/:slug` (the product, not the launch) | ❌ No `Product` type | Gap: note only |
| Categories `/categories/:slug` | ❌ (topics are a different taxonomy) | Gap: note only |
| Reviews, Forums `/p/…`, Stacks, Awards, Newsletters, MCP | ❌ | Out of API scope |
| Follow / unfollow | ✅ Mutations exist, but **write scope isn't enabled** for our app | Negative tests only |

## 2. Constraints that shape the design
| Constraint | Consequence |
|---|---|
| About **100 complexity points per query**, 6,250 per 15 min (≈62 queries) | The whole API suite stays **≤ 40 GraphQL requests**; `budget.ts` prints usage after each run |
| Production data changes every minute | **Frozen past windows** + invariants, never fixed values |
| Both date bounds are inclusive (F-16) | Windows end 1 s before midnight (`pacificDayExclusive`) |
| Write scope disabled | No happy-path writes; scope enforcement is tested negatively |
| Tokens: client (public), developer (user context) | Client token by default; developer token only for `viewer`/user-context cases (`skipIf` absent) |
| Known bugs | Asserted with **expected-fail declared after preconditions** (same policy as E2E): the run turns red when a bug is fixed |

## 3. The 8 scenarios
| # | Scenario | Cases (table-driven) | Oracle | Linked findings |
|---|---|---|---|---|
| API-01 | **Authentication** | Missing, empty, garbage, wrong-scheme and lowercase `bearer` headers → 401; token in `?access_token=`, `?bearer_token=` or the body **must be rejected**; token endpoint: bad secret, missing or unsupported grant, GET | Status + error shape; `WWW-Authenticate` present; errors have `message` | F-01 ✗, F-17 ✗, F-18 ✗ (expected-fail) |
| API-02 | **Authorization and write scope** | Client token: `viewer` is null, `isVoted` false; developer token: `viewer` is the owner, `isViewer` true; `userFollow` with both tokens → refused, nothing changed | Payload errors; read-back unchanged | ✅ boundary holds |
| API-03 | **Privacy redaction contract** | The same person via `user(id)`, `user(username)`, `post.user`, `post.makers` → **identical redaction**; redacted users don't all share `id "0"` | One policy on every route | **A-01 ✗**, A-06 ✗ (expected-fail) |
| API-04 | **Schema contract and breaking changes** | Live introspection vs `schema.graphql` (fail on BREAKING); every query document validates; zod contracts (nullability, UTC `Z`, numeric-string IDs); `nodes` == `edges[].node` | graphql-inspector diff + zod | D-04 (IDs are strings) |
| API-05 | **Pagination** (frozen featured day) | Forward walk: no duplicates, union = `totalCount`, last page `hasNextPage: false`; `first` 0, 1, −1, over-cap; garbage cursor → clean error; forged `base64("n")` cursor characterised | Relay invariants | F-12 |
| API-06 | **Filters and date windows** | Inclusive-boundary check (`createdAt == postedBefore` must not appear) ✗; `featured` true + false = all; `topic` is a strict subset and every post has the topic; hidden default `postedAfter` (old `postedBefore` → empty) ✗; `-08:00` ≡ `Z` | Partition / subset / boundary maths | **F-16 ✗**, H-03, H-14 |
| API-07 | **Ranking integrity** (frozen day) | `dailyRank` = position in `RANKING`; `latestScore == votesCount`; `VOTES`/`NEWEST`/`FEATURED_AT` monotonic; same query twice → same order; rank nesting (weekly ≥ daily) | The leaderboard is the product | H-06, H-07 |
| API-08 | **Errors, limits, rate-limit contract** | Syntax error, unknown field, bad variable type, invalid enum, broken JSON, wrong content type → 4xx/validation, **never 5xx**, no stack traces; null byte and 10k-character strings; cheap vs heavy query cost delta; header pre/post-request semantics; **never probe for 429** | Status ↔ body consistency | H-08, H-09, H-12 |

✗ = asserted as a known bug (expected-fail after preconditions).

## 4. Request budget (per run)
| Scenario | ≈ GraphQL requests | Notes |
|---|---|---|
| API-01 | 4 (+ 4 to `/oauth/token`, which uses the separate 450-request budget) | 401s carry no rate-limit headers |
| API-02 | 4 | |
| API-03 | 2 | One query with aliases covers every route |
| API-04 | 2 | Introspection + 1 contract query |
| API-05 | 5 | Featured frozen day, `first: 10` |
| API-06 | 7 | |
| API-07 | 4 | |
| API-08 | 9 | Validation errors are cheap |
| **Total** | **≈ 37 planned → ~45 actual** | **Measured: about 4,300–4,500 points, so one full run per 15-minute window.** The runner refuses to spend below 600 points remaining |

## 5. Deliberately not in the API suite
| Item | Why | Where it's covered |
|---|---|---|
| A-02 vote accounting | Needs a logged-in **new** account plus real votes, and timing over minutes | `scripts/explore/vote-accounting.ts` (demo) + findings |
| A-03 logout/session | A browser-session concern, not the public API | E2E E9 `session.feature` (local-only) |
| A-05 `followers` vs `followersCount` | Only meaningful when the account has followers: a 0 == 0 pass proves nothing | Documented; manual repro |
| Draining the rate limit / 429 | Too close to a denial-of-service | Documented skip |
| Happy-path writes | Write scope isn't enabled for third-party apps | Negative tests in API-02 |

## 6. Beyond the 8 core areas: `@extended` (2026-12-31)
The brief's "5–8 tests" are the 8 core feature areas. Extra depth is tagged `@extended`, runs in its own rate-limit window (`bun run test:api:extended`), and adds 2 areas:
- **API-09 Lookups:** id = slug = list; unknown → null; conflicting or absent arguments (F-22).
- **API-10 Invariants:** counters, the full comment tree, `userId` = `user.id`, timestamps, topic post counts (F-23).

| | Core | Extended | Total |
|---|---|---|---|
| Scenarios | 49 | 34 | **83** |
| Requests per run | ≈ 45 | ≈ 45 | ≈ 90, across 2 windows (`test:api:all` paces itself) |
| New findings from the run | F-19, F-20, F-21 | F-22, F-23, F-24, D-18, D-12 confirmed | |
| Hypotheses refuted (recorded as passes) | H-14 | H-11, H-13, H-15, H-16, H-17, H-22, the `userId` leak, the comment-count drift | |
