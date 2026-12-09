@photoshoot
Feature: Viewing and editing an image's photoshoot
  This lets a user see which photoshoot (a named set of related images, e.g. for syndication)
  the images they are viewing belong to, jump to a search for the rest of that photoshoot,
  and lets users who may edit metadata add, change or remove the photoshoot.
  These behaviours are covered in depth here, and photoshoot-surfaces.feature
  smoke tests the search info panel and upload page, covering the behaviour only they have.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: An image's photoshoot is shown, and leads to the rest of that photoshoot

    Scenario: An image's photoshoot is shown
      Given an image has the photoshoot "Harbour Shoot"
      When I open the single image view of that image
      Then the photoshoot is shown as "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 23-28
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 31-37, 57-61, 93
    # Evidence: kahuna/public/js/services/image-accessor.js lines 80-83

    Scenario: Following the photoshoot link searches for that photoshoot
      Given an image has the photoshoot "Harbour Shoot"
      And I have opened the single image view of that image
      When I follow the photoshoot link
      Then I see search results for 'photoshoot:"Harbour Shoot"'
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 25-27
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 80
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

    Scenario: An image without a photoshoot invites the user to add one
      Given an image has no photoshoot
      When I open the single image view of that image
      Then the photoshoot section shows "Unknown (click ✎ to add)"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1120-1127
    # Evidence: kahuna/public/js/image/view.html lines 169-172
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 19-21
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 31-37

  Rule: A photoshoot is only saved for users who may edit the image's metadata

    Background:
      Given I am signed in without edit metadata permission
      And an image uploaded by someone else has no photoshoot

    # We probably shouldn't be able to do this
    @known-defect
    Scenario: Editing the photoshoot is offered even without edit permission
      When I open the single image view of that image
      Then I am offered to edit the photoshoot
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1120-1127
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 1-7

    # We probably shouldn't be able to do this
    @known-defect
    Scenario: A photoshoot set without edit permission is not saved
      Given I have opened the single image view of that image
      When I set the photoshoot to "Harbour Shoot" and save
      Then the image has no photoshoot
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-74
    # Evidence: kahuna/public/js/services/photoshoot.js lines 18-35
    # Evidence: kahuna/public/js/util/batch-tracking.js lines 49-62
    # Evidence: metadata-editor/app/controllers/SyndicationController.scala lines 27, 40-48
    # Evidence: metadata-editor/conf/routes lines 26

  Rule: Users who may edit metadata can add, change or remove the photoshoot

    Background:
      Given I am signed in with edit metadata permission

    Scenario: Editing the photoshoot starts from its current title
      Given an image has the photoshoot "Harbour Shoot"
      And I have opened the single image view of that image
      When I choose to edit the photoshoot
      Then I can edit the photoshoot, starting from "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 2-18
    # Evidence: kahuna/public/js/forms/gr-xeditable/gr-xeditable-buttons.html lines 1-9

    Scenario: The photoshoot editor explains what a photoshoot is when empty
      Given an image has no photoshoot
      And I have opened the single image view of that image
      When I choose to edit the photoshoot
      Then I can edit the photoshoot, starting empty
      And the photoshoot editor has the placeholder "describing a set of related images, e.g. for syndication purposes"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 9-17
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 31-37

    Scenario: Saving a new photoshoot updates the image
      Given an image has no photoshoot
      And I have opened the single image view of that image
      When I set the photoshoot to "Harbour Shoot" and save
      Then the photoshoot is shown as "Harbour Shoot"
      And the image's photoshoot is saved as "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 9-18, 23-28
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-74, 93
    # Evidence: kahuna/public/js/services/photoshoot.js lines 18-35, 52-59
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178
    # Evidence: metadata-editor/app/controllers/SyndicationController.scala lines 40-48

    Scenario: Changing an existing photoshoot replaces it
      Given an image has the photoshoot "Harbour Shoot"
      And I have opened the single image view of that image
      When I set the photoshoot to "Heatwave Shoot" and save
      Then the photoshoot is shown as "Heatwave Shoot"
      And the image's photoshoot is saved as "Heatwave Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-74
    # Evidence: kahuna/public/js/services/photoshoot.js lines 18-35
    # Evidence: metadata-editor/app/controllers/SyndicationController.scala lines 40-48

    Scenario: Saving a blank photoshoot removes it
      Given an image has the photoshoot "Harbour Shoot"
      And I have opened the single image view of that image
      When I set the photoshoot to be blank and save
      Then the photoshoot is shown as unknown
      And the image no longer has a photoshoot
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 68-78
    # Evidence: kahuna/public/js/services/photoshoot.js lines 37-50
    # Evidence: metadata-editor/app/controllers/SyndicationController.scala lines 50-52
    # Evidence: metadata-editor/conf/routes lines 27

    Scenario: Cancelling the photoshoot editor leaves it unchanged
      Given an image has the photoshoot "Harbour Shoot"
      And I have opened the photoshoot editor on that image
      When I enter "Heatwave Shoot" and cancel the photoshoot editor
      Then the photoshoot editor closes
      And the photoshoot is shown as "Harbour Shoot"
    # Evidence: kahuna/public/js/forms/gr-xeditable/gr-xeditable-buttons.html lines 2-4

    Scenario: Pressing Escape cancels the photoshoot editor
      Given an image has the photoshoot "Harbour Shoot"
      And I have opened the photoshoot editor on that image
      When I enter "Heatwave Shoot" in the photoshoot editor and press Escape
      Then the photoshoot editor closes
      And the photoshoot is shown as "Harbour Shoot"
    # Evidence: kahuna/node_modules/angular-xeditable/dist/js/xeditable.js lines 1128-1142

    Scenario: Clicking elsewhere leaves the photoshoot editor open
      Given an image has the photoshoot "Harbour Shoot"
      And I have opened the photoshoot editor on that image
      When I click elsewhere on the page
      Then the photoshoot editor is still open
    # Evidence: kahuna/public/js/forms/gr-xeditable/gr-xeditable.js lines 25

  Rule: Existing photoshoots are suggested while the user types one

    Background:
      Given I am signed in with edit metadata permission

    Scenario: Typing in the photoshoot editor suggests existing photoshoots
      Given another image has the photoshoot "Harbour Shoot"
      And an image has no photoshoot
      And I have opened the photoshoot editor on that image
      When I type "Harb" into the photoshoot editor
      Then "Harbour Shoot" is offered as a photoshoot suggestion
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 13
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.js lines 63-66
    # Evidence: media-api/app/controllers/MediaApi.scala lines 140
    # Evidence: media-api/conf/routes lines 36
    # Evidence: media-api/app/controllers/SuggestionController.scala lines 20

    Scenario: Choosing a photoshoot suggestion fills the editor
      Given another image has the photoshoot "Harbour Shoot"
      And an image has no photoshoot
      And I have opened the photoshoot editor on that image
      When I choose "Harbour Shoot" from the photoshoot suggestions
      Then the photoshoot editor contains "Harbour Shoot"
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 9, 13

    Scenario: Choosing a photoshoot suggestion with the keyboard fills the editor
      Given other images have the photoshoots "Harbour Shoot" and "Harbour Sunset"
      And an image has no photoshoot
      And I have opened the photoshoot editor on that image
      When I type "Harbour" into the photoshoot editor
      And I choose "Harbour Sunset" from the photoshoot suggestions using the keyboard
      Then the photoshoot editor contains "Harbour Sunset"
      And the photoshoot editor is still open
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 9, 13
    # Evidence: kahuna/node_modules/angular-ui-bootstrap/dist/ui-bootstrap-tpls.js lines 6919-6921, 6943, 7090-7140

    # Note: Kahuna would show at most 8 suggestions (limitTo:8), but media-api never passes a size to
    # Elasticsearch's completion suggester, so it returns Elasticsearch's default of 5 and Kahuna's
    # limit is never reached.
    Scenario: At most five photoshoot suggestions are offered
      Given ten other images have distinct photoshoots starting with "Harbour"
      And an image has no photoshoot
      And I have opened the photoshoot editor on that image
      When I type "Harbour" into the photoshoot editor
      Then only 5 photoshoot suggestions are offered
    # Evidence: kahuna/public/js/components/gr-photoshoot/gr-photoshoot.html lines 13
    # Evidence: media-api/app/controllers/SuggestionController.scala lines 20, 55-57
    # Evidence: media-api/app/lib/elasticsearch/ElasticSearch.scala lines 694-698
