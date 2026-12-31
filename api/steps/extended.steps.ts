/**
 * Steps for the @extended scenarios: deeper coverage of API-01…API-08, plus
 * API-09 Lookups and API-10 Invariants. Run with: bun run test:api:extended
 */
import { expect } from 'bun:test';
import { getEnv } from '../config/env';
import { getClientToken, requestToken } from '../core/auth';
import { ApiAssertionError } from '../core/http';
import { PostsPageData, type PostsPageData as PostsPage } from '../contracts/post';
import { POST_CORE_FRAGMENT, POSTS_PAGE } from '../queries/posts';
import { Given, Then, When } from '../bdd/registry';
import { gqlDoc } from '../support/documents';
import { topLaunches } from '../support/frozen';
import { select } from '../support/path';
import type { ApiWorld } from '../support/world';

type Connection = PostsPage['posts'];
const day = (w: ApiWorld) => ({ a: w.vars.dayStart ?? '', b: w.vars.dayEnd ?? '' });
const fail = (w: ApiWorld, reason: string): never => {
  throw new ApiAssertionError(reason, w.last);
};
const ok = (w: ApiWorld) => w.last.expectStatus(200).expectNoErrors().data;

// ── API-01 / API-02 / API-03: access ─────────────────────────────────────────────────
When('I request a client token with valid credentials', async (w: ApiWorld) => {
  const env = getEnv();
  w.remember(await requestToken({ client_id: env.PH_CLIENT_ID, client_secret: env.PH_CLIENT_SECRET, grant_type: 'client_credentials' }));
});

When('I request a client token with a form-encoded body', async (w: ApiWorld) => {
  const env = getEnv();
  const body = new URLSearchParams({ client_id: env.PH_CLIENT_ID, client_secret: env.PH_CLIENT_SECRET, grant_type: 'client_credentials' }).toString();
  w.remember(await requestToken(body, { contentType: 'application/x-www-form-urlencoded' }));
});

Then('an access token is issued', (w: ApiWorld) => {
  const token = (w.last.json as Record<string, unknown> | undefined)?.access_token;
  if (typeof token !== 'string' || token.length < 20) fail(w, 'Expected an access token in the response');
});

Then('the response header {string} contains {string}', (w: ApiWorld, name: string, needle: string) => {
  const value = w.last.headers.get(name);
  if (!value?.toLowerCase().includes(needle.toLowerCase())) fail(w, `Expected header "${name}" to contain "${needle}", got ${value === null ? 'no header' : `"${value}"`}`);
});

Given('I send my client token with the scheme {string}', async (w: ApiWorld, scheme: string) => {
  w.authorizationHeader = `${scheme} ${await getClientToken()}`;
});

const MAKERS = gqlDoc(
  'TopMakers',
  'query TopMakers($a: DateTime!, $b: DateTime!) { posts(featured: true, order: RANKING, postedAfter: $a, postedBefore: $b, first: 5) { edges { node { makers { id name username } } } } }',
);
const USER_BY_USERNAME_X = gqlDoc('UserByUsernameX', 'query UserByUsernameX($u: String!) { user(username: $u) { id name username } }');

When("I fetch the first visible maker of the frozen day's top featured launches and look them up directly", async (w: ApiWorld) => {
  const res = await w.query(MAKERS, day(w));
  const makers = (select(res.expectStatus(200).expectNoErrors().data, 'posts.edges[*].node') as { makers: { id: string; name: string; username: string }[] }[]).flatMap((n) => n.makers);
  const visible = makers.find((m) => m.username !== '[REDACTED]');
  if (!visible) throw new Error(`Precondition: every maker of the top 5 launches is already redacted (${makers.length} checked): nothing to compare`);
  w.scratch.viaPost = visible;
  const direct = await w.query(USER_BY_USERNAME_X, { u: visible.username });
  w.scratch.direct = select(direct.expectStatus(200).expectNoErrors().data, 'user');
});

