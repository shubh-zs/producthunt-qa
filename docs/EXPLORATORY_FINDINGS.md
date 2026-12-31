# Exploratory Findings: Product Hunt (web + API v2)

> **Status: working log.** Items move from *Observed* to *Confirmed* only after a second independent reproduction.
> Hypotheses still to be tested live in `docs/API_WALKTHROUGH.md` §7. Docs-only drift lives there in §6 (D-xx).
> Severity is preliminary until confirmed.

## Index

| ID | Title | Surface | Prelim severity | Status | Evidence |
|---|---|---|---|---|---|
| F-01 | GraphQL `errors[]` entries have no spec-required `message` field | API | Medium | Observed ×3 (no token, invalid token, docs example) | curl in walkthrough §4A |
| F-02 | `/manifest.json` returns 403 to real browsers, logging a console error on every page | Web | Low–Med | Observed ×1 | Browser console, 2026-12-29 |
| F-03 | HSTS declares `preload` with a 30-day `max-age` (preload needs ≥ 1 year) | API domain | Low | Observed (API domain only) | Response headers |
| F-04 | `x-runtime` header leaks server timing and fingerprints the stack | API domain | Info | Observed | Response headers |
| F-05 | The search results page never shows the query: generic `<title>`, **no heading at all**, nothing on the page echoes the search | Web | Low | **Confirmed** ×3 (`notion`, gibberish, markup probe) | E2E exploration 2026-12-31 |
| F-06 | API Secret always shown in plain text on the app dashboard | Dev dashboard | Medium | Observed | Dashboard copy |
| F-07 | Secret can't be rotated without deleting the whole app | Dev dashboard | Medium | Unverified (check the Edit page) | — |
| F-08 | "Add your first application" empty-state copy stays after an app exists | Dev dashboard | Low | Observed | Dashboard copy |
| F-09 | Typo in the token help text ("This tokens are eg useful") | Dev dashboard | Low | Observed | Dashboard copy |
| F-10 | Tokens never expire (no `expires_in`; developer token documented as non-expiring). **Re-exchanging returns the same token** (`created_at` unchanged since the first exchange), so a client token can't be rotated through the API | Auth | Low (amplifies F-18) | Observed ×2 | `explore/s1-auth.ts` check 2 |
| F-11 | ~~`remaining` doesn't decrement~~ → **re-classified**: it decrements by ~100 per query. Whether the header is pre- or post-request is now H-09 | API | — | Re-classified | Smoke run ledger |
| F-12 | Pagination cursors are base64 offsets (`"Mg"` = `"2"`): not opaque, and they drift on live data | API | Medium | Observed | posts query |
| F-13 | Today's launches report `votesCount: 0` (hidden-votes window?), indistinguishable from a real zero | API | Medium | Observed ×1 | posts query, 2026-12-29 |
| F-14 | Post URLs embed `utm_source=Application: <app name> (ID: …)`, leaking the consuming app's identity to third-party sites | API | Low | Observed | posts query |
| F-15 | Inconsistent argument casing: `topics(followedByUserid:)` vs `collections(userId:, postId:)` | API schema | Low | Confirmed (schema) | `schema/schema.graphql:594` |
| F-16 | `postedAfter` **and** `postedBefore` are both inclusive, so midnight-PT launches appear in two daily windows | API | Medium | **Confirmed** ×2 (smoke run plus a direct probe) | Below |
| F-17 | 401 responses omit `WWW-Authenticate`, although the docs show it and RFC 6750 §3 requires it | API | Medium | **Confirmed** ×2 (no token, invalid token) | Below |
| F-18 | Access tokens are accepted from the **URL query string** (`?access_token=`, `?bearer_token=`) and the **JSON body**, not just the `Authorization` header | API / Auth | Medium (severity call pending) | **Confirmed ×2**: 3 variants, all HTTP 200 (API session) + independent re-check 2026-12-31 (`?access_token=` → 200, no-token control → 401) | `explore/s1-auth.ts` check 1 |
| F-19 | **`featured: false` is ignored, so "non-featured launches" returns every launch, featured ones included.** On 2026-12-16: `featured: true` = 29, `featured: false` = **1,807 = the whole day**, and its top results are featured (`featuredAt` set, `dailyRank` 1–3). False is treated like "not given", the classic false-vs-absent bug | API | Medium | **Confirmed ×3** (automated API-06 + 2 direct queries) | `api/features/06-filters.feature` |
| F-20 | **A null byte in any text argument crashes the API (HTTP 500 `SERVER_ERROR`, with `data: {}`).** Reproduced on 4 different arguments: `post(slug)`, `user(username)`, `posts(topic)`, `topics(query)`, so it is systemic (unhandled database rejection of NUL), not one field | API | Medium–Low | **Confirmed 4/4 arguments** (automated API-08 + direct) | `api/features/08-errors-and-limits.feature` |
| F-21 | **A zero or negative page size is accepted, and the answer says "there is more" with no cursor to get it.** `first: -1` and `first: 0` both return an empty page with `hasNextPage: true` and `endCursor: null`. A client paging "while hasNextPage" loops forever. For `-1` it also breaks the Relay spec ("if first is less than 0, throw an error"); `0` is spec-allowed but has the same loop hazard | API | Medium–Low | **Confirmed** (automated API-05 + direct query) | `api/features/05-pagination.feature` |
| F-22 | **A launch lookup that can't be answered unambiguously is answered silently anyway.** `post(id: A, slug: B)` with two different launches returns A and ignores the slug; `post()` with neither argument returns `null`, indistinguishable from "not found" | API | Low | **Confirmed ×2** (automated API-09; e.g. `id: 1322958` + `slug: kea-by-heard-labs` → G-MOS) | `api/features/09-lookups.feature` |
| F-23 | **A topic's `postsCount` is higher than the posts you can actually list under it, in 3 of 3 topics.** artificial-intelligence 155,004 vs 136,684 (−11.8%); developer-tools 103,359 vs 92,320 (−10.7%); ios 45,142 vs 42,642 (−5.5%). Likely a stored counter that still counts removed/unpublished launches (hypothesis) | API | Low–Medium | **Confirmed 3/3 topics** (automated API-10 + direct) | `api/features/10-invariants.feature` |
| F-24 | **The `url` filter can't find a launch by the website URL the API itself returns.** `post.website` is a `/r/…` redirect; `posts(url: <that>)` returns 8 unrelated launches and not the launch itself (a made-up URL correctly returns 0). The API's own data can't be round-tripped | API | Low | **Confirmed ×2** | `api/features/06-filters.feature` |

