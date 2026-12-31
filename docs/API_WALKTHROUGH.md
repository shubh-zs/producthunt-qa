# Product Hunt API v2: Validation Walkthrough

> **What this is:** a guided tour of the API. It covers what the API promises, where those promises can break, and how to check each one.
> Read it top to bottom once, then use **§7 Hypothesis register** as the checklist during exploration sessions.
>
> **Sources:** live API docs (read 2026-12-30), the introspected schema `schema/schema.graphql` (972 lines, snapshot 2026-12-30), and live probes (2026-12-29/30).
> **Tags used below:** `[DOC]` = API docs page · `[SCHEMA]` = schema description · `[OBS]` = observed live · `[HYP]` = hypothesis to test.

---

## 0. Sources of truth, and why they disagree

| Source | Where | Authoritative for |
|---|---|---|
| API docs | https://api.producthunt.com/v2/docs (+ OAuth and rate-limit subpages) | Auth flows, scopes, rate limits, error examples |
| Schema | `schema/schema.graphql`, refreshed with `bun run schema:snapshot` | Types, nullability (`!`), arguments, **defaults**, field descriptions |
| Generated reference | https://api-v2-docs.producthunt.com/operation/query/ | Rendered from the schema |
| Explorer | https://ph-graph-api-explorer.herokuapp.com/ | Interactive playground: **returns 404 as of 2026-12-30** (D-13). Use `bun run gql` instead |
| Live behaviour | The API itself | What consumers actually get |

**Rule:** if two sources disagree, that's a finding. Either the code or the docs is wrong, and an API consumer can't tell which one to trust.
Log docs-only drift as **D-xx** (§6) and behaviour bugs as **F-xx** (`docs/EXPLORATORY_FINDINGS.md`).

---

## 1. GraphQL in two minutes, in Product Hunt terms

| Concept | What it means here | Why a tester cares |
|---|---|---|
| One endpoint | `POST https://api.producthunt.com/v2/api/graphql`, body `{query, variables, operationName}` | All behaviour hides behind one URL. The "endpoints" are the root fields (`posts`, `post`, `user`…) |
| You choose the fields | The response contains exactly the fields you asked for | A contract test validates *your selection*, not a fixed payload |
| Errors live in the body | `errors: [...]`, and the HTTP status can still be 200; partial data is possible | Assert both the HTTP status **and** `errors`. The spec says every error has a `message` |
| `!` means never null | `name: String!` is a promise | A `null` in a `!` field is a contract bug |
| Arguments have defaults | e.g. `order = RANKING`, **`postedAfter` defaults to 1 month ago** | Defaults are invisible behaviour, which makes them prime bug territory (§4E) |
| Relay connections | `edges { cursor node }`, `nodes`, `pageInfo { hasNextPage hasPreviousPage startCursor endCursor }`, `totalCount`; arguments `first`/`after` (forward) and `last`/`before` (backward) | Pagination has a published spec (Relay) to test against |
| Introspection | The API describes itself (`__schema`) | We snapshot it and diff for breaking changes |
| Complexity rate limit | Points per 15 min, not a request count | Every probe spends shared budget (§4I) |

---

## 2. Product concepts and how the API represents them

| Product concept | API representation | Gotcha to keep in mind |
|---|---|---|
| A launch | `Post` | A *product* (e.g. Notion) has many launches (posts). **There is no `Product` type.** `post.url` points to `/products/<product-slug>`, not to the launch `[OBS]` |
| Hunter (who submitted it) | `post.user`, `post.userId` | "User who created the Post" `[SCHEMA]` |
| Makers (who built it) | `post.makers: [User!]!` | Observed `[]` on a post that has a hunter `[OBS]`. Missing data or redaction? |
| Featured | `featuredAt` non-null, plus the `featured:` filter | Most of a day's posts are **not** featured: 1,819 posts on 2026-12-16 `[OBS]` |
| Launch day | Midnight to midnight **America/Los_Angeles** | Filters take UTC. The boundary maths is on the consumer, and the boundaries are inclusive (F-16) |
| Daily leaderboard | `order: RANKING`, `dailyRank` | Two posts share `dailyRank: 618` on one day `[OBS]` |
| Upvotes | `votesCount` | `[SCHEMA]` says it's a **formula-weighted score, not a raw vote tally**. Yet the UI shows it as "upvotes" |
| Hidden votes on launch day | `votesCount: 0` for today's launches `[OBS]` | `0` and "hidden" look identical (F-13) |
| Reviews | `reviewsCount: Int!`, `reviewsRating: Float!` | A non-null float when there are no reviews. Is it 0? |
| Categories (UI) and topics (API) | UI uses `/categories/<slug>`; API has `Topic` (`artificial-intelligence`, `ios`…) | The two taxonomies may not map one-to-one, which matters for UI↔API comparisons |
| Collections | `Collection` | `Collection.url` is described as "Public URL of the **goal**" (stale copy, D-11) |
| Comments | `Comment.body` is "**as HTML**" | Consumers must sanitise. Check what PH lets through |

