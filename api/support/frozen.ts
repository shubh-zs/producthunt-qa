/**
 * Facts about a frozen past day, read once per test run and shared.
 * Safe to cache: the day is closed, its launches don't change, and nothing here is mutated.
 * This is reference data, not scenario state, so scenarios stay isolated.
 */
import { api } from '../core/client';
import { gqlDoc } from './documents';
import { select } from './path';

export interface TopLaunch {
  id: string;
  slug: string;
  website: string;
  commentsCount: number;
}

const TOP_LAUNCHES = gqlDoc(
  'TopLaunches',
  `query TopLaunches($a: DateTime!, $b: DateTime!) {
     posts(featured: true, order: RANKING, postedAfter: $a, postedBefore: $b, first: 2) {
       edges { node { id slug website commentsCount } }
     }
   }`,
);

const cache = new Map<string, Promise<TopLaunch[]>>();

/** The frozen day's top 2 featured launches by RANKING. */
export function topLaunches(dayStart: string, dayEnd: string): Promise<TopLaunch[]> {
  const key = `${dayStart}|${dayEnd}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      (async () => {
        const res = await api.as('client').query(TOP_LAUNCHES, { a: dayStart, b: dayEnd });
        const list = (select(res.expectStatus(200).expectNoErrors().data, 'posts.edges[*].node') as TopLaunch[]) ?? [];
        if (list.length < 2) throw new Error(`Precondition: the frozen day needs at least 2 featured launches, found ${list.length}`);
        return list;
      })(),
    );
  }
  return cache.get(key) as Promise<TopLaunch[]>;
}
