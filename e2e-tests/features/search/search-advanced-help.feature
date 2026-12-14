Feature: Advanced search help panel
  The ⓘ button next to the search box shows and hides a help panel that
  explains the search syntax with example filter chips

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Scenario: The advanced search help is hidden by default
    Then the advanced search help should not be shown
  # Evidence: kahuna/public/js/search/query.html lines 107

  Scenario: Clicking the advanced search help button shows the help
    When I click the advanced search help button
    Then the advanced search help should be shown
  # Evidence: kahuna/public/js/search/query.html lines 26-32, 107
  # Evidence: kahuna/public/js/search/syntax/syntax.js lines 10-19

  Scenario: Clicking the advanced search help button again hides the help
    Given the advanced search help is open
    When I click the advanced search help button
    Then the advanced search help should not be shown
  # Evidence: kahuna/public/js/search/query.html lines 26-32, 107

  Scenario: The close button in the help panel hides the help
    Given the advanced search help is open
    When I close the advanced search help with its close button
    Then the advanced search help should not be shown
  # Evidence: kahuna/public/js/search/syntax/syntax.html lines 2-5
  # Evidence: kahuna/public/js/search/query.html lines 107

  Scenario: The help panel explains each group of filters
    When I click the advanced search help button
    Then the advanced search help should have these sections:
      | How to filter by Credit, Copyright etc       |
      | How to filter by Description, Keywords etc   |
      | How to filter by Usage history               |
      | Other filters                                |
  # Evidence: kahuna/public/js/search/syntax/syntax.html lines 14, 59, 99, 138

  Scenario: The help panel shows example filter chips
    When I click the advanced search help button
    Then the advanced search help should show an example "credit" chip with "Reuters"
    And the advanced search help should show an example "uploader" chip with "jo.doe@guardian.co.uk"
  # Evidence: kahuna/public/js/search/syntax/syntax.html lines 20-27, 163-170
  # Evidence: kahuna/public/js/directives/gr-chip-example.js lines 6-24
  # Evidence: kahuna/public/js/search/syntax/syntax.js lines 15-17
  # Evidence: kahuna/public/js/strings.json lines 4
