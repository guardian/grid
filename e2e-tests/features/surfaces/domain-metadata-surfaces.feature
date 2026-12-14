@domain-metadata
Feature: Domain metadata in the single image view and search results panel
  The single image view and search results panel share the domain metadata section.
  domain-metadata.feature covers its common behaviour in the single image view. These
  scenarios check the search panel wiring and behaviour specific to each surface.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  # Smoke: the search results panel passes the image and edit permission to the section.
  Scenario: A viewer sees domain metadata in the search results panel
    Given I am signed in without edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the image has the "Producer" value "Jane"
    And I have opened the image in the search results panel
    When I show the "Production" section
    Then the "Producer" domain metadata field shows "Jane"
    And I do not see an edit button for the "Producer" field
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.js lines 54-59
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 789-810, 830-835

  Scenario: Search results keep a domain metadata change after reselecting the image
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the image has the "Producer" value "Jane"
    And I have opened the image in the search results panel
    And I have shown the "Production" section
    When I set the "Producer" field to "Alex" and save
    And I deselect the image and select it again
    Then the "Producer" domain metadata field shows "Alex"
  # Evidence: kahuna/public/js/search/results.js lines 831-849
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 789-803, 830-835

  Scenario: The search results panel shows domain metadata only when an image is selected
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And 2 images are shown in search results
    Then I do not see the "Production" section
    When I select both images
    Then the "Production" section is collapsed
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 789-796

  # The search panel can narrow the current search.
  Scenario Outline: Modifier-clicking an aliased field value changes the current search
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the search alias "producer" is configured for the "Producer" field
    And an image with the "Producer" value "Jane" is shown in search results for "boats"
    And I have selected the image
    And I have shown the "Production" section
    When I <modifier>-click the "Jane" domain metadata value
    Then the search results are shown for the query "<query>"

    # title-format: <modifier>-clicking an aliased field value <effect> the current search
    Examples:
      | modifier | effect           | query                |
      | shift    | adds it to       | boats producer:Jane  |
      | alt      | excludes it from | boats -producer:Jane |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 830-834
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 670
  # Evidence: kahuna/public/js/search/query-filter.js lines 24-53
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

  # The search panel can show and edit a selection of several images.
  Scenario: A user with edit permission is prompted to edit differing domain metadata values together
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And images with these domain metadata values are shown in search results:
      | Producer |
      | Jane     |
      | John     |
      |          |
    And I have selected all 3 images
    When I show the "Production" section
    Then the "Producer" domain metadata field shows "3 values (click ✎ to edit all)"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 824-826
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-425
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 32-46
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

  Scenario: A user without edit permission sees how many differing domain metadata values are selected
    Given I am signed in without edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And images with these domain metadata values are shown in search results:
      | Producer |
      | Jane     |
      | John     |
    And I have selected both images
    When I show the "Production" section
    Then the "Producer" domain metadata field shows "2 values"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 789, 827-829
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-425, 657-660
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

  Scenario: Saving a value for several images replaces each image's value
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And images with these domain metadata values are shown in search results:
      | Producer |
      | Jane     |
      | John     |
    And I have selected both images
    And I have shown the "Production" section
    When I set the "Producer" field to "Alex" and save
    Then every selected image has the "Producer" value "Alex"
    And the "Producer" domain metadata field shows "Alex"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 808-825
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 72-87, 250-260
  # Evidence: kahuna/public/js/edits/service.js lines 323-331
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
  # Overwrite is the default edit option, so its row saves without choosing one.
  Scenario Outline: Saving an edit-options field for several images applies the chosen edit option
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a text field "Notes" that allows edit options is configured
    And images with these domain metadata values are shown in search results:
      | Notes |
      | Boats |
      | Cars  |
      |       |
    And I have selected all 3 images
    And I have shown the "Production" section
    When I save "Old" to the "Notes" field <how>
    Then the images have these domain metadata values:
      | Notes    |
      | <first>  |
      | <second> |
      | <third>  |

    # title-format: <option> gives the Notes values <first>, <second> and <third>
    Examples:
      | option              | how                             | first     | second   | third |
      | Overwrite (default) | without choosing an edit option | Old       | Old      | Old   |
      | Add before          | using "Add before"              | Old Boats | Old Cars | Old   |
      | Add after           | using "Add after"               | Boats Old | Cars Old | Old   |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 843-896
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 210, 250-258, 422-423
  # Evidence: kahuna/public/js/util/constants/editOptions.js lines 1-5
  # Evidence: kahuna/public/js/components/gr-radio-list/gr-radio-list.html lines 1-12
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 67-85
  # Evidence: kahuna/public/js/edits/service.js lines 323-331
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
