Feature: Search filters kept in the page address and saved preferences
  The search filters are kept in the page address, so reloading or going back
  shows the same filters. My cost and "My uploads" choices are saved for the
  browser tab, and clicking the logo puts the filters back to their defaults.
  Payable images are handled slightly differently in the two layouts

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Rule: The filters are kept in the page address

    Scenario: Opening a search link that includes payable images unticks "Free to use only"
      Given I open a search link that includes payable images
      When I open the search filters
      Then the "Free to use only" checkbox should not be ticked
    # Evidence: kahuna/public/js/search/query.html lines 47-52
    # Evidence: kahuna/public/js/search/query.js lines 63-66, 100-106, 110-113, 563-578, 729-731
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 84-85

    Scenario: Unticking "Free to use only" is kept in the page address after a reload
      Given I have unticked the "Free to use only" checkbox
      When I reload the page
      Then the "Free to use only" checkbox should not be ticked
      And the page address should include payable images
    # Evidence: kahuna/public/js/search/query.html lines 47-52
    # Evidence: kahuna/public/js/search/index.js lines 166-189
    # Evidence: kahuna/public/js/search/query.js lines 63-66, 110-118, 314-320, 348-395, 627-629, 729-731

    Scenario: Going back restores the "Free to use only" checkbox
      Given I have unticked the "Free to use only" checkbox
      When I go back in the browser
      Then the "Free to use only" checkbox should be ticked
      And the page address should not include payable images
    # Evidence: kahuna/public/js/search/query.js lines 100-106, 563-581
    # Evidence: kahuna/public/js/search/query.html lines 47-52

    Scenario: Going back restores the payable images toggle in the permissions filter layout
      Given the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I go back in the browser
      Then the "Show payable images" toggle should be on
      And the page address should include payable images
    # Evidence: kahuna/public/js/search/query.js lines 458-469, 503-513, 563-581
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 164-170, 263-275

  Rule: Payable images fall back differently in each layout

    Scenario: A first search in the classic layout shows only free images
      When I open the search filters
      Then the "Free to use only" checkbox should be ticked
      And the page address should not include payable images
    # Evidence: kahuna/public/js/search/query.js lines 100-106, 110-113, 296-307, 725-743
    # Evidence: kahuna/public/js/search/query.html lines 47-52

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

  Rule: Filter preferences are saved for the browser tab

    # @fixme: in the classic layout Kahuna's filter watcher saves the default "free only" and
    # "My uploads" values on page load, before getSession() reads the saved choices back
    # (kahuna/public/js/search/query.js lines 314-320, 343, 627-629, 694-743).
    @fixme
    Scenario: My "Free to use only" and "My uploads" choices are kept when I open search again
      Given I have unticked the "Free to use only" checkbox
      And I have ticked the "My uploads" checkbox
      When I open the image search page again
      Then the "Free to use only" checkbox should not be ticked
      And the "My uploads" checkbox should be ticked
      And the page address should include payable images
      And the page address should have me as the uploader
    # Evidence: kahuna/public/js/search/query.html lines 47-52, 66-72
    # Evidence: kahuna/public/js/search/query.js lines 162-189, 314-320, 694-743
    # Evidence: kahuna/public/js/util/storage.js lines 5-24

    Scenario: My payable images choice is kept when I open search again in the permissions filter layout
      Given the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I open the image search page again
      Then the "Show payable images" toggle should be off
      And the page address should not include payable images
    # Evidence: kahuna/public/js/search/query.js lines 91-95, 110-116, 314-320, 718-743
    # Evidence: kahuna/public/js/util/storage.js lines 5-24

    Scenario: My "Free to use only" choice isn't shared with a new browser tab
      Given I have unticked the "Free to use only" checkbox
      When I open the image search page in a new browser tab
      Then the "Free to use only" checkbox should be ticked in the new tab
    # Evidence: kahuna/public/js/util/storage.js lines 5-24
    # Evidence: kahuna/public/js/search/query.js lines 314-320, 725-743

  Rule: Clicking the logo resets the filters to their defaults

    Scenario: Clicking the logo clears the search and shows payable images when I may see them
      Given I open a search link with the query "cat"
      When I click the logo
      Then the search box should be empty
      And the "Free to use only" checkbox should not be ticked
      And the page address should include payable images
    # Evidence: kahuna/public/js/components/gr-top-bar/gr-top-bar.html lines 1
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/util/default-non-free-filter.js lines 1-18
    # Evidence: kahuna/public/js/search/query.js lines 202-220, 343-344

    Scenario: Clicking the logo shows only free images again when I may not see payable images
      Given I am signed in without show paid permission
      And I have unticked the "Free to use only" checkbox
      When I click the logo
      Then the "Free to use only" checkbox should be ticked
      And the page address should not include payable images
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/search/query.js lines 202-220, 296-307
    # Evidence: auth/app/auth/AuthController.scala lines 54, 69

    Scenario: Clicking the logo turns the payable images toggle back on in the permissions filter layout
      Given the permissions filter layout is enabled
      And I have turned off the "Show payable images" toggle
      When I click the logo
      Then the "Show payable images" toggle should be on
      And the page address should include payable images
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/search/query.js lines 202-220, 503-513
    # Evidence: kahuna/public/js/components/gr-permissions-filter/gr-permissions-filter.tsx lines 107-109, 141-142, 263-275

    Scenario Outline: Clicking the logo unticks the "<checkbox>" checkbox
      Given AI search is enabled
      And I have ticked the "<checkbox>" checkbox
      When I click the logo
      Then the "<checkbox>" checkbox should not be ticked
      And the page address should <address>
    # Evidence: kahuna/public/js/search/query.html lines 2-10, 66-72
    # Evidence: kahuna/public/js/search/query.js lines 120-127, 162-189, 202-220, 656-678

      # title-format: Clicking the logo unticks the "<checkbox>" checkbox
      Examples:
        | checkbox   | address               |
        | My uploads | not have an uploader  |
        | AI search  | not ask for AI search |

    Scenario: A filter I change straight after clicking the logo is kept
      Given I have clicked the logo
      When I tick the "My uploads" checkbox
      Then the "My uploads" checkbox should be ticked
      And the page address should have me as the uploader
    # Evidence: kahuna/public/js/util/default-non-free-filter.js lines 1-18
    # Evidence: kahuna/public/js/search/query.js lines 191-200, 202-220, 471-481
