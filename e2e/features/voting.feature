Feature: Voting requires an account
  Upvotes decide the daily ranking, so only signed-in members may cast them.

  Ethics: these scenarios vote on a PAST launch (yesterday's), and every vote request
  is aborted at the network layer and recorded, so the suite can never cast a vote or
  move a live leaderboard, even if the product let logged-out votes through.

  Background:
    Given I am a logged-out visitor
    And vote requests are blocked and recorded
    And I open the Product Hunt homepage

  # E5
  Scenario: A logged-out upvote asks the visitor to sign up and sends no vote
    When I upvote the top launch from "Yesterday's Top Products"
    Then I am asked to sign up to vote
    And no vote request left the browser

  # E6: known bug W-01. The expected failure is declared only AFTER the preconditions
  # pass, so a broken selector or missing modal is a real failure, never an "expected"
  # one (a scenario-level @fail tag can't tell the difference). When W-01 is fixed the
  # run turns red ("expected to fail, but passed"): remove the known-bug step then.
  @known-bug @W-01
  Scenario: Declining to sign up leaves the upvote uncast
    When I upvote the top launch from "Yesterday's Top Products"
    And I dismiss the sign-up prompt
    Then known bug "W-01" is expected to fail the next check
    And that launch is not shown as upvoted
    And its vote count is unchanged
