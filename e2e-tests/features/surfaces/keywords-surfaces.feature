@keywords
Feature: Keywords in the search info panel and upload page
  keywords.feature covers the keywords section in depth in the single image view. These
  scenarios cover the keyword behaviour only the other surfaces have: narrowing a search
  from the info panel, viewing and editing the keywords of several selected images at once,
  and the upload page's own keyword editor with apply-to-all-uploads.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: A keyword in the search info panel can narrow the current search

    # Only the search results panel has a current search to narrow. This also checks that the
    # shared keyword list passes its field name to the search, which no other feature checks.
    Scenario: Shift-clicking a keyword narrows the current search
      Given I am signed in without edit metadata permission
      And I have searched for "cats"
      And I have selected an image with the keyword "Harbour" in the search results
      When I shift-click the "Harbour" keyword link in the info panel
      Then I see search results for the query "cats keyword:Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10-11
    # Evidence: kahuna/public/js/edits/list-editor.js lines 153
    # Evidence: kahuna/public/js/search/query-filter.js lines 24-53

  Rule: Several selected images show every keyword any of them has

    # The section is shown when any selected image has keywords, not only the first.
    Scenario: The keywords section is shown when only some selected images have keywords
      Given I am signed in without edit metadata permission
      And 2 images are shown in search results and only one has the keyword "Harbour"
      When I select both images
      Then I see a "Keywords" region in the info panel
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1140-1141
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 338-340

  Rule: Editing the keywords of several selected images changes every one

    Background:
      Given I am signed in with edit metadata permission

    # The partial display and "Apply to all" button are shared with People; this checks
    # that they save keywords.
    Scenario: An editor applies a keyword used on some selected images to all of them
      Given 2 images are shown in search results and only one has the keyword "Harbour"
      And I have selected both images
      When I choose "Apply keyword to all" for "Harbour" in the info panel
      Then both images have the keyword "Harbour"
      And "Harbour" is shown as applying to all of the selection
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 4-9
    # Evidence: kahuna/public/js/edits/list-editor.js lines 67-88
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 301-310, 318-326, 334

    Scenario: Adding a keyword to several selected images keeps each image's own keywords
      Given 2 images with the keywords "Harbour" and "Pier" are shown in search results
      And I have selected both images
      When I add the keyword "Coastline" from the info panel
      Then the first image's keywords are saved as "Harbour" and "Coastline"
      And the second image's keywords are saved as "Pier" and "Coastline"
      And the keywords in the info panel are listed as "Harbour", "Pier" and "Coastline"
      And "Coastline" is shown as applying to all of the selection
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1162-1170
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-22
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 229-241, 301-310, 318-326
    # Evidence: kahuna/public/js/edits/service.js lines 345-352

    Scenario: Removing a keyword shared by the selected images removes it from all of them
      Given 2 images both with the keywords "Harbour" and "Coastline" are shown in search results
      And I have selected both images
      When I remove the keyword "Coastline" from all selected images in the info panel
      Then neither image has the keyword "Coastline"
      And both images still have the keyword "Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 17-22
    # Evidence: kahuna/public/js/edits/list-editor.js lines 90-105
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 301-316, 333

  Rule: Keywords can be added to and removed from each upload

    Background:
      Given I have opened the image upload page

    Scenario: The upload's keyword editor hints that several keywords can be entered
      Given I have uploaded 1 image
      When I choose to add keywords to the upload
      Then the upload's keyword field has the placeholder "keyword1, keyword2, keyword3…"
    # Evidence: kahuna/public/js/components/gr-add-keyword/gr-add-keyword.html lines 1-8, 15-34
    # Evidence: kahuna/public/js/edits/image-editor.html lines 290-299

    Scenario: Adding comma-separated keywords to an upload adds each one, trimmed
      Given I have uploaded 1 image
      When I add the keyword text "Harbour , Coastline" to the upload
      Then the upload shows the keywords "Harbour" and "Coastline"
      And the uploaded image's keywords are saved as "Harbour" and "Coastline"
    # Evidence: kahuna/public/js/components/gr-add-keyword/gr-add-keyword.html lines 15-17, 41-50
    # Evidence: kahuna/public/js/components/gr-add-keyword/gr-add-keyword.js lines 28-59, 64-84
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 17-30
    # Evidence: kahuna/public/js/edits/service.js lines 277-282, 345-352

    Scenario: The upload's keyword editor will not save an empty keyword
      Given I have uploaded 1 image
      And I have chosen to add keywords to the upload
      When I save the upload's keyword editor without entering a keyword
      Then the upload's keyword editor is still open
      And no keyword change is saved
    # Evidence: kahuna/public/js/components/gr-add-keyword/gr-add-keyword.html lines 15-17, 32

    Scenario: Cancelling the upload's keyword editor adds nothing
      Given I have uploaded 1 image
      And I have chosen to add keywords to the upload
      When I enter "Harbour" and cancel the upload's keyword editor
      Then I am offered to add keywords to the upload
      And the upload shows no keywords
    # Evidence: kahuna/public/js/components/gr-add-keyword/gr-add-keyword.html lines 1-5, 38-40
    # Evidence: kahuna/public/js/components/gr-add-keyword/gr-add-keyword.js lines 73, 92-95

    Scenario: An upload of an image that already has keywords shows them
      Given an image I uploaded earlier has the keyword "Harbour"
      When I upload the same image again
      Then the upload shows the keywords "Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 17-23
    # Evidence: kahuna/public/js/edits/image-editor.js lines 159-160

    Scenario: Removing a keyword from an upload
      Given I have uploaded 1 image with the keywords "Harbour" and "Coastline"
      When I remove the keyword "Coastline" from the upload
      Then the upload shows the keywords "Harbour"
      And the uploaded image's keywords are saved as only "Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 24-29
    # Evidence: kahuna/public/js/edits/list-editor.js lines 90-105
    # Evidence: kahuna/public/js/edits/image-editor.js lines 92-115, 162

    Scenario: Following a keyword link on an upload searches for that keyword
      Given I have uploaded 1 image with the keywords "Harbour"
      When I follow the "Harbour" keyword link on the upload
      Then I see search results for the query "keyword:Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 21-22
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

  Rule: One upload's keywords can be applied to all current uploads

    Background:
      Given I have opened the image upload page

    Scenario: Apply-to-all is only offered when uploading more than one image
      When I upload 1 image
      Then I am not offered to apply the keywords to all current uploads
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 2-7
    # Evidence: kahuna/public/js/upload/jobs/upload-jobs.html lines 40-43

    Scenario: Applying one upload's keywords to all current uploads adds them to each
      Given I have uploaded 2 images
      And the first upload has the keywords "Harbour" and "Coastline"
      And the second upload has the keywords "Pier"
      When I apply the first upload's keywords to all current uploads
      Then the second uploaded image's keywords are saved as "Pier", "Harbour" and "Coastline"
      And the second upload shows the keywords "Pier", "Harbour" and "Coastline"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 2-7, 17-22
    # Evidence: kahuna/public/js/edits/list-editor.js lines 67-88, 119-141
    # Evidence: kahuna/public/js/edits/image-editor.js lines 117-132, 161

    Scenario: Keywords removed from the source upload are removed from the others when applied
      Given I have uploaded 2 images
      And both uploads have the keywords "Harbour" and "Coastline"
      And I have removed the keyword "Coastline" from the first upload
      When I apply the first upload's keywords to all current uploads
      Then the second uploaded image's keywords are saved as only "Harbour"
      And the second upload shows the keywords "Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 17-22
    # Evidence: kahuna/public/js/edits/list-editor.js lines 67-88, 90-95, 127-141
    # Evidence: kahuna/public/js/edits/image-editor.js lines 117-132

    Scenario: Applying from an upload with no keywords asks to remove all keywords first
      Given I have uploaded 2 images
      And the second upload has the keywords "Harbour"
      When I apply the first upload's keywords to all current uploads
      Then I am asked to confirm "Remove ALL keywords in job?"
      And the second uploaded image's keywords are saved as "Harbour"
      And the second upload shows the keywords "Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 9-14, 17-22
    # Evidence: kahuna/public/js/edits/list-editor.js lines 132-140

    Scenario: Confirming removes every keyword from every current upload
      Given I have uploaded 2 images
      And the second upload has the keywords "Harbour"
      And I have applied the first upload's keywords to all current uploads
      When I confirm removing all keywords in the job
      Then neither uploaded image has any keywords
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 9-14
    # Evidence: kahuna/public/js/edits/list-editor.js lines 107-115, 125, 143-146
    # Evidence: kahuna/public/js/edits/image-editor.js lines 104-115, 162
    # Evidence: kahuna/public/js/edits/image-editor.html lines 306

    @fake-clock
    Scenario: The remove-all confirmation goes away by itself
      Given I have uploaded 2 images
      And I have applied the first upload's keywords to all current uploads
      When 5 seconds pass without confirming
      Then I am offered to apply the keywords to all current uploads again
    # Evidence: kahuna/public/js/edits/list-editor.js lines 135-139
    # Evidence: kahuna/public/js/edits/list-editor-upload.html lines 3-5