// ── API-04 / API-07: topics and comments ─────────────────────────────────────────────
const TOPICS_PAGE = gqlDoc(
  'TopicsPage',
  `query TopicsPage($n: Int!) {
     topics(order: FOLLOWERS_COUNT, first: $n) {
       totalCount
       pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
       edges { cursor node { id name slug description followersCount postsCount createdAt url } }
     }
   }`,
);
const TOP_COMMENTS = gqlDoc(
  'TopComments',
  `query TopComments($id: ID!, $n: Int!) {
     post(id: $id) {
       comments(first: $n, order: VOTES_COUNT) {
         totalCount
         pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
         edges { cursor node { id body createdAt votesCount userId parentId url } }
       }
     }
   }`,
);

When('I request {int} topics ordered by followers', async (w: ApiWorld, n: number) => {
  await w.query(TOPICS_PAGE, { n });
});

When("I request the {int} most-voted comments of the frozen day's top featured launch", async (w: ApiWorld, n: number) => {
  const [top] = await topLaunches(day(w).a, day(w).b);
  if (!top || top.commentsCount === 0) throw new Error('Precondition: the frozen day\'s top launch has no comments');
  await w.query(TOP_COMMENTS, { id: top.id, n });
});

Then('the topics are sorted by {string} from highest to lowest', (w: ApiWorld, field: string) => {
  expect(select(ok(w), 'topics.edges[*].node')).toBeSortedBy(field, 'desc');
});

Then('the comments are sorted by {string} from highest to lowest', (w: ApiWorld, field: string) => {
  const comments = select(ok(w), 'post.comments.edges[*].node') as unknown[];
  if (comments.length < 2) throw new Error('Precondition: need at least 2 comments to judge the order');
  expect(comments).toBeSortedBy(field, 'desc');
});

// ── API-05: backward pagination ──────────────────────────────────────────────────────
When("I page backward through the frozen day's featured launches {int} at a time", async (w: ApiWorld, size: number) => {
  const pages: Connection[] = [];
  let before: string | undefined;
  for (let i = 0; i < 10; i += 1) {
    const res = await w.query(POSTS_PAGE, { postedAfter: w.vars.dayStart, postedBefore: w.vars.dayEnd, featured: true, last: size, before });
    const { posts } = res.expectStatus(200).expectNoErrors().parse(PostsPageData);
    pages.push(posts);
    if (!posts.pageInfo.hasPreviousPage || !posts.pageInfo.startCursor) break;
    before = posts.pageInfo.startCursor;
  }
  w.scratch.backPages = pages;
});

Then('paging forward and backward collect the same launches', (w: ApiWorld) => {
  const ids = (pages: Connection[]) => pages.flatMap((p) => p.edges.map((e) => e.node.id));
  const forward = ids(w.scratch.pages as Connection[]);
  const backward = ids(w.scratch.backPages as Connection[]);
  expect(backward.filter((id, i) => backward.indexOf(id) !== i), 'launches seen twice when paging backward').toEqual([]);
  expect([...backward].sort(), 'backward walk vs forward walk').toEqual([...forward].sort());
});

Then("each forward page's start and end cursors are its first and last edges' cursors", (w: ApiWorld) => {
  const mismatches = (w.scratch.pages as Connection[]).flatMap((p, i) => {
    const out: string[] = [];
    if (p.pageInfo.startCursor !== (p.edges[0]?.cursor ?? null)) out.push(`page ${i + 1}: startCursor ${p.pageInfo.startCursor} ≠ first edge ${p.edges[0]?.cursor}`);
    if (p.pageInfo.endCursor !== (p.edges.at(-1)?.cursor ?? null)) out.push(`page ${i + 1}: endCursor ${p.pageInfo.endCursor} ≠ last edge ${p.edges.at(-1)?.cursor}`);
    return out;
  });
  expect(mismatches).toEqual([]);
});

