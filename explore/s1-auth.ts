/**
 * Exploratory session 1 — Authentication (walkthrough §4A: H-01, H-10, H-11).
 * Re-runnable evidence:  bun explore/s1-auth.ts
 *
 * Budget: 2 token-endpoint calls (450 req/15 min bucket) + 2–5 GraphQL calls
 * (only accepted requests cost complexity points; 401s are free).
 */
import { getEnv } from '../api/config/env';
import { requestToken, TokenResponse } from '../api/core/auth';
import { send, type ApiResponse } from '../api/core/http';

const env = getEnv();
const mask = (t: string) => `${t.slice(0, 6)}…(${t.length})`;
const QUERY = '{ posts(first: 1) { totalCount } }';
const json = { 'Content-Type': 'application/json', Accept: 'application/json' };

const outcome = (r: ApiResponse) => {
  const ok = r.status === 200 && r.errors.length === 0 && r.data != null;
  const err = r.errors[0];
  return { http: r.status, accepted: ok, error: err ? (err.message ?? err.error ?? JSON.stringify(err)) : '' };
};

// ── Check 3 (H-11) + Check 2 (H-10): exchange twice, inspect headers ───────────
const creds = { client_id: env.PH_CLIENT_ID, client_secret: env.PH_CLIENT_SECRET, grant_type: 'client_credentials' };
const ex1 = await requestToken(creds);
const ex2 = await requestToken(creds);
const tok1 = ex1.expectStatus(200).parseBody(TokenResponse);
const tok2 = ex2.expectStatus(200).parseBody(TokenResponse);

console.log('\n=== CHECK 3 (H-11): token response headers ===');
for (const h of ['cache-control', 'pragma', 'x-rate-limit-limit', 'x-rate-limit-remaining', 'x-rate-limit-reset', 'etag']) {
  console.log(`  ${h.padEnd(24)} ${ex1.headers.get(h) ?? '<absent>'}`);
}

console.log('\n=== CHECK 2 (H-10): two exchanges ===');
console.log(`  token #1 ${mask(tok1.access_token)}  created_at=${tok1.created_at}`);
console.log(`  token #2 ${mask(tok2.access_token)}  created_at=${tok2.created_at}`);
console.log(`  same token returned? ${tok1.access_token === tok2.access_token}`);

const withHeader = (t: string) =>
  send({ method: 'POST', url: env.PH_API_URL, headers: { ...json, Authorization: `Bearer ${t}` }, body: JSON.stringify({ query: QUERY }) });
const v1 = await withHeader(tok1.access_token);
const v2 = await withHeader(tok2.access_token);
console.log(`  token #1 still valid? ${JSON.stringify(outcome(v1))}`);
console.log(`  token #2 valid?       ${JSON.stringify(outcome(v2))}`);

// ── Check 1 (H-01): token placement without an Authorization header ───────────
const t = tok2.access_token;
const variants: [string, () => Promise<ApiResponse>][] = [
  ['control: no token anywhere', () => send({ method: 'POST', url: env.PH_API_URL, headers: json, body: JSON.stringify({ query: QUERY }) })],
  ['URL ?access_token=', () => send({ method: 'POST', url: `${env.PH_API_URL}?access_token=${t}`, headers: json, body: JSON.stringify({ query: QUERY }) })],
  ['URL ?bearer_token=', () => send({ method: 'POST', url: `${env.PH_API_URL}?bearer_token=${t}`, headers: json, body: JSON.stringify({ query: QUERY }) })],
  ['JSON body "access_token"', () => send({ method: 'POST', url: env.PH_API_URL, headers: json, body: JSON.stringify({ query: QUERY, access_token: t }) })],
];

console.log('\n=== CHECK 1 (H-01): token outside the Authorization header ===');
for (const [label, run] of variants) {
  const r = await run();
  console.log(`  ${label.padEnd(28)} ${JSON.stringify(outcome(r))}  rate-limit=${r.rateLimit.remaining}`);
}