### Web UI findings (W-xx, from the E2E exploration session, 2026-12-31)
> A separate series so parallel API and web sessions can't collide on IDs.

| ID | Title | Surface | Prelim severity | Status | Evidence |
|---|---|---|---|---|---|
| W-01 | A logged-out upvote is shown as **cast** (count +1, highlighted) behind the "Sign up to vote" modal, and **stays shown as cast after the visitor declines**. It disappears only on reload. | Web | Medium | **Confirmed** ×3 (2 manual, 1 automated: E6) | Below; `docs/evidence/W-01-*.png` |
| W-02 | Search never says "no results": the gibberish query `qqxzvwkjhgf` returns 10 unrelated products (password generators, colour games) | Web | Low–Med | Confirmed ×2. **Possibly by design** (fuzzy or semantic search): needs a product call | E2E exploration |
| W-03 | A launch removed by moderation ("flagged for removal") returns **HTTP 200** with an "Uh-oh!" overlay (a soft 404) and keeps the removed product's full `<title>` | Web | Low | Confirmed ×1 (`/products/claude/launches/claude-saved-logins`) | `docs/evidence/W-03-removed-launch-soft-404.png` |
| W-04 | Accessibility (WCAG 4.1.2 Name/Role/Value): the upvote and comment buttons' accessible names are just the number ("290", "10"); the "Sign up to vote" and "flagged for removal" overlays have no `role="dialog"`/`aria-modal`; the Google, Facebook and Apple sign-in buttons are icon-only with no label | Web | Medium | Confirmed (ARIA snapshot + DOM) | ARIA snapshot from an E2E failure context |
| W-05 | Clicks before hydration are silently ignored: the server-rendered vote button and search box do nothing until JavaScript attaches, with no feedback | Web | Low | Confirmed (caused 2 early E2E failures) | First E2E run, 2026-12-31 |
| W-06 | Clicking a launch **while the homepage is still hydrating** intermittently leaves the homepage's `<link rel="canonical">` in the product page's head, so the page declares **two conflicting canonicals indefinitely** (≥12 s) | Web | Low | Confirmed: ~1/5 mid-hydration clicks; 0/5 after hydration; direct loads always clean | `bun scripts/explore/canonical-race.ts` |
| S-01 | Cloudflare's bot rule appears to key on the `HeadlessChrome` user-agent token: a bare headless browser gets a 403 challenge, and the same browser with Playwright's standard Desktop Chrome profile passes | Web (security posture) | Info | Observed ×2 | Probe output, 2026-12-31 |
| O-01 | ~~A live launch's displayed vote count went down (Bloodmotion 140 → 139)~~ → **closed, explained**: the tester upvoted and then removed the upvote on Bloodmotion from a real account during the session. Not a product issue. | Web/API | — | Closed 2026-12-31 | Tester's confirmation |
| P-01 | ✅ Consistency **pass**: the homepage's "Yesterday's Top Products" equals the API's featured `RANKING` (names, order, taglines, vote counts, `dailyRank` 1–5). The UI shows the API's weighted `votesCount` as "upvotes" | Web↔API | — | Automated (E8), 24/24 | E8 |
| W-07 | **A keyboard-only user can't finish signing up.** Every onboarding checkbox, including the **required** "I am 16 years old or older", is a `hidden` input with no focusable custom control. Tab goes Name → Email → "Get Started", skipping them all. Screen readers can't see them either. Two of the three newsletter boxes also have no label. | Web (onboarding) | **Medium–High** (WCAG 2.1.1, Level A; blocks signup) | Confirmed (tab-order trace + DOM) | Onboarding step 1 |
| W-08 | All three newsletter subscriptions are **pre-ticked** on signup (daily, weekly, "deeper learning") | Web (onboarding) | Medium (consent compliance: GDPR / CJEU *Planet49*) | Observed from India. **Verify for EU visitors** | Onboarding step 1 |
| W-09 | The headline counter counts UTF-16 code units: 25 emoji (25 characters) shows **"50/40"** and is **blocked** with "Your text is too long". There's also no `maxlength`, so 45 ASCII characters can be typed (shows "45/40") | Web (onboarding/profile) | Low | Confirmed in **2 places**: onboarding step 2 and `/my/details/edit` (25 emoji → "too long"; 40 ASCII accepted, 41 rejected) | Onboarding + edit-profile probe |
| W-10 | Validation messages are inconsistent and leak backend codes: empty name → "Required" but whitespace name → "Name is required"; age → "must be accepted" (no subject); taken username → "**Username duplicated**" (the raw server code). Errors aren't announced (no `role="alert"` or `aria-invalid`). All validation is client-side before the request is sent | Web (onboarding/profile) | Low | Confirmed in **2 places** (onboarding and `/my/details/edit` both show the raw "duplicated") | `docs/evidence/W-10-username-duplicated-raw-message.png` |
| W-11 | Open-redirect probe `/my/welcome?next=//example.com/…`: completing onboarding **didn't navigate anywhere** (it stayed on `/my/welcome`), so `next` was neither honoured nor exploited. **Inconclusive**, not a pass | Web (onboarding) | — | Inconclusive | Exploration log |
| ✅ | Positives from the same session: the headline `QA <i id="qa-xss">probe</i>` renders as **literal text** on the profile and in `og:description` (no stored XSS); `javascript:` and wrong-domain URLs are rejected for LinkedIn and X; username uniqueness is enforced **server-side** (`duplicated`) | Web | — | Confirmed | Exploration log |

