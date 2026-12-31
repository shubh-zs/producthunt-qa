/** API-08 Errors, input limits and the rate-limit contract. */
import { expect } from 'bun:test';
import { Then, When } from '../bdd/registry';
import { gqlDoc } from '../support/documents';
import type { ApiWorld } from '../support/world';

/** Deliberately broken requests: named in the feature, defined here so the table stays readable. */
const MALFORMED: Record<string, { body: string }> = {
  'GraphQL syntax error': { body: JSON.stringify({ query: '{ posts(first: 1) { totalCount }' }) },
  'unknown field': { body: JSON.stringify({ query: '{ posts(first: 1) { notAField } }' }) },
  'invalid enum value': { body: JSON.stringify({ query: '{ posts(first: 1, order: POPULAR) { totalCount } }' }) },
  'wrong variable type': { body: JSON.stringify({ query: 'query($n: Int) { posts(first: $n) { totalCount } }', variables: { n: 'abc' } }) },
  'broken JSON body': { body: '{"query": "{ posts(first: 1) { totalCount } }"' },
  'empty body': { body: '' },
  '10,000-character slug': { body: JSON.stringify({ query: 'query($s: String) { post(slug: $s) { id } }', variables: { s: 'q'.repeat(10_000) } }) },
};

When('I send the malformed request {string}', async (w: ApiWorld, name: string) => {
  const req = MALFORMED[name];
  if (!req) throw new Error(`Unknown malformed request "${name}" (known: ${Object.keys(MALFORMED).join(', ')})`);
  w.remember(await w.client().raw({ body: req.body }));
});

/** The same NUL-containing value sent through different text arguments (valid documents). */
const NULL_BYTE_TARGETS: Record<string, string> = {
  'post slug': gqlDoc('NulPostSlug', 'query NulPostSlug($s: String) { post(slug: $s) { id } }'),
  username: gqlDoc('NulUsername', 'query NulUsername($s: String) { user(username: $s) { id } }'),
  'topic filter': gqlDoc('NulTopicFilter', 'query NulTopicFilter($s: String) { posts(topic: $s, first: 1) { totalCount } }'),
  'topic search': gqlDoc('NulTopicSearch', 'query NulTopicSearch($s: String) { topics(query: $s, first: 1) { totalCount } }'),
};

When(/^I send a null byte in the (post slug|username|topic filter|topic search)$/, async (w: ApiWorld, target: string) => {
  await w.query(NULL_BYTE_TARGETS[target] ?? '', { s: 'qa\u0000probe' });
});

When('I send {int} small queries in a row', async (w: ApiWorld, n: number) => {
  for (let i = 0; i < n; i += 1) await w.query('{ posts(first: 1) { totalCount } }');
});

Then('every response has numeric rate-limit headers', (w: ApiWorld) => {
  for (const r of w.responses) {
    const { limit, remaining, reset } = r.rateLimit;
    expect([limit, remaining, reset].every((v) => typeof v === 'number')).toBe(true);
  }
});

Then('the reset is at most {int} seconds away', (w: ApiWorld, seconds: number) => {
  expect(w.last.rateLimit.reset ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(seconds);
});

Then('the second response reports less remaining budget than the first', (w: ApiWorld) => {
  const [first, second] = w.responses;
  expect(second?.rateLimit.remaining ?? Number.POSITIVE_INFINITY).toBeLessThan(first?.rateLimit.remaining ?? 0);
});
