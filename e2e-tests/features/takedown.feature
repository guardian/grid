@takedown
Feature: Taking down an image
  This lets a user with permission take an image down from the Takedown page, reached from
  the secondary menu of the single image view. Takedown is a two-step process: first the
  image must be removed from all pending and published content, then it is deleted from
  Grid by soft delete, hard delete or a permanent deny-use lease. Each step is shown as
  complete, current or locked.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  # ---------------------------------------------------------------------------
  # Reaching the takedown page
  # ---------------------------------------------------------------------------
  Scenario: A user who can delete usages sees the Takedown link in the secondary menu
    Given I have delete usages permission
    When I open the single image view of an image
    And I open the secondary navigation menu
    Then I see a "Takedown" link
  # Evidence: kahuna/public/js/common/user-actions.html lines 10-12
  # Evidence: kahuna/public/js/components/gr-top-bar/gr-top-bar.js lines 31-44
  # Evidence: kahuna/public/js/image/view.html lines 11
  # Evidence: kahuna/public/js/image/controller.js lines 187-192

  Scenario: A user who cannot delete usages does not see the Takedown link
    Given I do not have delete usages permission
    When I open the single image view of an image
    And I open the secondary navigation menu
    Then I do not see a "Takedown" link
  # Evidence: kahuna/public/js/common/user-actions.html lines 10
  # Evidence: kahuna/public/js/image/controller.js lines 187-192
  # Evidence: kahuna/public/js/services/image/usages.js lines 15-23

  Scenario: Following the Takedown link opens the takedown page for the image
    Given I have delete usages permission
    When I open the single image view of an image
    And I open the secondary navigation menu
    And I follow the "Takedown" link
    Then I am on the takedown page for the image
    And I see the heading "Takedown image"
    And I see the image ID on the takedown page
    And I see the takedown steps "Delete from content" and "Delete from Grid"
  # Evidence: kahuna/public/js/common/user-actions.html lines 11
  # Evidence: kahuna/public/js/takedown/index.ts lines 31-35
  # Evidence: kahuna/public/js/takedown/takedown-page.tsx lines 29-40, 98, 108

  # ---------------------------------------------------------------------------
  # Access control
  # ---------------------------------------------------------------------------
  Scenario Outline: An invalid image ID shows an error instead of the takedown page
    When I open the takedown page for the image ID "<imageId>"
    Then I see the image error "Invalid image ID"

    # title-format: The image ID <imageId> is rejected
    # Kahuna's server only routes lower-case alphanumeric ids (kahuna conf/routes), so these
    # are the ones that reach the page.
    Examples:
      | imageId                                   |
      | 1234                                      |
      | 0123456789abcdef0123456789abcdef0123456z  |
  # Evidence: kahuna/public/js/takedown/index.ts lines 20-23, 37-57
  # Evidence: kahuna/conf/routes lines 8

  Scenario: A user without permission to take down the image is shown an error
    Given I do not have delete usages permission
    When I open the takedown page for the image
    Then I see the image error "You do not have permission to take down this image"
  # Evidence: kahuna/public/js/takedown/index.ts lines 75-118

  Scenario: The takedown page is unavailable when the takedown feature is disabled
    Given I have delete usages permission
    And the takedown feature is disabled
    When I open the takedown page for the image
    Then I see the image error "You do not have permission to take down this image"
  # Evidence: kahuna/public/js/takedown/index.ts lines 88-97

  # Kahuna doesn't do this yet: with no image, TakedownContextProvider never fetches the
  # image's web articles, so "Delete from content" stays the current step and "Delete from
  # Grid" stays locked (takedown-context.tsx lines 119-122, 211-218). Tagged @todo until it's fixed.
  @todo
  Scenario: The takedown page still opens for an image that has already been hard deleted
    Given I have delete usages permission
    And the image has been hard deleted from Grid
    When I open the takedown page for the image
    Then the "Delete from content" step is complete
    And the "Delete from Grid" step is complete
    And I see "This image has been hard deleted from Grid."
    And I do not see a "Choose delete method" control
  # Evidence: kahuna/public/js/takedown/index.ts lines 64-72, 99-104
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 28-31, 120-122
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 63-65, 73-75

  # ---------------------------------------------------------------------------
  # Step 1: Delete from content
  # ---------------------------------------------------------------------------
  Scenario: An image still used in web articles cannot progress past the first step
    Given I have delete usages permission
    And the image is used in the web article "Storm hits coast", which is published
    When I open the takedown page for the image
    Then the "Delete from content" step is current
    And the "Delete from Grid" step is locked
    And I see "This image is currently used in the following web articles. Remove it before continuing."
    And I see "Storm hits coast [Published]" in the "Delete from content" step
    And the "Choose delete method" control is disabled
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 211-234
  # Evidence: kahuna/public/js/takedown/delete-from-content-step.tsx lines 104-144
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 124, 330, 356

  Scenario: A published article links to both the Guardian and Composer
    Given I have delete usages permission
    And the image is used in the web article "Storm hits coast", which is published
    When I open the takedown page for the image
    Then the "Storm hits coast" article has a "Guardian" link and a "Composer" link
  # Evidence: kahuna/public/js/takedown/delete-from-content-step.tsx lines 151-172

  Scenario: An unpublished article links only to Composer
    Given I have delete usages permission
    And the image is used in the web article "Draft story", which is not published
    When I open the takedown page for the image
    Then the "Draft story" article has a "Composer" link
    And the "Draft story" article has no "Guardian" link
    And I do not see "Draft story [Published]"
  # Evidence: kahuna/public/js/takedown/delete-from-content-step.tsx lines 134-172

  Scenario: An article with no title is shown as "No title given"
    Given I have delete usages permission
    And the image is used in a web article with no title
    When I open the takedown page for the image
    Then I see "No title given" in the "Delete from content" step
  # Evidence: kahuna/public/js/takedown/delete-from-content-step.tsx lines 134

  Scenario: Fronts usages are listed for review
    Given I have delete usages permission
    And the image has a fronts usage on the front "uk/sport"
    When I open the takedown page for the image
    Then I see "This image has been used in below fronts. Please review and ensure that the image is no longer live in fronts before proceeding."
    And I see a "uk/sport" link in the "Delete from content" step
  # Evidence: kahuna/public/js/takedown/delete-from-content-step.tsx lines 62-64, 182-212

  Scenario: Pending print usages are listed for removal from InDesign
    Given I have delete usages permission
    And the image has a pending print usage in the InDesign page "Sport p12"
    When I open the takedown page for the image
    Then I see "This image is used in below pending print articles. Please remove it from InDesign before proceeding."
    And I see "Sport p12" in the "Delete from content" step
  # Evidence: kahuna/public/js/takedown/delete-from-content-step.tsx lines 65-67, 217-246

  Scenario: An image not used in any web articles unlocks the Delete from Grid step
    Given I have delete usages permission
    And the image is not used in any web articles
    When I open the takedown page for the image
    Then I see "This image is not currently used in any pending or published web articles."
    And the "Delete from content" step is complete
    And the "Delete from Grid" step is current
  # Evidence: kahuna/public/js/takedown/delete-from-content-step.tsx lines 92-101
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 211-234
  # Evidence: kahuna/public/js/takedown/takedown-step.tsx lines 69

  Scenario: The first step completes once the image is removed from its last article
    Given I have delete usages permission
    And the image is used in the web article "Storm hits coast", which is published
    And I have opened the takedown page for the image
    When the image is removed from the "Storm hits coast" article
    Then the "Delete from content" step becomes complete
    And the "Delete from Grid" step becomes current
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 142-174, 211-218

  # ---------------------------------------------------------------------------
  # Step 2: Delete from Grid - what will be deleted
  # ---------------------------------------------------------------------------
  Scenario: The crops and usages that will be deleted are listed
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image has a "5:3" crop
    And the image has a published digital usage in "Storm hits coast"
    And the image has 2 download usages
    When I open the takedown page for the image
    Then I see "Performing this action will delete following crops and usages from Grid:"
    And the "Crops" list shows "5:3"
    And the "Usages" list shows "Storm hits coast [Published]"
    And the "Usages" list shows "2 downloads"
  # Evidence: kahuna/public/js/takedown/crops-and-usages.tsx lines 11-31, 54-58, 73-213

  Scenario: An image with no crops or usages has nothing listed for deletion
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image has no crops
    And the image has no usages
    When I open the takedown page for the image
    Then I do not see "Performing this action will delete following crops and usages from Grid:"
  # Evidence: kahuna/public/js/takedown/crops-and-usages.tsx lines 57-58, 73-75

  Scenario: Choosing Deny Lease keeps downloads and published print usages in Grid
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image has a published print usage in the InDesign page "Sport p12"
    And the image has a published digital usage in "Storm hits coast"
    And I have opened the takedown page for the image
    When I choose the "Deny Lease" delete method
    Then I see "Below usages will remain in Grid:"
    And I see "Sport p12 [Published]" in the usages that will remain
    And the "Usages" list shows "Storm hits coast [Published]"
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 140-153
  # Evidence: kahuna/public/js/takedown/crops-and-usages.tsx lines 216-252

  # ---------------------------------------------------------------------------
  # Step 2: Delete from Grid - choosing and confirming a method
  # ---------------------------------------------------------------------------
  Scenario Outline: The available delete methods depend on how the image has already been deleted
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image <state>
    When I open the takedown page for the image
    Then the "Choose delete method" options are <options>

    # title-format: An image that <state> can be deleted by <options>
    Examples:
      | state                            | options                                     |
      | has not been deleted             | "Soft Delete", "Hard Delete", "Deny Lease"  |
      | has a permanent deny-use lease   | "Soft Delete", "Hard Delete"                |
      | has been soft deleted            | "Hard Delete"                               |
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 38-86, 125-129
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 23-55

  Scenario: Continue is disabled until a delete method is chosen
    Given I have delete usages permission
    And the image is not used in any web articles
    When I open the takedown page for the image
    Then the "Continue" button is disabled
    When I choose the "Soft Delete" delete method
    Then the "Continue" button is enabled
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 354-360

  Scenario: Continuing asks the user to confirm the chosen delete method
    Given I have delete usages permission
    And the image is not used in any web articles
    And I have opened the takedown page for the image
    When I choose the "Hard Delete" delete method
    And I press the "Continue" button
    Then I see a "Confirm Hard Delete" button
    And I see a "Cancel" button
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 155-159, 362-395

  Scenario: Cancelling the confirmation deletes nothing
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image has a "5:3" crop
    And I have opened the takedown page for the image
    When I choose the "Hard Delete" delete method
    And I press the "Continue" button
    And I press the "Cancel" button
    Then I see a "Continue" button
    And the image still exists in Grid
    And the image still has its crops
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 273-276, 353-360

  Scenario: Confirming soft delete removes crops and usages and soft deletes the image
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image has a "5:3" crop
    And the image has a published digital usage in "Storm hits coast"
    And I have opened the takedown page for the image
    When I confirm the "Soft Delete" delete method
    Then the image's crops have been deleted
    And the image's usages have been deleted
    And the image is soft deleted in Grid
    And I see "This image has been soft deleted from Grid. You may hard delete it if necessary."
    And the "Choose delete method" options are "Hard Delete"
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 159-215, 230-236, 247-271
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 111-117

  Scenario: Confirming hard delete removes the image from Grid
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image has a "5:3" crop
    And I have opened the takedown page for the image
    When I confirm the "Hard Delete" delete method
    Then the image no longer exists in Grid
    And the "Delete from Grid" step is complete
    And I see "This image has been hard deleted from Grid."
    And I do not see a "Choose delete method" control
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 197-205, 230-233, 247-271, 73-75
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 211-222

  Scenario: Confirming deny lease adds a permanent deny-use lease and keeps protected usages
    Given I have delete usages permission
    And the image is not used in any web articles
    And the image has a published print usage in the InDesign page "Sport p12"
    And the image has a published digital usage in "Storm hits coast"
    And I have opened the takedown page for the image
    When I confirm the "Deny Lease" delete method
    Then the image has a "deny-use" lease with no end date and the notes "Image takedown"
    And the image still has the published print usage "Sport p12"
    And the image no longer has the usage "Storm hits coast"
    And I see "This image has been denied lease in Grid. You may soft delete or hard delete it if necessary."
    And the "Choose delete method" options are "Soft Delete", "Hard Delete"
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 140-180, 216-240
  # Evidence: kahuna/public/js/takedown/takedown-context.tsx lines 23-26, 40-46

  Scenario: A failed deletion shows an error and leaves the image in place
    Given I have delete usages permission
    And the image is not used in any web articles
    And deleting the image will fail
    And I have opened the takedown page for the image
    When I confirm the "Soft Delete" delete method
    Then I see an error starting "Failed to perform soft-delete on image. Reason:"
    And the image still exists in Grid
    And I see a "Continue" button
  # Evidence: kahuna/public/js/takedown/delete-from-grid-step.tsx lines 247-271
