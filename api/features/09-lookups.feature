@api @lookups @extended
Feature: API-09 Single-object lookups
  post(id:, slug:), topic(id:, slug:) and comment(id:) are how integrations deep-link to one
  object. The same object must come back identically by every key, and a lookup that can't
  be answered unambiguously must fail clearly instead of guessing.

  Background:
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"

  Scenario: A launch is identical whether fetched by id, by slug or from a list
    When I fetch the frozen day's top featured launch by id, by slug and from the list
    Then all three versions of the launch are identical

  Scenario: A topic is identical whether fetched by slug or by id
    When I fetch the topic "artificial-intelligence" by slug and then by its id
    Then both versions of the topic are identical

  Scenario: Unknown ids and slugs return null, not an error
    When I send the query:
      """graphql
      { byId: post(id: "999999999999") { id } bySlug: post(slug: "qa-no-such-launch-zz9") { id } topic(slug: "qa-no-such-topic-zz9") { id } }
      """
    Then there are no GraphQL errors
    And "byId" is null
    And "bySlug" is null
    And "topic" is null

  # F-22: both arguments are optional in the schema. Today the id silently wins over a
  # conflicting slug, and no arguments at all returns null, indistinguishable from "not found".
  @known-bug @F-22
  Scenario: A lookup whose id and slug point at two different launches is refused
    When I look up a launch with the top launch's id and the second launch's slug
    Then known bug "F-22" is expected to fail the next check
    And the lookup is refused with an error

  @known-bug @F-22
  Scenario: A lookup with neither an id nor a slug is refused
    When I send the query:
      """graphql
      { post { id } }
      """
    Then known bug "F-22" is expected to fail the next check
    And the lookup is refused with an error

  Scenario: A comment lookup without its required id is rejected by validation
    When I send the query:
      """text
      { comment { id } }
      """
    Then the lookup is refused with an error
