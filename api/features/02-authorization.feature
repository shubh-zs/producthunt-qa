@api @authz
Feature: API-02 Authorization and write scope
  Docs: client tokens "limit you to public endpoints that don't require user context";
  user-level fields return "default values (false, nil in most cases)"; write access needs
  Product Hunt's approval and the "write" scope.

  Scenario: A client-only token has no user context, and gets defaults rather than errors
    Given I am calling the API as client
    When I send the query:
      """graphql
      { viewer { user { id } } posts(first: 1) { edges { node { isVoted } } } }
      """
    Then there are no GraphQL errors
    And "viewer" is null
    And "posts.edges[0].node.isVoted" is false

  @requires-developer-token
  Scenario: A developer token acts as the account that owns it
    Given I am calling the API as developer
    When I send the query:
      """graphql
      { viewer { user { id isViewer } } }
      """
    Then there are no GraphQL errors
    And "viewer.user.isViewer" is true
    And "viewer.user.id" is not "0"

  @requires-developer-token
  Scenario Outline: Writes are refused without an approved write scope: <identity> token
    Given I know my own user id
    And I am calling the API as <identity>
    When I send the query:
      """graphql
      mutation { userFollow(input: { userId: "{{myUserId}}" }) { node { id } errors { field message } } }
      """
    Then "userFollow.node" is null
    And "userFollow.errors[0].field" is "base"

    Examples:
      | identity  |
      | client    |
      | developer |

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  @extended
  Scenario: A client token gets "false" for every viewer-specific flag, never an error
    Given I am calling the API as client
    When I send the query:
      """graphql
      { posts(first: 1) { edges { node { isVoted isCollected } } } topics(first: 1) { edges { node { isFollowing } } } }
      """
    Then there are no GraphQL errors
    And "posts.edges[0].node.isVoted" is false
    And "posts.edges[0].node.isCollected" is false
    And "topics.edges[0].node.isFollowing" is false

  @extended @requires-developer-token
  Scenario: Undoing a follow is refused too without an approved write scope
    Given I know my own user id
    And I am calling the API as developer
    When I send the query:
      """graphql
      mutation { userFollowUndo(input: { userId: "{{myUserId}}" }) { node { id } errors { field message } } }
      """
    Then "userFollowUndo.node" is null
    And "userFollowUndo.errors[0].field" is "base"
