@collections
Feature: Collections in the search info panel
  Smoke tests that the Collections section works in the search info panel, plus the
  behaviour only that surface has: it appears only for a single selected image, and
  modifier-clicking a collection refines or excludes from the current search.
  collections.feature covers the section in depth in the single image view.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: The info panel shows collections only for a single selected image

    Scenario: The selected image's collections are shown in the info panel
      Given an image in the collection "Sport/Football" is shown in search results
      When I select the image
      Then the info panel's "Collections" region lists "Sport ▸ Football"
    # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1055-1063, 1074-1081
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 75, 456-459

    Scenario: The Collections section is hidden when several images are selected
      Given 2 images in the collection "Sport/Football" are shown in search results
      When I select both images
      Then I do not see a "Collections" region in the info panel
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1055
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 75, 456-459

  Rule: Collections can be added and removed from the info panel

    Scenario: Adding the selected image to a collection from the info panel
      Given the collection "Sport/Football" exists
      And an image in no collections is shown in search results
      And I have selected the image
      When I add the image to "Football" under "Sport" from the info panel
      Then the info panel's "Collections" region lists "Sport ▸ Football"
      And the image is saved in the collection "Sport/Football"
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 1-9, 33-38
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.js lines 23-46
    # Evidence: kahuna/public/js/services/api/collections-api.js lines 90-110
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-176

    Scenario: Removing the selected image from a collection from the info panel
      Given an image in the collection "Sport/Football" is shown in search results
      And I have selected the image
      When I remove the image from the "Sport ▸ Football" collection in the info panel
      Then the info panel's "Collections" region lists no collections
      And the image is no longer saved in the collection "Sport/Football"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1083-1091
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 560-564
    # Evidence: kahuna/public/js/services/api/collections-api.js lines 122-143

  Rule: Collection links in the info panel build on the current search

    Scenario: Following a collection link in the info panel keeps the paid images setting
      Given I have chosen to include paid images in search results
      And an image in the collection "Sport/Football" is shown in search results
      And I have selected the image
      When I follow the "Sport ▸ Football" collection link in the info panel
      Then I see search results for '~"sport/football"'
      And the search still includes paid images
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1077
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 437
    # Evidence: kahuna/public/js/search/query-filter.js lines 81-83

    Scenario: Shift-clicking a collection link in the info panel narrows the current search
      Given I have searched for "cats"
      And an image in the collection "Sport/Football" is shown in search results
      And I have selected the image
      When I shift-click the "Sport ▸ Football" collection link in the info panel
      Then I see search results for "cats collection:sport/football"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1078
    # Evidence: kahuna/public/js/search/query-filter.js lines 18-22, 34-36, 40-51

    Scenario: Alt-clicking a collection link in the info panel excludes that collection from the current search
      Given I have searched for "cats"
      And an image in the collection "Sport/Football" is shown in search results
      And I have selected the image
      When I alt-click the "Sport ▸ Football" collection link in the info panel
      Then I see search results for "cats -collection:sport/football"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1078
    # Evidence: kahuna/public/js/search/query-filter.js lines 27-30, 40-51
