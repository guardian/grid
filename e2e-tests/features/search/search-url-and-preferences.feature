Feature: Search filters kept in the page address and saved preferences
  Each search filter checkbox is shown in its own circumstances, has its own
  default, keeps its state in the page address in its own way, may be saved for
  the browser tab, and is reset when I click the logo. Payable images are handled
  slightly differently in the two layouts

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Rule: Each search filter checkbox follows its own show, default, address, saving and logo rules

    #                     | AI search                    | Free to use only                     | My uploads            | GNM-owned
    # When it's shown     | AI search is turned on in    | Classic layout only                  | User can upload       | Org-owned filter is turned on
    #                     | config                       |                                      |                       | in config
    # Default             | Unticked                     | Ticked                               | Unticked              | Unticked
    # How the address     | useAISearch=true             | nonFree=true (added when unticked)   | uploadedBy=<my email> | is:GNM-owned chip in query
    #   records it        |                              |                                      |                       |
    # Saved for the tab   | No                           | Yes                                  | Yes                   | No
    # Clicking the logo   | Unticks it                   | Resets to what my permission allows  | Unticks it            | Unticks it (query cleared)

    Scenario: The "AI search" checkbox
      Then the "AI search" checkbox should not be shown
      When AI search is enabled
      Then the "AI search" checkbox should not be ticked
      And the page address should not ask for AI search
      When I tick the "AI search" checkbox
      Then the page address should ask for AI search
      When I open the image search page again
      Then the "AI search" checkbox should not be ticked
      And the page address should not ask for AI search
      When I open a search link that asks for AI search
      And I click the logo
      Then the "AI search" checkbox should not be ticked
      And the page address should not ask for AI search
    # Evidence: kahuna/public/js/search/query.html lines 2-10
    # Evidence: kahuna/public/js/search/query.js lines 120-127, 206-224, 648-681
    # Evidence: kahuna/public/js/search/index.js lines 112-125

    # @fixme: in the classic layout Kahuna's filter watcher saves the default "free only" value on
    # page load, before getSession() reads the saved choice back, so reopening search ticks the
    # checkbox again (kahuna/public/js/search/query.js lines 319-324, 698-738). The other steps pass.
    @fixme
    Scenario: The "Free to use only" checkbox
      Given I am signed in without show paid permission
      Then the "Free to use only" checkbox should be ticked
      And the page address should not include payable images
      When I untick the "Free to use only" checkbox
      Then the page address should include payable images
      When I open the image search page again
      Then the "Free to use only" checkbox should not be ticked
      And the page address should include payable images
      When I open the image search page in a new browser tab
      Then the "Free to use only" checkbox should be ticked in the new tab
      When I click the logo
      Then the "Free to use only" checkbox should be ticked
      And the page address should not include payable images
      When I am signed in with show paid permission
      And I click the logo
      Then the "Free to use only" checkbox should not be ticked
      And the page address should include payable images
      When the permissions filter layout is enabled
      Then the "Free to use only" checkbox should not be shown
    # Evidence: kahuna/public/js/search/query.html lines 36-52
    # Evidence: kahuna/public/js/search/query.js lines 91-116, 206-224, 319-324, 698-738
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/util/storage.js lines 5-24
    # Evidence: auth/app/auth/AuthController.scala lines 54, 69

    Scenario: The "My uploads" checkbox
      Given I am signed in without upload permission
      Then the "My uploads" checkbox should not be shown
      When I am signed in with upload permission
      Then the "My uploads" checkbox should not be ticked
      And the page address should not have an uploader
      When I tick the "My uploads" checkbox
      Then the page address should have me as the uploader
      When I open the image search page again
      Then the "My uploads" checkbox should be ticked
      And the page address should have me as the uploader
      When I click the logo
      Then the "My uploads" checkbox should not be ticked
      And the page address should not have an uploader
    # Evidence: kahuna/public/js/search/query.html lines 66-72
    # Evidence: kahuna/public/js/search/query.js lines 68-71, 162-193, 206-224, 698-716
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/util/storage.js lines 5-24

    Scenario: The "GNM-owned" checkbox
      Given the GNM-owned filter is turned off
      Then the "GNM-owned" checkbox should not be shown
      When the GNM-owned filter is turned on
      Then the "GNM-owned" checkbox should not be ticked
      And the page address should not have a query
      When I tick the "GNM-owned" checkbox
      Then the page address should have the query "is:GNM-owned"
      When I open the image search page again
      Then the "GNM-owned" checkbox should not be ticked
      And the page address should not have a query
      When I open a search link with the query "is:GNM-owned"
      And I click the logo
      Then the "GNM-owned" checkbox should not be ticked
      And the search box should be empty
      And the page address should not have a query
    # Evidence: kahuna/public/js/search/query.html lines 76-83
    # Evidence: kahuna/public/js/search/query.js lines 67, 206-252, 740-743
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 84-90
    # Evidence: dev/script/generate-config/service-config.js lines 44
    # Evidence: kahuna/public/js/search/index.js lines 112-125

  Rule: Opening a link or going back restores the filters from the page address

    Scenario Outline: Opening a search link <link> changes the "<checkbox>" checkbox
      Given all the search filter checkboxes are shown
      When I open a search link <link>
      Then the "<checkbox>" checkbox should <changed state>
    # Evidence: kahuna/public/js/search/query.html lines 2-10, 47-52, 66-72, 76-83
    # Evidence: kahuna/public/js/search/query.js lines 63-67, 100-116, 120-127, 553-574, 727-743
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 84-90

      # title-format: Opening a search link <link> changes the "<checkbox>" checkbox
      Examples:
        | checkbox         | link                          | changed state |
        | AI search        | that asks for AI search       | be ticked     |
        | Free to use only | that includes payable images  | not be ticked |
        | My uploads       | that has me as the uploader   | be ticked     |
        | GNM-owned        | with the query "is:GNM-owned" | be ticked     |

    Scenario Outline: Going back restores the "<checkbox>" checkbox
      Given all the search filter checkboxes are shown
      And I have <changed> the "<checkbox>" checkbox
      When I go back in the browser
      Then the "<checkbox>" checkbox should <default state>
      And the page address should <default address>
    # Evidence: kahuna/public/js/search/query.html lines 2-10, 47-52, 66-72, 76-83
    # Evidence: kahuna/public/js/search/query.js lines 100-106, 567-600, 646-658

      # title-format: Going back restores the "<checkbox>" checkbox
      Examples:
        | checkbox         | changed  | default state | default address            |
        | AI search        | ticked   | not be ticked | not ask for AI search      |
        | Free to use only | unticked | be ticked     | not include payable images |
        | My uploads       | ticked   | not be ticked | not have an uploader       |
        | GNM-owned        | ticked   | not be ticked | not have a query           |

    Scenario: Going back restores the payable images toggle in the permissions filter layout
      Given the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I go back in the browser
      Then the "Show payable images" toggle should be on
      And the page address should include payable images
    # Evidence: kahuna/public/js/search/query.js lines 458-469, 503-513, 563-581
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 164-170, 263-275

  Rule: The payable images toggle in the permissions filter layout follows my permission and preference

    Scenario Outline: A first search in the permissions filter layout follows my show paid permission
      Given I am signed in <permission> show paid permission
      When the permissions filter layout is enabled
      Then the "Show payable images" toggle should be <toggle>
      And the page address should <address> payable images

      # title-format: A first search <permission> show paid permission has the payable images toggle <toggle>
      Examples:
        | permission | toggle | address     |
        | with       | on     | include     |
        | without    | off    | not include |
    # Evidence: kahuna/public/js/search/query.js lines 91-95, 110-116, 720-728
    # Evidence: auth/app/auth/AuthController.scala lines 54, 69
    # Evidence: e2e-tests/fixtures/permissions/permissions.json lines 94-105
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 263-275

    Scenario: A search link that excludes payable images overrides my permission in the permissions filter layout
      Given the permissions filter layout is enabled
      When I open a search link that excludes payable images
      Then the "Show payable images" toggle should be off
      And the page address should not include payable images
    # Evidence: kahuna/public/js/search/query.js lines 91-95, 110-113, 729-731
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 164-170

    Scenario: My payable images choice is kept when I open search again in the permissions filter layout
      Given the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I open the image search page again
      Then the "Show payable images" toggle should be off
      And the page address should not include payable images
    # Evidence: kahuna/public/js/search/query.js lines 91-95, 110-116, 314-320, 718-743
    # Evidence: kahuna/public/js/util/storage.js lines 5-24

    Scenario: Clicking the logo turns the payable images toggle back on in the permissions filter layout
      Given the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I click the logo
      Then the "Show payable images" toggle should be on
      And the page address should include payable images
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/search/query.js lines 202-220, 503-513
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 107-109, 141-142, 263-275

  Rule: Clicking the logo only resets the filters once

    Scenario: A filter I change straight after clicking the logo is kept
      Given I have clicked the logo
      When I tick the "My uploads" checkbox
      Then the "My uploads" checkbox should be ticked
      And the page address should have me as the uploader
    # Evidence: kahuna/public/js/util/default-non-free-filter.js lines 1-18
    # Evidence: kahuna/public/js/search/query.js lines 191-200, 202-220, 471-481
