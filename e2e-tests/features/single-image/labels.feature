@labels
Feature: Viewing and editing an image's labels
  This lets a user see the labels (free-form tags shared across the team) on the images they
  are viewing, jump to a search for other images with a label, and add or remove labels.
  These behaviours are covered in depth here, and labels-surfaces.feature smoke tests the
  search info panel, search result cards and upload page, covering the behaviour only they have.
  Preset labels applied to all uploads are covered in upload.feature.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: An image's labels are shown, and lead to other images with that label

    Scenario: An image's labels are shown
      Given an image has the labels "harbour" and "sunset"
      When I open the single image view of that image
      Then the labels "harbour" and "sunset" are shown
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1097-1118
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 297-299
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-3, 10-16
    # Evidence: kahuna/public/js/edits/list-editor.js lines 36-59
    # Evidence: kahuna/public/js/services/image-accessor.js lines 26-29
    # Evidence: kahuna/public/js/image/view.html lines 169-172

    Scenario: An image without labels shows none
      Given an image has no labels
      When I open the single image view of that image
      Then no labels are shown
      And I am offered to add a label
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1097-1118
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-3
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 1-14

    Scenario: Following a label searches for images with that label
      Given an image has the label "harbour"
      And I have opened the single image view of that image
      When I follow the "harbour" label link
      Then I see search results for "#harbour"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10-16
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-8, 59-68

    Scenario: Following a label containing a space quotes it in the search
      Given an image has the label "breaking news"
      And I have opened the single image view of that image
      When I follow the "breaking news" label link
      Then I see search results for '#"breaking news"'
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-8, 59-68

    Scenario: Following a label keeps the paid images setting
      Given I have chosen to include paid images in search results
      And an image has the label "harbour"
      And I have opened the single image view of that image
      When I follow the "harbour" label link
      Then the search still includes paid images
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10
    # Evidence: kahuna/public/js/edits/list-editor.js lines 117

    # Note: a plain click searches with the "#label" shorthand, but a modifier click builds the
    # query with the "label:" field instead. The single image view has no current search to
    # refine, so the modifier click starts a new one.
    Scenario Outline: Narrowing or excluding by a label starts a new search
      Given an image has the label "harbour"
      And I have opened the single image view of that image
      When I <action> the search by the "harbour" label
      Then I see search results for the query "<query>"

      # title-format: <action> by a label from the single image view searches with <query>
      Examples:
        | action  | query          |
        | narrow  | label:harbour  |
        | exclude | -label:harbour |
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 11
    # Evidence: kahuna/public/js/edits/list-editor.js lines 153
    # Evidence: kahuna/public/js/search/query-filter.js lines 25-52
    # Evidence: kahuna/public/js/image/index.js lines 25-26
    # Evidence: media-api/app/lib/querysyntax/QuerySyntax.scala lines 136, 156

  Rule: Labels can be added to an image

    Scenario: Opening the add label form focuses the field and shows how to enter several labels
      Given an image has no labels
      And I have opened the single image view of that image
      When I choose to add a label
      Then the label field is focused
      And the label field has the placeholder "label1, label2, label3…"
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 1-8, 15-34
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 23, 84-97

    Scenario: Saving a new label adds it to the image
      Given an image has the label "harbour"
      And I have opened the single image view of that image
      When I add the label "sunset"
      Then the labels "harbour" and "sunset" are shown
      And the image's labels are saved as "harbour" and "sunset"
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 15-17, 41-50
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 25-58
    # Evidence: kahuna/public/js/services/label.js lines 45-62
    # Evidence: kahuna/public/js/edits/list-editor.js lines 42-56
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-178
    # Evidence: metadata-editor/app/controllers/EditsController.scala lines 123-136
    # Evidence: metadata-editor/conf/routes lines 14

    Scenario: Several comma-separated labels are each added
      Given an image has no labels
      And I have opened the single image view of that image
      When I add the labels "harbour,  sunset , ,lighthouse"
      Then the labels "harbour", "sunset" and "lighthouse" are shown
      And the image's labels are saved as "harbour", "sunset" and "lighthouse"
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 25-32
    # Evidence: kahuna/public/js/services/label.js lines 45-48

    Scenario: Adding a label the image already has does not duplicate it
      Given an image has the label "harbour"
      And I have opened the single image view of that image
      When I add the label "harbour"
      Then the label "harbour" is shown once
      And the image's labels are saved as "harbour"
    # Evidence: kahuna/public/js/services/label.js lines 45-62
    # Evidence: metadata-editor/app/controllers/EditsController.scala lines 123-136

    Scenario: An empty label cannot be saved
      Given an image has no labels
      And I have opened the add label form on that image
      When I try to save an empty label
      Then the add label form is still open
      And no label change is saved
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 15-17, 32

    Scenario: The add label button shows progress while a label is being saved
      Given an image has no labels
      And I have opened the single image view of that image
      And saving labels is held
      When I add the label "harbour"
      Then the add label button shows "Adding..." and is disabled
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 1-14
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 36-47

    Scenario: Cancelling the add label form adds nothing
      Given an image has the label "harbour"
      And I have opened the add label form on that image
      When I enter "sunset" and cancel the add label form
      Then the add label form closes
      And only the label "harbour" is shown
      And no label change is saved
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 37-40
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 34, 55-58

    Scenario: The add label form starts empty after being cancelled
      Given an image has no labels
      And I have opened the add label form on that image
      And I have entered "sunset" and cancelled the add label form
      When I choose to add a label
      Then the label field is empty
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 34, 55-58

    # Note: the intended behaviour is that a single Escape cancels the form. But searchFor resolves
    # to the selected index rather than the suggestions, so activate() marks the datalist active as
    # soon as the field is focused, even with no suggestions shown. The first Escape only closes
    # those (invisible) suggestions, and only a second one cancels the form. This scenario records
    # the current (legacy) behaviour.
    @known-defect
    Scenario: Pressing Escape twice is needed to cancel the add label form
      Given an image has no labels
      And I have opened the add label form on that image
      When I press Escape in the label field
      Then the add label form is still open
      When I press Escape in the label field again
      Then the add label form closes
      And no label change is saved
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 28
    # Evidence: kahuna/public/js/forms/datalist.js lines 53-63, 174-189, 217-228

    # Note: trackAll never rejects, so a failed save resolves with no updated images, the
    # "Something went wrong when saving" alert in gr-add-label is unreachable, and the form
    # closes as though the save succeeded. This scenario records the current (legacy) behaviour.
    @known-defect
    Scenario: A label that fails to save is silently dropped
      Given an image has no labels
      And I have opened the single image view of that image
      And saving labels will fail
      When I add the label "harbour"
      Then I am not alerted
      And the add label form closes
      And no labels are shown
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 36-58
    # Evidence: kahuna/public/js/services/label.js lines 45-62
    # Evidence: kahuna/public/js/util/batch-tracking.js lines 23-63

  Rule: Labels already in use are suggested while the user types one

    # Note: the suggestions are not a prefix match on label names. media-api runs the typed text
    # (the part after the last comma) as a search query and returns the labels on the images it
    # matches, so whole words are needed. A lone suggestion identical to the typed text is not shown.
    Scenario: Typing in the label field suggests labels in use
      Given other images have the labels "harbour" and "harbour wall"
      And an image has no labels
      And I have opened the add label form on that image
      When I type "harbour" into the label field
      Then "harbour" and "harbour wall" are offered as label suggestions
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 18-30
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 60-68, 76-79
    # Evidence: kahuna/public/js/forms/datalist.js lines 53-63, 217-228
    # Evidence: kahuna/public/js/services/api/media-api.js lines 111-113
    # Evidence: media-api/app/controllers/MediaApi.scala lines 141
    # Evidence: media-api/app/controllers/SuggestionController.scala lines 35-43
    # Evidence: media-api/app/lib/elasticsearch/ElasticSearch.scala lines 663-667
    # Evidence: media-api/app/lib/elasticsearch/MatchFields.scala lines 15

    Scenario: Choosing a label suggestion replaces only the label being typed
      Given other images have the labels "harbour" and "harbour wall"
      And an image has no labels
      And I have opened the add label form on that image
      When I type "sunset, harbour" into the label field
      And I choose "harbour wall" from the label suggestions
      Then the label field contains "sunset, harbour wall"
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.html lines 29-30
    # Evidence: kahuna/public/js/components/gr-add-label/gr-add-label.js lines 70-79
    # Evidence: kahuna/public/js/forms/datalist.js lines 65-70, 208-215

    Scenario: Choosing a label suggestion with the keyboard does not save it yet
      Given other images have the labels "harbour" and "harbour wall"
      And an image has no labels
      And I have opened the add label form on that image
      When I type "harbour" into the label field
      And I choose "harbour wall" from the label suggestions using the keyboard
      Then the label field contains "harbour wall"
      And the add label form is still open
      And no label change is saved
    # Evidence: kahuna/public/js/forms/datalist.js lines 42-47, 150-172

    Scenario: Pressing Escape with suggestions shown only closes the suggestions
      Given other images have the labels "harbour" and "harbour wall"
      And an image has no labels
      And I have opened the add label form on that image
      And I have typed "harbour" into the label field
      When I press Escape in the label field
      Then no label suggestions are offered
      And the add label form is still open
    # Evidence: kahuna/public/js/forms/datalist.js lines 53-63, 103-107, 150-155, 174-189, 230-233

  Rule: Labels can be removed from an image

    Scenario: Removing a label removes it from the image
      Given an image has the labels "harbour" and "sunset"
      And I have opened the single image view of that image
      When I remove the label "harbour"
      Then only the label "sunset" is shown
      And the image's labels are saved as "sunset"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 17-22
    # Evidence: kahuna/public/js/edits/list-editor.js lines 90-105
    # Evidence: kahuna/public/js/services/label.js lines 64-88
    # Evidence: metadata-editor/app/controllers/EditsController.scala lines 138-143
    # Evidence: metadata-editor/conf/routes lines 15

  Rule: Labels are not restricted to users who may edit the image's metadata

    # Note: the Labels section is always editable (is-editable="true", ignoring gr-user-can-edit)
    # and the metadata editor's label endpoints only require sign-in, unlike metadata edits.
    Scenario: A user without edit metadata permission can add a label
      Given I am signed in without edit metadata permission
      And an image uploaded by someone else has no labels
      And I have opened the single image view of that image
      When I add the label "harbour"
      Then the label "harbour" is shown
      And the image's labels are saved as "harbour"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1107-1115
    # Evidence: kahuna/public/js/image/view.html lines 169-172
    # Evidence: metadata-editor/app/controllers/EditsController.scala lines 123-136, 155
