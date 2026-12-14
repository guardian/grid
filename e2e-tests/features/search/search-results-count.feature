Feature: Search results summary
  The results toolbar summarises the current search: how many images match,
  how many new images have arrived since the search was run, and ticker
  badges counting notable subsets of the results that can be filtered to

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  # Each scenario's "results-summary" images get a description term unique to that scenario,
  # so images other scenarios seed in parallel can't change its counts.

  Scenario: A search shows how many images match
    Given 3 images described as "results-summary" have been uploaded
    When I open a search link for the "results-summary" images
    Then the results summary should read "3 matches"
  # Evidence: kahuna/public/js/search/results.html lines 22-23, 29
  # Evidence: kahuna/public/js/search/results.js lines 260-261, 343-355

  Scenario: Large match counts are shown with thousands separators
    Given every search matches 12345 images
    When I open a search link for the "results-summary" images
    Then the results summary should read "12,345 matches"
  # Evidence: kahuna/public/js/search/results.html lines 29
  # Evidence: kahuna/public/js/main.js lines 422

  Scenario: An AI search shows how many of the matches are shown
    Given AI search is enabled
    And AI search ranks its matches as the best of 4000 images
    And 3 images described as "results-summary" have been uploaded
    When I open an AI search link for the "results-summary" images
    Then the results summary should read "Best 3 of 4,000 matches"
  # Evidence: kahuna/public/js/search/results.html lines 25-26
  # Evidence: kahuna/public/js/search/results.js lines 283-288, 324-334, 345-348

  Scenario: An AI search with only filters shows how many images the filters match
    Given AI search is enabled
    And AI search with only filters matches 750 images
    When I open an AI search link with the query "credit:Reuters"
    Then the results summary should read "750 matches"
  # Evidence: kahuna/public/js/search/results.html lines 25, 27
  # Evidence: kahuna/public/js/search/results.js lines 265-269
  # Evidence: media-api/app/controllers/MediaApi.scala lines 737-754

  @fake-clock
  Scenario: No new images badge is shown when nothing has arrived since the search
    Given I have searched for the "results-summary" images
    When the search checks for new images
    Then no new images badge should be shown
  # Evidence: kahuna/public/js/search/results.html lines 30
  # Evidence: kahuna/public/js/search/results.js lines 205, 418, 471-484

  @fake-clock
  Scenario: Images uploaded after the search are announced in a new images badge
    Given I have searched for the "results-summary" images
    And 2 images described as "results-summary" have been uploaded since the search
    When the search checks for new images
    Then the new images badge should read "2 new"
  # Evidence: kahuna/public/js/search/results.html lines 30-37
  # Evidence: kahuna/public/js/search/results.js lines 418, 471-484, 503-508

  @fake-clock
  Scenario: The new images badge tooltip says when the new images arrived since
    Given I have searched for the "results-summary" images
    And 2 images described as "results-summary" have been uploaded since the search
    And the search has checked for new images
    When I hover over the new images badge
    Then the new images badge tooltip should read "2 new images since a few seconds ago"
  # Evidence: kahuna/public/js/search/results.html lines 33-35
  # Evidence: kahuna/public/js/search/results.js lines 507
  # Evidence: kahuna/public/js/components/gr-tooltip/gr-tooltip.js lines 22-37

  @fake-clock
  Scenario: Choosing the new images badge reruns the search to include them
    Given I have searched for the "results-summary" images
    And 2 images described as "results-summary" have been uploaded since the search
    And the search has checked for new images
    When I choose the new images badge
    Then the results summary should read "2 matches"
    And no new images badge should be shown
  # Evidence: kahuna/public/js/search/results.html lines 31
  # Evidence: kahuna/public/js/search/results.js lines 517-525

  @fake-clock
  Scenario: An AI search never checks for new images
    Given AI search is enabled
    And AI search ranks its matches as the best of 4000 images
    And I have run an AI search for the "results-summary" images
    And 2 images described as "results-summary" have been uploaded since the search
    When the time for the next new images check has passed
    Then no check for new images should have been made
    And no new images badge should be shown
  # Evidence: kahuna/public/js/search/results.js lines 324-331, 471-474

  Scenario: A ticker badge counts the results that are GNM-owned
    Given 1 GNM-owned image described as "results-summary" has been uploaded
    And 2 agency images described as "results-summary" have been uploaded
    When I open a search link for the "results-summary" images
    Then the "GNM-owned" ticker badge should read "1 GNM-owned"
  # Evidence: kahuna/public/js/search/results.html lines 38-39, 46
  # Evidence: kahuna/public/js/search/results.js lines 263
  # Evidence: media-api/app/lib/elasticsearch/ElasticSearch.scala lines 51-58, 71-74, 440-461

  Scenario: A ticker badge is hidden when none of the results are in it
    Given 2 agency images described as "results-summary" have been uploaded
    When I open a search link for the "results-summary" images
    Then no "GNM-owned" ticker badge should be shown
  # Evidence: kahuna/public/js/search/results.html lines 38-39

  Scenario: A ticker badge is hidden when every result is in it
    Given 2 GNM-owned images described as "results-summary" have been uploaded
    When I open a search link for the "results-summary" images
    Then no "GNM-owned" ticker badge should be shown
  # Evidence: kahuna/public/js/search/results.html lines 38-39

  Scenario: Choosing a ticker badge adds its filter to the search
    Given 1 GNM-owned image described as "results-summary" has been uploaded
    And 2 agency images described as "results-summary" have been uploaded
    And I have searched for the "results-summary" images
    When I choose the "GNM-owned" ticker badge
    Then the search should be for the "results-summary" images and "is:GNM-owned"
    And the results summary should read "1 matches"
  # Evidence: kahuna/public/js/search/results.html lines 40
  # Evidence: kahuna/public/js/search/results.js lines 528-543

  Scenario: Choosing a ticker badge with an empty search searches for its filter alone
    Given 1 GNM-owned image described as "results-summary" has been uploaded
    And I have reloaded the image search page
    When I choose the "GNM-owned" ticker badge
    Then the search should be for "is:GNM-owned"
  # Evidence: kahuna/public/js/search/results.html lines 40
  # Evidence: kahuna/public/js/search/results.js lines 528-537

  Scenario: A ticker badge tooltip says when its count was last updated
    Given 1 GNM-owned image described as "results-summary" has been uploaded
    And 2 agency images described as "results-summary" have been uploaded
    And I have searched for the "results-summary" images
    When I hover over the "GNM-owned" ticker badge
    Then the "GNM-owned" ticker badge tooltip should read "last updated a few seconds ago"
    And the "GNM-owned" ticker badge tooltip should not show a breakdown
  # Evidence: kahuna/public/js/search/results.html lines 43-53
  # Evidence: kahuna/public/js/search/results.js lines 206, 508

  Scenario: The agency picks ticker tooltip breaks the count down by agency
    Given 2 agency picks from "Getty Images" described as "results-summary" have been uploaded
    And 1 agency pick from "Reuters" described as "results-summary" has been uploaded
    And 1 agency image described as "results-summary" has been uploaded
    And I have searched for the "results-summary" images
    When I hover over the "agency picks" ticker badge
    Then the "agency picks" ticker badge tooltip breakdown should read:
      | 2 | Getty Images |
      | 1 | Reuters      |
  # Evidence: kahuna/public/js/search/results.html lines 52-60
  # Evidence: media-api/app/lib/elasticsearch/ElasticSearch.scala lines 60-69, 446-461

  @fake-clock
  Scenario: Ticker badge counts grow as new images arrive
    Given 1 GNM-owned image described as "results-summary" has been uploaded
    And 2 agency images described as "results-summary" have been uploaded
    And I have searched for the "results-summary" images
    And 1 GNM-owned image described as "results-summary" has been uploaded since the search
    When the search checks for new images
    Then the "GNM-owned" ticker badge should read "2 GNM-owned"
  # Evidence: kahuna/public/js/search/results.html lines 38-39, 46
  # Evidence: kahuna/public/js/search/results.js lines 486-501
