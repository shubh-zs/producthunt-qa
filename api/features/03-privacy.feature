@api @privacy
Feature: API-03 Privacy redaction contract
  Schema: "Most fields are only available for the currently-accessing user, otherwise they
  are redacted to protect users' privacy." Whatever the policy is, it must be the same on
  every route to a User. Otherwise it's bypassable, and bulk collection is trivial (A-01).
  Steps never print real names or ids: assertion messages withhold the values.

  Background:
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"

  @known-bug @A-01
  Scenario: A person is redacted the same way however they are reached
    When I fetch the hunter of the frozen day's top featured launch through the post and directly by username
    Then the direct lookup is redacted
    And known bug "A-01" is expected to fail the next check
    And the post route returns the same redacted identity as the direct lookup

  @known-bug @A-06
  Scenario: Two different redacted people keep two different identities
    When I look up the users "shailender_aggarwal" and "shubh_aggarwal" directly
    Then both are redacted
    And known bug "A-06" is expected to fail the next check
    And their ids are different

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  # Bugs cluster: if the hunter route leaks, check the makers route too.
  @extended @known-bug @A-01
  Scenario: A launch's makers are redacted the same way as a direct lookup
    When I fetch the first visible maker of the frozen day's top featured launches and look them up directly
    Then the direct lookup is redacted
    And known bug "A-01" is expected to fail the next check
    And the post route returns the same redacted identity as the direct lookup
