/**
 * SMOKE — proves the suite is wired correctly before any real scenario runs:
 * token exchange, typed GraphQL call, contract validation, rate-limit capture,
 * and the data-sufficiency precondition for the frozen window.
 */
import { describe, expect, test } from 'bun:test';
import { getEnv, hasApiCredentials } from '../config/env';
import { requestToken, TokenResponse } from '../core/auth';
import { api } from '../core/client';
import { PostsPageData } from '../contracts/post';
import { POSTS_PAGE, type PostsPageVars } from '../queries/posts';
import { FROZEN_DAY, MIN_WINDOW_POSTS, pacificDay } from '../support/windows';

// Skips cleanly in CI without secrets (e.g. pull requests from forks).
describe.skipIf(!hasApiCredentials())('SMOKE — suite wiring', () => {
  test('client-credentials exchange returns a public-scope bearer token', async () => {
    const env = getEnv();
    const res = await requestToken({
      client_id: env.PH_CLIENT_ID,
      client_secret: env.PH_CLIENT_SECRET,
      grant_type: 'client_credentials',
    });

    const token = res.expectStatus(200).parseBody(TokenResponse);
    expect(token.token_type.toLowerCase()).toBe('bearer');
    expect(token.scope).toBe('public');
  });

  test(`frozen window ${FROZEN_DAY} (PT) returns contract-valid posts and enough data to be meaningful`, async () => {
    const window = pacificDay(FROZEN_DAY);
    const vars: PostsPageVars = { ...window, first: 5 };

    const res = await api.as('client').query(POSTS_PAGE, vars);
    const { posts } = res.expectStatus(200).expectNoErrors().parse(PostsPageData);

    // Data-sufficiency precondition: a thin window would make later pagination /
    // filter tests pass vacuously.
    expect(posts.totalCount).toBeGreaterThanOrEqual(MIN_WINDOW_POSTS);
    expect(posts.edges).toHaveLength(5);

    // Wiring check only: results fall inside the window. Boundary *semantics* are a
    // product question tested in API-04 — the first smoke run found postedBefore and
    // postedAfter are BOTH inclusive (F-16), so midnight-PT launches land in two days.
    const after = Date.parse(window.postedAfter);
    const before = Date.parse(window.postedBefore);
    for (const { node } of posts.edges) {
      const created = Date.parse(node.createdAt);
      expect(created).toBeGreaterThanOrEqual(after);
      expect(created).toBeLessThanOrEqual(before);
    }
  });

  test('GraphQL responses carry numeric rate-limit headers', async () => {
    const res = await api.as('client').query('{ posts(first: 1) { totalCount } }');
    const { limit, remaining, reset } = res.expectStatus(200).rateLimit;

    expect(limit).toBeNumber();
    expect(remaining).toBeNumber();
    expect(reset).toBeNumber();
  });
});
