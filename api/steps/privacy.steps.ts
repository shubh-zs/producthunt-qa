/**
 * API-03 Privacy redaction contract.
 * Failure messages deliberately WITHHOLD names, usernames and ids: this suite must not
 * become a way of copying personal data into CI logs.
 */
import { Then, When } from '../bdd/registry';
import { gqlDoc } from '../support/documents';
import { select } from '../support/path';
import type { ApiWorld } from '../support/world';

interface Person {
  id: string;
  name: string;
  username: string;
}
const REDACTED = '[REDACTED]';
const isRedacted = (p: Person | undefined) => !!p && p.id === '0' && p.name === REDACTED && p.username === REDACTED;

const TOP_HUNTER = gqlDoc(
  'TopHunter',
  `query TopHunter($after: DateTime!, $before: DateTime!) {
     posts(featured: true, order: RANKING, postedAfter: $after, postedBefore: $before, first: 1) {
       edges { node { user { id name username } } }
     }
   }`,
);
const USER_BY_USERNAME = gqlDoc('UserByUsername', 'query UserByUsername($u: String!) { user(username: $u) { id name username } }');
const TWO_USERS = gqlDoc(
  'TwoUsers',
  'query TwoUsers($a: String!, $b: String!) { first: user(username: $a) { id name username } second: user(username: $b) { id name username } }',
);

When("I fetch the hunter of the frozen day's top featured launch through the post and directly by username", async (w: ApiWorld) => {
  const viaPostRes = await w.query(TOP_HUNTER, { after: w.vars.dayStart, before: w.vars.dayEnd });
  const viaPost = select(viaPostRes.expectStatus(200).expectNoErrors().data, 'posts.edges[0].node.user') as Person | undefined;
  if (!viaPost) throw new Error('Precondition: the frozen day has no featured launch');
  w.scratch.viaPost = viaPost;
  if (viaPost.username === REDACTED) {
    w.scratch.direct = viaPost; // the post route is redacted too: nothing to look up
    return;
  }
  const directRes = await w.query(USER_BY_USERNAME, { u: viaPost.username });
  w.scratch.direct = select(directRes.expectStatus(200).expectNoErrors().data, 'user');
});

Then('the direct lookup is redacted', (w: ApiWorld) => {
  if (!isRedacted(w.scratch.direct as Person | undefined)) {
    throw new Error('Precondition: the direct user() lookup is not redacted any more (values withheld). The redaction policy changed: review A-01.');
  }
});

Then('the post route returns the same redacted identity as the direct lookup', (w: ApiWorld) => {
  const viaPost = w.scratch.viaPost as Person;
  const direct = w.scratch.direct as Person;
  if (viaPost.id !== direct.id || viaPost.name !== direct.name || viaPost.username !== direct.username) {
    throw new Error('post.user exposes an identity that user() redacts (id, name and username withheld from this log).');
  }
});

When('I look up the users {string} and {string} directly', async (w: ApiWorld, a: string, b: string) => {
  const res = await w.query(TWO_USERS, { a, b });
  const data = res.expectStatus(200).expectNoErrors().data;
  w.scratch.pair = [select(data, 'first'), select(data, 'second')] as Person[];
});

Then('both are redacted', (w: ApiWorld) => {
  const [a, b] = w.scratch.pair as Person[];
  if (!isRedacted(a) || !isRedacted(b)) throw new Error('Precondition: expected both direct lookups to be redacted (values withheld)');
});

Then('their ids are different', (w: ApiWorld) => {
  const [a, b] = w.scratch.pair as Person[];
  if (a?.id === b?.id) throw new Error(`Two different people share the id "${a?.id}": client caches keyed by id would merge them`);
});
