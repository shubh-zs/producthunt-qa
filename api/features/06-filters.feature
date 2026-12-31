@api @filters
Feature: API-06 Filters and date windows
  Filters must actually exclude what they say they exclude: a pass on data that can't
  discriminate proves nothing. Product Hunt's day runs midnight to midnight Pacific; the
  schema says posts "posted before" / "posted after" the given time.

  Background:
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"

  @known-bug @F-16
  Scenario: A day's window doesn't include launches from the next day
    When I request the newest launch in a window ending exactly at the next day's midnight
    Then known bug "F-16" is expected to fail the next check
    And that launch was created before the next day's midnight

  # false ≠ absent: "featured: false" must select the NON-featured launches only.
  @known-bug @F-19
  Scenario: "featured: true" and "featured: false" split the day into parts that add up
    When I count the frozen day's launches with featured true, false and unset
    Then both the featured and the non-featured parts are non-empty
    And known bug "F-19" is expected to fail the next check
    And no launch returned for "featured: false" is featured
    And featured true plus featured false equals the unset count

  Scenario: A topic filter keeps only launches with that topic, and does exclude others
    When I request the frozen day's featured launches in topic "artificial-intelligence"
    Then every launch returned has the topic "artificial-intelligence"
    And there are fewer of them than the day's featured launches in total

  Scenario: An unknown topic returns an empty list, not an error
    When I count the frozen day's launches in topic "qa-no-such-topic-zz9"
    Then there are no GraphQL errors
    And the count is 0

  Scenario: A Pacific-offset time and its UTC equivalent select the same launches
    When I count the frozen day's launches with Pacific-offset and with UTC times
    Then both counts are equal

  Scenario: Without a start date, results are limited to the last month (documented default)
    When I count launches posted before "2025-01-01T00:00:00Z" with and without a start date
    Then without a start date the count is 0
    And with an explicit start date the count is greater than 0

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  @extended
  Scenario: "featured: null" behaves exactly like leaving the filter out (null vs absent)
    When I count the frozen day's launches with featured null and with featured unset
    Then featured null and featured unset give the same count

  @extended
  Scenario: A window whose start is after its end returns nothing, without an error
    When I count launches in a window that starts at the next day's midnight and ends at the frozen day's start
    Then there are no GraphQL errors
    And the count is 0

  @extended
  Scenario: Combining a topic with "featured" narrows the result (AND, not OR)
    When I count the frozen day's launches in topic "artificial-intelligence" with and without featured
    Then the combined count is no larger than either filter alone

  # F-24: the API's own "website" values are /r/ redirects; filtering by one returns
  # unrelated launches and not the launch itself, so the API's data can't be round-tripped.
  @extended @known-bug @F-24
  Scenario: The url filter finds a launch by the website URL the API itself returns
    When I look up the frozen day's top featured launch by its own website URL
    Then known bug "F-24" is expected to fail the next check
    And that launch is among the results

  @extended @security
  Scenario: Topic search treats "%" literally, not as a SQL wildcard
    When I search topics for "%" and for "qa-no-such-topic-zz9"
    Then the wildcard search returns no more topics than the nonsense search
