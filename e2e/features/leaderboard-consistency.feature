@api @ranking
Feature: The website and the API tell the same ranking story
  The leaderboard is the product. The homepage and the public API are two views of
  the same ranking and must agree: same launches, same order, same taglines, same votes.

  Uses yesterday (a closed Pacific-time day, so the ranking has settled), and a window
  ending 1 s before midnight, because the API's date bounds are inclusive (F-16).

  # E8
  Scenario: Yesterday's top launches on the homepage match the API ranking
    Given it is not within 10 minutes of the Pacific-time day boundary
    And I fetch yesterday's top 5 featured launches from the API
    When I open the Product Hunt homepage
    Then "Yesterday's Top Products" lists the same launches in the same order as the API
    And each launch shows the same tagline as the API
    And each launch's vote count matches the API within 3%
