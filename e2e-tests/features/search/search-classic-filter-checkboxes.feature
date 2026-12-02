Feature: Cost, "My uploads" and org-owned checkboxes in the classic search filters
  In the classic layout the search filters dropdown has checkboxes for cost,
  my own uploads and org-owned images. Their labels and whether they're shown
  depend on the configuration and on what I'm allowed to do

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  # Ticking and unticking "Free to use only" with the default configuration, and how
  # it's kept in the page address and browser storage, are in search-url-and-preferences.feature.
  Rule: The cost checkbox's label and meaning come from the configuration

    Scenario: The cost checkbox shows the label from the configuration
      Given the cost checkbox is labelled "Hide payable images" in the configuration
      When I open the search filters
      Then the "Hide payable images" checkbox should be shown
      And the "Free to use only" checkbox should not be shown
    # Evidence: kahuna/public/js/search/query.html lines 43-52
    # Evidence: kahuna/public/js/search/query.js lines 63
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 84
    # Evidence: kahuna/app/views/main.scala.html lines 75, 103-104

    Scenario: A cost checkbox that includes payable images is unticked on a first search
      Given the cost checkbox is configured as "Show payable images", which includes payable images when ticked
      When I open the search filters
      Then the "Show payable images" checkbox should not be ticked
      And the page address should not include payable images
    # Evidence: kahuna/public/js/search/query.html lines 47-52
    # Evidence: kahuna/public/js/search/query.js lines 64-66, 100-106, 296-307, 718-740
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 85
    # Evidence: kahuna/app/views/main.scala.html lines 76, 103-104

    Scenario: Ticking a cost checkbox that includes payable images shows payable images
      Given the cost checkbox is configured as "Show payable images", which includes payable images when ticked
      When I tick the "Show payable images" checkbox
      Then the page address should include payable images
    # Evidence: kahuna/public/js/search/query.html lines 47-52
    # Evidence: kahuna/public/js/search/query.js lines 64-66, 296-307, 315-320, 386-395

    Scenario: Unticking a cost checkbox that includes payable images shows only free images
      Given the cost checkbox is configured as "Show payable images", which includes payable images when ticked
      And I have ticked the "Show payable images" checkbox
      When I untick the "Show payable images" checkbox
      Then the page address should not include payable images
    # Evidence: kahuna/public/js/search/query.html lines 47-52
    # Evidence: kahuna/public/js/search/query.js lines 64-66, 296-307, 315-320, 386-395

    Scenario: A search link that includes payable images ticks a cost checkbox that includes them
      Given the cost checkbox is configured as "Show payable images", which includes payable images when ticked
      And I open a search link that includes payable images
      When I open the search filters
      Then the "Show payable images" checkbox should be ticked
    # Evidence: kahuna/public/js/search/query.html lines 47-52
    # Evidence: kahuna/public/js/search/query.js lines 64-66, 100-106, 718-726

  # Filtering by my own email in the page address, saving the choice and the logo
  # reset are in search-url-and-preferences.feature.
  Rule: "My uploads" is only for people who can upload, and respects other uploaders in a link

    Scenario: The "My uploads" checkbox isn't shown when I can't upload images
      Given I am signed in without upload permission
      When I open the search filters
      Then the "My uploads" checkbox should not be shown
    # Evidence: kahuna/public/js/search/query.html lines 66-73
    # Evidence: kahuna/public/js/search/query.js lines 68-71
    # Evidence: kahuna/public/js/services/api/media-api.js lines 119-121
    # Evidence: media-api/app/controllers/MediaApi.scala lines 129, 132

    Scenario: Ticking "My uploads" shows only images I uploaded
      Given an image uploaded by me and an image uploaded by someone else
      And I am searching only those images
      When I tick the "My uploads" checkbox
      Then only the image uploaded by me should be shown
    # Evidence: kahuna/public/js/search/query.html lines 66-73
    # Evidence: kahuna/public/js/search/query.js lines 162-189, 386-395

    Scenario: Unticking "My uploads" removes me as the uploader
      Given I have ticked the "My uploads" checkbox
      When I untick the "My uploads" checkbox
      Then the page address should not have an uploader
    # Evidence: kahuna/public/js/search/query.html lines 66-73
    # Evidence: kahuna/public/js/search/query.js lines 162-175, 386-395

    Scenario: A search link with me as the uploader ticks "My uploads"
      Given I open a search link with me as the uploader
      When I open the search filters
      Then the "My uploads" checkbox should be ticked
    # Evidence: kahuna/public/js/search/query.html lines 66-73
    # Evidence: kahuna/public/js/search/query.js lines 694-702

    Scenario: A search link with another uploader keeps that uploader
      Given I open a search link with another person as the uploader
      When I open the search filters
      Then the "My uploads" checkbox should not be ticked
      And the page address should have the other person as the uploader
    # Evidence: kahuna/public/js/search/query.html lines 66-73
    # Evidence: kahuna/public/js/search/query.js lines 162-175, 694-717

    Scenario: Ticking "My uploads" replaces another uploader from a search link with me
      Given I open a search link with another person as the uploader
      When I tick the "My uploads" checkbox
      Then the page address should have me as the uploader
    # Evidence: kahuna/public/js/search/query.html lines 66-73
    # Evidence: kahuna/public/js/search/query.js lines 162-175, 386-395

  Rule: The org-owned checkbox is only shown when configured, and stays in step with its chip

    Scenario: The org-owned checkbox isn't shown when it isn't configured
      Given the org-owned filter is not configured
      When I open the search filters
      Then the "GNM-owned" checkbox should not be shown
    # Evidence: kahuna/public/js/search/query.html lines 75-82
    # Evidence: kahuna/public/js/search/query.js lines 67
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 86-90

    Scenario: The org-owned checkbox is shown unticked when it's configured
      Given the org-owned filter is configured as "GNM-owned"
      When I open the search filters
      Then the "GNM-owned" checkbox should be shown
      And the "GNM-owned" checkbox should not be ticked
    # Evidence: kahuna/public/js/search/query.html lines 75-82
    # Evidence: kahuna/public/js/search/query.js lines 67, 742-745
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 86-90
    # Evidence: kahuna/app/views/main.scala.html lines 77, 103-104

    Scenario: Ticking the org-owned checkbox adds its chip to my search
      Given the org-owned filter is configured as "GNM-owned"
      And I have searched for "cat"
      When I tick the "GNM-owned" checkbox
      Then the "is" filter chip should have the value "GNM-owned"
      And the page address should have the query "cat is:GNM-owned"
    # Evidence: kahuna/public/js/search/query.html lines 75-82
    # Evidence: kahuna/public/js/search/query.js lines 222-237, 386-395

    Scenario: Unticking the org-owned checkbox removes its chip
      Given the org-owned filter is configured as "GNM-owned"
      And I have ticked the "GNM-owned" checkbox
      When I untick the "GNM-owned" checkbox
      Then there should be exactly 0 filter chips
      And the page address should not have a query
    # Evidence: kahuna/public/js/search/query.html lines 75-82
    # Evidence: kahuna/public/js/search/query.js lines 222-243, 386-395

    Scenario: Typing the org-owned chip ticks the org-owned checkbox
      Given the org-owned filter is configured as "GNM-owned"
      When I type "is:GNM-owned" into the search box
      Then the "GNM-owned" checkbox should be ticked
    # Evidence: kahuna/public/js/search/structured-query/structured-query.js lines 24-37
    # Evidence: kahuna/public/js/search/query.html lines 75-82

    Scenario: A search link with the org-owned chip ticks the org-owned checkbox
      Given the org-owned filter is configured as "GNM-owned"
      And I open a search link with the query "is:GNM-owned"
      When I open the search filters
      Then the "GNM-owned" checkbox should be ticked
    # Evidence: kahuna/public/js/search/query.html lines 75-82
    # Evidence: kahuna/public/js/search/query.js lines 583-586, 742-745

    Scenario: Removing the org-owned chip unticks the org-owned checkbox
      Given the org-owned filter is configured as "GNM-owned"
      And I have ticked the "GNM-owned" checkbox
      When I remove the "is" chip with its remove control
      Then the "GNM-owned" checkbox should not be ticked
    # Evidence: kahuna/public/js/search/structured-query/structured-query.js lines 24-37
    # Evidence: kahuna/public/js/search/query.html lines 75-82

    Scenario: Clearing the search unticks the org-owned checkbox
      Given the org-owned filter is configured as "GNM-owned"
      And I have ticked the "GNM-owned" checkbox
      When I clear the search with the clear search button
      Then the "GNM-owned" checkbox should not be ticked
      And the search box should be empty
    # Evidence: kahuna/public/js/search/query.html lines 16-23, 75-82
    # Evidence: kahuna/public/js/search/query.js lines 245-248

    Scenario: Clicking the logo unticks the org-owned checkbox
      Given the org-owned filter is configured as "GNM-owned"
      And I have ticked the "GNM-owned" checkbox
      When I click the logo
      Then the "GNM-owned" checkbox should not be ticked
      And the search box should be empty
    # Evidence: kahuna/public/js/search/index.js lines 112-125
    # Evidence: kahuna/public/js/search/query.js lines 202-220, 222-243