### Authenticated, two-account findings (A-xx, 2026-12-31)
> Account **A** = the developer-token owner (API). Account **B** = the browser session (a brand-new account). Both are the tester's own.
> Writes were made only between A and B or on last month's launches, and every one was undone.

| ID | Title | Surface | Prelim severity | Status | Evidence |
|---|---|---|---|---|---|
| A-01 | **The API's anti-harvesting redaction is bypassable.** `user(id:)` and `user(username:)` return a fully redacted user, but the **same person reached through `post.user` / `post.makers`** returns their real name, username, headline, X handle, creation date, followers **and complete upvote history**. *By-design check:* the website shows upvotes publicly on `/@user/upvotes` ("2,092 Upvotes"), but `robots.txt` disallows `/@*/*`. So the data is public one profile at a time, and the redaction looks meant to stop **bulk** collection, which the nested route defeats | API | **Medium** (revised from High after the by-design check) | Confirmed on 1 user (deliberately not repeated) | Below |
| A-02 | **Our new account's upvote is shown publicly, then silently removed, and removing it briefly pushes the count below where it started.** Vote: the server answers `latestScore +1`, and the public count shows +1 for about 1–1.5 min, then drops back **while the vote still stands**. Un-vote: the server answers **baseline −1** (e.g. 490 vs 491); the public count dips below baseline for under 30 s. The API `votesCount` never moves. The voter is never told the vote carries no weight. *By design:* Product Hunt staff have said a new account with no history counts for 0 points, so the **zero weight is intended**. The **finding is the accounting around it**: the temporary public +1, the un-vote subtracting a point that was never added, and no disclosure. *Blind spot:* without an older, credible account we can't tell whether normal votes are accounted correctly | Web↔API | Medium | Across **4 runs**: vote removed from the count while it still stands **4/4**; the +1 was visible to the public in 2/4 and to the voter in 2/2 checked; un-vote response below baseline **3/3** captured; public dip below baseline **3/4** (lasts ~30 s) | `bun scripts/explore/vote-accounting.ts` (+ `--headed --video`) · `docs/SESSION_LOG.md` |
| A-03 | **Logout doesn't invalidate the session.** A session cookie saved before logout still authenticates in a fresh browser afterwards. The session cookie lives about 4 months | Web (auth) | **Medium–High** (OWASP ASVS V3.3.1) | **Confirmed ×2** (manual + automated: E9 `e2e/features/session.feature`) | Below |
| A-04 | Logout is a state-changing **`GET /logout`**, so any page can log a user out by navigating them there (logout CSRF) | Web (auth) | Low | Confirmed | Network log |
| A-05 | The deprecated `User.followers` connection returns `totalCount: 0` and no edges while `followersCount` is **1** in the same response: contradictory data with no deprecation error | API | Low | Confirmed | `viewer { user { followersCount followers { totalCount } } }` |
| A-06 | **All redacted users share `id: "0"`.** Two different people (a new account with 0 followers and a well-known account with **200,019** followers) both come back as `id: "0"`, `name: "[REDACTED]"`. Apps that cache users by id (Apollo, Relay: the GraphQL standard) merge every redacted person into one cached "User:0", so one person's data can show under another. **Correction:** counts are *not* zeroed. `followersCount` is real (200,019) even when the name is hidden, so redaction is also inconsistent about *which* fields it hides | API | Low | Confirmed (2 users, 1 query) | `user(username: A) { id followersCount } user(username: B) { id followersCount }` |
| A-07 | Session hardening: `csrf_token` cookie without `Secure` (13-month life); session cookie about 4 months; mutations carry no CSRF token header and rely on `SameSite=Lax` + JSON content type + `Origin`. Acceptable today; noted for defence in depth | Web (auth) | Info | Observed | Cookie and request dump |
| ✅ | **Write-scope enforcement holds:** `userFollow` with the developer token is refused ("Your application does not have write access enabled…") and with the client token too ("access_denied"). The two messages are inconsistent in tone and detail | API | — | Confirmed | Exploration log |

