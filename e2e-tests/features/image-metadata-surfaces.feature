@image-metadata
Feature: Image metadata in the single image view and the search results panel
  The single image view and the search results panel share the image metadata section.
  image-metadata.feature covers it in depth in the single image view. These scenarios
  check that both surfaces show the section, pass it the images and the edit permission,
  and keep it up to date after a save. They also cover behaviour only the search results
  panel can reach: narrowing a search, and selecting several images.

  # ---------------------------------------------------------------------------
  # Smoke: the section works on each surface
  # ---------------------------------------------------------------------------
  Scenario Outline: The image metadata section is shown
    Given I am signed in without edit metadata permission
    And the image has the credit "Reuters"
    When I open the image in the <surface>
    Then I see an "Image metadata" region
    And the "Credit" field shows "Reuters"

    # title-format: The image metadata section is shown in the <surface>
    Examples:
      | surface              |
      | single image view    |
      | search results panel |
  # Evidence: kahuna/public/js/image/view.html lines 169-172
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 441, 476-481

  Scenario Outline: An editor changes a field
    Given I am signed in with edit metadata permission
    And the image has the credit "Reuters"
    And I have opened the image in the <surface>
    When I change the credit to "Getty"
    Then the "Credit" field shows "Getty"
    And the image's credit is saved as "Getty"

    # title-format: An editor changes a field in the <surface>
    Examples:
      | surface              |
      | single image view    |
      | search results panel |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 451-466
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178, 229, 242-247
  # Evidence: kahuna/public/js/edits/service.js lines 345-351

  Scenario Outline: Clicking a metadata value searches for images sharing it
    Given I am signed in without edit metadata permission
    And the image has the credit "Reuters"
    And I have opened the image in the <surface>
    When I search for other images with the credit "Reuters"
    Then I see search results for the query "credit:Reuters"

    # title-format: Clicking a metadata value in the <surface> searches for it
    Examples:
      | surface              |
      | single image view    |
      | search results panel |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 477-481
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 544-549
  # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

  # ---------------------------------------------------------------------------
  # When each surface shows the section
  # ---------------------------------------------------------------------------
  Scenario: The single image view only shows the section on the Metadata tab
    Given I am signed in without edit metadata permission
    And the image has 3 usages
    And I open the image
    When I select the "Usages (3)" tab
    Then I do not see an "Image metadata" region
    When I select the "Metadata" tab
    Then I see an "Image metadata" region
  # Evidence: kahuna/public/js/image/view.html lines 166-173
  # Evidence: kahuna/public/js/image/controller.js lines 154-159, 201-205

  Scenario: The search results panel only shows the section once an image is selected
    Given I am signed in without edit metadata permission
    And 2 images are shown in search results
    Then I do not see an "Image metadata" region
    When I select both images
    Then I see an "Image metadata" region
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55

  # ---------------------------------------------------------------------------
  # Edit permission passed in by each surface
  # ---------------------------------------------------------------------------
  # Without edit metadata permission, only the user's own uploads are editable.
  Scenario Outline: My own upload can be edited without edit metadata permission
    Given I am signed in without edit metadata permission
    And I uploaded the image
    When I open the image in the <surface>
    Then I can edit the "Credit" field
    And I can add people to the image

    # title-format: My own upload can be edited in the <surface>
    Examples:
      | surface              |
      | single image view    |
      | search results panel |
  # Evidence: kahuna/public/js/image/controller.js lines 178-182
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.js lines 54-59
  # Evidence: kahuna/public/js/edits/service.js lines 245-248

  # My upload is selected first, so checking only the first selected image would allow editing.
  Scenario: A selection that includes someone else's upload can't be edited without permission
    Given I am signed in without edit metadata permission
    And an image I uploaded and an image someone else uploaded are shown in search results
    When I select both images
    Then I cannot edit any image metadata
    And I cannot add people to the image
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.js lines 54-59
  # Evidence: kahuna/public/js/search/results.js lines 783-786

  # ---------------------------------------------------------------------------
  # Metadata templates
  # ---------------------------------------------------------------------------
  Scenario Outline: Metadata templates are offered for one image
    Given I am signed in with edit metadata permission
    And metadata templates are configured
    And the image has the credit "Reuters"
    When I open the image in the <surface>
    Then I see a "Metadata templates" region

    # title-format: Metadata templates are offered in the <surface>
    Examples:
      | surface              |
      | single image view    |
      | search results panel |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 2-15
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 64, 75, 456-460

  Scenario: Metadata templates are not offered when several images are selected
    Given I am signed in with edit metadata permission
    And metadata templates are configured
    And 2 images are shown in search results
    When I select both images
    Then I see an "Image metadata" region
    And I do not see a "Metadata templates" region
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 2
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 75, 456-460

  # ---------------------------------------------------------------------------
  # Keeping search results up to date
  # ---------------------------------------------------------------------------
  # The section is removed while nothing is selected. Selecting the image again rebuilds it
  # from the search results, which must have picked up the saved change.
  Scenario: Search results keep a change made in the search results panel
    Given I am signed in with edit metadata permission
    And the image has the credit "Reuters"
    And I have opened the image in the search results panel
    When I change the credit to "Getty"
    And I deselect the image and select it again
    Then the "Credit" field shows "Getty"
  # Evidence: kahuna/public/js/search/results.js lines 831-845
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55

  # ---------------------------------------------------------------------------
  # Narrowing a search from the search results panel
  # ---------------------------------------------------------------------------
  Scenario: Shift-clicking a metadata value narrows the current search
    Given I am signed in without edit metadata permission
    And I have searched for "cats"
    And I have selected an image with the credit "Reuters" in the search results
    When I shift-click the "Reuters" link in the "Credit" field of the info panel
    Then I see search results for the query "cats credit:Reuters"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 477-481
  # Evidence: kahuna/public/js/search/query-filter.js lines 24-53
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

  Scenario: Alt-clicking a metadata value excludes it from the current search
    Given I am signed in without edit metadata permission
    And I have searched for "cats"
    And I have selected an image with the credit "Reuters" in the search results
    When I alt-click the "Reuters" link in the "Credit" field of the info panel
    Then I see search results for the query "cats -credit:Reuters"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 477-481
  # Evidence: kahuna/public/js/search/query-filter.js lines 24-53
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

  # ---------------------------------------------------------------------------
  # Selecting several images in the search results panel
  # ---------------------------------------------------------------------------
  Scenario: The upload time is hidden when several images are selected
    Given I am signed in without edit metadata permission
    And 2 images are shown in search results
    When I select both images
    Then I do not see the "Uploaded" field in the info panel
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 660-661
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 456-460
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

  Scenario: The uploader is hidden when the selected images have different uploaders
    Given I am signed in without edit metadata permission
    And 2 images uploaded by different people are shown in search results
    When I select both images
    Then I do not see the "Uploader" field in the info panel
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 667-668
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 186, 526-538

  Scenario: The filename is hidden when the selected images have different filenames
    Given I am signed in without edit metadata permission
    And 2 images uploaded from different files are shown in search results
    When I select both images
    Then I do not see the "Filename" field in the info panel
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 676-677
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 186, 526-538

  Scenario Outline: Differing values across selected images are summarised
    Given I am signed in <access> edit metadata permission
    And 2 images with different <field> values are shown in search results
    When I select both images
    Then the "<label>" field in the info panel shows "<summary>"

    # title-format: Differing <field> values are summarised for a user <access> edit permission
    Examples:
      | access  | field      | label     | summary                                   |
      | with    | date taken | Taken on  | Multiple dates (click ✎ to edit all)      |
      | with    | byline     | By        | Multiple bylines (click ✎ to edit all)    |
      | with    | credit     | Credit    | Multiple credits (click ✎ to edit all)    |
      | with    | copyright  | Copyright | Multiple copyrights (click ✎ to edit all) |
      | without | date taken | Taken on  | Multiple dates                            |
      | without | byline     | By        | Multiple bylines                          |
      | without | credit     | Credit    | Multiple credits                          |
      | without | copyright  | Copyright | Multiple copyrights                       |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 375-381, 419-425, 468-474, 638-644
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 186, 502-513
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.js lines 53-59

  Scenario Outline: A differing location part is summarised among the shared parts
    Given I am signed in without edit metadata permission
    And 2 images in "<shared>" with different <part> values are shown in search results
    When I select both images
    Then the "Location" field in the info panel shows "<shown>"

    # title-format: A differing <part> is summarised in the location
    Examples:
      | part        | shared                | shown                                  |
      | sublocation | London, England, UK   | (Multiple subLocations), London, England, UK |
      | city        | England, UK           | (Multiple cities), England, UK         |
      | state       | UK                    | (Multiple states), UK                  |
      | country     |                       | (Multiple countries)                   |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 491-498, 505-517
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 551-556

  Scenario: Editing a differing value overwrites it on every selected image
    Given I am signed in with edit metadata permission
    And 2 images with different credit values are shown in search results
    And I have selected both images
    When I change the credit in the info panel to "Reuters"
    Then both images have the credit "Reuters"
    And the "Credit" field in the info panel shows "Reuters"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 451-466
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 229-247
  # Evidence: kahuna/public/js/edits/service.js lines 345-351

  Scenario Outline: The location editor hints at differing values across selected images
    Given I am signed in with edit metadata permission
    And 2 images with different <part> values are shown in search results
    And I have selected both images
    When I start editing the location in the info panel
    Then I am told there are "<placeholder>" across the selection

    # title-format: The <label> input hints at differing values
    Examples:
      | part        | label       | placeholder           |
      | sublocation | Sublocation | Multiple sublocations |
      | city        | City        | Multiple cities       |
      | state       | State       | Multiple states       |
      | country     | Country     | Multiple countries    |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 532-540, 550-558, 568-576, 586-593

  Scenario: An editor applies a person tagged on some selected images to all of them
    Given I am signed in with edit metadata permission
    And 2 images are shown in search results and only one has the person "Ada Lovelace"
    And I have selected both images
    When I choose "Apply person to all" for "Ada Lovelace" in the info panel
    Then both images have the person "Ada Lovelace"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 723-731
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 318-326, 330
  # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-9
  # Evidence: kahuna/public/js/edits/list-editor.js lines 66-90

  Scenario: A viewer cannot apply a partially tagged person to all selected images
    Given I am signed in without edit metadata permission
    And 2 images are shown in search results and only one has the person "Ada Lovelace"
    When I select both images
    Then "Ada Lovelace" is shown as applying to some of the selection
    And there is no "Apply person to all" button
  # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-9
