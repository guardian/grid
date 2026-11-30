Feature: Viewing and editing an image's special instructions
  This lets a user see the special instructions for the images they are viewing, along with
  any usage instructions derived from the image's usage rights category, and lets users who
  may edit the images add or change those special instructions.

  Background:
    Given the application stack is running

  # ---------------------------------------------------------------------------
  # Section shell
  # ---------------------------------------------------------------------------
  @todo
  Scenario: The special instructions section is shown on the Metadata tab
    Given I am signed in with edit metadata permission
    And I have opened the single image view of an image
    Then I see a "Special instructions" region
    And it is labelled "Special instructions"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 274-276
  # Evidence: kahuna/public/js/image/view.html lines 169-172

  # ---------------------------------------------------------------------------
  # Read-only display (without edit permission)
  # ---------------------------------------------------------------------------
  @todo
  Scenario: A user without edit permission sees the image's special instructions
    Given I am signed in without edit metadata permission
    And an image uploaded by someone else has the special instructions "Do not crop"
    And I have opened the single image view of that image
    Then the special instructions section shows "Do not crop"
    And the edit special instructions button is not shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 285-289, 313-330
  # Evidence: kahuna/public/js/image/controller.js lines 180-181
  # Evidence: kahuna/public/js/edits/service.js lines 245-248

  @todo
  Scenario: A user without edit permission sees Unknown when there are no instructions
    Given I am signed in without edit metadata permission
    And an image uploaded by someone else has no special instructions or usage instructions
    And I have opened the single image view of that image
    Then the special instructions section shows "Unknown"
    And the special instructions section does not invite me to add instructions
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 313-314, 325-329

  @todo
  Scenario: A user without edit permission sees only the usage instructions when there are no special instructions
    Given I am signed in without edit metadata permission
    And an image uploaded by someone else has usage instructions from its usage rights category
    And the image has no special instructions
    And I have opened the single image view of that image
    Then the special instructions section shows the usage instructions
    And the special instructions section does not show "Unknown"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 277-279, 313-323
  # Evidence: media-api/app/lib/ImageResponse.scala lines 125, 349-358
  # Evidence: e2e-tests/setup/config.ts lines 75-82, 123-129

  @todo
  Scenario: A user without edit permission sees that selected images have different special instructions
    Given I am signed in without edit metadata permission
    And two images uploaded by someone else have the special instructions "Do not crop" and "Credit required"
    And I have selected both images on the search page
    Then the special instructions section shows "Multiple special instructions"
    And the special instructions section does not invite me to edit them
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 291-292, 313-317
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 79-80, 180-184, 502-524
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-54
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.js lines 54-59

  # ---------------------------------------------------------------------------
  # Editable display (with edit permission)
  # ---------------------------------------------------------------------------
  @todo
  Scenario: A user with edit permission is invited to add missing special instructions
    Given I am signed in with edit metadata permission
    And an image has no special instructions or usage instructions
    And I have opened the single image view of that image
    Then the special instructions section shows "Unknown (click ✎ to add)"
    And the edit special instructions button is shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 285-289, 294, 300-304

  @todo
  Scenario: A user with edit permission is invited to add instructions beyond the usage instructions
    Given I am signed in with edit metadata permission
    And an image has usage instructions from its usage rights category
    And the image has no special instructions
    And I have opened the single image view of that image
    Then the special instructions section shows the usage instructions
    And the special instructions section shows "Click ✎ to add further instructions"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 277-279, 294, 306-310
  # Evidence: media-api/app/lib/ImageResponse.scala lines 125, 349-358
  # Evidence: e2e-tests/setup/config.ts lines 75-82, 123-129

  @todo
  Scenario: Usage instructions and special instructions are shown together
    Given I am signed in with edit metadata permission
    And an image has usage instructions from its usage rights category
    And the image has the special instructions "Do not crop"
    And I have opened the single image view of that image
    Then the special instructions section shows the usage instructions
    And the special instructions section shows "Do not crop"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 277-279, 306-310
  # Evidence: media-api/app/lib/ImageResponse.scala lines 349-358

  @todo
  Scenario: A user with edit permission is invited to edit all of the selected images' special instructions
    Given I am signed in with edit metadata permission
    And two images have the special instructions "Do not crop" and "Credit required"
    And I have selected both images on the search page
    Then the special instructions section shows "Multiple special instructions (click ✎ to edit all)"
    And the edit special instructions button is shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 285-298
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 79-80, 180-184, 502-524
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.js lines 54-59

  @todo
  Scenario: The uploader can edit their own image's special instructions without edit permission
    Given I am signed in without edit metadata permission
    And an image uploaded by me has no special instructions
    And I have opened the single image view of that image
    Then the edit special instructions button is shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 286-287
  # Evidence: kahuna/public/js/image/controller.js lines 180-181
  # Evidence: kahuna/public/js/edits/service.js lines 245-248

  # ---------------------------------------------------------------------------
  # Editing special instructions
  # ---------------------------------------------------------------------------
  @todo
  Scenario: Opening the special instructions editor shows the current text ready to extend
    Given I am signed in with edit metadata permission
    And an image has the special instructions "Do not crop"
    And I have opened the single image view of that image
    When I choose to edit the special instructions
    Then a special instructions text box containing "Do not crop" is shown
    And the text cursor is at the end of the text
    And the special instructions editor offers Cancel and Save buttons
    And the edit special instructions button is hidden
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 286-291, 332-349
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 130-135, 144-170

  @todo
  Scenario: Saving new special instructions updates the image
    Given I am signed in with edit metadata permission
    And an image has no special instructions or usage instructions
    And I have opened the special instructions editor on that image
    When I enter "Credit required" and save the special instructions
    Then the special instructions editor closes
    And the special instructions section shows "Credit required"
    And the image's special instructions are still "Credit required" after a reload
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 290, 346-348
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178, 216-218, 229-247
  # Evidence: kahuna/public/js/edits/service.js lines 345-352

  @todo
  Scenario: Cancelling the special instructions editor leaves them unchanged
    Given I am signed in with edit metadata permission
    And an image has the special instructions "Do not crop"
    And I have opened the special instructions editor on that image
    When I enter "Credit required" and cancel the special instructions editor
    Then the special instructions editor closes
    And the special instructions section shows "Do not crop"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 342-345

  @todo
  Scenario: Pressing Escape cancels the special instructions editor
    Given I am signed in with edit metadata permission
    And an image has the special instructions "Do not crop"
    And I have opened the special instructions editor on that image
    When I enter "Credit required" and press Escape
    Then the special instructions editor closes
    And the special instructions section shows "Do not crop"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 92-128

  @todo
  Scenario Outline: Pressing a modifier with Enter saves the special instructions
    Given I am signed in with edit metadata permission
    And an image has no special instructions or usage instructions
    And I have opened the special instructions editor on that image
    When I enter "Credit required" and press <shortcut>
    Then the special instructions editor closes
    And the special instructions section shows "Credit required"

    # title-format: Pressing <shortcut> saves the special instructions
    Examples:
      | shortcut      |
      | Control+Enter |
      | Meta+Enter    |
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 92-128, 216-218

  @todo
  Scenario: Pressing Enter alone adds a new line without saving
    Given I am signed in with edit metadata permission
    And an image has no special instructions or usage instructions
    And I have opened the special instructions editor on that image
    When I enter "Credit required" and press Enter
    Then the special instructions editor is still open
    And the special instructions text box contains a new line after "Credit required"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 94-110

  @todo
  Scenario: Saving special instructions for multiple selected images overwrites all of them
    Given I am signed in with edit metadata permission
    And two images have the special instructions "Do not crop" and "Credit required"
    And I have selected both images on the search page
    When I edit the special instructions to "Embargoed until Monday" and save
    Then the special instructions section shows "Embargoed until Monday"
    And both images have the special instructions "Embargoed until Monday"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 286-298, 346-348
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 130-135, 180-184, 216-218, 229-247
  # Evidence: kahuna/public/js/edits/service.js lines 345-352

  # ---------------------------------------------------------------------------
  # Metadata templates
  # ---------------------------------------------------------------------------
  @todo
  Scenario: Choosing a template that sets special instructions previews them without editing
    Given I am signed in with edit metadata permission
    And metadata templates are configured
    And an image has the special instructions "Do not crop"
    And I have opened the single image view of that image
    When I choose a metadata template that sets different special instructions
    Then the special instructions section shows the template's special instructions as a preview
    And the edit special instructions button is not shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 280-285
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 588-597

  @todo
  Scenario: Choosing a template that changes other metadata locks the special instructions
    Given I am signed in with edit metadata permission
    And metadata templates are configured
    And an image has the special instructions "Do not crop"
    And I have opened the single image view of that image
    When I choose a metadata template that changes the byline but not the special instructions
    Then the special instructions section shows "Do not crop"
    And the edit special instructions button is not shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 285-289, 294-310
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 588-597
  # Evidence: e2e-tests/setup/config.ts lines 44-50

  @todo
  Scenario: Cancelling a template restores the original special instructions
    Given I am signed in with edit metadata permission
    And metadata templates are configured
    And an image has the special instructions "Do not crop"
    And a metadata template's special instructions are being previewed on the image
    When I cancel the metadata template
    Then the special instructions section shows "Do not crop"
    And the edit special instructions button is shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 280-289
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 647-655

  @todo
  Scenario: Applying a template saves its special instructions
    Given I am signed in with edit metadata permission
    And metadata templates are configured
    And an image has the special instructions "Do not crop"
    And a metadata template's special instructions are being previewed on the image
    When I apply the metadata template
    Then the special instructions section shows the template's special instructions
    And the edit special instructions button is shown
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 280-289
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178, 638-645
