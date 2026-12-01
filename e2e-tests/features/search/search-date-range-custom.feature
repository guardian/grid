@todo
Feature: Date range filter custom dates
  The From and To calendars in the date range filter let me pick my own start
  and end dates, clear them, or cancel without changing the search

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Scenario: Filtering with a custom start and end date sets the whole-day range
    Given the date range options are open
    When I pick 10 days ago as the start date and 3 days ago as the end date
    And I apply the date range filter
    Then the page address should have a "since" date at the start of 10 days ago
    And the page address should have an "until" date at the end of 3 days ago
    And the date range summary should read "{10 days ago} to {3 days ago}"
    And the date range options should not be shown
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 11-13, 57-79, 87-93
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 23-49, 149-157, 164-170, 183
  # Evidence: kahuna/public/js/search/query.js lines 679-690

  Scenario: Filtering with only a start date leaves the range open-ended
    Given the date range options are open
    When I pick 10 days ago as the start date
    And I apply the date range filter
    Then the page address should have a "since" date at the start of 10 days ago
    And the page address should not have an "until" date
    And the date range summary should read "from {10 days ago}"
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 11-13
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 28-30, 149-157, 164-170

  Scenario: Filtering with only an end date shows the range up to that date
    Given the date range options are open
    When I pick today as the end date
    And I apply the date range filter
    Then the page address should not have a "since" date
    And the page address should have an "until" date at the end of today
    And the date range summary should read "anytime to {today}"
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 11-13
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 23-30, 149-157, 164-170

  Scenario: Without a start date, end dates before today can't be picked
    Given the date range options are open
    Then 3 days ago should not be available in the To calendar
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 102-111, 113-118

  Scenario: Custom dates use the chosen date field
    Given the date range options are open
    When I choose the "Last modified" date field
    And I pick 10 days ago as the start date and 3 days ago as the end date
    And I apply the date range filter
    Then the page address should have the date field "modified"
    And the page address should have a "modifiedSince" date at the start of 10 days ago
    And the page address should have a "modifiedUntil" date at the end of 3 days ago
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 35-39
  # Evidence: kahuna/public/js/search/query.js lines 679-690

  Scenario: Days before the start date can't be picked as the end date
    Given the date range options are open
    When I pick 3 days ago as the start date
    Then 5 days ago should not be available in the To calendar
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 102-111, 113-118

  Scenario: Clearing the start date removes it from the filter
    Given I open a search link with a "since" date of 10 days ago
    And the date range options are open
    When I clear the From date
    And I apply the date range filter
    Then the page address should not have a date range
    And the date range summary should read "anytime"
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 62-66
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 149-152, 164-175, 185

  Scenario: Clearing the end date removes it from the filter
    Given I open a search link with a "since" date of 10 days ago and an "until" date of 3 days ago
    And the date range options are open
    When I clear the To date
    And I apply the date range filter
    Then the page address should not have an "until" date
    And the date range summary should read "from {10 days ago}"
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 73-77
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 154-157, 164-170, 177-180, 186

  Scenario: Cancelling discards the picked dates
    Given the date range options are open
    When I pick 10 days ago as the start date and 3 days ago as the end date
    And I cancel the date range options
    Then the page address should not have a date range
    And the date range summary should read "anytime"
    And the date range options should not be shown
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 82-86
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 137-147, 182

  Scenario: The calendars show the date range from a search link
    Given I open a search link with a "since" date of 10 days ago and an "until" date of 3 days ago
    When I open the date range options
    Then 10 days ago should be selected in the From calendar
    And 3 days ago should be selected in the To calendar
  # Evidence: kahuna/public/js/search/query.js lines 606-625
  # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 130, 137-147