---

## 3. Surface map

### HTTP endpoints
| Endpoint | Method | Auth | Rate limit `[DOC]` | In scope |
|---|---|---|---|---|
| `/v2/oauth/token` | POST | `client_id` + `client_secret` (client credentials), or `code` + `code_verifier` (PKCE) | 450 requests / 15 min | Yes (client credentials) |
| `/v2/oauth/authorize` | GET (browser) | User login | n/a | No (needs an interactive login) |
| `/v2/api/graphql` | POST (the docs example also shows GET) | `Authorization: Bearer` | 6,250 complexity points / 15 min | Yes |

### GraphQL root fields
| Field | Arguments (defaults) | Notes |
|---|---|---|
| `post` | `id: ID`, `slug: String` | **Both optional.** What about neither, or both pointing at different posts? |
| `posts` | `featured`, `postedAfter` (**defaults to 1 month ago**), `postedBefore`, `topic`, `url`, `twitterUrl`, `order = RANKING`, `first/after/last/before` | The richest surface |
| `topic` / `topics` | `id`/`slug` · `query` ("name or aliases match"), `followedByUserid`, `order = NEWEST` | `followedByUserid` casing (F-15) |
| `collection` / `collections` | `id`/`slug` ("only published") · `featured`, `postId`, `userId`, `order = FOLLOWERS_COUNT` | |
| `comment` | `id: ID!` | The only lookup with a **required** id |
| `user` | `id`, `username` | Redaction rules apply |
| `viewer` | none | `null` without user context |
| Mutations | `userFollow(input: {userId})`, `userFollowUndo(input: {userId})` | Writes. Only ever touch **our own account** |

**Enums:**
- `PostsOrder`: `FEATURED_AT | NEWEST | RANKING | VOTES`
- `TopicsOrder`: `FOLLOWERS_COUNT | NEWEST`
- `CollectionsOrder`: `FEATURED_AT | FOLLOWERS_COUNT | NEWEST`
- `CommentsOrder`: `NEWEST | VOTES_COUNT`

---

## 4. Area-by-area walkthrough

Each area follows the same structure: **Promised → Observed so far → What to validate → Where inconsistency hides.**

### A. Authentication and token issuance

**Promised**
- `[DOC]` Every request needs an access token, sent as `Authorization: Bearer {token}`.
- `[DOC]` Client token: `POST /v2/oauth/token` with JSON `{client_id, client_secret, grant_type: "client_credentials"}` returns `{access_token, token_type: "bearer", scope: "public"}`, with headers `Cache-Control: no-store` and `Pragma: no-cache`.
- `[DOC]` An invalid token returns **401** with `WWW-Authenticate: Bearer realm="ProductHuntOauth2", error="invalid_token"` and body `errors: [{error, error_description}]`.
- `[DOC]` The developer token "does not expire, linked to your account".
- `[DOC]` Public (PKCE) clients can't use client credentials and get `unauthorized_client`.

**Observed**
- `token_type: "Bearer"` (capitalised, unlike the docs), plus an undocumented `created_at`, and **no `expires_in`** (D-01, F-10).
- The 401 has **no `WWW-Authenticate` header** (F-17). The error entries have **no `message`** (F-01).

**What to validate**
| Check | Expected | Red flag |
|---|---|---|
| No header / `Bearer ` / `Bearer garbage` / lowercase `bearer x` / `Token x` / extra spaces | The same 401 and the same body shape | Different shapes or statuses per variant |
| **Valid token in the query string** (`?access_token=…`, no header) | Rejected | **Accepted.** Tokens in URLs leak into logs, proxies and referrers. `x-runtime` and the realm `ProductHuntOauth2` point to Rails, and Rails' usual OAuth library (Doorkeeper) accepts `access_token` URL params **by default** (H-01) |
| Token endpoint: wrong secret / missing `grant_type` / `grant_type=password` / GET instead of POST | `invalid_client` 401 / `invalid_request` 400 / `unsupported_grant_type` 400 / 404 or 405 | 500s, or a token issued |
| JSON body vs `application/x-www-form-urlencoded` | Both accepted (the docs show both styles) | Only one works |
| Token response headers | `Cache-Control: no-store` (RFC 6749 §5.1 says **MUST**) | Missing, so tokens can be cached by intermediaries (H-11) |
| Exchange twice | Same token reused, or new tokens with old ones still valid? | **A new never-expiring token every call means credentials pile up with no expiry** (H-10) |
| Revoke the developer token on the dashboard (manual) | The old token gets 401 immediately | Still works |

