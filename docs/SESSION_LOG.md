# Exploration session log

> Chronological notes: what we tried, what happened, what we concluded, **including hypotheses that turned out wrong**.
> Findings live in `EXPLORATORY_FINDINGS.md`. This log is the trail behind them.

## 2026-12-29 – Recon (API + web, logged out)
| Probe | Result | Conclusion |
|---|---|---|
| `curl` homepage with a Chrome UA | 403 `cf-mitigated: challenge` | Cloudflare bot protection, so E2E risk #1 |
| API, no token | 401; `errors[]` without `message`; no `WWW-Authenticate` | → F-01, later F-17 |
| Client-credentials exchange | `scope: public`, no `expires_in` | → F-10 |
| `posts(first: 2)` | `endCursor "Mg"` = base64("2"); today's posts `votesCount: 0` | → F-12, F-13 |

## 2026-12-30 – Setup and docs
| Probe | Result | Conclusion |
|---|---|---|
| Smoke test, frozen day Dec 16 | A post at exactly `postedBefore` was returned | Both window bounds inclusive → **F-16** (confirmed ×2) |
| Each query's cost | Exactly 100 points, whatever the size | → H-08 (still to prove with a heavy query) |
| Docs read end to end | 17 docs-vs-reality mismatches | → D-01…D-17 |
| API Explorer link | 404, `server: Heroku` | → D-13 |

## 2026-12-31 (a) – E2E exploration, logged out
| Probe | Result | Conclusion |
|---|---|---|
| Logged-out upvote (Dingbat) | 193 → 194 highlighted → reload 193 | → **W-01** |
| "No sign-in prompt appeared" | ❌ **Wrong**: the modal exists but has no `role="dialog"`, so my detector missed it | Corrected; a11y part → W-04 |
| Bloodmotion count 139→140→139 | ❌ **Not a product issue**: the tester voted, then removed the vote, from a real account at the same time | O-01 closed. **Lesson: coordinate before acting on the same item** |
| Homepage "Yesterday" vs API ranking | Identical: names, order, taglines, votes | → P-01, automated as E8 |
| Duplicate canonical tags | ❌ First thought "SPA navigation leaves the old canonical". **Disproved**: 5/5 clean after hydration. Real trigger: clicking mid-hydration (~1/5) | → **W-06** + `scripts/explore/canonical-race.ts` |
| E2E failures on vote and search | Clicks before hydration are ignored | → W-05; tests wait for hydration |
| Bare headless vs Desktop Chrome profile | 403 vs 200 | → S-01 (UA-keyed bot rule) |

