import { z } from 'zod';
import { NumericId, UtcDateTime, connectionOf } from './common';
import { PostsPageData } from './post';

/** Topic: `description: String!` in the schema, so null is a contract violation (H-22). */
export const TopicNode = z
  .object({
    id: NumericId,
    name: z.string().min(1),
    slug: z.string().min(1),
    description: z.string(),
    followersCount: z.number().int().nonnegative(),
    postsCount: z.number().int().nonnegative(),
    createdAt: UtcDateTime,
    url: z.url(),
  })
  .strict();
export const TopicsPageData = z.object({ topics: connectionOf(TopicNode) }).strict();

/** Comment: body is "as HTML" (a string), parentId null for top-level comments. */
export const CommentNode = z
  .object({
    id: NumericId,
    body: z.string(),
    createdAt: UtcDateTime,
    votesCount: z.number().int().nonnegative(),
    userId: NumericId,
    parentId: NumericId.nullable(),
    url: z.url(),
  })
  .strict();
export const CommentsPageData = z.object({ post: z.object({ comments: connectionOf(CommentNode) }).strict() }).strict();

/** Every named contract a feature file can reference with `matches the "<name>" contract`. */
export const CONTRACTS: Record<string, z.ZodType> = {
  PostsPage: PostsPageData,
  TopicsPage: TopicsPageData,
  CommentsPage: CommentsPageData,
};