---

## A-01: The API's privacy redaction can be bypassed by reaching a user through a post

**Summary.** The schema promises that other users' fields are redacted ("Most fields are only available for the currently-accessing user, otherwise they are redacted to protect users' privacy"). A direct `user()` lookup honours that. But the same person, reached through a post they hunted or made, comes back fully unredacted, **including the list of everything they've upvoted.**

**Steps to reproduce** (any token; the verified case used a developer token):
1. `posts(featured: true, first: 1, postedAfter: <a past PT day>) { edges { node { user { id name username headline twitterUsername createdAt followersCount votedPosts(first: 2) { totalCount edges { node { name } } } } } } }`
2. Note the hunter's real `id`, `name`, `username`, … and `votedPosts.totalCount` (about 2,000 in the verified case), plus the names of the posts they voted for.
3. Look up the same person directly: `user(id: "<that id>") { id name username }` or `user(username: "<that username>")`.
4. That returns `id: "0"`, `name: "[REDACTED]"`, `username: "[REDACTED]"`.

**Expected:** the same redaction policy on every route to a `User`: `post.user`, `post.makers`, `comment.user`, `vote.user`, `user()`.
**Actual:** redaction applies only at the `user()` root field. Nested routes expose the full profile and the voting history.

**Is it by design?** Partly, and that's why the severity was revised:
- **Public one at a time, by design.** A user's upvotes are visible on the website at `/@user/upvotes`, logged out ("2,092 Upvotes").
- **Not meant for bulk collection.** `robots.txt` has `Disallow: /@*/*`, which asks crawlers not to collect those pages, and the API's `user()` returns `[REDACTED]`. Both point to the intent: the data may be *viewed*, but not *collected programmatically*.
- **The nested route defeats that intent.** `posts → user → votedPosts` hands out the same data in bulk, with a free token, past Cloudflare, at roughly 62 requests per 15 minutes.

