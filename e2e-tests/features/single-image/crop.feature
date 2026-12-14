@crop
Feature: Cropping an image in the crop view
  This lets a user open a croppable image in the crop view, choose a crop type or exact
  dimensions, see warnings about the crop and the image's cost, and create a crop that
  is then selected on the single image view.

  Background:
    Given I am signed in through pan-domain auth

  # ---------------------------------------------------------------------------
  # Getting to the crop view
  # ---------------------------------------------------------------------------
  Scenario: The "Crop image" button opens the crop view for a croppable image
    Given a croppable image
    And I have opened the single image view of the image
    When I choose "Crop image"
    Then the crop view of the image is shown
  # Evidence: kahuna/public/js/components/gr-crop-image/gr-crop-image.html lines 1-9
  # Evidence: kahuna/public/js/components/gr-crop-image/gr-crop-image.js lines 19-22
  # Evidence: kahuna/public/js/image/view.html lines 37-38
  # Evidence: kahuna/public/js/crop/index.js lines 20-23

  Scenario: An image that cannot be cropped shows "Cannot crop" instead of the button
    Given an image missing the metadata needed for cropping
    When I open the single image view of the image
    Then I see "Cannot crop"
    And I do not see a "Crop image" button
  # Evidence: kahuna/public/js/components/gr-crop-image/gr-crop-image.html lines 1, 16-19
  # Evidence: kahuna/public/js/components/gr-crop-image/gr-crop-image.js lines 19-22

  Scenario: Pressing "c" on the single image view opens the crop view
    Given a croppable image
    And I have opened the single image view of the image
    When I press "c"
    Then the crop view of the image is shown
  # Evidence: kahuna/public/js/image/controller.js lines 116-121

  Scenario: The crop icon on a search result opens the crop view
    Given a croppable image
    And I have opened the search results showing the image
    When I choose the crop icon on the image's result
    Then the crop view of the image is shown
  # Evidence: kahuna/public/js/preview/image.html lines 23-30
  # Evidence: kahuna/public/js/search/results.html lines 202-214

  Scenario: The crop icon in the upload image editor opens the crop view
    Given I have uploaded a croppable image
    And I have opened the upload page showing the image's editor
    When I choose "Go to image crop"
    Then the crop view of the image is shown
  # Evidence: kahuna/public/js/edits/image-editor.html lines 42-49
  # Evidence: kahuna/public/js/upload/jobs/upload-jobs.html

  Scenario: Opening the crop view of an image that cannot be cropped shows an error
    Given an image missing the metadata needed for cropping
    When I go straight to cropping the image
    Then I see the error "Image cannot be cropped"
  # Evidence: kahuna/public/js/crop/index.js lines 32-38
  # Evidence: kahuna/public/js/services/api/media-cropper.js lines 38-43
  # Evidence: media-api/app/lib/ImageResponse.scala lines 156
  # Evidence: kahuna/public/js/image/image-error.html lines 12-14

  Scenario: Opening the crop view of an unknown image shows an error
    When I try to crop an image that does not exist
    Then I see the error "Image not found"
  # Evidence: kahuna/public/js/crop/index.js lines 40-42
  # Evidence: kahuna/public/js/image/image-error.html lines 12-14

  # ---------------------------------------------------------------------------
  # Initial state
  # ---------------------------------------------------------------------------
  Scenario: A loading message is shown until the cropper is ready
    Given a croppable image
    When I open the crop view of the image
    Then I see "Loading image…" while the image loads
    And the loading message is gone once the cropper is ready
  # Evidence: kahuna/public/js/crop/view.html lines 128-130, 132-145
  # Evidence: kahuna/public/js/crop/controller.js lines 88-98
  # Evidence: kahuna/public/js/directives/ui-crop-box/ui-crop-box.js lines 43, 76-95

  Scenario: By default a freeform crop covers the whole image
    Given a croppable image that is 2000 by 1500 pixels
    When I open the crop view of the image
    Then the "freeform" crop type is selected
    And the crop covers the whole image
  # Evidence: kahuna/public/js/crop/view.html lines 11-58, 61
  # Evidence: kahuna/public/js/crop/controller.js lines 86, 100-145
  # Evidence: kahuna/public/js/util/crop.js lines 21
  # Evidence: kahuna/public/js/util/constants/cropOptions.js lines 7

  Scenario: The crop dimensions use the image's oriented dimensions
    Given a croppable image stored as 1500 by 2000 pixels that is displayed as 2000 by 1500
    When I open the crop view of the image
    Then the crop matches the image's displayed orientation
  # Evidence: kahuna/public/js/crop/controller.js lines 102-111
  # Evidence: kahuna/public/js/crop/view.html lines 42, 53

  # ---------------------------------------------------------------------------
  # Crop types
  # ---------------------------------------------------------------------------
  Scenario: The visible crop types are offered with their ratios
    Given a croppable image
    When I open the crop view of the image
    Then the crop types offered are "landscape (5:4)", "portrait (4:5)", "video (16:9)", "square (1:1)" and "freeform"
    And the "landscape OLD" crop type is not offered
  # Evidence: kahuna/public/js/crop/view.html lines 61
  # Evidence: kahuna/public/js/crop/controller.js lines 77-84
  # Evidence: kahuna/public/js/util/constants/cropOptions.js lines 2-9
  # Evidence: kahuna/public/js/components/gr-radio-list/gr-radio-list.html lines 1-13

  Scenario Outline: Choosing a crop type locks the crop to its ratio
    Given a croppable image
    And I am cropping the image
    When I choose the "<crop type>" crop type
    Then the crop's width and height have the ratio <ratio>

    # title-format: The <crop type> crop type locks the crop to <ratio>
    Examples:
      | crop type | ratio |
      | landscape | 5:4   |
      | portrait  | 4:5   |
      | video     | 16:9  |
      | square    | 1:1   |
  # Evidence: kahuna/public/js/crop/view.html lines 61
  # Evidence: kahuna/public/js/directives/ui-crop-box/ui-crop-box.js lines 112-116
  # Evidence: kahuna/public/js/crop/controller.js lines 127-135
  # Evidence: kahuna/public/js/util/constants/cropOptions.js lines 3-6

  Scenario: Choosing freeform after a fixed ratio lets the crop fill the image again
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    And I have chosen the "square" crop type
    When I choose the "freeform" crop type
    Then the crop covers the whole image
  # Evidence: kahuna/public/js/crop/controller.js lines 231-241
  # Evidence: kahuna/public/js/directives/ui-crop-box/ui-crop-box.js lines 112-116

  Scenario Outline: Pressing a crop type's first letter selects it
    Given a croppable image
    And I am cropping the image
    When I press "<key>"
    Then the "<crop type>" crop type is selected

    # title-format: Pressing <key> selects the <crop type> crop type
    Examples:
      | key | crop type |
      | p   | portrait  |
      | v   | video     |
      | s   | square    |
      | f   | freeform  |
  # Evidence: kahuna/public/js/crop/controller.js lines 258-264
  # Evidence: kahuna/public/js/util/constants/cropOptions.js lines 2-9

  Scenario: A required crop type is the only crop type that can be chosen
    Given a croppable image
    When the crop view of the image is opened requiring a "portrait" crop
    Then the "portrait" crop type is selected
    And "portrait (4:5)" is the only crop type offered
  # Evidence: kahuna/public/js/crop/index.js lines 21
  # Evidence: kahuna/public/js/util/crop.js lines 50-56, 77-88, 97-103
  # Evidence: kahuna/public/js/crop/controller.js lines 71-86

  Scenario: A custom ratio adds a crop type
    Given a croppable image
    When the crop view of the image is opened with a custom "longcrop" ratio of 1:5
    Then the crop types offered include "longcrop (1:5)"
  # Evidence: kahuna/public/js/crop/index.js lines 21
  # Evidence: kahuna/public/js/util/crop.js lines 9-11, 24-27, 31-47, 68-75, 77-81
  # Evidence: kahuna/public/js/crop/controller.js lines 71-84

  Scenario: A suggested crop type is pre-selected and the others stay available
    Given a croppable image
    When the crop view of the image is opened suggesting a "video" crop
    Then the "video" crop type is selected
    And the crop types offered are "landscape (5:4)", "portrait (4:5)", "video (16:9)", "square (1:1)" and "freeform"
  # Evidence: kahuna/public/js/crop/index.js lines 21
  # Evidence: kahuna/public/js/util/crop.js lines 59-65, 84-86, 105-111
  # Evidence: kahuna/public/js/crop/controller.js lines 71-86

  Scenario: A required crop type is remembered on later visits
    Given a croppable image
    And the crop view of the image has been opened requiring a "portrait" crop
    When I open the crop view of the image again
    Then the "portrait" crop type is selected
    And "portrait (4:5)" is the only crop type offered
  # Evidence: kahuna/public/js/util/crop.js lines 50-56, 97-103
  # Evidence: kahuna/public/js/crop/controller.js lines 71-86

  # ---------------------------------------------------------------------------
  # Setting exact values
  # ---------------------------------------------------------------------------
  Scenario: Setting the width resizes the crop
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    When I set the crop width to 1200
    Then the crop is 1200 pixels wide
  # Evidence: kahuna/public/js/crop/view.html lines 36-46
  # Evidence: kahuna/public/js/crop/controller.js lines 150-152, 161-163
  # Evidence: kahuna/public/js/directives/ui-crop-box/ui-crop-box.js lines 118-121

  Scenario: Setting the height resizes the crop
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    When I set the crop height to 900
    Then the crop is 900 pixels high
  # Evidence: kahuna/public/js/crop/view.html lines 48-57
  # Evidence: kahuna/public/js/crop/controller.js lines 147-149, 164-166
  # Evidence: kahuna/public/js/directives/ui-crop-box/ui-crop-box.js lines 122-125

  Scenario: Setting the x position moves the crop horizontally
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    And I have set the crop width to 1000
    When I set the crop x position to 500
    Then the crop is at x 500
  # Evidence: kahuna/public/js/crop/view.html lines 11-22
  # Evidence: kahuna/public/js/crop/controller.js lines 153-155, 167-169
  # Evidence: kahuna/public/js/directives/ui-crop-box/ui-crop-box.js lines 126-129

  Scenario: Setting the y position moves the crop vertically
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    And I have set the crop height to 750
    When I set the crop y position to 400
    Then the crop is at y 400
  # Evidence: kahuna/public/js/crop/view.html lines 23-33
  # Evidence: kahuna/public/js/crop/controller.js lines 156-158, 170-172
  # Evidence: kahuna/public/js/directives/ui-crop-box/ui-crop-box.js lines 130-133

  Scenario: The crop's position and size are limited to the image's edges
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    When I set the crop size to 1200 by 900
    Then the crop cannot be set to extend beyond the image's edges
  # Evidence: kahuna/public/js/crop/view.html lines 16-18, 27-29, 41-42, 52-53
  # Evidence: kahuna/public/js/crop/controller.js lines 113-117

  # ---------------------------------------------------------------------------
  # Warnings and guides
  # ---------------------------------------------------------------------------
  Scenario: A crop narrower than 1000 pixels shows a low-quality warning
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    When I set the crop width to 999
    Then I am warned "This crop is very small and will result in a low-quality image."
  # Evidence: kahuna/public/js/crop/view.html lines 99-102
  # Evidence: kahuna/public/js/crop/controller.js lines 174

  Scenario: A crop at least 1000 pixels wide shows no low-quality warning
    Given a croppable image that is 2000 by 1500 pixels
    And I am cropping the image
    When I set the crop width to 1000
    Then I am not warned about low quality
  # Evidence: kahuna/public/js/crop/view.html lines 99-102
  # Evidence: kahuna/public/js/crop/controller.js lines 174

  Scenario: A square crop applies a circular mask by default
    Given a croppable image
    And I am cropping the image
    When I choose the "square" crop type
    Then the circular mask is turned on
    And a circular mask is shown over the crop
  # Evidence: kahuna/public/js/crop/view.html lines 114-119, 121-126
  # Evidence: kahuna/public/js/crop/controller.js lines 54-69, 224-229
  # Evidence: e2e-tests/setup/config.ts lines 354

  Scenario: Unchecking the circular mask shows a circular guideline instead
    Given a croppable image
    And I am cropping the image
    And I have chosen the "square" crop type
    When I turn off the circular mask
    Then a circular guideline is shown over the crop
    And no circular mask is shown over the crop
  # Evidence: kahuna/public/js/crop/view.html lines 114-119, 121-126
  # Evidence: kahuna/public/js/crop/controller.js lines 224-229

  Scenario: The circular mask choice is remembered on later visits
    Given a croppable image
    And I am cropping the image
    And I have chosen the "square" crop type
    And I have turned off the circular mask
    When I open the crop view of the image again and choose the "square" crop type
    Then the circular mask is turned off
  # Evidence: kahuna/public/js/crop/controller.js lines 54-69

  Scenario Outline: Crop types other than square offer no circular mask
    Given a croppable image
    And I am cropping the image
    When I choose the "<crop type>" crop type
    Then the circular mask is not offered
    And no circular mask or guideline is shown over the crop

    # title-format: The <crop type> crop type offers no circular mask
    Examples:
      | crop type |
      | landscape |
      | portrait  |
      | video     |
      | freeform  |
  # Evidence: kahuna/public/js/crop/view.html lines 114-119, 121-126
  # Evidence: kahuna/public/js/crop/controller.js lines 224-229

  Scenario: A square crop offers no circular mask outside GNM
    Given Grid is configured for an organisation other than GNM
    And a croppable image
    And I am cropping the image
    When I choose the "square" crop type
    Then the circular mask is not offered
    And no circular mask or guideline is shown over the crop
  # Evidence: kahuna/public/js/crop/view.html lines 114-119, 121-126
  # Evidence: kahuna/public/js/crop/controller.js lines 224-229
  # Evidence: kahuna/app/views/main.scala.html lines 64, 104

  # ---------------------------------------------------------------------------
  # Image cost
  # ---------------------------------------------------------------------------
  Scenario Outline: The image's cost is shown in the crop view
    Given a croppable image whose cost is "<cost>"
    When I open the crop view of the image
    Then I am warned "<message>"

    # title-format: A <cost> image shows "<message>"
    Examples:
      | cost      | message                          |
      | pay       | Pay to use                       |
      | overquota | Quota exceeded for this supplier |
  # Evidence: kahuna/public/js/crop/view.html lines 64-73

  Scenario: A conditional-use image shows its restrictions
    Given a croppable image with conditional use and the restrictions "Not for print"
    When I open the crop view of the image
    Then I am warned "Restricted use"
    And the restricted use notice describes "restricted use: Not for print"
  # Evidence: kahuna/public/js/crop/view.html lines 75-83

  Scenario: A free image shows no cost notice
    Given a croppable image whose cost is "free"
    When I open the crop view of the image
    Then I am not warned about the image's cost
  # Evidence: kahuna/public/js/crop/view.html lines 64-84

  # ---------------------------------------------------------------------------
  # Creating the crop and leaving
  # ---------------------------------------------------------------------------
  Scenario: Creating a crop returns to the image with the new crop selected
    Given a croppable image
    And I am cropping the image
    When I choose "Crop"
    Then the single image view of the image is shown with the new crop selected
  # Evidence: kahuna/public/js/crop/view.html lines 86-95
  # Evidence: kahuna/public/js/crop/controller.js lines 176-213
  # Evidence: kahuna/public/js/services/api/media-cropper.js lines 19-29
  # Evidence: kahuna/public/js/util/crop.js lines 117-125

  Scenario: Pressing Enter creates the crop
    Given a croppable image
    And I am cropping the image
    When I press "Enter"
    Then the single image view of the image is shown with the new crop selected
  # Evidence: kahuna/public/js/crop/controller.js lines 251-256

  Scenario: Progress is shown while the crop is being created
    Given a croppable image
    And I am cropping the image
    When I choose "Crop"
    Then I am told the crop is in progress
    And I cannot create another crop until it finishes
  # Evidence: kahuna/public/js/crop/view.html lines 86-95
  # Evidence: kahuna/public/js/crop/controller.js lines 185-187, 204-214

  Scenario: Creating the crop again while one is in progress does not create a second crop
    Given a croppable image with no crops
    And I am cropping the image
    When I create the crop twice before the first has finished
    Then the single image view of the image is shown with the new crop selected
    And the image has exactly one crop
  # Evidence: kahuna/public/js/crop/controller.js lines 185-187, 204-214
  # Evidence: kahuna/public/js/crop/view.html lines 90

  Scenario Outline: The crop is saved with the chosen crop type's ratio
    Given a croppable image
    And I am cropping the image
    And I have chosen the "<crop type>" crop type
    When I choose "Crop"
    Then the new crop is saved with the aspect ratio "<ratio>"

    # title-format: A <crop type> crop is saved with aspect ratio <ratio>
    Examples:
      | crop type | ratio |
      | landscape | 5:4   |
      | portrait  | 4:5   |
      | video     | 16:9  |
      | square    | 1:1   |
  # Evidence: kahuna/public/js/crop/controller.js lines 176-189
  # Evidence: kahuna/public/js/services/api/media-cropper.js lines 19-29
  # Evidence: kahuna/public/js/util/constants/cropOptions.js lines 3-6

  Scenario: A freeform crop is saved without an aspect ratio
    Given a croppable image
    And I am cropping the image
    When I choose "Crop"
    Then the new crop is saved without an aspect ratio
  # Evidence: kahuna/public/js/crop/controller.js lines 176-189
  # Evidence: kahuna/public/js/util/constants/cropOptions.js lines 1, 7

  Scenario: "Back" returns to the image without creating a crop
    Given a croppable image with no crops
    And I am cropping the image
    When I choose "Back"
    Then the single image view of the image is shown
    And the image has no crops
  # Evidence: kahuna/public/js/crop/view.html lines 3-7

  Scenario: Pressing Escape returns to the image without creating a crop
    Given a croppable image with no crops
    And I am cropping the image
    When I press "Escape"
    Then the single image view of the image is shown
    And the image has no crops
  # Evidence: kahuna/public/js/crop/controller.js lines 246-250

  # Not covered (reported, not scenarios):
  # - 5:3 vertical warning gutters and their [show]/[hide] toggle
  #   (crop/view.html lines 104-112, 121-126; crop/controller.js lines 219-222): unreachable,
  #   as the only 5:3 option ("landscape OLD") is hidden and selecting it via the URL throws
  #   in the crop type watcher (crop/controller.js lines 216-218).
  # - ng-disabled on the height <form> (crop/view.html line 48): has no effect on a form.
  # - The "l" shortcut (crop/controller.js lines 258-264): bound to both "landscape OLD" and
  #   "landscape", so its outcome is ambiguous.
  # - Tooltips, click tracking, image load-time tracking and context-menu suppression
  #   (crop/view.html lines 5, 91, 132-145): decorative or analytics only.