// ── API-06: filters ──────────────────────────────────────────────────────────────────
const FEATURED_NULL = gqlDoc(
  'FeaturedNull',
  'query FeaturedNull($a: DateTime!, $b: DateTime!) { nul: posts(featured: null, postedAfter: $a, postedBefore: $b) { totalCount } unset: posts(postedAfter: $a, postedBefore: $b) { totalCount } }',
);
const COUNT_WINDOW = gqlDoc('CountWindow', 'query CountWindow($a: DateTime!, $b: DateTime!) { posts(postedAfter: $a, postedBefore: $b) { totalCount } }');
const TOPIC_AND_FEATURED = gqlDoc(
  'TopicAndFeatured',
  `query TopicAndFeatured($a: DateTime!, $b: DateTime!, $t: String!) {
     topicOnly: posts(topic: $t, postedAfter: $a, postedBefore: $b) { totalCount }
     both: posts(topic: $t, featured: true, postedAfter: $a, postedBefore: $b) { totalCount }
     featuredOnly: posts(featured: true, postedAfter: $a, postedBefore: $b) { totalCount }
   }`,
);
const BY_URL = gqlDoc('ByUrl', 'query ByUrl($u: String!) { posts(url: $u, postedAfter: "2010-01-01T00:00:00Z", first: 5) { totalCount edges { node { id } } } }');
const TOPIC_SEARCH = gqlDoc('TopicSearch', 'query TopicSearch($x: String!, $y: String!) { x: topics(query: $x) { totalCount } y: topics(query: $y) { totalCount } }');
const count = (w: ApiWorld, alias: string) => select(ok(w), `${alias}.totalCount`) as number;

When("I count the frozen day's launches with featured null and with featured unset", async (w: ApiWorld) => {
  await w.query(FEATURED_NULL, day(w));
});

Then('featured null and featured unset give the same count', (w: ApiWorld) => {
  expect(count(w, 'nul'), '"featured: null" vs no featured argument').toBe(count(w, 'unset'));
});

When("I count launches in a window that starts at the next day's midnight and ends at the frozen day's start", async (w: ApiWorld) => {
  await w.query(COUNT_WINDOW, { a: w.vars.nextMidnight, b: w.vars.dayStart });
});

When("I count the frozen day's launches in topic {string} with and without featured", async (w: ApiWorld, topic: string) => {
  await w.query(TOPIC_AND_FEATURED, { ...day(w), t: topic });
});

Then('the combined count is no larger than either filter alone', (w: ApiWorld) => {
  const [topicOnly, both, featuredOnly] = [count(w, 'topicOnly'), count(w, 'both'), count(w, 'featuredOnly')];
  if (topicOnly === 0) throw new Error('Precondition: the topic has no launches on the frozen day');
  expect(both, `topic AND featured (${both}) vs topic alone (${topicOnly})`).toBeLessThanOrEqual(topicOnly);
  expect(both, `topic AND featured (${both}) vs featured alone (${featuredOnly})`).toBeLessThanOrEqual(featuredOnly);
});

When("I look up the frozen day's top featured launch by its own website URL", async (w: ApiWorld) => {
  const [top] = await topLaunches(day(w).a, day(w).b);
  w.scratch.top = top;
  await w.query(BY_URL, { u: top?.website ?? '' });
});

Then('that launch is among the results', (w: ApiWorld) => {
  const ids = (select(ok(w), 'posts.edges[*].node.id') as string[]) ?? [];
  const top = w.scratch.top as { id: string; website: string };
  if (!ids.includes(top.id)) fail(w, `posts(url:) with the launch's own "website" value (${top.website.split('?')[0]}) does not find it (${ids.length} result(s))`);
});

When('I search topics for {string} and for {string}', async (w: ApiWorld, x: string, y: string) => {
  await w.query(TOPIC_SEARCH, { x, y });
});

Then('the wildcard search returns no more topics than the nonsense search', (w: ApiWorld) => {
  const [wildcard, nonsense] = [count(w, 'x'), count(w, 'y')];
  if (wildcard > nonsense) fail(w, `"%" matched ${wildcard} topic(s) vs ${nonsense} for a nonsense string: the search term is used as a SQL LIKE pattern`);
});

