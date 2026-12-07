Feature: Sort control in the classic search layout
  In the classic layout the sort control sits next to the search filters. It
  changes the order of the results, switches to collection order when I search
  a collection, and is hidden while AI search is on

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Rule: The sort control is hidden during AI search

    Scenario: Turning on AI search hides the sort control
      Given AI search is enabled
      When I tick the "AI search" checkbox
      Then the sort control should not be shown
    # Evidence: kahuna/public/js/search/query.html lines 2-10, 99-103
    # Evidence: kahuna/public/js/search/query.js lines 120-127, 656-677

    Scenario: Turning off AI search shows the sort control again
      Given AI search is enabled
      And I have ticked the "AI search" checkbox
      When I untick the "AI search" checkbox
      Then the sort control should be shown
    # Evidence: kahuna/public/js/search/query.html lines 2-10, 99-103
    # Evidence: kahuna/public/js/search/query.js lines 656-677

  Rule: Choosing a sort order changes the order of the results

    Scenario: A first search is sorted by upload date, newest first
      Then the sort order should be "Upload date (new to old)"
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control.tsx lines 21-32
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control-config.ts lines 9-15, 42
    # Evidence: kahuna/public/js/components/gr-sort-control/base-sort-control.tsx lines 177-186

    Scenario: Choosing a different sort order reorders the results
      Given images are dated 2 days ago and 20 days ago by "Upload time"
      And I am searching only those images
      When I choose the "Upload date (old to new)" sort order
      Then the sort order should be "Upload date (old to new)"
      And the page address should sort by "oldest"
      And the image dated 20 days ago should be shown first
    # Evidence: kahuna/public/js/components/gr-sort-control/base-sort-control.tsx lines 169-175, 193-211
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control.tsx lines 51-54
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control-config.ts lines 3-7, 16-21
    # Evidence: kahuna/public/js/search/query.js lines 420-426

    Scenario: A search link with a sort order shows that sort order
      Given I open a search link sorted by "oldest"
      Then the sort order should be "Upload date (old to new)"
    # Evidence: kahuna/public/js/search/query.js lines 72-74, 428-446
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control.tsx lines 21-49

    Scenario: Clicking the logo puts the sort order back to the default
      Given I have chosen the "Upload date (old to new)" sort order
      When I click the logo
      Then the sort order should be "Upload date (new to old)"
      And the page address should not have a sort order
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control.tsx lines 57-61
    # Evidence: kahuna/public/js/search/query.js lines 420-426

  # Collections are searched from the Collections panel. Typing ~"..." into the search box
  # escapes the quotes (~"\"...\""), which the sort control doesn't recognise as a collection.
  Rule: Searching a collection switches to collection order

    Scenario: The collection sort order is offered while searching a collection
      Given I open a search link with the query '~"e2e-batch"'
      When I open the sort options
      Then the sort options should include "Added to collection (new to old)"
    # Evidence: kahuna/public/js/components/gr-sort-control/base-sort-control.tsx lines 193-211
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control.tsx lines 19-32, 45-49

    Scenario: The collection sort order is not offered when not searching a collection
      When I open the sort options
      Then the sort options should not include "Added to collection (new to old)"
    # Evidence: kahuna/public/js/components/gr-sort-control/base-sort-control.tsx lines 193-211
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control-config.ts lines 34-39

    Scenario: Searching a collection switches to the collection sort order
      When I search the "e2e-batch" collection from the collections panel
      Then the sort order should be "Added to collection (new to old)"
      And the page address should sort by "dateAddedToCollection"
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel-node.html lines 29-34
    # Evidence: kahuna/public/js/search/query.js lines 250-252, 315-325, 374-386
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control.tsx lines 63-75
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control-config.ts lines 34-39, 43


  # The permissions filter layout reverts a date taken sort to the default when the query has
  # no "has:dateTaken" filter, but that check only runs when usePermissionsFilter is on
  # (kahuna/public/js/search/query.js lines 328-339), so the classic layout keeps the sort.
  Rule: A date taken sort is kept in the classic layout

    Scenario: Sorting by date taken without a "has:dateTaken" filter keeps the date taken sort
      Given I have searched for "cat"
      When I choose the "Taken date (new to old)" sort order
      Then the sort order should be "Taken date (new to old)"
      And the page address should sort by "-taken"
      And the page address should have the query "cat"
    # Evidence: kahuna/public/js/search/query.js lines 315-339, 386-395, 420-426
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-sort-control-config.ts lines 3-7, 22-27, 44-46
