@api @pagination
Feature: API-05 Relay pagination
  Every consumer that lists launches pages through them. Paging must never duplicate or
  skip items on data that doesn't change (a frozen past day), and bad arguments must be
  rejected cleanly, never with a server error.

  Background:
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"

  Scenario: Paging forward returns every featured launch of a frozen day exactly once
    When I page through the frozen day's featured launches 10 at a time
    Then no launch appears on more than one page
    And the number of launches collected equals the total count
    And the total count is the same on every page
    And the last page reports no next page

  Scenario Outline: Page sizes are validated, never crash the server: first = <first>
    When I request featured launches of the frozen day with first <first>
    Then the response is not a server error
    And the outcome is "<outcome>"

    Examples:
      | first | outcome       |
      | 1     | 1 launch      |
      | 0     | an empty page |

  # Relay spec: "If first is less than 0: throw an error". Product Hunt instead answers an
  # empty page that says hasNextPage: true with endCursor: null, so a client paging
  # "while hasNextPage" loops forever.
  @known-bug @F-21
  Scenario: A negative page size is rejected, not answered with "there is more"
    When I request featured launches of the frozen day with first -1
    Then the response is not a server error
    And known bug "F-21" is expected to fail the next check
    And the outcome is "a GraphQL error"

  Scenario: A garbage cursor is rejected cleanly, never with a server error
    When I request featured launches of the frozen day after the cursor "not-a-cursor"
    Then the response is not a server error

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  @extended
  Scenario: Paging backward returns the same launches as paging forward
    When I page through the frozen day's featured launches 15 at a time
    And I page backward through the frozen day's featured launches 15 at a time
    Then paging forward and backward collect the same launches
    And each forward page's start and end cursors are its first and last edges' cursors