// ── API-07: ranking ──────────────────────────────────────────────────────────────────
const TWO_ORDERS = gqlDoc(
  'TwoOrders',
  `query TwoOrders($a: DateTime!, $b: DateTime!, $n: Int!, $o1: PostsOrder, $o2: PostsOrder) {
     first: posts(featured: true, order: $o1, postedAfter: $a, postedBefore: $b, first: $n) { edges { node { id } } }
     second: posts(featured: true, order: $o2, postedAfter: $a, postedBefore: $b, first: $n) { edges { node { id } } }
   }`,
);
const DEFAULT_ORDER = gqlDoc(
  'DefaultOrder',
  `query DefaultOrder($a: DateTime!, $b: DateTime!, $n: Int!) {
     first: posts(featured: true, postedAfter: $a, postedBefore: $b, first: $n) { edges { node { id } } }
     second: posts(featured: true, order: RANKING, postedAfter: $a, postedBefore: $b, first: $n) { edges { node { id } } }
   }`,
);

When("I request the frozen day's top {int} featured launches with no order and by RANKING", async (w: ApiWorld, n: number) => {
  await w.query(DEFAULT_ORDER, { ...day(w), n });
});

When("I request the frozen day's top {int} featured launches by {word} and by {word}", async (w: ApiWorld, n: number, o1: string, o2: string) => {
  await w.query(TWO_ORDERS, { ...day(w), n, o1, o2 });
});

Then('both lists name the same launches in the same order', (w: ApiWorld) => {
  const data = ok(w);
  const first = select(data, 'first.edges[*].node.id') as string[];
  const second = select(data, 'second.edges[*].node.id') as string[];
  if (first.length === 0) throw new Error('Precondition: empty list');
  expect(second).toEqual(first);
});

// ── API-09: lookups ──────────────────────────────────────────────────────────────────
const TRIPLE = gqlDoc(
  'TripleLookup',
  `query TripleLookup($id: ID!, $slug: String!, $a: DateTime!, $b: DateTime!) {
     byId: post(id: $id) { ...PostCore }
     bySlug: post(slug: $slug) { ...PostCore }
     list: posts(featured: true, order: RANKING, postedAfter: $a, postedBefore: $b, first: 1) { edges { node { ...PostCore } } }
   }
   ${POST_CORE_FRAGMENT}`,
);
const TOPIC_BY_SLUG = gqlDoc('TopicBySlug', 'query TopicBySlug($s: String!) { topic(slug: $s) { id name slug description followersCount postsCount } }');
const TOPIC_BY_ID = gqlDoc('TopicById', 'query TopicById($id: ID!) { topic(id: $id) { id name slug description followersCount postsCount } }');
const CONFLICT = gqlDoc('ConflictingLookup', 'query ConflictingLookup($id: ID!, $slug: String!) { post(id: $id, slug: $slug) { id slug } }');

When("I fetch the frozen day's top featured launch by id, by slug and from the list", async (w: ApiWorld) => {
  const [top] = await topLaunches(day(w).a, day(w).b);
  await w.query(TRIPLE, { id: top?.id, slug: top?.slug, ...day(w) });
});

Then('all three versions of the launch are identical', (w: ApiWorld) => {
  const data = ok(w);
  const versions = [select(data, 'byId'), select(data, 'bySlug'), select(data, 'list.edges[0].node')].map((v) => JSON.stringify(v));
  if (versions.some((v) => v === undefined || v === 'null')) fail(w, 'A lookup returned nothing');
  expect(new Set(versions).size, 'post(id) vs post(slug) vs the list node').toBe(1);
});

