@api @contract
Feature: API-04 Schema contract and breaking changes
  Third-party integrations break silently when a public API changes shape. The committed
  schema snapshot is the contract: removals, type changes and new non-null requirements
  must be deliberate.

  Scenario: The live schema has no breaking changes against the committed snapshot
    Given I am calling the API as client
    When I introspect the live schema
    Then it has no breaking changes compared with "schema/schema.graphql"

  # Sends no request, so it also runs in CI without secrets (fork pull requests).
  @offline
  Scenario: Every GraphQL document in this suite is valid against the schema
    Then every GraphQL document in the suite validates against "schema/schema.graphql"

  Scenario: Launches honour their contract: types, nullability, UTC timestamps, string IDs
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"
    When I request 5 featured launches of the frozen day
    Then the response matches the "PostsPage" contract

  Scenario: A connection's "nodes" list mirrors its "edges"
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"
    When I send the query:
      """graphql
      { posts(featured: true, postedAfter: "{{dayStart}}", postedBefore: "{{dayEnd}}", first: 5) { edges { node { id } } nodes { id } } }
      """
    Then there are no GraphQL errors
    And the "posts" edges and nodes list the same items in the same order

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  @extended
  Scenario: Topics honour their contract: non-null descriptions, slugs and counts
    Given I am calling the API as client
    When I request 20 topics ordered by followers
    Then the response matches the "TopicsPage" contract

  @extended
  Scenario: Comments honour their contract: HTML body, counts, UTC timestamps
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"
    When I request the 10 most-voted comments of the frozen day's top featured launch
    Then the response matches the "CommentsPage" contract
