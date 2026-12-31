/**
 * Operation documents. Each document has a matching zod contract in api/contracts/.
 * Documents are validated against schema/schema.graphql by API-02.
 */

export const POST_CORE_FRAGMENT = /* GraphQL */ `
  fragment PostCore on Post {
    id
    name
    slug
    tagline
    votesCount
    latestScore
    commentsCount
    createdAt
    featuredAt
    dailyRank
    url
    userId
  }
`;

export const POSTS_PAGE = /* GraphQL */ `
  query PostsPage(
    $postedAfter: DateTime
    $postedBefore: DateTime
    $first: Int
    $after: String
    $last: Int
    $before: String
    $order: PostsOrder
    $featured: Boolean
    $topic: String
  ) {
    posts(
      postedAfter: $postedAfter
      postedBefore: $postedBefore
      first: $first
      after: $after
      last: $last
      before: $before
      order: $order
      featured: $featured
      topic: $topic
    ) {
      totalCount
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        cursor
        node {
          ...PostCore
        }
      }
    }
  }
  ${POST_CORE_FRAGMENT}
`;

export interface PostsPageVars {
  postedAfter?: string;
  postedBefore?: string;
  first?: number;
  after?: string;
  last?: number;
  before?: string;
  order?: 'FEATURED_AT' | 'NEWEST' | 'RANKING' | 'VOTES';
  featured?: boolean;
  topic?: string;
}