When('I fetch the topic {string} by slug and then by its id', async (w: ApiWorld, slug: string) => {
  const bySlug = select((await w.query(TOPIC_BY_SLUG, { s: slug })).expectStatus(200).expectNoErrors().data, 'topic') as { id: string } | null;
  if (!bySlug) throw new Error(`Precondition: topic "${slug}" not found`);
  w.scratch.topicBySlug = bySlug;
  w.scratch.topicById = select((await w.query(TOPIC_BY_ID, { id: bySlug.id })).expectStatus(200).expectNoErrors().data, 'topic');
});

Then('both versions of the topic are identical', (w: ApiWorld) => {
  expect(w.scratch.topicById).toEqual(w.scratch.topicBySlug);
});

When("I look up a launch with the top launch's id and the second launch's slug", async (w: ApiWorld) => {
  const [top, second] = await topLaunches(day(w).a, day(w).b);
  w.scratch.conflict = { id: top?.id, slug: second?.slug };
  await w.query(CONFLICT, w.scratch.conflict as object);
});

Then('the lookup is refused with an error', (w: ApiWorld) => {
  if (w.last.status >= 500) fail(w, `Expected a clean refusal, got HTTP ${w.last.status}`);
  if (w.last.errors.length === 0) {
    const got = select(w.last.data, 'post') ?? select(w.last.data, 'comment');
    fail(w, `Expected an error, but the lookup was answered silently (${got === null || got === undefined ? 'null' : 'one object was picked'})`);
  }
});

// ── API-10: invariants ───────────────────────────────────────────────────────────────
interface Counters {
  id: string;
  commentsCount: number;
  comments: { totalCount: number; edges: { node: { replies: { totalCount: number } } }[] };
  makerReplies: number;
  reviewsCount: number;
  reviewsRating: number;
  userId: string;
  user: { id: string };
  createdAt: string;
  featuredAt: string | null;
}
const COUNTERS = gqlDoc(
  'Counters',
  `query Counters($a: DateTime!, $b: DateTime!, $n: Int!) {
     posts(featured: true, order: RANKING, postedAfter: $a, postedBefore: $b, first: $n) {
       edges { node { id commentsCount comments(first: 50) { totalCount edges { node { replies(first: 1) { totalCount } } } } makerReplies reviewsCount reviewsRating userId user { id } createdAt featuredAt } }
     }
   }`,
);
const TOPIC_COUNT = gqlDoc(
  'TopicCount',
  'query TopicCount($s: String!) { topic(slug: $s) { postsCount } posts(topic: $s, postedAfter: "2010-01-01T00:00:00Z") { totalCount } }',
);
const launches = (w: ApiWorld) => (select(ok(w), 'posts.edges[*].node') as Counters[]) ?? [];
const report = (bad: string[], what: string) => expect(bad, what).toEqual([]);

When("I request the counters of the frozen day's top {int} featured launches", async (w: ApiWorld, n: number) => {
  await w.query(COUNTERS, { ...day(w), n });
  if (launches(w).length < n) throw new Error(`Precondition: expected ${n} launches`);
});

Then('no launch lists more top-level comments and replies than its comment count', (w: ApiWorld) => {
  // A lower bound: commentsCount counts every level of the thread, the lists expose two of them.
  report(
    launches(w)
      .map((p) => ({ p, listed: p.comments.totalCount + p.comments.edges.reduce((sum, e) => sum + e.node.replies.totalCount, 0) }))
      .filter(({ p, listed }) => listed > p.commentsCount)
      .map(({ p, listed }) => `${p.id}: lists ${listed} comments but commentsCount is ${p.commentsCount}`),
    'listed comments can never exceed the stored count',
  );
});

const THREAD = gqlDoc(
  'Thread',
  'query Thread($id: ID!) { post(id: $id) { commentsCount comments(first: 30) { totalCount edges { node { replies(first: 10) { totalCount edges { node { replies(first: 1) { totalCount } } } } } } } } }',
);

