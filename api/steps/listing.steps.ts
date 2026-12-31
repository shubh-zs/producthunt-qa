/** API-05 Pagination, API-06 Filters and API-07 Ranking. */
import { expect } from 'bun:test';
import { PostsPageData, type PostsPageData as PostsPage } from '../contracts/post';
import { POSTS_PAGE } from '../queries/posts';
import { Then, When } from '../bdd/registry';
import { gqlDoc } from '../support/documents';
import { select } from '../support/path';
import { toPacificOffset } from '../support/windows';
import type { ApiWorld } from '../support/world';

type Connection = PostsPage['posts'];
const window = (w: ApiWorld) => ({ postedAfter: w.vars.dayStart, postedBefore: w.vars.dayEnd });

// ── API-05 Pagination ────────────────────────────────────────────────────────────────
When("I page through the frozen day's featured launches {int} at a time", async (w: ApiWorld, size: number) => {
  const pages: Connection[] = [];
  let after: string | undefined;
  for (let i = 0; i < 10; i += 1) {
    const res = await w.query(POSTS_PAGE, { ...window(w), featured: true, first: size, after });
    const { posts } = res.expectStatus(200).expectNoErrors().parse(PostsPageData);
    if (i === 0 && posts.totalCount <= size) {
      throw new Error(`Precondition: only ${posts.totalCount} featured launches, so a page size of ${size} can't exercise paging`);
    }
    pages.push(posts);
    if (!posts.pageInfo.hasNextPage || !posts.pageInfo.endCursor) break;
    after = posts.pageInfo.endCursor;
  }
  w.scratch.pages = pages;
});

const pagesOf = (w: ApiWorld) => w.scratch.pages as Connection[];
const idsOf = (c: Connection) => c.edges.map((e) => e.node.id);

Then('no launch appears on more than one page', (w: ApiWorld) => {
  const all = pagesOf(w).flatMap(idsOf);
  const dupes = all.filter((id, i) => all.indexOf(id) !== i);
  expect(dupes, 'launch ids seen on more than one page').toEqual([]);
});

Then('the number of launches collected equals the total count', (w: ApiWorld) => {
  const pages = pagesOf(w);
  expect(pages.flatMap(idsOf).length).toBe(pages[0]?.totalCount ?? -1);
});

Then('the total count is the same on every page', (w: ApiWorld) => {
  expect(new Set(pagesOf(w).map((p) => p.totalCount)).size).toBe(1);
});

Then('the last page reports no next page', (w: ApiWorld) => {
  expect(pagesOf(w).at(-1)?.pageInfo.hasNextPage).toBe(false);
});

When('I request featured launches of the frozen day with first {int}', async (w: ApiWorld, first: number) => {
  await w.query(POSTS_PAGE, { ...window(w), featured: true, first });
});

When('I request featured launches of the frozen day after the cursor {string}', async (w: ApiWorld, cursor: string) => {
  await w.query(POSTS_PAGE, { ...window(w), featured: true, first: 2, after: cursor });
});

// ── API-06 Filters ───────────────────────────────────────────────────────────────────
const NEWEST_IN = gqlDoc(
  'NewestIn',
  'query NewestIn($a: DateTime!, $b: DateTime!) { posts(postedAfter: $a, postedBefore: $b, order: NEWEST, first: 1) { edges { node { createdAt } } } }',
);
const FEATURED_PARTITION = gqlDoc(
  'FeaturedPartition',
  `query FeaturedPartition($a: DateTime!, $b: DateTime!) {
     yes: posts(featured: true, postedAfter: $a, postedBefore: $b) { totalCount }
     no: posts(featured: false, order: RANKING, postedAfter: $a, postedBefore: $b, first: 5) { totalCount edges { node { featuredAt } } }
     all: posts(postedAfter: $a, postedBefore: $b) { totalCount }
   }`,
);
const IN_TOPIC = gqlDoc(
  'InTopic',
  `query InTopic($a: DateTime!, $b: DateTime!, $t: String!) {
     inTopic: posts(featured: true, topic: $t, postedAfter: $a, postedBefore: $b, first: 20) {
       totalCount edges { node { topics(first: 20) { edges { node { slug } } } } }
     }
     all: posts(featured: true, postedAfter: $a, postedBefore: $b) { totalCount }
   }`,
);
const COUNT_IN_TOPIC = gqlDoc(
  'CountInTopic',
  'query CountInTopic($a: DateTime!, $b: DateTime!, $t: String!) { posts(topic: $t, postedAfter: $a, postedBefore: $b) { totalCount } }',
);
const OFFSET_VS_UTC = gqlDoc(
  'OffsetVsUtc',
  `query OffsetVsUtc($a: DateTime!, $b: DateTime!, $pa: DateTime!, $pb: DateTime!) {
     utc: posts(postedAfter: $a, postedBefore: $b) { totalCount }
     pacific: posts(postedAfter: $pa, postedBefore: $pb) { totalCount }
   }`,
);
const DEFAULT_START = gqlDoc(
  'DefaultStart',
  `query DefaultStart($b: DateTime!) {
     noStart: posts(postedBefore: $b) { totalCount }
     withStart: posts(postedAfter: "2015-01-01T00:00:00Z", postedBefore: $b) { totalCount }
   }`,
);
const total = (w: ApiWorld, path: string) => select(w.last.expectStatus(200).expectNoErrors().data, `${path}.totalCount`) as number;

