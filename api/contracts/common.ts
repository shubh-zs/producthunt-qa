import { z } from 'zod';

/**
 * Contracts mirror schema/schema.graphql nullability, then tighten it with what the
 * docs promise (e.g. DateTime is "an ISO-8601 encoded UTC date string" → must end in Z).
 * `.strict()` makes the contract equal to our selection set: extra keys fail loudly.
 */

export const NumericId = z.string().regex(/^\d+$/, 'GraphQL ID expected as a numeric string');

/** Schema: "An ISO-8601 encoded UTC date string." — no offsets allowed. */
export const UtcDateTime = z.iso.datetime({ offset: false });

export const PageInfo = z
  .object({
    hasNextPage: z.boolean(),
    hasPreviousPage: z.boolean(),
    startCursor: z.string().nullable(),
    endCursor: z.string().nullable(),
  })
  .strict();

export const connectionOf = <T extends z.ZodType>(node: T) =>
  z
    .object({
      totalCount: z.number().int().nonnegative(),
      pageInfo: PageInfo,
      edges: z.array(z.object({ cursor: z.string().min(1), node }).strict()),
    })
    .strict();
