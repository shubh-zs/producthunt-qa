@auth @local-only
Feature: Session lifecycle (logged in, local only)
  Needs a saved login in .auth/user.json (gitignored; see README → "Logged-in checks").
  Without it the scenario skips itself, so CI and reviewers without an account are unaffected.
  This sits outside the brief's 8 CI scenarios: a real OAuth login can't run in CI.

  # E9: known bug A-03
  @known-bug @A-03
  Scenario: Logging out ends the session, not just this browser's copy of it
    Given I am logged in with the saved session
    And I keep a copy of my session cookies
    When I log out
    Then the site shows me as logged out
    And known bug "A-03" is expected to fail the next check
    And my copied session no longer logs in