When("I count every comment, at every level, under the frozen day's top-10 launch with the fewest comments", async (w: ApiWorld) => {
  const list = select((await w.query(COUNTERS, { ...day(w), n: 10 })).expectStatus(200).expectNoErrors().data, 'posts.edges[*].node') as Counters[];
  const smallest = [...list].sort((a, b) => a.commentsCount - b.commentsCount)[0];
  if (!smallest || smallest.commentsCount === 0) throw new Error('Precondition: no launch with comments');
  const post = select((await w.query(THREAD, { id: smallest.id })).expectStatus(200).expectNoErrors().data, 'post') as {
    commentsCount: number;
    comments: { totalCount: number; edges: { node: { replies: { totalCount: number; edges: { node: { replies: { totalCount: number } } }[] } } }[] };
  };
  const level2 = post.comments.edges.map((e) => e.node.replies);
  if (post.comments.totalCount > 30 || level2.some((r) => r.totalCount > 10)) {
    throw new Error('Precondition: the smallest thread is too big to count within the complexity cap (500,000)');
  }
  w.scratch.thread = {
    id: smallest.id,
    count: post.commentsCount,
    tree: post.comments.totalCount + level2.reduce((a, r) => a + r.totalCount, 0) + level2.flatMap((r) => r.edges).reduce((a, e) => a + e.node.replies.totalCount, 0),
  };
});

Then('its comment count equals the comments in its tree', (w: ApiWorld) => {
  const { id, count, tree } = w.scratch.thread as { id: string; count: number; tree: number };
  expect(tree, `launch ${id}: commentsCount ${count} vs comments counted across three levels ${tree}`).toBe(count);
});

Then('no launch has more maker replies than comments', (w: ApiWorld) => {
  report(launches(w).filter((p) => p.makerReplies > p.commentsCount).map((p) => `${p.id}: ${p.makerReplies} maker replies > ${p.commentsCount} comments`), 'makerReplies ≤ commentsCount');
});

Then('every review rating is between 0 and 5, and 0 when there are no reviews', (w: ApiWorld) => {
  report(
    launches(w)
      .filter((p) => p.reviewsRating < 0 || p.reviewsRating > 5 || (p.reviewsCount === 0 && p.reviewsRating !== 0))
      .map((p) => `${p.id}: rating ${p.reviewsRating} with ${p.reviewsCount} reviews`),
    'review rating range',
  );
});

Then("every launch's userId is its hunter's id", (w: ApiWorld) => {
  // Values withheld from the message: they may be real user ids hidden by redaction.
  const bad = launches(w).filter((p) => p.userId !== p.user.id);
  report(bad.map((p) => `${p.id}: userId ${p.user.id === '0' ? 'is a real id while user is redacted' : 'differs from user.id'}`), 'userId vs user.id');
});

Then('no launch was featured before it was created', (w: ApiWorld) => {
  report(
    launches(w).filter((p) => p.featuredAt !== null && Date.parse(p.featuredAt) < Date.parse(p.createdAt)).map((p) => `${p.id}: featured ${p.featuredAt} < created ${p.createdAt}`),
    'featuredAt ≥ createdAt',
  );
});

When('I compare the post count of topic {string} with filtering all-time posts by it', async (w: ApiWorld, slug: string) => {
  await w.query(TOPIC_COUNT, { s: slug });
});

Then('the two counts are equal', (w: ApiWorld) => {
  const data = ok(w);
  const stored = select(data, 'topic.postsCount') as number;
  const filtered = select(data, 'posts.totalCount') as number;
  if (!stored) throw new Error('Precondition: topic not found or has no posts');
  expect(filtered, `topic.postsCount ${stored} vs posts(topic:).totalCount ${filtered}`).toBe(stored);
});

// ── API-08: protocol ─────────────────────────────────────────────────────────────────
const NESTED = (levels: number) => {
  let inner = 'id';
  for (let i = 0; i < levels; i += 1) inner = `user { madePosts(first: 1) { edges { node { ${inner} } } } }`;
  return `{ posts(first: 1) { edges { node { ${inner} } } } }`;
};
gqlDoc('Nested10', NESTED(10));
const HEAVY = gqlDoc(
  'HeavyQuery',
  '{ posts(first: 20) { edges { node { topics(first: 10) { edges { node { name } } } comments(first: 10) { edges { node { body } } } makers { name } } } } }',
);
const LIGHT = '{ posts(first: 1) { totalCount } }';