When("I request the newest launch in a window ending exactly at the next day's midnight", async (w: ApiWorld) => {
  const res = await w.query(NEWEST_IN, { a: w.vars.dayStart, b: w.vars.nextMidnight });
  w.scratch.newest = select(res.expectStatus(200).expectNoErrors().data, 'posts.edges[0].node.createdAt');
});

Then("that launch was created before the next day's midnight", (w: ApiWorld) => {
  const created = String(w.scratch.newest);
  if (!(Date.parse(created) < Date.parse(w.vars.nextMidnight ?? ''))) {
    throw new Error(`The window ending at ${w.vars.nextMidnight} returned a launch created at ${created}: the next day's launch leaked in`);
  }
});

When("I count the frozen day's launches with featured true, false and unset", async (w: ApiWorld) => {
  await w.query(FEATURED_PARTITION, { a: w.vars.dayStart, b: w.vars.dayEnd });
});

Then('both the featured and the non-featured parts are non-empty', (w: ApiWorld) => {
  const [yes, no] = [total(w, 'yes'), total(w, 'no')];
  if (yes === 0 || no === 0) throw new Error(`Precondition: both parts must be non-empty to prove anything (featured=${yes}, not=${no})`);
});

Then('no launch returned for "featured: false" is featured', (w: ApiWorld) => {
  const sample = select(w.last.data, 'no.edges[*].node.featuredAt') as (string | null)[];
  const featured = sample.filter((f) => f !== null).length;
  expect(featured, `"featured: false" returned ${featured} featured launch(es) among its top ${sample.length}`).toBe(0);
});

Then('featured true plus featured false equals the unset count', (w: ApiWorld) => {
  expect(total(w, 'yes') + total(w, 'no')).toBe(total(w, 'all'));
});

When("I request the frozen day's featured launches in topic {string}", async (w: ApiWorld, topic: string) => {
  await w.query(IN_TOPIC, { a: w.vars.dayStart, b: w.vars.dayEnd, t: topic });
});

Then('every launch returned has the topic {string}', (w: ApiWorld, topic: string) => {
  const perLaunch = select(w.last.expectNoErrors().data, 'inTopic.edges[*].node') as { topics: { edges: { node: { slug: string } }[] } }[];
  if (perLaunch.length === 0) throw new Error(`Precondition: no featured launches in "${topic}" on this day, so the filter can't be judged`);
  const without = perLaunch.filter((n) => !n.topics.edges.some((e) => e.node.slug === topic)).length;
  expect(without, `launches returned for topic "${topic}" that don't carry it`).toBe(0);
});

Then("there are fewer of them than the day's featured launches in total", (w: ApiWorld) => {
  expect(total(w, 'inTopic')).toBeLessThan(total(w, 'all'));
});

When("I count the frozen day's launches in topic {string}", async (w: ApiWorld, topic: string) => {
  await w.query(COUNT_IN_TOPIC, { a: w.vars.dayStart, b: w.vars.dayEnd, t: topic });
});

Then('the count is {int}', (w: ApiWorld, n: number) => {
  expect(total(w, 'posts')).toBe(n);
});