**Where inconsistency hides:**
- There are three different error vocabularies: RFC 6749 on `/oauth/token` (top-level `{error, error_description}`), the same OAuth fields stuffed inside GraphQL `errors[]`, and standard GraphQL errors.
- Auth failures are HTTP 401. Validation failures may be 200.

### B. Authorization, scopes and privacy

**Promised**
- `[DOC]` There are three scopes: `public` (read public info), `private` (act on behalf of the user), and `write` (take actions; needs approval from Product Hunt). "By default all apps are read-only."
- `[DOC]` Client tokens "limit you to public endpoints that don't require user context".
- `[DOC]` User-level fields with a client token give **default values (false, nil)**. The same page's title says they "**will lead to errors**" (D-03).
- `[SCHEMA]` `User`: "**Most fields are only available for the currently-accessing user, otherwise they are redacted to protect users' privacy.**"

**Observed**
- `viewer: null` with a client token: HTTP 200, no error.
- Another user's real `name` and `username` (a hunter; withheld here) came back **in clear** under the `public` scope. Which fields are actually redacted?
- `makers: []` while the hunter is visible.

**What to validate**
| Check | Why |
|---|---|
| Request **every** `User` field for another user and tabulate exposed vs redacted | Turns "most fields are redacted" into a concrete, testable list |
| Fetch the same person through `post.user`, `post.makers`, `user(username:)`, `comment.user` and `comment.votes.user`, then diff | **Redaction is often applied on one path and forgotten on another** (H-04) |
| `post.userId` vs `post.user.id` | If `user` is redacted but `userId` is real, the redaction can be bypassed |
| `user(username: X) { votedPosts(first: 3) }` for someone else | Exposes **what a person upvoted**, which is sensitive behavioural data (H-05) |
| Deprecated `followers` / `following` on another user | Social-graph exposure on fields marked "to be removed" (H-24) |
| `isVoted`, `isCollected`, `isFollowing`, `isViewer` with a client token | Must be `false`, never an error, never `true` |
| The same fields with the developer token | Real values; `viewer.user.isViewer` is `true` |
| `userFollow` on **our own** user id with the client token | Refused, and reading back shows nothing changed (no user context, no write scope) |
| *(optional, own account only)* self-follow with the developer token, then undo | Following yourself should be rejected (H-25) |

**Where inconsistency hides:** the docs give two answers about client tokens: "errors" in the title, "default values" in the body. The schema promises redaction while the data shows real names.

### C. Schema and contract

**Promised:** the types and nullability in `schema/schema.graphql`. `[SCHEMA]` "`DateTime`: An ISO-8601 encoded **UTC** date string." IDs use the `ID` scalar.

**What to validate**
| Check | Red flag |
|---|---|
| zod contracts over real data (already wired in `api/contracts/`) | `null` in a `!` field, e.g. `Topic.description: String!`, or a redacted `User.name: String!` (H-22) |
| All output `DateTime`s end in `Z` | Offsets or local times (the contract `UtcDateTime` enforces this) |
| Input `DateTime` with an offset: `2026-12-16T00:00:00-08:00` must equal `2026-12-16T08:00:00Z` | **Offset ignored and treated as UTC**, an 8-hour shift (H-14). Also try a date-only input (`2026-12-16`) and an invalid date |
| IDs are strings in responses | The docs examples show **numbers** (`"id": 139993`) (D-04) |
| `nodes` equals `edges[].node`, same items in the same order | Divergence (H-23) |
| Free-form "enums": `Media.type: String!`, `ProductLink.type: String!` | An undocumented value set. Enumerate what appears |
| Interface vs implementation: `VotableInterface.votesCount` is "Number of votes", but `Post.votesCount` is a "formula-weighted score, not a raw vote tally" | **One field, two meanings** in the same schema |
| Deprecations: `User.followers` / `User.following` | Removal will break consumers. The snapshot diff (API-02) catches it |
| Breaking-change guard | Live schema vs committed snapshot: fail on removed fields, changed types, or a field becoming non-null |

### D. Pagination (Relay)

**Observed:** `endCursor: "Mg"` is `base64("2")`. The cursor is a **plain offset** (F-12). Each query costs ~100 points (§4I), so walking a 1,819-post day is impossible. Use **featured-only** frozen windows.

