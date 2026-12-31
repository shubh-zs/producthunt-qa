@api @auth
Feature: API-01 Authentication
  Docs: "Currently the API is only accessible with a provided access_token", sent as
  "Authorization: Bearer {token}". Rejections must be clear and standards-compliant, and a
  token must only ever travel in the Authorization header (RFC 6750 §5.3: no tokens in URLs).

  Scenario Outline: A request without a valid token is rejected: <case>
    Given I send the Authorization header "<header>"
    When I send the query:
      """graphql
      { posts(first: 1) { totalCount } }
      """
    Then the response status is 401
    And the response data is null
    And the first error code is "invalid_oauth_token"

    Examples:
      | case          | header                  |
      | no header     |                         |
      | empty bearer  | Bearer                  |
      | garbage token | Bearer not-a-real-token |
      | wrong scheme  | Basic dXNlcjpwYXNz      |

  @known-bug @F-17
  Scenario: A 401 tells standard OAuth clients why (WWW-Authenticate, RFC 6750 §3)
    Given I send the Authorization header "Bearer not-a-real-token"
    When I send the query:
      """graphql
      { posts(first: 1) { totalCount } }
      """
    Then the response status is 401
    And known bug "F-17" is expected to fail the next check
    And the response has the header "WWW-Authenticate"

  @known-bug @F-01
  Scenario: Error entries follow the GraphQL spec (every error has a "message")
    Given I send the Authorization header "Bearer not-a-real-token"
    When I send the query:
      """graphql
      { posts(first: 1) { totalCount } }
      """
    Then the response status is 401
    And known bug "F-01" is expected to fail the next check
    And every error has a "message"

  @known-bug @F-18 @security
  Scenario Outline: A valid token is refused anywhere but the Authorization header: <location>
    When I send the query with a valid client token in the <location>:
      """graphql
      { posts(first: 1) { totalCount } }
      """
    Then known bug "F-18" is expected to fail the next check
    And the response status is 401

    # The ?bearer_token= variant behaves the same (F-18). Omitted here to save rate-limit budget.
    Examples:
      | location                   |
      | access_token URL parameter |
      | access_token body field    |

  Scenario Outline: The token endpoint issues nothing for bad client credentials: <problem>
    When I request a client token with <problem>
    Then the response status is <status>
    And no access token is issued

    Examples:
      | problem                 | status |
      | a wrong client secret   | 401    |
      | no grant type           | 400    |
      | the password grant type | 400    |

  # ── Extended coverage: bun run test:api:extended (own rate-limit window) ──────────

  @extended @security
  Scenario: A token response tells caches not to store it (RFC 6749 §5.1: Cache-Control no-store)
    When I request a client token with valid credentials
    Then the response status is 200
    And an access token is issued
    And the response header "Cache-Control" contains "no-store"

  @extended
  Scenario: The token endpoint accepts a form-encoded body, as its own PKCE docs show
    When I request a client token with a form-encoded body
    Then the response status is 200
    And an access token is issued

  @extended
  Scenario: The "Bearer" scheme name is case-insensitive (RFC 7235 §2.1)
    Given I send my client token with the scheme "bearer"
    When I send the query:
      """graphql
      { posts(first: 1) { totalCount } }
      """
    Then the response status is 200
    And there are no GraphQL errors
