@domain-metadata
Feature: Viewing and editing an image's domain metadata
  This lets a user see the organisation-specific domain metadata configured for images,
  grouped into collapsible sections, search by aliased fields, and lets users who may edit
  the image set string, date, number and choice fields on one or several images.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  # ---------------------------------------------------------------------------
  # Sections
  # ---------------------------------------------------------------------------
  Scenario: A domain metadata section is collapsed by default
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" is configured
    And I have opened the single image view of an image
    Then I see a "▸ Show Production metadata" button
    And I do not see the fields of the "Production" section
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784-792
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 366-391, 433-435
  # Evidence: kahuna/app/controllers/KahunaController.scala lines 78, 98

  Scenario: Showing a domain metadata section reveals its description and fields
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with the description "Production details" and a field "Producer" is configured
    And I have opened the single image view of an image
    When I click "▸ Show Production metadata"
    Then I see "Production details" in the "Production" section
    And I see the "Producer" field
    And I see a "▾ Hide Production metadata" button
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 786-798
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 427-435

  Scenario: Hiding a domain metadata section collapses it again
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And I have opened the single image view of an image
    And I have shown the "Production" section
    When I click "▾ Hide Production metadata"
    Then I do not see the fields of the "Production" section
    And I see a "▸ Show Production metadata" button
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 786-792
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 427-435

  Scenario: A shown domain metadata section stays shown after a reload
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And I have opened the single image view of an image
    And I have shown the "Production" section
    When I reload the page
    Then I see the "Producer" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 786-792
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 382-391, 427-435

  Scenario: A domain metadata model with no fields is not shown
    Given I am signed in with edit metadata permission
    And a domain metadata model "Empty" with no fields is configured
    When I open the single image view of an image
    Then I do not see an "Empty metadata" section
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 366-380

  # ---------------------------------------------------------------------------
  # Display and permissions
  # ---------------------------------------------------------------------------
  Scenario: A user with edit permission is prompted to add missing domain metadata
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the image has no "Producer" value
    And I have opened the single image view of the image
    When I show the "Production" section
    Then the "Producer" field shows "Unknown (click ✎ to add)"
    And I see an edit button for the "Producer" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784, 797-809, 832-834
  # Evidence: kahuna/public/js/image/view.html lines 169-172

  Scenario: A user without edit permission does not see a section whose fields are all empty
    Given I am signed in without edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the image has no "Production" values
    When I open the single image view of the image
    Then I do not see a "Production metadata" section
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 657-660

  Scenario: A user without edit permission sees only the domain metadata fields that have values
    Given I am signed in without edit metadata permission
    And a domain metadata model "Production" with the fields "Producer" and "Budget" is configured
    And the image has the "Producer" value "Jane Doe" and no "Budget" value
    And I have opened the single image view of the image
    When I show the "Production" section
    Then the "Producer" field shows "Jane Doe"
    And I do not see the "Budget" field
    And I do not see an edit button for the "Producer" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784, 797-809, 829-830
  # Evidence: kahuna/public/js/image/view.html lines 169-172

  Scenario Outline: A <type> field displays its value
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a <type> field "Field" is configured
    And the image has the "Field" value "<stored>"
    And I have opened the single image view of the image
    When I show the "Production" section
    Then the "Field" field shows "<shown>"

    # title-format: a <type> field shows <shown>
    Examples:
      | type     | stored                   | shown              |
      | string   | Jane Doe                 | Jane Doe           |
      | datetime | 2024-03-05T14:30:00.000Z | 5 Mar 2024, 14:30  |
      | integer  | 42                       | 42                 |
      | select   | Drama                    | Drama              |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 800-801, 830, 897, 925, 933, 962, 970, 999
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-425

  Scenario: A user with edit permission is prompted to edit differing domain metadata values together
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And 3 images with the "Producer" values "Jane", "John" and none are shown in search results
    And I have selected all 3 images
    When I show the "Production" section
    Then the "Producer" field shows "3 values (click ✎ to edit all)"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 819-821
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-425
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 32-46
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 51-54

  Scenario: A user without edit permission sees how many differing domain metadata values are selected
    Given I am signed in without edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And 2 images with the "Producer" values "Jane" and "John" are shown in search results
    And I have selected both images
    When I show the "Production" section
    Then the "Producer" field shows "2 values"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784, 822-824
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-425, 657-660
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 51-54

  # ---------------------------------------------------------------------------
  # Searching by an aliased field
  # ---------------------------------------------------------------------------
  Scenario: A field without a search alias is shown as plain text
    Given I am signed in without edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And no search alias is configured for the "Producer" field
    And the image has the "Producer" value "Jane Doe"
    And I have opened the single image view of the image
    When I show the "Production" section
    Then "Jane Doe" is not a search link
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 825-831
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 48-58

  Scenario: Clicking an aliased field value searches for images with that value
    Given I am signed in without edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the search alias "producer" is configured for the "Producer" field
    And the image has the "Producer" value "Jane Doe"
    And I have opened the single image view of the image
    And I have shown the "Production" section
    When I click "Jane Doe"
    Then the search results are shown for the query 'producer:"Jane Doe"'
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 825-829
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 421, 437
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 3-4, 48-58
  # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

  Scenario: Shift-clicking an aliased field value adds it to the current search
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the search alias "producer" is configured for the "Producer" field
    And an image with the "Producer" value "Jane" is shown in search results for "boats"
    And I have selected the image
    And I have shown the "Production" section
    When I shift-click "Jane"
    Then the search results are shown for the query "boats producer:Jane"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 825-829
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 670
  # Evidence: kahuna/public/js/search/query-filter.js lines 24-53

  Scenario: Alt-clicking an aliased field value excludes it from the current search
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the search alias "producer" is configured for the "Producer" field
    And an image with the "Producer" value "Jane" is shown in search results for "boats"
    And I have selected the image
    And I have shown the "Production" section
    When I alt-click "Jane"
    Then the search results are shown for the query "boats -producer:Jane"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 825-829
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 670
  # Evidence: kahuna/public/js/search/query-filter.js lines 24-53

  # ---------------------------------------------------------------------------
  # Editing a field
  # ---------------------------------------------------------------------------
  Scenario Outline: Opening the editor for a <type> field shows a <editor>
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a <type> field "Field" is configured
    And I have opened the single image view of an image
    And I have shown the "Production" section
    When I click the "Field" edit button
    Then a <editor> is shown for the "Field" field
    And the "Field" edit button is hidden

    # title-format: a <type> field is edited with a <editor>
    Examples:
      | type     | editor               |
      | string   | text field           |
      | datetime | date and time picker |
      | integer  | number field         |
      | select   | drop-down list       |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 801-816, 897-912, 933-949, 970-986

  Scenario Outline: Saving a <type> field updates the image
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a <type> field "Field" is configured
    And I have opened the single image view of an image
    And I have shown the "Production" section
    When I set the "Field" field to "<entered>" and save
    Then the "Field" field shows "<shown>"
    And the image still has the "Field" value "<shown>" after a reload

    # title-format: saving the <type> field shows <shown>
    Examples:
      | type     | entered          | shown             |
      | string   | Jane Doe         | Jane Doe          |
      | datetime | 2024-03-05T14:30 | 5 Mar 2024, 14:30 |
      | integer  | 42               | 42                |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 808-816, 905-912, 941-949
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 250-293
  # Evidence: kahuna/public/js/edits/service.js lines 297-331

  Scenario: Cancelling a field editor keeps the original value
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And the image has the "Producer" value "Jane Doe"
    And I have opened the single image view of the image
    And I have shown the "Production" section
    When I change the "Producer" field to "John Doe" and press Escape
    Then the "Producer" field shows "Jane Doe"
    And the "Producer" edit button is shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 803-816

  Scenario: A number field does not accept a negative number
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with an integer field "Budget" is configured
    And I have opened the single image view of an image
    And I have shown the "Production" section
    When I set the "Budget" field to "-1" and save
    Then the "Budget" editor stays open
    And the image has no "Budget" value
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 941-949

  Scenario: The choice list for an empty select field offers only the configured options
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a select field "Genre" and the options "Drama" and "Comedy" is configured
    And the image has no "Genre" value
    And I have opened the single image view of the image
    And I have shown the "Production" section
    When I click the "Genre" edit button
    Then the "Genre" choices are "Drama" and "Comedy"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 970-986
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-412

  Scenario: Choosing the blank option clears a select field
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a select field "Genre" and the options "Drama" and "Comedy" is configured
    And the image has the "Genre" value "Drama"
    And I have opened the single image view of the image
    And I have shown the "Production" section
    When I choose the blank "Genre" option and save
    Then the "Genre" field shows "Unknown (click ✎ to add)"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 970-986, 1001-1003
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-412
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 6-30

  Scenario: Saving a value for several images replaces each image's value
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And 2 images with the "Producer" values "Jane" and "John" are shown in search results
    And I have selected both images
    And I have shown the "Production" section
    When I set the "Producer" field to "Alex" and save
    Then both images have the "Producer" value "Alex"
    And the "Producer" field shows "Alex"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 803-821
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 72-87, 250-260
  # Evidence: kahuna/public/js/edits/service.js lines 323-331

  Scenario: A failed save keeps the editor open with an error
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And I have opened the single image view of an image
    And I have shown the "Production" section
    And saving metadata will fail
    When I set the "Producer" field to "Jane Doe" and save
    Then I see "failed to save (press esc to cancel)"
    And the "Producer" editor stays open
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 808-816
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 250-293

  # ---------------------------------------------------------------------------
  # Edit options (overwrite / add before / add after)
  # ---------------------------------------------------------------------------
  Scenario: Editing an edit-options field on one image shows Cancel and Save but no options
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a string field "Notes" that allows edit options is configured
    And I have opened the single image view of an image
    And I have shown the "Production" section
    When I click the "Notes" edit button
    Then "Cancel" and "Save" buttons are shown
    And I do not see the "Overwrite", "Add before" and "Add after" options
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 838-893
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 60-65

  Scenario: Editing differing values of an edit-options field offers overwrite, add before and add after
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a string field "Notes" that allows edit options is configured
    And 2 images with the "Notes" values "Boats" and "Cars" are shown in search results
    And I have selected both images
    And I have shown the "Production" section
    When I click the "Notes" edit button
    Then I see the "Overwrite", "Add before" and "Add after" options
    And "Overwrite" is selected
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 845-882
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 210, 422-423
  # Evidence: kahuna/public/js/util/constants/editOptions.js lines 1-5
  # Evidence: kahuna/public/js/components/gr-radio-list/gr-radio-list.html lines 1-12

  Scenario Outline: Saving an edit-options field for several images applies the chosen edit option
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a string field "Notes" that allows edit options is configured
    And 3 images with the "Notes" values "Boats", "Cars" and none are shown in search results
    And I have selected all 3 images
    And I have shown the "Production" section
    When I enter "Old" in the "Notes" field with the "<option>" option and click "Save"
    Then the images have the "Notes" values "<first>", "<second>" and "<third>"

    # title-format: <option> gives the Notes values <first>, <second> and <third>
    Examples:
      | option     | first     | second   | third |
      | Overwrite  | Old       | Old      | Old   |
      | Add before | Old Boats | Old Cars | Old   |
      | Add after  | Boats Old | Cars Old | Old   |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 867-893
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 250-258
  # Evidence: kahuna/public/js/edits/domainMetadata.js lines 67-85
  # Evidence: kahuna/public/js/edits/service.js lines 323-331

  Scenario: Cancelling an edit-options field keeps the original value
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a string field "Notes" that allows edit options is configured
    And the image has the "Notes" value "Boats"
    And I have opened the single image view of the image
    And I have shown the "Production" section
    When I change the "Notes" field to "Cars" and click "Cancel"
    Then the "Notes" field shows "Boats"
    And the "Notes" edit button is shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 838-893

  # ---------------------------------------------------------------------------
  # Metadata template preview
  # ---------------------------------------------------------------------------
  Scenario: Selecting a metadata template that changes metadata locks domain metadata editing
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And a metadata template sets the title "Template title"
    And I have opened the single image view of an image
    And I have shown the "Production" section
    When I select that metadata template
    Then I do not see an edit button for the "Producer" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 803-807
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 69, 588-598

  Scenario: Cancelling a metadata template restores domain metadata editing
    Given I am signed in with edit metadata permission
    And a domain metadata model "Production" with a field "Producer" is configured
    And a metadata template sets the title "Template title"
    And I have opened the single image view of an image
    And I have shown the "Production" section
    And I have selected that metadata template
    When I cancel the metadata template
    Then I see an edit button for the "Producer" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 803-807
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 647-655
