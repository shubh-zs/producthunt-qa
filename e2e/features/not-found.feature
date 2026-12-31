Feature: Unknown pages
  As a visitor following a broken or mistyped link
  I want a clear "not found" page with a way back
  So that I am not stuck, and search engines don't index dead pages

  # E7
  Scenario: An unknown product URL returns a real 404 with a way back
    When I open "/products/qa-no-such-product-zz9"
    Then the server responds with HTTP 404
    And I see the heading "We seem to have lost this page"
    And there is a link back to the homepage
