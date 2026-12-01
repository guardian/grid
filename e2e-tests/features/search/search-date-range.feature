@todo
Feature: Date range filter presets and date field
  The date range filter in the search filters lets me limit results to images
  from a preset period, measured by upload time, date taken or last modified,
  and keeps the page address and the filter summary in step

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Scenario: The date range filter shows "anytime" when no dates are set
    When I open the search filters
    Then the date range summary should read "anytime"
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 9-14
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 23-33, 74
  # Evidence: kahuna/public/js/search/query.html lines 35-40, 85-95

  Scenario: Clicking the date range summary opens the date range options
    Given I have opened the search filters
    When I click the date range summary
    Then the date range options should be shown
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 1-7, 22

  Scenario: Clicking the date range summary again hides the date range options
    Given the date range options are open
    When I click the date range summary
    Then the date range options should not be shown
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 1-7, 22

  Scenario: The date field options default to upload time
    When I open the date range options
    Then the date field options should be "Upload time", "Date taken" and "Last modified"
    And the "Upload time" date field should be selected
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 23-42
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 32
  # Evidence: kahuna/public/js/search/query.js lines 541-545, 620-623

  Scenario: The date range options offer the preset periods
    When I open the date range options
    Then the date range presets should be:
      | Anytime       |
      | Today         |
      | Past 24 hours |
      | Past week     |
      | Past 6 months |
      | Past year     |
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 44-54
  # Evidence: kahuna/public/js/search/query.js lines 532-539

  Scenario Outline: Choosing a preset filters by upload time from the start of that period
    Given the date range options are open
    When I choose the "<preset>" date range preset
    Then the page address should have a "since" date of <since>
    And the date range summary should read "from {<since>}"
    And the date range options should not be shown
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 11-13, 46-53
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 23-49, 137-147, 159-162
  # Evidence: kahuna/public/js/search/query.js lines 520-524, 532-539, 679-690

    # title-format: The "<preset>" preset filters uploads since <since>
    Examples:
      | preset        | since        |
      | Today         | today        |
      | Past 24 hours | 24 hours ago |
      | Past week     | 7 days ago   |
      | Past 6 months | 6 months ago |
      | Past year     | 1 year ago   |

  Scenario: Choosing a preset runs a search limited to that period
    Given the date range options are open
    When I choose the "Past week" date range preset
    Then a search should be run for images uploaded since 7 days ago
  # Evidence: kahuna/public/js/search/query.js lines 679-690
  # Evidence: kahuna/public/js/search/index.js lines 170-182
  # Evidence: kahuna/public/js/search/results.js lines 600-601, 614-626
  # Evidence: kahuna/public/js/services/api/media-api.js lines 41-56

  Scenario: Choosing "Anytime" removes the date range
    Given I open a search link with a "since" date of 7 days ago
    And the date range options are open
    When I choose the "Anytime" date range preset
    Then the page address should not have a date range
    And the date range summary should read "anytime"
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 14-16, 23-26, 159-162
  # Evidence: kahuna/public/js/search/query.js lines 533, 679-690

  Scenario Outline: Choosing a preset with another date field filters by that field
    Given the date range options are open
    When I choose the "<field>" date field
    And I choose the "Past week" date range preset
    Then the page address should have the date field "<dateField>"
    And the page address should have a "<sinceParam>" date of 7 days ago
    And the page address should not have a "since" date
    And the date range summary should read "<dateField> from {7 days ago}"
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 9-14, 27-39
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 35-39, 45-49
  # Evidence: kahuna/public/js/search/query.js lines 541-545, 679-690

    # title-format: The "<field>" date field filters by <sinceParam>
    Examples:
      | field         | dateField | sinceParam    |
      | Date taken    | taken     | takenSince    |
      | Last modified | modified  | modifiedSince |

  Scenario: Cancelling after changing the date field keeps the previous field
    Given the date range options are open
    When I choose the "Date taken" date field
    And I cancel the date range options
    And I open the date range options
    Then the "Upload time" date field should be selected
    And the page address should not have a date range
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 27-39, 81-86
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 32, 137-147, 182

  Scenario: Opening a link with a date range shows it in the summary
    When I open a search link with a "since" date of 7 days ago
    And I open the search filters
    Then the date range summary should read "from {7 days ago}"
  # Evidence: kahuna/public/js/search/query.js lines 606-625
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 130, 137-147

  Scenario: Opening a link with a date taken range selects the date taken field
    When I open a search link with a "takenSince" date of 7 days ago and the date field "taken"
    And I open the date range options
    Then the "Date taken" date field should be selected
    And the date range summary should read "taken from {7 days ago}"
  # Evidence: kahuna/public/js/search/query.js lines 606-613
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 23-33, 130, 137-147

  Scenario: Going back after choosing a preset restores the previous date range
    Given the date range options are open
    And I have chosen the "Past week" date range preset
    When I go back in the browser
    Then the page address should not have a date range
    And the date range summary should read "anytime"
  # Evidence: kahuna/public/js/search/query.js lines 606-625
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 125-130, 137-147

  Scenario: The date range filter is in the second top bar in the permissions filter layout
    Given the permissions filter layout is enabled
    When I open the search filters in the second top bar
    Then the date range summary should read "anytime"
  # Evidence: kahuna/public/js/search/view.html lines 23-25
  # Evidence: kahuna/public/js/components/gr-search-wrapper/gr-search-wrapper.html lines 5-25
  # Evidence: kahuna/public/js/search/query.html lines 34