**Impact:**
- **The privacy control isn't effective:** the documented redaction ("…redacted to protect users' privacy") is bypassed for every user who has hunted or made a launch.
- **Bulk behavioural data:** voting histories can be collected at scale. That's useful for profiling, and for studying or gaming the vote-ring detection the weighted score relies on.
- **Contract trust:** the API documents one policy and enforces another depending on the route.

**Severity:** Medium. The data is individually public on the website, so this isn't a secret leak. But it is a bypass of an intended anti-harvesting control, trivially reproducible on a free API. It would be High if the website did not show upvotes publicly.

**Ethics note:** verified on **one** user only, with no bulk collection. That user isn't named here. In a real engagement this goes to Product Hunt's security contact before any publication.

**Fix direction:** apply redaction in the `User` type's field resolvers (or an authorization layer), not in the `user()` root resolver, so every route inherits it. Add a contract test that walks each route to `User` with a non-owner token.

---

## A-03: Logging out doesn't end the session

**Summary.** After the user clicks **Log out**, the browser looks logged out, but the session cookie it held is still valid. Replaying that cookie in a fresh browser logs straight back into the account. The cookie is valid for about 4 months.

**Steps to reproduce** (own account):
1. Log in. Export the cookies (e.g. Playwright `storageState`).
2. Log out via the profile menu (`GET /logout`). The header shows "Sign in" again.
3. In a fresh browser profile, load the exported cookies and open https://www.producthunt.com/.
4. The header shows the account's profile link (`/@<username>`): authenticated.

**Expected:** logout invalidates the session server-side (OWASP ASVS V3.3.1), so a captured cookie stops working.
**Actual:** the old cookie keeps working. Logout only removes it from the current browser.

**Impact:**
- A cookie stolen through malware, a shared or public computer, a proxy log or a browser-sync leak **can't be revoked by logging out**.
- The window is the cookie's lifetime: about 4 months.
- Users following standard advice ("log out on shared computers") aren't protected.