When("I count the frozen day's launches with Pacific-offset and with UTC times", async (w: ApiWorld) => {
  const a = w.vars.dayStart ?? '';
  const b = w.vars.dayEnd ?? '';
  await w.query(OFFSET_VS_UTC, { a, b, pa: toPacificOffset(a), pb: toPacificOffset(b) });
});

Then('both counts are equal', (w: ApiWorld) => {
  const utc = total(w, 'utc');
  if (utc === 0) throw new Error('Precondition: the UTC window is empty');
  expect(total(w, 'pacific')).toBe(utc);
});

When('I count launches posted before {string} with and without a start date', async (w: ApiWorld, before: string) => {
  await w.query(DEFAULT_START, { b: before });
});

Then('without a start date the count is {int}', (w: ApiWorld, n: number) => {
  expect(total(w, 'noStart')).toBe(n);
});

Then('with an explicit start date the count is greater than {int}', (w: ApiWorld, n: number) => {
  expect(total(w, 'withStart')).toBeGreaterThan(n);
});

// ── API-07 Ranking ───────────────────────────────────────────────────────────────────
interface Ranked {
  id: string;
  votesCount: number;
  latestScore: number;
  dailyRank: number | null;
  weeklyRank: number | null;
  monthlyRank: number | null;
  createdAt: string;
  featuredAt: string | null;
}
const RANKED = gqlDoc(
  'Ranked',
  `query Ranked($a: DateTime!, $b: DateTime!, $order: PostsOrder!, $n: Int!) {
     posts(featured: true, postedAfter: $a, postedBefore: $b, order: $order, first: $n) {
       edges { node { id votesCount latestScore dailyRank weeklyRank monthlyRank createdAt featuredAt } }
     }
   }`,
);

async function ranked(w: ApiWorld, n: number, order: string): Promise<void> {
  const res = await w.query(RANKED, { a: w.vars.dayStart, b: w.vars.dayEnd, order, n });
  const list = (select(res.expectStatus(200).expectNoErrors().data, 'posts.edges[*].node') as Ranked[]) ?? [];
  if (list.length < n) throw new Error(`Precondition: expected ${n} featured launches, got ${list.length}`);
  ((w.scratch.lists ??= []) as Ranked[][]).push(list);
}
const lastList = (w: ApiWorld) => (w.scratch.lists as Ranked[][]).at(-1) ?? [];

When("I request the frozen day's top {int} featured launches by {word}", (w: ApiWorld, n: number, order: string) => ranked(w, n, order));
When("I request the frozen day's top {int} featured launches by {word} again", (w: ApiWorld, n: number, order: string) => ranked(w, n, order));

Then('their daily ranks are 1 to {int} in order', (w: ApiWorld, n: number) => {
  expect(lastList(w).map((p) => p.dailyRank)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
});

Then("every launch's latest score equals its votes count", (w: ApiWorld) => {
  const differing = lastList(w).filter((p) => p.latestScore !== p.votesCount).map((p) => `${p.id}: ${p.latestScore}≠${p.votesCount}`);
  expect(differing, 'schema says latestScore is "Same value as votesCount"').toEqual([]);
});

Then('no launch ranks better for its week or month than for its own day', (w: ApiWorld) => {
  // A day sits inside its week and its month, so a better weekly/monthly rank than daily
  // rank is impossible if the same score orders all three leaderboards.
  const impossible = lastList(w)
    .filter((p) => p.dailyRank !== null && ((p.weeklyRank !== null && p.weeklyRank < p.dailyRank) || (p.monthlyRank !== null && p.monthlyRank < p.dailyRank)))
    .map((p) => `${p.id}: day #${p.dailyRank}, week #${p.weeklyRank}, month #${p.monthlyRank}`);
  expect(impossible).toEqual([]);
});

Then('they are sorted by {string} from highest to lowest', (w: ApiWorld, field: string) => {
  expect(lastList(w)).toBeSortedBy(field, 'desc');
});

Then('both requests list the same launches in the same order', (w: ApiWorld) => {
  const [first = [], second = []] = w.scratch.lists as Ranked[][];
  expect(second.map((p) => p.id)).toEqual(first.map((p) => p.id));
});
