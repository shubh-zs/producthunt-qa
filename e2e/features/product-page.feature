Feature: From a launch to its product page
  As a visitor
  I want to open a launch from the leaderboard
  So that I can learn about the product behind it

  A leaderboard card shows the LAUNCH (e.g. "Claude Saved Logins") but links to the
  PRODUCT page (heading "Claude by Anthropic"). The page must still show that launch.

  # E4
  Scenario: Opening yesterday's top launch shows it on its product page
    Given I open the Product Hunt homepage
    When I open the top launch from "Yesterday's Top Products"
    Then I am on that launch's product page
    And the product page shows the launch name and tagline from the card
    And the product page declares itself as the canonical URL
    And the "Visit website" link opens an external site in a new tab safely
