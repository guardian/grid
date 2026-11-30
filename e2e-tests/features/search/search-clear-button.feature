Feature: Clearing the search with the clear button
  The clear button in the search box only appears when there is a search,
  and clicking it empties the search box so every image is shown again

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Scenario: The clear button is hidden when there is no search
    Given the search box is empty
    Then the clear search button should not be shown
  # Evidence: kahuna/public/js/search/query.html lines 16-23

  Scenario: The clear button appears when there is a search
    Given I open a search link with the query "cat"
    Then the clear search button should be shown
  # Evidence: kahuna/public/js/search/query.html lines 13-14, 16-23

  Scenario: Clearing empties the search box
    Given I open a search link with the query "cat"
    When I clear the search with the clear search button
    Then the search box should be empty
    And the clear search button should not be shown
  # Evidence: kahuna/public/js/search/query.html lines 13-14, 16-23
  # Evidence: kahuna/public/js/search/query.js lines 245-248, 516
  # Evidence: kahuna/public/js/search/structured-query/structured-query.js lines 79-81

  Scenario: Clearing removes the query from the page address
    Given I open a search link with the query "cat"
    When I clear the search with the clear search button
    Then the page address should not have a query
  # Evidence: kahuna/public/js/search/query.html lines 20
  # Evidence: kahuna/public/js/search/query.js lines 245-248, 315, 388-394, 627-629

  Scenario: Clearing removes filter chips as well as text
    Given I open a search link with the query "cat credit:Reuters"
    When I clear the search with the clear search button
    Then there should be exactly 0 filter chips
  # Evidence: kahuna/public/js/search/query.html lines 13-14, 20
  # Evidence: kahuna/public/js/search/query.js lines 245-248
  # Evidence: kahuna/public/js/search/structured-query/structured-query.js lines 79-81

  Scenario: Clearing unticks the organisation-owned checkbox
    Given the organisation-owned filter is configured
    And I open a search link with the organisation-owned filter chip
    When I clear the search with the clear search button
    Then the organisation-owned checkbox should not be ticked
  # Evidence: kahuna/public/js/search/query.html lines 20, 75-82
  # Evidence: kahuna/public/js/search/query.js lines 245-248
