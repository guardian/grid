Feature: Search controls in the permissions filter layout
  When the permissions filter layout is turned on, a second top bar holds the
  permission presets, the "Show payable images" toggle and the "My uploads"
  toggle in place of the classic layout's checkboxes and sort control

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Rule: Permission presets rewrite the query chips

    Scenario: The permissions selector starts on "All Permissions"
      Given the permissions filter layout is enabled
      Then the selected permission should be "All Permissions"
    # Evidence: kahuna/public/js/components/gr-search-wrapper/gr-search-wrapper.html lines 3
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 79-91, 235-241
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter-config.ts lines 38-44, 69-84
    # Evidence: dev/script/generate-config/service-config.js lines 173-176

    Scenario: The permissions selector offers "All Permissions" and "Chargeable"
      Given the permissions filter layout is enabled
      When I open the permissions selector
      Then the permission options should be "All Permissions" and "Chargeable"
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 237, 243-260
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter-config.ts lines 69-84

    Scenario: Choosing "Chargeable" adds the chargeable chip to my search
      Given the permissions filter layout is enabled
      And I have searched for "cats"
      When I choose the "Chargeable" permission
      Then the page address should have the query "cats category:chargeable"
      And the selected permission should be "Chargeable"
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 172-183
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter-util.ts lines 5-16
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter-config.ts lines 4, 86-101
    # Evidence: kahuna/public/js/search/query.js lines 454-460

    Scenario: Choosing "All Permissions" removes the chargeable chip and keeps my search text
      Given the permissions filter layout is enabled
      And I open a search link with the query "cats category:chargeable"
      When I choose the "All Permissions" permission
      Then the page address should have the query "cats"
      And the selected permission should be "All Permissions"
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 172-183
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter-util.ts lines 5-16
    # Evidence: kahuna/public/js/search/query.js lines 454-460

    Scenario: A search link with the chargeable chip selects "Chargeable"
      Given the permissions filter layout is enabled
      When I open a search link with the query "cats category:chargeable"
      Then the selected permission should be "Chargeable"
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 115-136, 160-162
    # Evidence: kahuna/public/js/search/query.js lines 494-518

    Scenario Outline: A permission option that <effect> turns "Show payable images" <state>
      Given I am signed in <permission> show paid permission
      And the permissions filter layout is enabled with permission options that set payable images
      When I choose the "<option>" permission
      Then the "Show payable images" toggle should be <state>
      And the page address should <address>
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 172-183
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter-config.ts lines 21-36, 56-67
    # Evidence: kahuna/app/views/main.scala.html lines 94-95
    # Evidence: kahuna/public/js/search/query.js lines 454-460

      # title-format: A permission option that <effect> turns "Show payable images" <state>
      Examples:
        | permission | option              | effect             | state | address                    |
        | without    | Payable             | shows paid images  | on    | include payable images     |
        | with       | Staff photographers | hides paid images  | off   | not include payable images |

  Rule: "Show payable images" follows my show paid permission until I change it

    Scenario Outline: On my first search "Show payable images" is <state> <permission> show paid permission
      Given I am signed in <permission> show paid permission
      When the permissions filter layout is enabled
      Then the "Show payable images" toggle should be <state>
      And the page address should <address>
    # Evidence: kahuna/public/js/search/query.js lines 94-95, 110-118, 716-726
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 164-170, 263-269
    # Evidence: e2e-tests/fixtures/permissions/permissions.json lines 94-105

      # title-format: On my first search "Show payable images" is <state> <permission> show paid permission
      Examples:
        | permission | state | address                    |
        | with       | on    | include payable images     |
        | without    | off   | not include payable images |

    Scenario Outline: A search link that <link> overrides my show paid permission
      Given I am signed in <permission> show paid permission
      And the permissions filter layout is enabled
      When I open a search link that <link>
      Then the "Show payable images" toggle should be <state>
      And the page address should <address>
    # Evidence: kahuna/public/js/search/query.js lines 110-118, 727-729
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 164-170

      # title-format: A search link that <link> overrides my show paid permission
      Examples:
        | permission | link                         | state | address                    |
        | with       | excludes payable images      | off   | not include payable images |
        | without    | includes payable images      | on    | include payable images     |

    Scenario Outline: Turning <change> "Show payable images" updates the page address
      Given I am signed in <permission> show paid permission
      And the permissions filter layout is enabled
      When I turn <change> the "Show payable images" toggle
      Then the page address should <address>
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 185-200, 263-269
    # Evidence: kahuna/public/js/search/query.js lines 462-473

      # title-format: Turning <change> "Show payable images" updates the page address
      Examples:
        | permission | change | address                    |
        | with       | off    | not include payable images |
        | without    | on     | include payable images     |

    Scenario: Going back restores "Show payable images"
      Given I am signed in with show paid permission
      And the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I go back in the browser
      Then the "Show payable images" toggle should be on
      And the page address should include payable images
    # Evidence: kahuna/public/js/search/query.js lines 508-518, 567-585
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 164-170

    Scenario: "Show payable images" is saved for the browser tab
      Given I am signed in with show paid permission
      And the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I open the image search page again
      Then the "Show payable images" toggle should be off
      And the page address should not include payable images
      When I open the image search page in a new browser tab
      Then the "Show payable images" toggle should be on in the new tab
    # Evidence: kahuna/public/js/search/query.js lines 94-95, 110-118, 319-324, 716-737
    # Evidence: kahuna/public/js/util/storage.js lines 5-24

    Scenario Outline: Clicking the logo <permission> show paid permission turns "Show payable images" <state>
      Given I am signed in <permission> show paid permission
      And the permissions filter layout is enabled
      And I open a search link that <link>
      When I click the logo
      Then the "Show payable images" toggle should be <state>
      And the page address should <address>
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/search/query.js lines 206-224
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 107-109
    # Evidence: kahuna/public/js/util/default-non-free-filter.js lines 1-18

      # title-format: Clicking the logo <permission> show paid permission turns "Show payable images" <state>
      Examples:
        | permission | link                    | state | address                    |
        | with       | excludes payable images | on    | include payable images     |
        | without    | includes payable images | off   | not include payable images |

  Rule: "My uploads" is a toggle in the second top bar

    Scenario: "My uploads" is off by default
      When the permissions filter layout is enabled
      Then the "My uploads" toggle should be off
      And the page address should not have an uploader
    # Evidence: kahuna/public/js/components/gr-search-wrapper/gr-search-wrapper.html lines 27
    # Evidence: kahuna/public/js/components/gr-my-uploads/gr-my-uploads.tsx lines 8, 34-39, 88-96
    # Evidence: kahuna/public/js/search/query.js lines 417-420, 698-715

    Scenario: Turning on "My uploads" filters by my uploads
      Given the permissions filter layout is enabled
      When I turn on the "My uploads" toggle
      Then the page address should have me as the uploader
    # Evidence: kahuna/public/js/components/gr-my-uploads/gr-my-uploads.tsx lines 41-53
    # Evidence: kahuna/public/js/search/query.js lines 162-185, 410-415

    Scenario: Turning on "My uploads" also shows payable images
      Given I am signed in without show paid permission
      And the permissions filter layout is enabled
      When I turn on the "My uploads" toggle
      Then the "Show payable images" toggle should be on
      And the page address should include payable images
    # Evidence: kahuna/public/js/components/gr-my-uploads/gr-my-uploads.tsx lines 41-53
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 111-113, 185-196
    # Evidence: kahuna/public/js/search/query.js lines 462-473

    Scenario: A search link that has me as the uploader turns on "My uploads"
      Given the permissions filter layout is enabled
      When I open a search link that has me as the uploader
      Then the "My uploads" toggle should be on
    # Evidence: kahuna/public/js/search/query.js lines 146-160, 698-703
    # Evidence: kahuna/public/js/components/gr-my-uploads/gr-my-uploads.tsx lines 71-74

    Scenario: A search link that has another uploader keeps that uploader
      Given the permissions filter layout is enabled
      When I open a search link that has another person as the uploader
      Then the "My uploads" toggle should be off
      And the page address should have the other uploader
    # Evidence: kahuna/public/js/search/query.js lines 146-160, 162-185, 698-703
    # Evidence: kahuna/public/js/components/gr-my-uploads/gr-my-uploads.tsx lines 71-74

    Scenario: Clicking the logo turns off "My uploads"
      Given the permissions filter layout is enabled
      And I open a search link that has me as the uploader
      When I click the logo
      Then the "My uploads" toggle should be off
      And the page address should not have an uploader
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/search/query.js lines 206-224
    # Evidence: kahuna/public/js/components/gr-my-uploads/gr-my-uploads.tsx lines 62-64

  Rule: The classic layout's sort control and filter checkboxes move out of the top bar

    Scenario: The sort control is above the search results instead of in the top bar
      When the permissions filter layout is enabled
      Then the sort control should be shown above the search results
      And the sort control should not be shown in the top bar
    # Evidence: kahuna/public/js/search/query.html lines 97-101
    # Evidence: kahuna/public/js/search/results.html lines 154-156
    # Evidence: kahuna/public/js/search/view.html lines 34-36
    # Evidence: kahuna/public/js/components/gr-sort-control/gr-extended-sort-control.tsx lines 107-124
    # Evidence: kahuna/public/js/components/gr-sort-control/base-sort-control.tsx lines 9, 180

    Scenario: The search filters only hold the date range filter, without cost or org-owned checkboxes
      Given the permissions filter layout is enabled
      When I open the search filters in the second top bar
      Then the search filters should not have any checkboxes
    # Evidence: kahuna/public/js/components/gr-search-wrapper/gr-search-wrapper.html lines 5-25
    # Evidence: kahuna/public/js/search/query.html lines 34, 43-80
    # Evidence: dev/script/generate-config/service-config.js lines 44

    Scenario: An org-owned chip can still be typed into the search box
      Given the permissions filter layout is enabled
      When I enter the complete chip query "is:GNM-owned"
      Then the chip query should be "is:GNM-owned"
    # Evidence: kahuna/public/js/search/query.js lines 226-247, 586-589