When('I send a mutation over GET', async (w: ApiWorld) => {
  const mutation = 'mutation { userFollowUndo(input: { userId: "1" }) { node { id } errors { field message } } }';
  w.remember(await w.client().raw({ method: 'GET', url: `${getEnv().PH_API_URL}?query=${encodeURIComponent(mutation)}` }));
});

Then('the mutation was refused before it ran', (w: ApiWorld) => {
  if (w.last.status >= 500) fail(w, `Expected a clean refusal, got HTTP ${w.last.status}`);
  const payload = select(w.last.data, 'userFollowUndo');
  if (payload !== undefined && payload !== null) fail(w, 'The mutation reached its resolver over GET (a payload came back): state-changing operations should be POST-only');
});

When('I send a valid query with the content type {string}', async (w: ApiWorld, type: string) => {
  w.remember(await w.client().raw({ headers: { 'Content-Type': type }, body: JSON.stringify({ query: LIGHT }) }));
});

Then('the request is refused', (w: ApiWorld) => {
  if (typeof select(w.last.data, 'posts.totalCount') === 'number') {
    fail(w, 'A text/plain request was executed: browsers send text/plain cross-site without a CORS preflight');
  }
});

When('I send a query from the origin {string}', async (w: ApiWorld, origin: string) => {
  w.scratch.origin = origin;
  w.remember(await w.client().raw({ headers: { Origin: origin }, body: JSON.stringify({ query: LIGHT }) }));
});

Then('the response does not grant that origin credentialed access', (w: ApiWorld) => {
  const allowOrigin = w.last.headers.get('access-control-allow-origin');
  const allowCredentials = w.last.headers.get('access-control-allow-credentials');
  if (allowOrigin === w.scratch.origin && allowCredentials === 'true') {
    fail(w, `The API reflects the untrusted origin with credentials allowed (Access-Control-Allow-Origin: ${allowOrigin})`);
  }
});

When('I send a query nested {int} levels deep', async (w: ApiWorld, levels: number) => {
  await w.query(NESTED(levels));
});

Then('the query is rejected for its depth or complexity', (w: ApiWorld) => {
  if (w.last.status >= 500) fail(w, `Expected a clean rejection, got HTTP ${w.last.status}`);
  const executed = select(w.last.data, 'posts.edges') !== undefined;
  if (executed && w.last.errors.length === 0) fail(w, 'A query nested 10 levels deep was executed: no depth or complexity limit stopped it');
});

When('I send two queries batched in one request', async (w: ApiWorld) => {
  w.remember(await w.client().raw({ body: JSON.stringify([{ query: LIGHT }, { query: LIGHT }]) }));
});

When('I send a light, a light, a heavy and a light query in a row', async (w: ApiWorld) => {
  for (const q of [LIGHT, LIGHT, HEAVY, LIGHT]) await w.query(q);
});

Then('the heavy query cost more points than a light one', (w: ApiWorld) => {
  const r = w.responses.map((x) => x.rateLimit.remaining);
  if (r.length !== 4 || r.some((v) => v === null)) throw new Error('Precondition: rate-limit headers missing');
  const [r0, r1, r2, r3] = r as [number, number, number, number];
  const d = [r0 - r1, r1 - r2, r2 - r3];
  if (d.some((x) => x < 0)) throw new Error(`Inconclusive: the rate-limit window reset mid-measurement (${r.join(' → ')}); re-run`);
  const light = d[0] as number;
  const heavy = Math.max(d[1] as number, d[2] as number);
  console.log(`    ↳ points per request: ${d.join(', ')} (remaining ${r.join(' → ')})`);
  if (!(heavy > light)) {
    throw new Error(`Every request cost the same (${d.join(', ')} points): pricing is flat per request, not "based on the fields requested" as the docs say`);
  }
});
