@domain-metadata
Feature: Viewing and editing an image's domain metadata
  This lets a user see the organisation-specific domain metadata configured for images,
  grouped into collapsible sections, search by aliased fields, and lets users who may edit
  the image set text, date, number and choice fields. These shared behaviours are covered
  in the single image view; domain-metadata-surfaces.feature covers the other surface.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: A domain metadata section is collapsed until the user shows it

    Background:
      Given I am signed in with edit metadata permission

    Scenario: A domain metadata section is collapsed by default
      Given a domain metadata model "Production" is configured
      When I open the single image view of an image
      Then the "Production" section is collapsed
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784-792
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 366-391, 433-435
    # Evidence: kahuna/app/controllers/KahunaController.scala lines 78, 98

    Scenario: Showing a domain metadata section reveals its description and fields
      Given a domain metadata model "Production" with the description "Production details" and a field "Producer" is configured
      And I have opened the single image view of an image
      When I show the "Production" section
      Then I see "Production details" in the "Production" section
      And I see the "Producer" domain metadata field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 786-798
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 427-435

    Scenario: Hiding a domain metadata section collapses it again
      Given a domain metadata model "Production" with a field "Producer" is configured
      And I have opened the single image view of an image
      And I have shown the "Production" section
      When I hide the "Production" section
      Then the "Production" section is collapsed
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 786-792
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 427-435

    Scenario: A shown domain metadata section stays shown after a reload
      Given a domain metadata model "Production" with a field "Producer" is configured
      And I have opened the single image view of an image
      And I have shown the "Production" section
      When I reload the page
      Then I see the "Producer" domain metadata field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 786-792
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 382-391, 427-435

  Rule: A domain metadata section appears only when it has fields the user can see or fill in

    Scenario: A domain metadata model with no fields is not shown
      Given I am signed in with edit metadata permission
      And a domain metadata model "Empty" with no fields is configured
      When I open the single image view of an image
      Then I do not see the "Empty" section
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 366-380

    Scenario: A user without edit permission does not see a section whose fields are all empty
      Given I am signed in without edit metadata permission
      And a domain metadata model "Production" with a field "Producer" is configured
      And the image has no "Production" metadata
      When I open the single image view of the image
      Then I do not see the "Production" section
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 657-660

  Rule: A user with edit permission is prompted to fill in or edit every field

    Background:
      Given I am signed in with edit metadata permission
      And a domain metadata model "Production" with a field "Producer" is configured

    Scenario: A user with edit permission is prompted to add missing domain metadata
      Given the image has no "Producer" value
      And I have opened the single image view of the image
      When I show the "Production" section
      Then the "Producer" domain metadata field shows "Unknown (click ✎ to add)"
      And I see an edit button for the "Producer" field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784, 797-809, 832-834
    # Evidence: kahuna/public/js/image/view.html lines 169-172

  Rule: A user without edit permission sees only the values that are set

    Background:
      Given I am signed in without edit metadata permission

    Scenario: A user without edit permission sees only the domain metadata fields that have values
      Given a domain metadata model "Production" with the fields "Producer" and "Budget" is configured
      And the image has the "Producer" value "Jane Doe" and no "Budget" value
      And I have opened the single image view of the image
      When I show the "Production" section
      Then the "Producer" domain metadata field shows "Jane Doe"
      And I do not see the "Budget" domain metadata field
      And I do not see an edit button for the "Producer" field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 784, 797-809, 829-830
    # Evidence: kahuna/public/js/image/view.html lines 169-172

  Rule: The value of a field with a search alias searches for images with that value

    Background:
      Given a domain metadata model "Production" with a field "Producer" is configured

    Scenario: A field without a search alias is shown as plain text
      Given I am signed in without edit metadata permission
      And no search alias is configured for the "Producer" field
      And the image has the "Producer" value "Jane Doe"
      And I have opened the single image view of the image
      When I show the "Production" section
      Then "Jane Doe" is not a search link
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 825-831
    # Evidence: kahuna/public/js/edits/domainMetadata.js lines 48-58

    Scenario: Clicking an aliased field value searches for images with that value
      Given I am signed in without edit metadata permission
      And the search alias "producer" is configured for the "Producer" field
      And the image has the "Producer" value "Jane Doe"
      And I have opened the single image view of the image
      And I have shown the "Production" section
      When I click the "Jane Doe" domain metadata value
      Then the search results are shown for the query 'producer:"Jane Doe"'
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 825-829
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 421, 437
    # Evidence: kahuna/public/js/edits/domainMetadata.js lines 3-4, 48-58
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

  Rule: Each type of field is displayed and edited with an editor suited to its type

    Background:
      Given I am signed in with edit metadata permission

    Scenario Outline: Editing a <type> field uses a <editor>
      Given a domain metadata model "Production" with a <type> field "Field" is configured
      And I have opened the single image view of an image
      And I have shown the "Production" section
      When I start editing the "Field" field
      Then the "Field" field is being edited with a <editor>

      # title-format: a <type> field is edited with a <editor>
      Examples:
        | type   | editor               |
        | text   | text box             |
        | date   | date and time picker |
        | number | number box           |
        | choice | drop-down list       |
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 801-816, 897-912, 933-949, 970-986

    Scenario Outline: Saving a <type> field updates the image
      Given a domain metadata model "Production" with a <type> field "Field" is configured
      And I have opened the single image view of an image
      And I have shown the "Production" section
      When I set the "Field" field to "<entered>" and save
      Then the "Field" domain metadata field shows "<shown>"
      And the image still has the "Field" value "<shown>" after a reload

      # title-format: saving the <type> field shows <shown>
      Examples:
        | type   | entered          | shown             |
        | text   | Jane Doe         | Jane Doe          |
        | date   | 2024-03-05T14:30 | 5 Mar 2024, 14:30 |
        | number | 42               | 42                |
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 808-816, 905-912, 941-949
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 250-293
    # Evidence: kahuna/public/js/edits/service.js lines 297-331

    Scenario Outline: Cancelling an edit keeps the original value
      Given a domain metadata model "Production" with <field> is configured
      And the image has the "Field" value "Jane Doe"
      And I have opened the single image view of the image
      And I have shown the "Production" section
      When I change the "Field" field to "John Doe" and cancel
      Then the "Field" domain metadata field shows "Jane Doe"
      And the "Field" field is no longer being edited
      And no metadata change is saved

      # title-format: cancelling an edit of <kind> keeps the original value
      Examples:
        | kind                  | field                                         |
        | a field               | a field "Field"                               |
        | an edit-options field | a text field "Field" that allows edit options |
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 803-816, 838-893

    Scenario: A negative number cannot be saved
      Given a domain metadata model "Production" with a number field "Budget" is configured
      And I have opened the single image view of an image
      And I have shown the "Production" section
      When I set the "Budget" field to "-1" and save
      Then the "Budget" field is still being edited
      And no "Budget" value was saved on the image
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 941-949

    # Note: known bug. batchUpdateDomainMetadataField saves through trackAll, which logs a failed
    # save and resolves with only the images that saved, so updateDomainMetadataField's catch never
    # returns the error. trackAll then emits images-updated with no images, which empties the
    # panel's selection and hides the section. Tagged @fail until a failed save is reported.
    @fail
    Scenario: A failed save keeps the editor open with an error
      Given a domain metadata model "Production" with a field "Producer" is configured
      And I have opened the single image view of an image
      And I have shown the "Production" section
      And saving metadata will fail
      When I set the "Producer" field to "Jane Doe" and save
      Then I see "failed to save (press esc to cancel)" in the domain metadata section
      And the "Producer" field is still being edited
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 808-816
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 250-293

  Rule: A choice field offers a blank option only when there is a value to clear

    Background:
      Given I am signed in with edit metadata permission
      And a domain metadata model "Production" with a choice field "Genre" and the options "Drama" and "Comedy" is configured

    Scenario: An empty choice field offers no blank option
      Given the image has no "Genre" value
      And I have opened the single image view of the image
      And I have shown the "Production" section
      When I start editing the "Genre" field
      Then the "Genre" choices are "Drama" and "Comedy"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 970-986
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-412

    Scenario: Choosing the blank option clears a choice field
      Given the image has the "Genre" value "Drama"
      And I have opened the single image view of the image
      And I have shown the "Production" section
      When I choose the blank "Genre" option and save
      Then the "Genre" domain metadata field shows "Unknown (click ✎ to add)"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 970-986, 1001-1003
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 397-412
    # Evidence: kahuna/public/js/edits/domainMetadata.js lines 6-30

  Rule: A text field with edit options can be edited on one image

    Background:
      Given I am signed in with edit metadata permission
      And a domain metadata model "Production" with a text field "Notes" that allows edit options is configured

    Scenario: Editing an edit-options field on one image offers no edit options
      Given I have opened the single image view of an image
      And I have shown the "Production" section
      When I start editing the "Notes" field
      Then "Cancel" and "Save" buttons are shown
      And I do not see the "Overwrite", "Add before" and "Add after" options for the "Notes" field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 838-893
    # Evidence: kahuna/public/js/edits/domainMetadata.js lines 60-65

  Rule: A metadata template that changes metadata locks domain metadata editing

    Background:
      Given I am signed in with edit metadata permission
      And a domain metadata model "Production" with a field "Producer" is configured
      And a metadata template that changes the image's metadata
      And I have opened the single image view of an image
      And I have shown the "Production" section

    Scenario: Selecting a metadata template that changes metadata locks domain metadata editing
      When I select that metadata template
      Then I do not see an edit button for the "Producer" field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 2, 808-810
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 69, 588-598

    Scenario: Cancelling a metadata template restores domain metadata editing
      Given I have selected that metadata template, which locks domain metadata editing
      When I cancel the metadata template
      Then I see an edit button for the "Producer" field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 2, 808-810
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 647-655