| Check | Expected | Red flag |
|---|---|---|
| Walk forward with `first: N` to the end | No duplicates; collected count equals `totalCount`; the last page has `hasNextPage: false` | Duplicates or skips |
| `totalCount` across pages | The same on every page, whatever `first` is | Changes between pages |
| `startCursor` / `endCursor` | Equal the first and last edge cursors | Mismatch |
| `hasPreviousPage` on page 2 when paging forward | **The Relay spec allows `false` here.** Don't log it as a bug | (avoids a false positive) |
| Backward `last` / `before` | Mirrors the forward walk | A different set or order |
| `first: 0`, `first: -1`, missing `first` (what's the default size?), `first: 2147483648` (above 32-bit Int), `first` + `last` together | Defined errors or behaviour, **never 5xx** | 500, or an unbounded result |
| Maximum page size | A documented cap, or an error | `first: 1000` returns 1,000 rows (cost and abuse, H-27) |
| **Forged cursor** `base64("100")` | Rejected, or at least documented | It jumps to offset 100: cursors aren't opaque |
| A cursor from query A reused in query B (different filter) | Rejected | Silently applied as an offset to a different result set |
| **Unstable sort plus offset cursors** | Same data gives the same pages | `order: VOTES` on a frozen day with **many ties** (unfeatured posts at the same score) returns **duplicates or skips across pages with no data change**. An ORDER BY without a unique tie-breaker plus OFFSET is a classic bug (H-02) |

### E. Filters and hidden defaults

**Promised `[SCHEMA]`**
- `postedAfter`: "Select Posts which were posted after the given date and time. **Defaults to 1 month ago to improve performance.**"
- `postedBefore`: "…posted **before** the given date and time."
- `topic`: "Posts that have the given slug as one of their topics".
- `topics(query:)`: "Topics whose name **or aliases** match the given string".

**Observed:** **both window boundaries are inclusive** (F-16). Posts created at exactly `2026-12-17T08:00:00Z` (midnight PT) appear in the Dec 16 **and** Dec 17 windows. A one-second window `[08:00:00, 08:00:01]` returned 13 posts, including one at `08:00:01`.

| Check | Red flag |
|---|---|
| `posts(postedBefore: "2025-01-01") { totalCount }` with no `postedAfter` | **Empty**: the hidden 1-month default conflicts with the window, so the query silently returns nothing instead of old posts (H-03) |
| `posts(url: <a product launched more than 1 month ago>)` | Not found, because the default window applies to URL lookups too (H-03) |
| `topic.postsCount` vs `posts(topic: slug, postedAfter: <far past>) { totalCount }` | Mismatch. Then compare with no `postedAfter`, which is only the last month |
| `postedAfter: null` (explicit null) vs omitting it | Null vs absent are different paths: default applied, or no lower bound? |
| `featured` partition: `true` + `false` = absent, in the same window | The counts don't add up |
| `topic` by slug / by display name / wrong case / unknown | Unknown or display-name topics **return empty silently**, with no "unknown topic" error |
| `topics(query: "%")` and `query: "_"` | **Return everything**: SQL `LIKE` wildcards aren't escaped (H-13) |
| `topics(query: "")` | Everything, or nothing? Document which |
| `url` filter: trailing slash, `http` vs `https`, `www`, utm params | Only exact strings match. And `post.website` is a `/r/` redirect, so which URL does the filter compare against? |
| `twitterUrl` with `x.com` vs `twitter.com` | x.com URLs don't match (H-21) |
| Inverted window (`after > before`) | An error instead of empty, or a 500 |
| Combined filters | Results not a subset of each single-filter result (AND broken) |

### F. Ordering and ranking integrity: the business-critical area

**Promised `[SCHEMA]`**
- `RANKING` (default): "descending order of ranking"
- `VOTES`: "descending order of votes count"
- `NEWEST`: descending creation date
- `FEATURED_AT`: descending featured date
- `latestScore`: "Formula-weighted score **driving the Post's ranking**… **Same value as `votesCount`**."
- `votesCount`: "Formula-weighted vote score (votes weighted by voter credibility, **time decay**, etc.), not a raw vote tally."

**Observed:** `dailyRank: 618` on two different posts on the same day, both unfeatured.

**The logic chain to test.** This is where an inconsistency is most likely:
1. If `latestScore == votesCount` for every post, the "same value" claim holds.
2. If `latestScore` drives ranking, then `RANKING` order should equal `VOTES` order.
3. If (1) holds but (2) doesn't, at least one schema description is false, **or** ranking uses something else. Either way consumers are being misled about how the leaderboard works.

| Check | Red flag |
|---|---|
| `latestScore === votesCount` across a frozen day | Any difference (H-06) |
| `RANKING` vs `VOTES` order, same window | Different order while (1) holds (H-06) |
| `dailyRank` vs position in `RANKING` for featured posts on a frozen PT day | Position *i* ≠ `dailyRank` *i* |
| `dailyRank` among featured posts | Ties or gaps in 1…N. For unfeatured posts, is `618` a shared "unranked" bucket? (H-07) |
| **Rank nesting**: a day sits inside its week and month, and a month inside its year | `weeklyRank < dailyRank`, `monthlyRank < dailyRank` or `yearlyRank < monthlyRank` means the leaderboards are computed inconsistently (H-07) |
| `FEATURED_AT` order with unfeatured posts mixed in | Where do the `null`s go? Is it stable? |
| The same query twice | A different order means a non-deterministic tie-break (feeds H-02) |
| "Time decay" in `votesCount` | An old post's "votes" change between days with no new votes. Consumers will see vote counts drop |
| UI number vs API `votesCount` for the same past post | Raw count in the UI vs weighted score in the API: a mismatch by design, but undocumented to consumers |
| Today's posts: `votesCount: 0` during the hidden window (F-13) | `0` should be `null`. "Hidden" and "no votes" are different states |

### G. Counters and cross-field invariants

| Invariant | Data it protects |
|---|---|
| `commentsCount == comments.totalCount` | A stored counter drifting from the real count (H-18) |
| `Comment.votesCount == comment.votes.totalCount` | Same, for comments (comments *are* raw votes, per the interface) |
| `makerReplies ≤ commentsCount`; `makers == []` ⇒ `makerReplies == 0` | Engagement metric sanity, and a hint about whether makers are redacted |
| `reviewsRating` ∈ [0, 5]; `reviewsCount == 0` ⇒ `reviewsRating == 0` | Impossible states |
| `userId == user.id`, `comment.parentId == comment.parent.id`, each reply's `parentId` == its comment's id | References agree |
| `featuredAt ≥ createdAt`; how `scheduledAt` relates to `createdAt` | Time ordering |
| `post(id)` == `post(slug)` == the list node (static fields) | Different code paths, same data |
| `post(id: A, slug: B)` with conflicting values; `post()` with no arguments | A silent precedence rule, or `null` with no error (H-19) |
| `collection.userId == collection.user.id` | References agree |

### H. Error model and protocol

| Check | Expected | Red flag |
|---|---|---|
| Syntax error, unknown field, wrong variable type, missing `ID!`, invalid enum (`order: POPULAR`) | `errors[].message` and `locations`; HTTP 200 or 400, consistently | A different shape per type; 5xx |
| **Error shapes across failure types** | One envelope | Already **three**: OAuth-in-GraphQL (`error`, `error_description`), standard (`message`), and mutation payloads (`errors: [{field, message}]`) |
| Two operations without `operationName`; an unknown `operationName` | A clear error | The first operation runs silently |
| Broken JSON, empty body | 400 | 500 |
| `Content-Type: text/plain` with a JSON body | Rejected | Accepted. That's a CORS "simple request", which can be sent cross-site without a preflight (H-16) |
| `GET /v2/api/graphql?query={...}` | Reads only, or 405 | Accepted, and **mutations over GET** are a CSRF risk (H-15). The docs example uses GET with a body (D-07) |
| Null byte in a string argument (`slug: "a\u0000b"`) | A clean error or `null` | **500**. Postgres rejects NUL bytes (H-12) |
| A 10,000-character string; SQL metacharacters `' OR 1=1--` | A clean empty result | 5xx, or a stack trace |
| Error text | No stack traces, SQL or file paths | Internals leaked |
| `Media.url(width: -1)` / `(width: 100000)` | Clamped or rejected | Echoed into an image-CDN URL unvalidated |

### I. Rate limits and complexity

**Promised `[DOC]`**
- 6,250 points / 15 min **per application** on GraphQL, and 450 requests / 15 min on other `/v2/*` endpoints.
- 429 once exceeded.
- "**Each** API response includes 3 rate limit headers."
- "Complexity… is calculated **based on the fields requested**."

**Observed**
- Every query so far cost **exactly 100 points**, whatever its size. That's only **about 62 queries per 15 minutes** (H-08).
- The first request in a window reports `remaining: 6250`.
- 401 responses carry **no** rate-limit headers (D-09).
- The docs example for client tokens shows `X-Rate-Limit-Limit: 900` (D-06).

| Experiment | How | What it tells us |
|---|---|---|
| Cost model | Cheap `{ viewer { user { id } } }` vs a heavy nested query (`posts(first: 20) { edges { node { topics(first: 10) { … } comments(first: 10) { … } } } }`) | A flat 100 means the docs are wrong and heavy queries are underpriced (H-08) |
| Is the header pre- or post-request? | Cheap, then heavy, then cheap. Compare the deltas | Whether `remaining` includes the current request (H-09) |
| `reset` semantics | Successive calls | Counts down monotonically, then resets to the full limit |
| "Per application" | Client token vs developer token: compare `remaining` | Shared bucket or separate? |
| Token endpoint | Look at the headers on `/oauth/token` | Are the request-based limit headers present, as "each response" promises? |
| Depth and complexity caps | One deep query and one wide query | Rejected **before** execution, with a clear error |
| Aliases | 10 aliases of the same field | Counted ×10, or free amplification? |
| Batching | `[{query}, {query}]` as a JSON array | Accepted? How is it costed? |
| **Never** | Drain the budget to see a 429 | Out of ethical bounds. Documented as a skip |

**Suite budget rule:** at about 100 points per request, a full API run must stay **under ~40 GraphQL requests**. `api/core/budget.ts` prints the usage after every run.

### J. Transport and security headers (API domain)

| Check | Observed / hypothesis |
|---|---|
| HSTS | `max-age=2592000; includeSubDomains; preload`. A 30-day max-age is below the 1-year preload requirement (F-03) |
| `x-runtime` | Leaks server timing and fingerprints Rails (F-04) |
| CORS: send `Origin: https://evil.example` | Is `Access-Control-Allow-Origin` reflected? With credentials? (H-17) |
| Introspection in production | Enabled. Fine for a documented public API; informational only |
| utm leakage | Post URLs embed `utm_source=Application: <app name> (ID: …)` (F-14) |
| `Comment.body` HTML | Passive read: which tags and attributes survive? Any `on*=` handlers or `javascript:` links? |
| `website` → `/r/<code>` redirect | Code-based, not a URL parameter, so not an obvious open redirect. Observe only |

---

## 5. How to compare sources quickly (decision tree)

```
Write the EXPECTED result first (quote the doc or schema line)
        │
        ▼
   Run the probe ──► matches? ──yes──► record as PASS (evidence: curl)
        │no
        ▼
Is the doc/schema text wrong, or the behaviour?
   ├─ Behaviour contradicts the spec, RFC or GraphQL spec ──► F-xx (bug)
   ├─ Behaviour is sensible, the docs are stale              ──► D-xx (docs drift)
   └─ Both plausible / product intent unclear                ──► H-xx stays open; ask "by design?"
        │
        ▼
Re-run once more (a different time or token) before calling it confirmed
```

---

## 6. Docs vs reality register (D-xx)

| ID | Docs say | Reality | Impact |
|---|---|---|---|
| D-01 | Token response `token_type: "bearer"`, three fields | `"Bearer"` plus `created_at` | Low: case-sensitive client checks break |
| D-02 | 401 includes `WWW-Authenticate: Bearer realm=…` | **Absent** (2 observations) | Medium: RFC 6750 §3 requires it; clients use it to detect token errors (F-17) |
| D-03 | Page title: client token on user fields "will lead to **errors**" | Page body: "default values"; observed `viewer: null`, no error | Low: contradictory guidance |
| D-04 | Example IDs are numbers (`139993`) | IDs are strings | Low: consumers mistype IDs |
| D-05 | Example request asks for `isVoted` + `viewer` | Example response shows `id` and `name` | Low: copy-paste example |
| D-06 | Client-token example shows `X-Rate-Limit-Limit: 900` | 6,250 observed | Medium: which limit applies to whom? |
| D-07 | Example request uses `GET` with a JSON body | Non-standard. Actual GET support is unverified (H-15) | Medium if GET mutations work |
| D-08 | Rate-limit example has `Content-Length: 12` for a larger body | Copy-paste error | Trivial |
| D-09 | "Each API response includes 3 rate limit headers" | 401 responses have none, and **neither does `/v2/oauth/token`**, so the 450-request budget is invisible | Low |
| D-10 | `X-XSS-Protection: 1; mode=block` | `0`, which is the modern best practice | Positive: the docs are just outdated |
| D-11 | Scope examples mention "goals"; `Collection.url` is the "URL of the goal" | No goals exist in the schema | Low: stale docs from a removed feature |
| D-12 | "Complexity calculated based on fields requested" | **Confirmed (API-08)**: the budget charge is a flat **100 points per request** (light, light, heavy, light → 100 each). Complexity *is* computed, but only to reject queries over a hard cap ("max complexity of 500000") | Medium: heavy queries are underpriced; the docs mislead budgeting |
| D-13 | The "API Explorer" nav link → `ph-graph-api-explorer.herokuapp.com` | **404** (checked 2026-12-30) | Medium: the primary onboarding tool for new developers is dead |
| D-14 | Legacy authorize page: `scope` is **required** | The PKCE section on the main page: `scope` is **Optional** | Low: contradictory |
| D-15 | Legacy (confidential-client) authorize page lists no `state` parameter | Only the PKCE section mentions `state` ("Recommended… mitigate CSRF") | Medium: developers following the legacy page build callbacks open to forged requests (CSRF) |
| D-16 | Legacy examples use `redirect_uri=http://example.org/` (plain HTTP) | — | Low: encourages non-TLS redirect URIs (are they accepted? see H-29) |
| D-17 | `response_type`: "in case of doubt use `code`", implying other values exist | Only `code` is documented | Low: does `response_type=token` (the deprecated implicit flow) work? (H-28) |
| D-18 | `latestScore`: "Formula-weighted score **driving the Post's ranking**… Same value as votesCount" | On a closed day `RANKING` follows the frozen `dailyRank`, not the current score: #11 has 147 votes, #10 has 138 (API-07) | Low–Medium: consumers re-ranking by `votesCount` get a different leaderboard |

---

## 7. Hypothesis register: session watch-list, sorted by diagnostic value

| ID | Hypothesis | Area | Severity if true | One-line check | Status |
|---|---|---|---|---|---|
| H-01 | A valid token in `?access_token=` is accepted | Auth | **High** | POST to `…/graphql?access_token=TOKEN` with no header | **Confirmed → F-18** (also `?bearer_token=` and body `access_token`) |
| H-02 | Unstable sort plus offset cursors give duplicates or skips across pages **on frozen data** | Pagination | **High** | Page `order: VOTES` through a frozen day with many ties; check overlap | Open |
| H-04 | Redaction is inconsistent across access paths, or `userId` leaks | Privacy | **High** | The same person via `post.user`, `makers`, `user(username:)`, `comment.user`; diff | **userId part refuted** (API-10: `userId` = `user.id` for all top-10 launches). **Redaction part confirmed → A-01** (hunter and makers routes) |
| H-05 | Other users' `votedPosts` / `followers` are exposed | Privacy | **High** | `user(username: X) { votedPosts(first: 3) { totalCount } }` | **Confirmed → A-01**: `votedPosts` (full upvote history) exposed through `post.user`; direct `user()` is redacted |
| H-03 | The hidden `postedAfter` 1-month default silently truncates `postedBefore`, `url` and `topic` queries | Filters | Med-High | `posts(postedBefore: "2025-01-01") { totalCount }` | **Confirmed as documented behaviour** (API-06): no `postedAfter` → `postedBefore: 2025-01-01` returns 0; with an explicit start → >0. Surprising, but documented |
| H-06 | `latestScore ≠ votesCount`, or `RANKING ≠ VOTES` order, despite the schema | Ranking | Medium | Frozen day, both orders, compare | **Holds** (API-07): `latestScore == votesCount` and `dailyRank` = RANKING position for the top 10 of 2026-12-16 |
| H-07 | `dailyRank` has ties or gaps among featured posts; rank nesting is violated | Ranking | Medium | Featured posts on a frozen day, with `daily/weekly/monthly/yearlyRank` | **Holds for the top 10** (API-07): daily ranks 1–10, no week/month rank better than the day rank. Unfeatured ties (#618) remain an observation |
| H-08 | Complexity is a flat 100, whatever fields are requested | Rate limit | Medium | Cheap vs heavy query delta | **Confirmed → D-12**: flat 100 points per request whatever its size; complexity only enforces a 500,000 cap |
| H-10 | Each client-credentials exchange mints a new never-expiring token | Auth | Medium | Exchange twice, compare, use both | **Rejected**: the same token is reused (noted on F-10: no rotation) |
| H-11 | The token response lacks `Cache-Control: no-store` | Auth | Medium | `curl -i` the token endpoint | **Refuted** (API-01): the token response carries `Cache-Control: no-store` |
| H-12 | A null byte or oversized string in an argument causes a 500 | Robustness | Medium | `post(slug: "a\u0000b")` | **Confirmed → F-20**: null byte → HTTP 500 on 4/4 text arguments |
| H-14 | `DateTime` offsets are ignored (treated as UTC) | Filters | Medium | `-08:00` vs `Z` give the same window? | **Refuted** (API-06): `-08:00` offsets and UTC select the same launches |
| H-15 | `GET /graphql?query=` is accepted (CSRF or caching surface) | Protocol | Medium | GET with a `query` parameter | **Refuted** (API-08): a mutation over GET never reaches its resolver |
| H-18 | Counters drift: `commentsCount ≠ comments.totalCount`, `makerReplies > commentsCount` | Counters | Medium | Frozen-day sample | **Comments: refuted** (`commentsCount` counts every reply level: 30 = 17 + 12 + 1). **Topics: confirmed → F-23** |
| H-22 | A `!` field returns `null` (e.g. `Topic.description`) | Contract | Medium | zod sweep over `topics(first: 20)` | **Refuted for topics** (API-04: top 20 topics match the contract, `description` never null) |
| H-24 | Deprecated `followers` / `following` still return full lists for other users | Privacy | Medium | `user(username: X) { followers(first: 3) { totalCount } }` | **Refuted for exposure → A-05**: `followers` returns `totalCount: 0` (empty), contradicting `followersCount: 1` |
| H-26 | Today's `votesCount: 0` (hidden window) differs from what the UI shows | Consistency | Medium | Today's post: API vs UI | Observed once (F-13) |
| H-27 | No `first` cap (a `first: 1000` result) | Abuse | Medium | One request, `first: 100`, check the size and cost | Open for an upper cap. **Lower bound broken → F-21** (`first: 0/-1` accepted with `hasNextPage: true`, `endCursor: null`) |
| H-09 | The rate-limit header reports the pre-request value; the window doesn't reset cleanly | Rate limit | Low | Cheap / heavy / cheap delta experiment, then let `reset` reach 0 and re-check | Open. 2026-12-30: developer and client tokens drew down **one shared counter** (5750 → 5650, consistent with "per application"). `reset` jumped 412s → 537s (a new window?) but `remaining` was 5750, not 6250 |
| H-13 | `topics(query: "%")` returns everything (unescaped LIKE) | Filters | Low-Med | Compare counts for `"%"`, `"_"` and `"zzzz"` | **Refuted** (API-06): `topics(query: "%")` matches no more than a nonsense string |
| H-16 | A `text/plain` body is accepted | Protocol | Low-Med | Same request with `Content-Type: text/plain` | **Refuted** (API-08): a `text/plain` body isn't executed |
| H-17 | CORS reflects any Origin | Security | Low-Med | `-H 'Origin: https://evil.example'` | **Refuted** (API-08): an untrusted Origin isn't reflected with credentials |
| H-19 | `post(id: A, slug: B)` silently picks one; `post()` returns `null` with no error | Contract | Low | Both cases | **Confirmed → F-22**: the id silently wins over a conflicting slug; no arguments → silent null |
| H-20 | UI "categories" don't map to API "topics" | Consistency | Low | Compare a UI category's products with `posts(topic:)` | Open |
| H-21 | The `twitterUrl` filter doesn't match `x.com` URLs | Filters | Low | Same handle, both domains | Open |
| H-23 | `nodes ≠ edges[].node` | Contract | Low | Request both, compare | **Holds** (API-04): `nodes` equals `edges[].node` |
| H-25 | Self-follow is allowed with the developer token | Logic | Low | **Own account only**, undo afterwards | Not run: write scope is not enabled for the app (`userFollow` refused for both tokens, see A-series ✅) |
| H-28 | The implicit flow (`response_type=token`) is enabled, returning a token in the URL fragment | Auth | Medium | **Manual, own account:** open the authorize URL with `response_type=token` in a logged-in browser | Open (manual) |
| H-29 | Authorization codes are reusable, a mismatched or plain-HTTP `redirect_uri` is accepted, or `state` isn't echoed | Auth | Medium | **Manual, own account:** user OAuth flow once, then replay the code, alter `redirect_uri`, check `state` | Open (manual) |

---

## 8. Running a session: human and AI split

| Who | Strength | Use it for |
|---|---|---|
| **Human (you)** | Product judgment, intent, severity, "by design?" calls, the UI's real behaviour, how a maker or consumer would feel | Deciding whether a mismatch is a bug, a docs issue or by design; UI↔API comparisons; severity and impact wording |
| **AI (me)** | Fast probe matrices, sweeping invariants over hundreds of records, structural diffs, RCA from stack fingerprints (e.g. Doorkeeper defaults), repro scripts | Generating and running the check tables above; turning every observation into a re-runnable script plus curl |

**Protocol**
1. Pick a charter (C1–C5 in the plan) and a timebox.
2. For each probe, write the **expected** result first, quoting the doc or schema line.
3. Run it with `bun run gql` and keep the printed curl as evidence.
4. Classify it with the §5 decision tree.
5. Log it immediately in `docs/EXPLORATORY_FINDINGS.md`.
6. Re-run once before marking it confirmed.

**Ethical bounds**
- Read-only, with writes only ever on our own account.
- About 100 points per query, so stay well under the budget and **never** trigger a 429.
- No brute force, no Cloudflare bypass, harmless strings only.
- Stop and write up anything serious for responsible disclosure.

### Command cheat-sheet
```bash
bun run gql '{ posts(first: 2) { totalCount pageInfo { endCursor } } }'
bun run gql --as none '{ viewer { user { id } } }'          # no token
bun run gql --as developer '{ viewer { user { username } } }' # needs PH_DEV_TOKEN
bun run gql --headers '{ posts(first: 1) { totalCount } }'   # print all response headers
bun run gql --file explore/q.graphql --vars '{"first": 3}'
bun run schema:snapshot                                       # refresh schema/schema.graphql
```
