@smoke
Feature: Homepage launch feed
  As a visitor
  I want to see what launched today
  So that I can discover new products

  # E1
  Scenario: Today's launches are listed with votable products
    Given I open the Product Hunt homepage
    Then I see the "Top Products Launching Today" section
    And today's section lists at least 1 product with a vote button
    And the page raised no uncaught JavaScript errors
