Feature: Search
  As a visitor
  I want to find a product by name
  So that I can open its page directly

  The header search box is a read-only trigger; typing happens in a spotlight overlay.
  Several unrelated products share the name "Notion", so the suggestion is pinned by tagline too.

  # E2
  Scenario: Searching by name suggests the product and opens its page
    Given I open the Product Hunt homepage
    When I search for "notion"
    Then the first search suggestion is "Notion" with tagline "The all-in-one workspace"
    When I choose the first search suggestion
    Then I land on "/products/notion" with the heading "Notion"

  # E3
  @security
  Scenario: Markup typed into search is treated as text, never rendered
    Given I open the Product Hunt homepage
    When I search for '<i id="qa-probe">qa-probe</i><b>x'
    Then the search box holds my text literally
    And no "qa-probe" element was injected into the page
    When I submit the search
    Then I am on the search results page for my text
    And no "qa-probe" element was injected into the page
