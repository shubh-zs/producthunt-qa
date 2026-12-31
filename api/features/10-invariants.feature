@api @invariants @extended
Feature: API-10 Cross-field invariants
  Numbers and references that describe the same thing must agree. Drift between a stored
  counter and the real list, or between an id field and the object it points to, produces
  dashboards that are confidently wrong.

  Background:
    Given I am calling the API as client
    And the frozen launch day is "2026-12-16"

  # The "comments" connection lists TOP-LEVEL comments only; replies nest under each comment at
  # more than one level, and commentsCount counts every level (verified: 30 = 17 top-level +
  # 12 replies + 1 reply-to-a-reply). Undocumented, so both invariants are stated explicitly.
  Scenario: A launch's counters agree with each other
    When I request the counters of the frozen day's top 10 featured launches
    Then no launch lists more top-level comments and replies than its comment count
    And no launch has more maker replies than comments
    And every review rating is between 0 and 5, and 0 when there are no reviews

  Scenario: For a small thread, the comment count equals every comment in the tree
    When I count every comment, at every level, under the frozen day's top-10 launch with the fewest comments
    Then its comment count equals the comments in its tree

  # If the hunter is redacted but userId isn't, the redaction leaks through the id (H-04).
  Scenario: A launch's references and timestamps agree with each other
    When I request the counters of the frozen day's top 10 featured launches
    Then every launch's userId is its hunter's id
    And no launch was featured before it was created

  # F-23: postsCount is higher than the posts you can list, in 3 of 3 topics checked
  # (AI −11.8%, developer-tools −10.7%, iOS −5.5%): a stored counter that has drifted.
  @known-bug @F-23
  Scenario: A topic's post count agrees with filtering all-time posts by that topic
    When I compare the post count of topic "artificial-intelligence" with filtering all-time posts by it
    Then known bug "F-23" is expected to fail the next check
    And the two counts are equal
