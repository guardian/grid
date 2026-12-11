@labels
Feature: Labels across the search info panel, search result cards and upload page
  Smoke tests that labels work on every surface that hosts them, plus the label behaviour only
  those surfaces have: viewing and editing the labels of several selected images at once,
  labelling straight from a search result card, and apply-to-all on the upload page.
  labels.feature covers labels in depth in the single image view.
  Preset labels applied to all uploads are covered in upload.feature.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: The search info panel shows the selected image's labels and leads to other images with them

    Scenario: Labels are shown in the search info panel
      Given an image with the labels "harbour" and "sunset" is shown in search results
      When I select the image
      Then the labels "harbour" and "sunset" are shown in the info panel
    # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1097-1118
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-3, 10-16

    Scenario: Following a label from the info panel keeps the paid images setting
      Given I have chosen to include paid images in search results
      And an image with the label "harbour" is shown in search results
      And I have selected the image
      When I follow the "harbour" label link in the info panel
      Then the search still includes paid images
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10
    # Evidence: kahuna/public/js/edits/list-editor.js lines 117

    # Note: a plain click searches with the "#label" shorthand, but a modifier click builds the
    # query with the "label:" field instead.
    Scenario Outline: Narrowing or excluding by a label refines the current search
      Given an image with the label "harbour" is shown in search results for "boats"
      And I have selected the image
      When I <action> the current search by the "harbour" label in the info panel
      Then I see search results for the query "<query>"

      # title-format: <action> the current search by a label searches with <query>
      Examples:
        | action  | query                |
        | narrow  | boats label:harbour  |
        | exclude | boats -label:harbour |
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 11
    # Evidence: kahuna/public/js/edits/list-editor.js lines 153
    # Evidence: kahuna/public/js/search/query-filter.js lines 18-52
    # Evidence: media-api/app/lib/querysyntax/QuerySyntax.scala lines 136, 156

  Rule: Several selected images show which labels they all share

    Scenario: Labels on only some selected images are shown as partial
      Given 2 images are shown in search results, both labelled "harbour" and only one labelled "sunset"
      When I select both images
      Then the label "harbour" is shown in full in the info panel
      And the label "sunset" is shown as partial in the info panel
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-3
    # Evidence: kahuna/public/js/edits/list-editor.js lines 36-59
    # Evidence: kahuna/public/js/services/image-list.js lines 14-29, 61-64

    Scenario: Applying to all is only offered for a partial label
      Given 2 images are shown in search results, both labelled "harbour" and only one labelled "sunset"
      When I select both images
      Then I am offered to apply the label "sunset" to all selected images
      But I am not offered to apply the label "harbour" to all selected images
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 4-9

  Rule: Editing the labels of several selected images changes every one

    Scenario: Applying a partial label to all adds it to every selected image
      Given 2 images are shown in search results, both labelled "harbour" and only one labelled "sunset"
      And I have selected both images
      When I apply the label "sunset" to all selected images
      Then the label "sunset" is shown in full in the info panel
      And each image's labels are saved as "harbour" and "sunset"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 4-9
    # Evidence: kahuna/public/js/edits/list-editor.js lines 67-88
    # Evidence: kahuna/public/js/services/label.js lines 45-62

    Scenario: Adding a label from the info panel adds it to every selected image
      Given 2 images with no labels are shown in search results
      And I have selected both images
      When I add the label "harbour" from the info panel
      Then the label "harbour" is shown in full in the info panel
      And each image's labels are saved as "harbour"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1101-1104
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 25-47
    # Evidence: kahuna/public/js/services/label.js lines 45-62
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178

    Scenario: Removing a shared label removes it from every selected image
      Given 2 images both with the labels "harbour" and "sunset" are shown in search results
      And I have selected both images
      When I remove the label "harbour" from all selected images
      Then only the label "sunset" is shown in the info panel
      And each image's labels are saved as "sunset"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 17-22
    # Evidence: kahuna/public/js/edits/list-editor.js lines 90-105
    # Evidence: kahuna/public/js/services/label.js lines 64-88

    Scenario: Removing a partial label removes it from the images that have it
      Given 2 images are shown in search results, both labelled "harbour" and only one labelled "sunset"
      And I have selected both images
      When I remove the label "sunset" in the info panel
      Then only the label "harbour" is shown in the info panel
      And each image's labels are saved as "harbour"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 17-22
    # Evidence: kahuna/public/js/services/label.js lines 64-88

  Rule: Search result cards show each image's labels and let them be added to

    Scenario: A search result card shows the image's labels
      When an image with the labels "harbour" and "sunset" is shown in search results
      Then the image's result card shows the labels "harbour" and "sunset"
    # Evidence: kahuna/public/js/preview/image.html lines 89-97
    # Evidence: kahuna/public/js/edits/list-editor-compact.html lines 1-17
    # Evidence: kahuna/public/js/preview/image.js lines 77-80
    # Evidence: kahuna/public/js/search/results.html lines 202-207

    Scenario: Following a label on a search result card searches for that label
      Given an image with the label "harbour" is shown in search results
      When I follow the "harbour" label link on the image's result card
      Then I see search results for "#harbour"
    # Evidence: kahuna/public/js/edits/list-editor-compact.html lines 8-14
    # Evidence: kahuna/public/js/search/query-filter.js lines 59-68

    Scenario: Adding a label from a search result card
      Given an image with no labels is shown in search results
      When I add the label "harbour" from the image's result card
      Then the image's result card shows the label "harbour"
      And the image's labels are saved as "harbour"
    # Evidence: kahuna/public/js/preview/image.html lines 99-105
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 25-47
    # Evidence: kahuna/public/js/preview/image.js lines 82-90

    Scenario: While images are selected, result card labels cannot be followed or added to
      Given 2 images with the label "harbour" are shown in search results
      When I select the first image
      Then the second image's result card shows "harbour" as plain text, not a link
      And the second image's result card does not offer to add a label
    # Evidence: kahuna/public/js/preview/image.html lines 89-92, 99-100
    # Evidence: kahuna/public/js/edits/list-editor-compact.html lines 6-9
    # Evidence: kahuna/public/js/search/results.html lines 202-206

  Rule: Each upload's labels are saved as soon as they change

    Background:
      Given I have opened the image upload page

    Scenario: Adding a label to an upload
      Given I have uploaded 1 image
      When I add the label "harbour" to the upload
      Then the upload shows the label "harbour"
      And the uploaded image's labels are saved as "harbour"
    # Evidence: kahuna/public/js/edits/image-editor.html lines 266-288
    # Evidence: kahuna/public/js/edits/image-editor.js lines 135-155
    # Evidence: kahuna/public/js/services/label.js lines 45-62
    # Evidence: kahuna/public/js/upload/jobs/upload-jobs.html lines 40-43

    Scenario: Removing a label from an upload
      Given I have uploaded 1 image with the labels "harbour" and "sunset"
      When I remove the label "harbour" from the upload
      Then the upload shows only the label "sunset"
      And the uploaded image's labels are saved as "sunset"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 17-31
    # Evidence: kahuna/public/js/edits/list-editor.js lines 90-105
    # Evidence: kahuna/public/js/edits/image-editor.js lines 146-151

  Rule: One upload's labels can be applied to all current uploads

    Background:
      Given I have opened the image upload page

    Scenario: Apply-to-all is only offered when uploading more than one image
      When I upload 1 image
      Then I am not offered to apply the labels to all current uploads
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 2-15
    # Evidence: kahuna/public/js/upload/jobs/upload-jobs.html lines 40-43

    Scenario: Applying one upload's labels to all current uploads
      Given I have uploaded 2 images
      And the first upload has the labels "harbour" and "sunset"
      When I apply the first upload's labels to all current uploads
      Then both uploads show the labels "harbour" and "sunset"
      And each uploaded image's labels are saved as "harbour" and "sunset"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 2-8
    # Evidence: kahuna/public/js/edits/list-editor.js lines 67-88, 119-141
    # Evidence: kahuna/public/js/edits/image-editor.js lines 135-144

    Scenario: Labels removed from the first upload are also removed from the others when applied
      Given I have uploaded 2 images
      And both uploads have the labels "harbour" and "sunset"
      And I have removed the label "sunset" from the first upload
      When I apply the first upload's labels to all current uploads
      Then both uploads show only the label "harbour"
      And each uploaded image's labels are saved as "harbour"
    # Evidence: kahuna/public/js/edits/list-editor.js lines 67-88, 90-105, 127-141
    # Evidence: kahuna/public/js/edits/image-editor.js lines 135-144

    Scenario: Applying from an upload with no labels asks to confirm removing all labels
      Given I have uploaded 2 images
      And the second upload has the label "harbour"
      When I apply the first upload's labels to all current uploads
      Then I am asked "Remove ALL labels in job?"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 9-14
    # Evidence: kahuna/public/js/edits/list-editor.js lines 127-141

    Scenario: Confirming removes every label from all current uploads
      Given I have uploaded 2 images
      And the second upload has the label "harbour"
      And I have applied the first upload's labels to all current uploads
      When I confirm removing all labels in the job
      Then neither uploaded image has any labels
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 9-14
    # Evidence: kahuna/public/js/edits/list-editor.js lines 107-115, 122-126, 143-146
    # Evidence: kahuna/public/js/edits/image-editor.js lines 146-151

    Scenario: The remove-all confirmation is withdrawn after 5 seconds
      Given I have uploaded 2 images
      And I have applied the first upload's labels to all current uploads
      When 5 seconds pass without confirming
      Then I am offered to apply the labels to all current uploads again
      And I am no longer asked "Remove ALL labels in job?"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 2-14
    # Evidence: kahuna/public/js/edits/list-editor.js lines 135-139
