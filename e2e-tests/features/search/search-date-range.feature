Feature: Date range filter
  The date range filter in the search filters lets me limit results to images
  from a preset period or between my own start and end dates, measured by upload
  time, date taken or last modified, and keeps the page address and the filter
  summary in step

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Rule: The date range summary opens the date range options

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

    Scenario: The date range filter is in the second top bar in the permissions filter layout
      Given the permissions filter layout is enabled
      When I open the search filters in the second top bar
      Then the date range summary should read "anytime"
    # Evidence: kahuna/public/js/search/view.html lines 23-25
    # Evidence: kahuna/public/js/components/gr-search-wrapper/gr-search-wrapper.html lines 5-25
    # Evidence: kahuna/public/js/search/query.html lines 34

  Rule: Presets filter from the start of a period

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

  Rule: Custom dates filter over whole days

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

  Rule: The To calendar only offers days that make a valid range

    Scenario: Days before the start date can't be picked as the end date
      Given the date range options are open
      When I pick 3 days ago as the start date
      Then 5 days ago should not be available in the To calendar
    # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 102-111, 113-118

    Scenario: Without a start date, end dates before today can't be picked
      Given the date range options are open
      Then 3 days ago should not be available in the To calendar
    # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 102-111, 113-118

  Rule: The date field chooses which date the range applies to

    Scenario: The date field options default to upload time
      When I open the date range options
      Then the date field options should be "Upload time", "Date taken" and "Last modified"
      And the "Upload time" date field should be selected
    # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 23-42
    # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 32
    # Evidence: kahuna/public/js/search/query.js lines 541-545, 620-623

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

  Rule: Cancelling leaves the search unchanged

    Scenario: Cancelling discards the picked dates and date field
      Given the date range options are open
      When I choose the "Date taken" date field
      And I pick 10 days ago as the start date and 3 days ago as the end date
      And I cancel the date range options
      And I open the date range options
      Then the "Upload time" date field should be selected
      And the page address should not have a date range
      And the date range summary should read "anytime"
    # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 27-39, 81-86
    # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.js lines 32, 137-147, 182

  Rule: The page address and browser history drive the date range

    Scenario: The calendars and summary show the date range from a search link
      Given I open a search link with a "since" date of 10 days ago and an "until" date of 3 days ago
      When I open the date range options
      Then 10 days ago should be selected in the From calendar
      And 3 days ago should be selected in the To calendar
      And the date range summary should read "{10 days ago} to {3 days ago}"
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
