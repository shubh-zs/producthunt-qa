@api @errors
Feature: API-08 Errors, input limits and the rate-limit contract
  Bad input is a client error with a clear message, never a server error or a leak of
  internals. Docs: 6,250 complexity points per 15 minutes, and "each API response includes
  3 rate limit headers". The suite never drains the budget to provoke a 429.

  Scenario Outline: A malformed request gets a clear rejection, never a server error: <case>
    Given I am calling the API as client
    When I send the malformed request "<case>"
    Then the response is not a server error
    And the outcome is "<outcome>"
    And no error message reveals server internals

    Examples:
      | case                  | outcome           |
      | GraphQL syntax error  | a GraphQL error   |
      | unknown field         | a GraphQL error   |
      | invalid enum value    | a GraphQL error   |
      | wrong variable type   | a GraphQL error   |
      | broken JSON body      | a client error    |
      | empty body            | a client error    |
      | 10,000-character slug | no crash          |

  # Bugs cluster: the same input crashes every text argument tried, so this is systemic.
  @known-bug @F-20
  Scenario Outline: A null byte in a text argument is rejected cleanly, not a server crash: <argument>
    Given I am calling the API as client
    When I send a null byte in the <argument>
    Then known bug "F-20" is expected to fail the next check
    And the response is not a server error

    Examples:
      | argument     |
      | post slug    |
      | username     |
      | topic filter |
      | topic search |

  Scenario: Successful responses report the rate-limit budget, and it goes down
    Given I am calling the API as client
    When I send 2 small queries in a row
    Then every response has numeric rate-limit headers
    And the reset is at most 900 seconds away
    And the second response reports less remaining budget than the first

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  @extended @security
  Scenario: A mutation sent over GET is refused before it runs (no state changes over GET)
    Given I am calling the API as client
    When I send a mutation over GET
    Then the mutation was refused before it ran

  @extended @security
  Scenario: A JSON body labelled text/plain is refused (no CORS "simple request" route)
    Given I am calling the API as client
    When I send a valid query with the content type "text/plain"
    Then the request is refused

  @extended @security
  Scenario: An untrusted origin is not granted credentialed cross-origin access
    Given I am calling the API as client
    When I send a query from the origin "https://qa-untrusted.example"
    Then the response does not grant that origin credentialed access

  @extended @security
  Scenario: A query nested 10 levels deep is rejected before it runs (depth or complexity limit)
    Given I am calling the API as client
    When I send a query nested 10 levels deep
    Then the query is rejected for its depth or complexity

  @extended
  Scenario: Several operations batched into one request never crash the server
    Given I am calling the API as client
    When I send two queries batched in one request
    Then the response is not a server error

  # D-12: measured 100 points per request whatever its size (light, light, heavy, light → 100 each).
  @extended @known-bug @D-12
  Scenario: A heavier query costs more budget than a light one (docs: complexity "based on the fields requested")
    Given I am calling the API as client
    When I send a light, a light, a heavy and a light query in a row
    Then known bug "D-12" is expected to fail the next check
    And the heavy query cost more points than a light one