## 2026-12-31 (b) – Logged in, two accounts (A = API developer token, B = browser)
| Probe | Result | Conclusion |
|---|---|---|
| Onboarding: keyboard Tab order | Checkboxes (incl. required age) skipped | → **W-07** (blocks keyboard signup) |
| Onboarding defaults | 3 newsletter boxes pre-ticked | → **W-08** |
| Headline counter with emoji | 25 emoji = "50/40", blocked | → W-09 |
| "Taken username error is silent" | ❌ **Wrong**: it shows "Username duplicated"; my regex missed the word | Corrected → W-10 (raw wording) |
| `next=//example.com` | No navigation at all | W-11 inconclusive |
| A looks up B via `user()` | Fully `[REDACTED]`, `id "0"` | Redaction exists → A-06 (id "0") |
| Same person: `post.user` vs `user()` | Nested = full profile + `votedPosts`; direct = redacted | → **A-01** |
| "A-01 is a secret-data leak" | ❌ **Revised**: upvotes are public on `/@user/upvotes`; `robots.txt` disallows `/@*/*` | A-01 is an anti-harvesting bypass. High → **Medium** |
| New-account vote (2 launches) | Public +1 then retracted ~2 min later; unvote dips to baseline −1 for ~1 min; API never moves | → **A-02** |
| `vote-accounting.ts` re-run (3rd launch run) | Vote: server 492, public 492 at +30/+60 s, **491 at +90 s** while the vote stands; API 491 throughout. Un-vote: server **490**; public back to 491 by +30 s | Retraction 3/3. Public dip seen 2/3 (it lasts under 30 s) |
| Video run (4th) | Vote: server 492, **public never showed +1**; the voter saw 492 for ~60 s, then 491 while still voted. Un-vote: server 490, **public 490 at +30 s**, back to 491 at +60 s. API 491 throughout | Retraction 4/4. The hard-coded video caption overstated this run, so the caption is now computed from the run's numbers and the video was re-recorded |
| "Unvote permanently drains votes" | ❌ **Disproved**: both launches recovered to baseline | Severity stays Medium |
| B follows A; A's `followers` list | `followersCount: 1` but `followers.totalCount: 0` | → A-05 |
| Writes with developer and client tokens | Both refused (write scope not enabled) | ✅ boundary holds |
| Logout, then replay the saved cookie | Still logged in | → **A-03** (confirmed ×2, automated as E9) |
| "The saved session renders neither Sign in nor profile for ~8 min" | ❌ **My bug**: standalone scripts don't read `playwright.config.ts`, so `getByTestId()` looked for `data-testid` instead of `data-test`. Retracted (never logged as a finding) | Scripts now call `selectors.setTestIdAttribute('data-test')` |
| "Is A-01 by design?" (tester's question) | Upvotes are public per profile; `robots.txt` disallows `/@*/*` | A-01 revised to an anti-harvesting bypass, **Medium** |

## Account audit trail (tester's own accounts)
| When | Action | Undone? |
|---|---|---|
| 12-31 | Completed onboarding (newsletters unticked) | n/a (one-time) |
| 12-31 | Headline set to `QA <i id="qa-xss">probe</i>` (stored-XSS check), then 40×"C" (boundary check) | Yes: **cleared** on `/my/details/edit` (stored value `""`) |
| 12-31 | Upvoted + un-voted "Product Hunt MCP", "Screen Studio 4.0" (and a 3rd launch via `vote-accounting.ts`) | Yes, all back to baseline |
| 12-31 | B followed, then unfollowed, A | Yes |
| 12-31 | Logged out (browser) | Yes. **Note:** `.auth/user.json` is still a live session (A-03) |

## 2026-12-31 (c) – API Gherkin suite, first full run
| Probe | Result | Conclusion |
|---|---|---|
| All 8 features (57 requests, ~4,300 points) | 47 pass, 3 fail. Every known bug (F-01, F-16, F-17, F-18 ×3, A-01, A-06) reproduced exactly at its marked check | The adapter's known-bug semantics work |
| API-06 featured partition | 29 + 1,807 ≠ 1,807; `featured: false` returns featured launches (top 3 `dailyRank` 1–3) | → **F-19** (false treated as absent) |
| API-08 null byte | HTTP 500 `SERVER_ERROR`; re-tested on 3 more text arguments, also 500 | → **F-20** (systemic) |
| API-05 `first: -1` | 200, empty page, `hasNextPage: true`, `endCursor: null`; `first: 0` the same | → **F-21** (Relay violation for −1; loop hazard for both) |
| H-14 time-zone offsets | `-08:00` and `Z` select the same launches | Refuted: no bug |
| H-03 default `postedAfter` | 0 results before 2025 without a start date | Documented behaviour, kept as a contract test |

## 2026-12-31 (d) – API `@extended` scenarios (34 more, 83 in total)
| Probe | Result | Conclusion |
|---|---|---|
| 33 extended scenarios, first run | 26 pass, 7 fail | Each failure analysed before labelling it |
| url filter with the API's own `website` value | 8 unrelated launches, not the launch; a made-up URL → 0 | → **F-24** |
| RANKING vs VOTES (top 10) | #11 has 147 votes, #10 has 138: RANKING follows the frozen `dailyRank` | → **D-18** (schema says `latestScore` drives ranking) |
| Light, light, heavy, light | 100 / 100 / 100 points | **D-12 confirmed**: flat pricing. Complexity is only a cap (500,000), seen in a rejected probe |
| Conflicting id + slug; no arguments | id silently wins; silent `null` | → **F-22** |
| `topic.postsCount` vs listable posts | −11.8%, −10.7%, −5.5% (3/3 topics) | → **F-23** |
| "`commentsCount` drifts from the comment list" | ❌ **My hypothesis, disproved**: the list is top-level only and replies nest at several levels; 30 = 17 + 12 + 1 | Test rewritten as a lower bound + a full-tree check |
| H-11, H-13, H-15, H-16, H-17, H-22, `userId` leak, `featured: null` | All hold | **Refuted**: 8 "no bug" results, recorded as passes |
