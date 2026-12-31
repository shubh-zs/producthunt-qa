import { z } from 'zod';
import { NumericId, UtcDateTime, connectionOf } from './common';

/** Contract for the POST_CORE fragment in api/queries/posts.ts — keep the two in sync. */
export const PostCore = z
  .object({
    id: NumericId,
    name: z.string().min(1),
    slug: z.string().min(1),
    tagline: z.string(),
    /** Schema: a formula-weighted score, NOT a raw vote tally (see API walkthrough §F). */
    votesCount: z.number().int().nonnegative(),
    /** Schema: "Same value as votesCount". */
    latestScore: z.number().int().nonnegative(),
    commentsCount: z.number().int().nonnegative(),
    createdAt: UtcDateTime,
    featuredAt: UtcDateTime.nullable(),
    dailyRank: z.number().int().positive().nullable(),
    url: z.url(),
    userId: NumericId,
  })
  .strict();

export type PostCore = z.infer<typeof PostCore>;

export const PostsPageData = z.object({ posts: connectionOf(PostCore) }).strict();
export type PostsPageData = z.infer<typeof PostsPageData>;
