@api @ranking
Feature: API-07 Ranking integrity
  The leaderboard is the product. Schema: RANKING is the default order; latestScore is the
  "formula-weighted score driving the Post's ranking… Same value as votesCount". A closed
  day's ranking must be internally consistent and reproducible.

  Background:
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"

  Scenario: The day's ranking agrees with every launch's own rank and score
    When I request the frozen day's top 10 featured launches by RANKING
    Then their daily ranks are 1 to 10 in order
    And every launch's latest score equals its votes count
    And no launch ranks better for its week or month than for its own day

  Scenario Outline: Each sort order is honoured: <order>
    When I request the frozen day's top 10 featured launches by <order>
    Then they are sorted by "<field>" from highest to lowest

    Examples:
      | order       | field       |
      | VOTES       | votesCount  |
      | NEWEST      | createdAt   |
      | FEATURED_AT | featuredAt  |

  Scenario: The same ranking query returns the same order every time
    When I request the frozen day's top 10 featured launches by RANKING
    And I request the frozen day's top 10 featured launches by RANKING again
    Then both requests list the same launches in the same order

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  @extended
  Scenario: Without an order, launches come back in RANKING order (documented default)
    When I request the frozen day's top 10 featured launches with no order and by RANKING
    Then both lists name the same launches in the same order

  # D-18: the schema says latestScore "drives the Post's ranking" and equals votesCount. On a
  # closed day RANKING follows the frozen dailyRank instead: #11 has more votes (147) than #10 (138).
  @extended @known-bug @D-18
  Scenario: RANKING and VOTES agree, since latestScore drives the ranking and equals votesCount
    When I request the frozen day's top 10 featured launches by RANKING and by VOTES
    Then known bug "D-18" is expected to fail the next check
    And both lists name the same launches in the same order

  @extended
  Scenario: Topics ordered by followers are sorted by follower count
    When I request 20 topics ordered by followers
    Then the topics are sorted by "followersCount" from highest to lowest

  @extended
  Scenario: A launch's comments ordered by votes are sorted by votes
    When I request the 10 most-voted comments of the frozen day's top featured launch
    Then the comments are sorted by "votesCount" from highest to lowest
