Feature: Viewing and editing an image's core metadata
  This lets a user see when an image was taken, who made it, where it was taken, who owns it,
  who uploaded it and who is in it, search for other images sharing those values, and lets
  users who may edit the image change those values for one image or a selection of images.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  # ---------------------------------------------------------------------------
  # Section shell
  # ---------------------------------------------------------------------------
  Scenario: The image metadata section is shown on the Metadata tab
    Given I am signed in without edit metadata permission
    When I open the single image view of an image
    Then I see an "Image metadata" region
    And it lists "Taken on", "Credit", "Uploaded" and "Uploader"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 355-357, 441, 660, 667
  # Evidence: kahuna/public/js/image/view.html lines 169-172

  # ---------------------------------------------------------------------------
  # Edit permission
  # ---------------------------------------------------------------------------
  Scenario: A user with edit permission sees an edit control for each editable field
    Given I am signed in with edit metadata permission
    When I open the single image view of an image
    Then I see an edit control for "Taken on", "By", "Credit", "Location" and "Copyright"
    And I see an "Add people to image" button
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 359-364, 404-409, 451-456, 499-503, 623-628, 701-710
  # Evidence: kahuna/public/js/image/controller.js lines 180-182
  # Evidence: kahuna/public/js/edits/service.js lines 245-248

  Scenario: A user without edit permission sees no edit controls
    Given I am signed in without edit metadata permission
    When I open the single image view of an image
    Then I see no edit control for any image metadata field
    And I do not see an "Add people to image" button
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 361, 406, 453, 501, 625, 706
  # Evidence: kahuna/public/js/image/controller.js lines 180-182
  # Evidence: kahuna/public/js/edits/service.js lines 245-248

  # ---------------------------------------------------------------------------
  # Empty values
  # ---------------------------------------------------------------------------
  Scenario Outline: An empty field invites an editor to add a value
    Given I am signed in with edit metadata permission
    And the image has no <field> metadata
    When I open the single image view of the image
    Then the "<label>" field shows "Unknown (click ✎ to add)"

    # title-format: An empty <label> field invites an editor to add a value
    Examples:
      | field       | label     |
      | date taken  | Taken on  |
      | byline      | By        |
      | credit      | Credit    |
      | location    | Location  |
      | copyright   | Copyright |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 383, 388, 394-395, 427, 434, 476, 483, 491-498, 519-525, 613-614, 646, 653
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 445-454, 515-524

  Scenario Outline: An empty field is shown as Unknown to a user who cannot edit
    Given I am signed in without edit metadata permission
    And the image has no <field> metadata
    When I open the single image view of the image
    Then the "<label>" field shows "Unknown"

    # title-format: An empty <label> field is shown as Unknown to a viewer
    Examples:
      | field      | label    |
      | date taken | Taken on |
      | credit     | Credit   |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 357, 383, 389, 441, 476, 484

  Scenario Outline: An empty optional field is hidden from a user who cannot edit
    Given I am signed in without edit metadata permission
    And the image has no <field> metadata
    When I open the single image view of the image
    Then I do not see the "<label>" field

    # title-format: An empty <label> field is hidden from a viewer
    Examples:
      | field     | label     |
      | byline    | By        |
      | location  | Location  |
      | copyright | Copyright |
      | people    | People    |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 394-395, 491-498, 613-614, 697-699
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 328, 338-340, 445-454

  Scenario: An editor sees the People field even when nobody is tagged
    Given I am signed in with edit metadata permission
    And the image has no people metadata
    When I open the single image view of the image
    Then I see the "People" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 697-699

  # ---------------------------------------------------------------------------
  # Displaying values and searching from them
  # ---------------------------------------------------------------------------
  Scenario: The date taken is shown to the minute
    Given I am signed in without edit metadata permission
    And the image was taken at "2024-03-15T10:30:45Z"
    When I open the single image view of the image
    Then the "Taken on" field shows "15 Mar 2024, 10:30"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 383-386
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 81, 188-194

  Scenario Outline: Clicking a metadata value searches for images sharing it
    Given I am signed in without edit metadata permission
    And the image has the <field> "<value>"
    And I have opened the single image view of the image
    When I click the "<value>" link in the "<label>" field
    Then I see search results for the query '<query>'

    # title-format: Clicking the <field> searches with <query>
    Examples:
      | field       | label     | value         | query                   |
      | byline      | By        | Jane Doe      | by:"Jane Doe"           |
      | credit      | Credit    | Reuters       | credit:Reuters          |
      | copyright   | Copyright | GNM           | copyright:GNM           |
      | sublocation | Location  | Kings Cross   | location:"Kings Cross"  |
      | city        | Location  | London        | city:London             |
      | state       | Location  | England       | state:England           |
      | country     | Location  | France        | country:France          |
      | subject     | Subjects  | sport         | subject:sport           |
      | person      | People    | Ada Lovelace  | person:"Ada Lovelace"   |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 428-432, 477-481, 505-516, 647-651, 683-695, 697-699, 723-731
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 437, 544-549
  # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57
  # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10-15

  Scenario: The location parts are shown in order separated by commas
    Given I am signed in without edit metadata permission
    And the image was taken in "Kings Cross", "London", "England", "United Kingdom"
    When I open the single image view of the image
    Then the "Location" field shows "Kings Cross, London, England, United Kingdom"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 505-517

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
  # Upload information
  # ---------------------------------------------------------------------------
  Scenario: The upload time is shown for a single image
    Given I am signed in without edit metadata permission
    And the image was uploaded at "2024-05-01T09:05:00Z"
    When I open the single image view of the image
    Then the "Uploaded" field shows "1 May 2024, 09:05"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 660-665
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 456-460

  Scenario: The upload time is hidden when several images are selected
    Given I am signed in without edit metadata permission
    And 2 images are shown in search results
    When I select both images
    Then I do not see the "Uploaded" field in the info panel
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 660-661
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 456-460
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

  Scenario: The uploader is shown without their email domain
    Given I am signed in without edit metadata permission
    And the image was uploaded by "jane.doe@example.com"
    When I open the single image view of the image
    Then the "Uploader" field shows "jane.doe"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 667-674
  # Evidence: kahuna/public/js/main.js lines 432-434
  # Evidence: kahuna/public/js/services/image-accessor.js lines 43-48

  Scenario: Clicking the uploader searches for images they uploaded
    Given I am signed in without edit metadata permission
    And the image was uploaded by "jane.doe@example.com"
    And I have opened the single image view of the image
    When I click the "jane.doe" link in the "Uploader" field
    Then I see search results for the query "uploader:jane.doe@example.com"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 670-672
  # Evidence: kahuna/public/js/search/query-filter.js lines 18-22, 55-57

  Scenario: The uploader is hidden when the selected images have different uploaders
    Given I am signed in without edit metadata permission
    And 2 images uploaded by different people are shown in search results
    When I select both images
    Then I do not see the "Uploader" field in the info panel
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 667-668
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 186, 526-538

  Scenario: The original filename is shown
    Given I am signed in without edit metadata permission
    And the image was uploaded from the file "IMG_0001.jpg"
    When I open the single image view of the image
    Then the "Filename" field shows "IMG_0001.jpg"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 676-681
  # Evidence: kahuna/public/js/services/image-accessor.js lines 43-48

  Scenario: The filename is hidden when the image has no recorded filename
    Given I am signed in without edit metadata permission
    And the image has no recorded upload filename
    When I open the single image view of the image
    Then I do not see the "Filename" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 676-677

  Scenario: The filename is hidden when the selected images have different filenames
    Given I am signed in without edit metadata permission
    And 2 images uploaded from different files are shown in search results
    When I select both images
    Then I do not see the "Filename" field in the info panel
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 676-677
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 186, 526-538

  # ---------------------------------------------------------------------------
  # Subjects
  # ---------------------------------------------------------------------------
  Scenario: Subjects are shown when the image has any
    Given I am signed in without edit metadata permission
    And the image has the subjects "sport" and "football"
    When I open the single image view of the image
    Then the "Subjects" field lists "sport" and "football"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 683-695
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 336-340
  # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-15

  Scenario: The Subjects field is hidden when the image has none
    Given I am signed in without edit metadata permission
    And the image has no subjects
    When I open the single image view of the image
    Then I do not see the "Subjects" field
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 683, 687
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 336-340

  Scenario: Subjects cannot be removed even by an editor
    Given I am signed in with edit metadata permission
    And the image has the subjects "sport"
    When I open the single image view of the image
    Then the "sport" subject has no remove button
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 689-694
  # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 16-22

  # ---------------------------------------------------------------------------
  # Multiple selected images
  # ---------------------------------------------------------------------------
  Scenario Outline: Differing values across selected images are summarised for an editor
    Given I am signed in with edit metadata permission
    And 2 images with different <field> values are shown in search results
    When I select both images
    Then the "<label>" field in the info panel shows "<summary> (click ✎ to edit all)"

    # title-format: Differing <field> values are summarised for an editor
    Examples:
      | field      | label     | summary             |
      | date taken | Taken on  | Multiple dates      |
      | byline     | By        | Multiple bylines    |
      | credit     | Credit    | Multiple credits    |
      | copyright  | Copyright | Multiple copyrights |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 375-377, 419-421, 468-470, 638-640
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 186, 502-513
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.js lines 53-59

  Scenario Outline: Differing values across selected images are summarised for a viewer
    Given I am signed in without edit metadata permission
    And 2 images with different <field> values are shown in search results
    When I select both images
    Then the "<label>" field in the info panel shows "<summary>"

    # title-format: Differing <field> values are summarised for a viewer
    Examples:
      | field      | label     | summary             |
      | date taken | Taken on  | Multiple dates      |
      | byline     | By        | Multiple bylines    |
      | credit     | Credit    | Multiple credits    |
      | copyright  | Copyright | Multiple copyrights |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 379-381, 423-425, 472-474, 642-644
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 186, 502-513
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54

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
    Then the "<label>" input shows the placeholder "<placeholder>"

    # title-format: The <label> input hints at differing values
    Examples:
      | part        | label       | placeholder           |
      | sublocation | Sublocation | Multiple sublocations |
      | city        | City        | Multiple cities       |
      | state       | State       | Multiple states       |
      | country     | Country     | Multiple countries    |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 532-540, 550-558, 568-576, 586-593

  # ---------------------------------------------------------------------------
  # Editing single values
  # ---------------------------------------------------------------------------
  Scenario: An editor changes the date taken
    Given I am signed in with edit metadata permission
    And the image was taken at "2024-03-15T10:30:00Z"
    And I have opened the single image view of the image
    When I change the date taken to "2024-03-16T08:15"
    Then the "Taken on" field shows "16 Mar 2024, 08:15"
    And the image's date taken is saved
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 359-373, 383-386
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 229-233, 242-247

  Scenario Outline: An editor changes a text field
    Given I am signed in with edit metadata permission
    And the image has the <field> "<old>"
    And I have opened the single image view of the image
    When I change the <field> to "<new>"
    Then the "<label>" field shows "<new>"
    And the image's <field> is saved as "<new>"

    # title-format: An editor changes the <field>
    Examples:
      | field     | label     | old      | new         |
      | byline    | By        | Jane Doe | John Smith  |
      | credit    | Credit    | Reuters  | Getty       |
      | copyright | Copyright | GNM      | Jane Doe    |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 404-417, 451-466, 623-636
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 229, 242-247
  # Evidence: kahuna/public/js/edits/service.js lines 345-351

  Scenario: Cancelling an edit leaves the value unchanged
    Given I am signed in with edit metadata permission
    And the image has the byline "Jane Doe"
    And I have opened the single image view of the image
    When I start editing the byline, type "John Smith" and cancel
    Then the "By" field shows "Jane Doe"
    And no metadata change is saved
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 404-417

  Scenario: The credit editor suggests previously used credits
    Given I am signed in with edit metadata permission
    And images with the credits "Reuters" and "Reuters Pictures" exist
    And I have opened the single image view of another image
    When I start editing the credit and type "Reu"
    Then I am offered "Reuters" and "Reuters Pictures" as suggestions
    And I am offered no more than 8 suggestions
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 459-461
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 196-204
  # Evidence: kahuna/public/js/services/api/media-api.js lines 107

  # ---------------------------------------------------------------------------
  # Editing location
  # ---------------------------------------------------------------------------
  Scenario: Opening the location editor shows a field for each part of the location
    Given I am signed in with edit metadata permission
    And I have opened the single image view of an image
    When I start editing the location
    Then I see "Sublocation", "City", "State" and "Country" inputs
    And I see "Cancel" and "Save" buttons
    And the location summary is hidden
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 491-494, 499-505, 519, 528-608

  Scenario: An editor saves a changed location
    Given I am signed in with edit metadata permission
    And the image was taken in "", "London", "", "United Kingdom"
    And I have opened the single image view of the image
    When I change the location city to "Manchester" and save
    Then the "Location" field shows "Manchester, United Kingdom"
    And the image's location is saved with the city "Manchester"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 505-517, 529, 550-563, 604-606
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 220-227, 242-247

  Scenario: Cancelling the location editor leaves the location unchanged
    Given I am signed in with edit metadata permission
    And the image was taken in "", "London", "", "United Kingdom"
    And I have opened the single image view of the image
    When I change the location city to "Manchester" and cancel
    Then the "Location" field shows "London, United Kingdom"
    And no metadata change is saved
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 599-602

  # ---------------------------------------------------------------------------
  # People
  # ---------------------------------------------------------------------------
  Scenario: People in the image are shown read-only to a user who cannot edit
    Given I am signed in without edit metadata permission
    And the image has the people "Ada Lovelace"
    When I open the single image view of the image
    Then the "People" field lists "Ada Lovelace"
    And the "Ada Lovelace" person has no remove button
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 697-699, 723-731
  # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-22

  Scenario: An editor adds a person to the image
    Given I am signed in with edit metadata permission
    And the image has no people metadata
    And I have opened the single image view of the image
    When I add the person "Ada Lovelace"
    Then the "People" field lists "Ada Lovelace"
    And the image's people are saved as "Ada Lovelace"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 701-722
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 229-236, 301-311, 318-326, 328-330

  Scenario: An editor removes a person from the image
    Given I am signed in with edit metadata permission
    And the image has the people "Ada Lovelace" and "Alan Turing"
    And I have opened the single image view of the image
    When I remove the person "Alan Turing"
    Then the "People" field lists only "Ada Lovelace"
    And the image's people are saved as "Ada Lovelace"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 723-731
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 301-317, 329
  # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 16-22
  # Evidence: kahuna/public/js/edits/list-editor.js lines 92-106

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

  # ---------------------------------------------------------------------------
  # Metadata template preview
  # ---------------------------------------------------------------------------
  Scenario Outline: Choosing a metadata template previews its value in an editable input
    Given I am signed in with edit metadata permission
    And a metadata template that sets the <field> to "<value>" is configured
    And I have opened the single image view of an image with a different <field>
    When I choose that metadata template
    Then the "<label>" field shows an input containing "<value>"

    # title-format: A template preview shows the <field> in an input
    Examples:
      | field     | label     | value        |
      | byline    | By        | Staff        |
      | credit    | Credit    | The Guardian |
      | copyright | Copyright | GNM          |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 2-15, 396-402, 443-449, 615-621
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 63, 588-597

  Scenario: Edit controls are hidden while a metadata template is being previewed
    Given I am signed in with edit metadata permission
    And a metadata template that sets the credit to "The Guardian" is configured
    And I have opened the single image view of an image with a different credit
    When I choose that metadata template
    Then I see no edit control for any image metadata field
    And I do not see an "Add people to image" button
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 361, 406, 453, 501, 625, 706
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 588-597

  Scenario: Cancelling a metadata template preview restores the original values and edit controls
    Given I am signed in with edit metadata permission
    And a metadata template that sets the credit to "The Guardian" is configured
    And the image has the credit "Reuters"
    And I have opened the single image view of the image
    When I choose that metadata template and then cancel it
    Then the "Credit" field shows "Reuters"
    And I see an edit control for "Credit"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 443-456, 477-481
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 647-655

  Scenario: Applying a metadata template restores the edit controls
    Given I am signed in with edit metadata permission
    And a metadata template that sets the credit to "The Guardian" is configured
    And I have opened the single image view of an image with a different credit
    When I choose and apply that metadata template
    Then the "Credit" field shows "The Guardian"
    And I see an edit control for "Credit"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 450-456, 477-481
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 638-645
