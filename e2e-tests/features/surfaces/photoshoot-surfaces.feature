@photoshoot
Feature: Photoshoot across the search info panel and upload page
  Smoke tests that the photoshoot widget works on every surface that hosts it, plus the
  photoshoot behaviour only those surfaces have: viewing and editing the photoshoot of several
  selected images at once, and the inline photoshoot field with apply-to-all on the upload page.
  photoshoot.feature covers the widget in depth in the single image view.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: The search info panel shows the selected image's photoshoot and leads to the rest of it

    Scenario: The photoshoot is shown in the search info panel
      Given an image with the photoshoot "Harbour Shoot" is shown in search results
      When I select the image
      Then the photoshoot is shown as "Harbour Shoot" in the info panel
    # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1120-1127
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 23-28
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 31-37, 57-61

    Scenario: Setting a photoshoot from the search info panel
      Given I am signed in with edit metadata permission
      And an image with no photoshoot is shown in search results
      And I have selected the image
      When I set the photoshoot to "Harbour Shoot" from the info panel and save
      Then the photoshoot is shown as "Harbour Shoot" in the info panel
      And the image's photoshoot is saved as "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 2-18
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-74
    # Evidence: kahuna/public/js/services/photoshoot.js lines 18-35
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178
    # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55

    Scenario: Following the photoshoot link from the info panel searches for that photoshoot
      Given an image with the photoshoot "Harbour Shoot" is shown in search results
      And I have selected the image
      When I follow the photoshoot link in the info panel
      Then I see search results for 'photoshoot:"Harbour Shoot"'
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 25-27
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

    Scenario: Following the photoshoot link keeps the paid images setting
      Given I have chosen to include paid images in search results
      And an image with the photoshoot "Harbour Shoot" is shown in search results
      And I have selected the image
      When I follow the photoshoot link in the info panel
      Then the search still includes paid images
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 25
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 80
    # Evidence: kahuna/public/js/search/query.js lines 95, 111-115

  Rule: Several selected images show one photoshoot only when they all share it

    Scenario: Selected images sharing a photoshoot show it
      Given 2 images both with the photoshoot "Harbour Shoot" are shown in search results
      When I select both images
      Then the photoshoot is shown as "Harbour Shoot" in the info panel
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 23-28
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 39-55, 57-61

    Scenario: Selected images with different photoshoots invite the user to edit them all
      Given 2 images with the photoshoots "Harbour Shoot" and "Heatwave Shoot" are shown in search results
      When I select both images
      Then the info panel's photoshoot section shows "Multiple photoshoots (click ✎ to edit all)"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 30-32
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 39-55, 93
    # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55

    Scenario: Selected images where only some have a photoshoot are shown as multiple
      Given 2 images are shown in search results and only one has the photoshoot "Harbour Shoot"
      When I select both images
      Then the photoshoot is shown as multiple in the info panel
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 30-32
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 44-52

    Scenario: Selected images none of which have a photoshoot are shown as unknown
      Given 2 images with no photoshoot are shown in search results
      When I select both images
      Then the photoshoot is shown as unknown in the info panel
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 19-21
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 39-47

  Rule: Editing the photoshoot of several selected images changes it on every one

    Background:
      Given I am signed in with edit metadata permission
      And 2 images with the photoshoots "Harbour Shoot" and "Heatwave Shoot" are shown in search results
      And I have selected both images

    Scenario: The photoshoot editor starts empty for images with different photoshoots
      When I choose to edit the photoshoot in the info panel
      Then I can edit the photoshoot, starting empty
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 2-18
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 49-53

    Scenario: Saving a photoshoot for several selected images sets it on each one
      When I set the photoshoot to "Coastline Shoot" from the info panel and save
      Then the photoshoot is shown as "Coastline Shoot" in the info panel
      And each image's photoshoot is saved as "Coastline Shoot"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1124
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 39-55, 68-74
    # Evidence: kahuna/public/js/services/photoshoot.js lines 18-35
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178

    Scenario: Saving a blank photoshoot for several selected images removes it from each one
      When I set the photoshoot to be blank from the info panel and save
      Then the photoshoot is shown as unknown in the info panel
      And neither image has a photoshoot
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-78
    # Evidence: kahuna/public/js/services/photoshoot.js lines 37-50

  Rule: Each upload's photoshoot is saved as soon as it is set

    Background:
      Given I have opened the image upload page

    Scenario: Setting a photoshoot on an upload
      Given I have uploaded 1 image
      When I set the upload's photoshoot to "Harbour Shoot"
      Then the upload shows the photoshoot "Harbour Shoot"
      And the uploaded image's photoshoot is saved as "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 37-51
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-74
    # Evidence: kahuna/public/js/services/photoshoot.js lines 18-35
    # Evidence: kahuna/public/js/edits/image-editor.html lines 316-325
    # Evidence: kahuna/public/js/upload/jobs/upload-jobs.html lines 40-43

    Scenario: The upload's photoshoot field explains the naming convention
      When I upload 1 image
      Then the upload's photoshoot field has the placeholder "Naming a set of images for syndication etc, e.g. SL-07/18-heatwave (initials-MM/YY-title)."
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 39-46
    # Evidence: kahuna/public/js/edits/image-editor.html lines 316-325

    Scenario: An upload of an image that already has a photoshoot shows it
      Given an image I uploaded earlier has the photoshoot "Harbour Shoot"
      When I upload the same image again
      Then the upload shows the photoshoot "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 48
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 31-37
    # Evidence: kahuna/public/js/services/image-accessor.js lines 80-83

    Scenario: Typing in the upload's photoshoot field suggests existing photoshoots
      Given another image has the photoshoot "Harbour Shoot"
      And I have uploaded 1 image
      When I type "Harb" into the upload's photoshoot field
      Then "Harbour Shoot" is offered as a photoshoot suggestion
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 38-39, 47
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 63-66
    # Evidence: kahuna/public/js/forms/datalist.js lines 53-57, 167-182, 210-221
    # Evidence: kahuna/public/js/forms/datalist.html lines 13-22
    Scenario: Choosing a suggestion on an upload saves it straight away
      Given another image has the photoshoot "Lighthouse Shoot"
      And I have uploaded 1 image
      When I choose "Lighthouse Shoot" from the upload's photoshoot suggestions
      Then the uploaded image's photoshoot is saved as "Lighthouse Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 38-51
    # Evidence: kahuna/public/js/components/gr-tooltip/gr-tooltip.js lines 17
    # Evidence: kahuna/public/js/forms/datalist.html lines 13-22
    # Evidence: kahuna/public/js/forms/datalist.js lines 59-64, 201-208

    Scenario: Choosing a suggestion on an upload with the keyboard
      Given other images have the photoshoots "Harbour Shoot" and "Harbour Sunset"
      And I have uploaded 1 image
      When I type "Harbour" into the upload's photoshoot field
      And I choose "Harbour Sunset" from the suggestions using the keyboard
      Then the uploaded image's photoshoot is saved as "Harbour Sunset"
    # Evidence: kahuna/public/js/forms/datalist.js lines 42-47, 66-68, 143-165
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 47-50

    Scenario: Clearing the photoshoot on an upload removes it
      Given I have uploaded 1 image with the photoshoot "Harbour Shoot"
      When I clear the upload's photoshoot
      Then the uploaded image no longer has a photoshoot
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 48-50
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-78
    # Evidence: kahuna/public/js/services/photoshoot.js lines 37-50

  Rule: An upload's photoshoot is only saved for users who may edit that image

    # Note: unlike the required metadata fields, the photoshoot field is not disabled when the
    # user cannot edit the upload; the save is rejected by the metadata editor and the failure
    # is swallowed. This scenario records the current (legacy) behaviour.
    @known-defect
    Scenario: The upload photoshoot field stays editable but does not save without permission
      Given I am signed in without edit metadata permission
      And I have opened the image upload page
      When I upload an image that another user has already uploaded
      And I set the upload's photoshoot to "Harbour Shoot"
      Then the uploaded image has no photoshoot
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 42-50
    # Evidence: kahuna/public/js/edits/image-editor.html lines 316-325
    # Evidence: kahuna/public/js/util/batch-tracking.js lines 49-62
    # Evidence: metadata-editor/app/controllers/SyndicationController.scala lines 27, 40-48

  Rule: One upload's photoshoot can be applied to all current uploads

    Background:
      Given I have opened the image upload page

    Scenario: Apply-to-all is only offered when uploading more than one image
      When I upload 1 image
      Then I am not offered to apply the photoshoot to all current uploads
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 53-58
    # Evidence: kahuna/public/js/upload/jobs/upload-jobs.html lines 40-43

    Scenario: Applying one upload's photoshoot to all current uploads
      Given I have uploaded 2 images
      And the first upload has the photoshoot "Harbour Shoot"
      When I apply the first upload's photoshoot to all current uploads
      Then both uploads show the photoshoot "Harbour Shoot"
      And each uploaded image's photoshoot is saved as "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 53-58
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 82-90
    # Evidence: kahuna/public/js/services/photoshoot.js lines 18-35
    # Evidence: kahuna/public/js/upload/jobs/upload-jobs.html lines 40-43

    Scenario: Applying a cleared photoshoot to all current uploads removes it from every upload
      Given I have uploaded 2 images
      And the second upload has the photoshoot "Harbour Shoot"
      And I have cleared the first upload's photoshoot
      When I apply the first upload's photoshoot to all current uploads
      Then neither uploaded image has a photoshoot
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-78, 82-90
    # Evidence: kahuna/public/js/services/photoshoot.js lines 37-50

    # Note: when the source upload has never had a photoshoot its title is undefined, so save()
    # throws on title.trim() in every listener. The other uploads' fields are blanked on screen
    # but nothing is saved. This scenario records the current (legacy) behaviour.
    @known-defect
    Scenario: Applying from an upload that never had a photoshoot does not change the others
      Given I have uploaded 2 images
      And the second upload has the photoshoot "Harbour Shoot"
      And the first upload has never had a photoshoot
      When I apply the first upload's photoshoot to all current uploads
      Then the second upload shows no photoshoot
      But the second uploaded image's photoshoot is saved as "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 48, 57
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 31-37, 68-70, 82-90