**Severity:** Medium–High. Exploitation needs the cookie first (it's `HttpOnly` + `Secure`, which narrows theft vectors), but the user has no way to recover.

**Likely root cause (hypothesis):** a client-side session store (e.g. Rails `CookieStore`, which fits the 610-character `_producthunt_session_production` value and the Rails fingerprint in F-04), where the server keeps nothing to revoke.

**Fix direction:** keep a server-side session id, or a per-user session version checked on every request, and rotate or invalidate it on logout. Make logout a `POST` (see A-04).

---

## W-01: A logged-out upvote looks counted, and stays "counted" after the visitor declines to sign up

**Summary.** When a logged-out visitor clicks upvote, the button immediately shows the vote as cast: the count goes up by one and the button highlights. A "Sign up to vote" modal opens at the same time. If the visitor closes the modal, the button **keeps claiming the vote was cast** until the page is reloaded, even though no vote was ever recorded.

**Description.** The UI updates optimistically before it knows the user can vote. For an anonymous visitor that's always wrong, and closing the sign-up prompt doesn't roll it back. The visitor walks away believing they supported the maker.

**Steps to reproduce** (deterministic):
1. Open https://www.producthunt.com/ logged out (clear cookies).
2. Note a launch's vote count, e.g. Dingbat **193**, not highlighted.
3. Click its upvote button. "Sign up to vote" opens within about 0.5 s. Behind it the button now shows **194, highlighted**.
4. Press Escape to close the modal. The button **is still highlighted**.
5. Reload. It shows **193**, not highlighted: the vote never existed.

**Evidence and integrity note:**
- Steps 2–3 and 5 come from the Dingbat run.
- Step 4 was observed manually on Bloodmotion and in every automated E6 run (yesterday's #1 launch).
- In the Bloodmotion run, the *server* count after reload (140) included the tester's own concurrent upvote from a real account, so that run's counts are not used as evidence. The "highlighted while logged out" state is local to the logged-out browser and unaffected.

**Expected:** with no account, the click opens the sign-up prompt and the button stays unvoted, or it reverts the moment the prompt is dismissed.
**Actual:** the button shows a cast vote that was never recorded, and keeps showing it after sign-up is declined.

**Impact:**
- **Trust and fairness:** visitors believe they voted, and makers believe they received support that doesn't exist. Votes are the currency of the leaderboard.
- **Silent data loss from the user's point of view:** there's no message saying "your vote wasn't counted".
- **UX:** the page contradicts itself (a "you voted" state behind a "you can't vote" modal).

**Workaround:** none for the user. They have to reload to see the truth.

**Severity:** Medium. It's deterministic and on the core interaction of the product, but no data is corrupted on the server.

**Suggested fix direction:** don't apply the optimistic vote state when the session is anonymous, or roll it back when the login modal closes without a successful sign-in.

**Automated:** E2E scenario E6 (`e2e/features/voting.feature`). It declares the known bug only after its preconditions pass, so it fails for this reason and no other, and it turns the run red the day the bug is fixed.

---

## F-16: Posts launched at midnight Pacific show up in two consecutive "days"

**Summary.** The `posts` date filters treat both ends of a window as inclusive. A post created at exactly `2026-12-17T08:00:00Z` (00:00 PT, the start of Dec 17) is returned for the Dec 16 window *and* the Dec 17 window. Any consumer that builds daily leaderboards or launch counts day by day double-counts these launches.

**Description.** The schema says `postedBefore` selects posts "posted **before** the given date and time" and `postedAfter` selects posts "posted **after**" it. "Before" and "after" normally mean strict comparisons. Product Hunt's launch day starts at 00:00 PT, and many launches carry exactly that timestamp: 12 posts at `08:00:00Z` on 2026-12-17. So the boundary isn't an edge case. It's where launches cluster.

**Steps to reproduce** (deterministic):
1. `bun run gql '{ posts(postedAfter:"2026-12-16T08:00:00Z", postedBefore:"2026-12-17T08:00:00Z", order: NEWEST, first: 3) { edges { node { id name createdAt } } } }'`
2. Note the top results have `createdAt: "2026-12-17T08:00:00Z"`, which equals `postedBefore`.
3. `bun run gql '{ posts(postedAfter:"2026-12-17T08:00:00Z", postedBefore:"2026-12-17T08:00:01Z", first: 5) { totalCount edges { node { id createdAt } } } }'`
4. Note that `totalCount` is 13: posts at exactly `08:00:00Z` (equal to `postedAfter`) **and** one at `08:00:01Z` (equal to `postedBefore`).

**Expected:**
- `postedAfter` is exclusive (or documented as inclusive) and `postedBefore` is exclusive, so a post belongs to exactly one day: a half-open window `[start, end)` is the conventional choice.
- Alternatively, the docs state the inclusivity explicitly.

**Actual:** both bounds are inclusive, so boundary posts are members of two adjacent daily windows.

**Impact:**
- **Data integrity for consumers:** daily or weekly aggregations over-count, and "launched on Dec 16" lists include Dec 17 launches.
- **Leaderboard trust:** a dashboard built on the API can show a product on the wrong day, or on two days.
- **Hard to detect:** totals look plausible. Only cross-window de-duplication reveals it.

**Workaround:** use `postedBefore = nextDayStart − 1s`, or de-duplicate by `id` across windows.

**Severity:** Medium. It's deterministic and affects every day-bucketed consumer, but there's no data loss, and a workaround exists once you know about it.

**Suggested fix direction:** make `postedBefore` exclusive (`created_at < :before`), keeping `postedAfter` inclusive. Or document the inclusive semantics in both argument descriptions.

---

## F-17: Unauthorized responses omit the `WWW-Authenticate` header

**Summary.** A 401 from `/v2/api/graphql` doesn't include `WWW-Authenticate`, which contradicts both Product Hunt's own docs example and RFC 6750 §3.

**Steps:**
`curl -s -D - -o /dev/null -X POST https://api.producthunt.com/v2/api/graphql -H 'Content-Type: application/json' -H 'Authorization: Bearer invalid' -d '{"query":"{ viewer { user { username } } }"}'`

**Expected** (per the docs page "Invalid access_tokens will lead to error messages"):
`WWW-Authenticate: Bearer realm="ProductHuntOauth2", error="invalid_token", error_description="The access token is invalid"`

**Actual:** the header is absent. Headers returned: `content-type`, `x-content-type-options`, `cache-control: no-cache`, … and no rate-limit headers either (see D-09).

**Impact:**
- Standards-based OAuth clients and middleware read `WWW-Authenticate` to tell an expired or invalid token (refresh and retry) from other failures. Without it they can't recover automatically.
- The docs promise behaviour that doesn't exist.

**Severity:** Medium for API consumers' error handling. It's a standards-compliance gap, not a security hole.

**Fix direction:** emit the header on 401s (Doorkeeper does this by default, so check whether a proxy or Cloudflare layer strips it), or correct the docs.
