@keywords
Feature: Viewing and editing an image's keywords
  This lets a user see the keywords describing an image, search for other images with
  the same keyword, and lets users who may edit the image add or remove keywords.
  These behaviours are covered in depth here. keywords-surfaces.feature covers the behaviour
  only the search info panel and upload page have.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: The keywords section is shown when there are keywords or the user may add them

    Scenario: An image's keywords are shown read-only to a user who cannot edit
      Given I am signed in without edit metadata permission
      And an image uploaded by someone else has the keywords "Harbour" and "Summer Heatwave"
      When I open the single image view of that image
      Then I see a "Keywords" region
      And the keywords are listed as "Harbour" and "Summer Heatwave"
      And I cannot add or remove keywords
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1140-1153, 1171-1178
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 332, 338-340
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 1-4, 10-15, 17-18
    # Evidence: kahuna/public/js/edits/list-editor.js lines 38, 50-51, 58-59
    # Evidence: kahuna/public/js/image/view.html lines 169-172
    # Evidence: kahuna/public/js/image/controller.js lines 178-182

    Scenario: The keywords section is hidden from a user who cannot edit when the image has none
      Given I am signed in without edit metadata permission
      And an image uploaded by someone else has no keywords
      When I open the single image view of that image
      Then I do not see a "Keywords" region
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1140-1141
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 332, 338-340
    # Evidence: common-lib/src/main/scala/com/gu/mediaservice/model/ImageMetadata.scala lines 22

    Scenario: An editor sees the keywords section, with an add button, when the image has no keywords
      Given I am signed in with edit metadata permission
      And an image has no keywords
      When I open the single image view of that image
      Then I see a "Keywords" region
      And I am offered to add a keyword
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1140-1153
    # Evidence: kahuna/public/js/image/controller.js lines 180-182
    # Evidence: kahuna/public/js/edits/service.js lines 245-248

  Rule: A keyword leads to a search for other images with that keyword

    Scenario: Following a keyword link searches for that keyword
      Given I am signed in without edit metadata permission
      And an image has the keyword "Harbour"
      And I have opened the single image view of that image
      When I follow the "Harbour" keyword link
      Then I see search results for the query "keyword:Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10-15
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1177
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

    Scenario: A keyword containing a space is quoted in the search
      Given I am signed in without edit metadata permission
      And an image has the keyword "Summer Heatwave"
      And I have opened the single image view of that image
      When I follow the "Summer Heatwave" keyword link
      Then I see search results for the query 'keyword:"Summer Heatwave"'
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 10
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

  Rule: Users who may edit the image can add keywords

    Background:
      Given I am signed in with edit metadata permission

    Scenario: Choosing to add a keyword opens an empty keyword editor
      Given an image has the keyword "Harbour"
      And I have opened the single image view of that image
      When I choose to add a keyword
      Then I can enter a keyword, starting empty
      And I am no longer offered to add a keyword
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1145-1153, 1162-1170
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 83
    # Evidence: kahuna/public/js/forms/gr-xeditable/gr-xeditable-buttons.html lines 1-9

    Scenario: Adding a keyword keeps the image's existing keywords
      Given an image has the keyword "Harbour"
      And I have opened the single image view of that image
      When I add the keyword "Coastline"
      Then the keywords are listed as "Harbour" and "Coastline"
      And the image's keywords are saved as "Harbour" and "Coastline"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1162-1170
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 229-241, 301-310, 318-326, 334
    # Evidence: kahuna/public/js/edits/service.js lines 254-292, 345-352
    # Evidence: kahuna/public/js/edits/list-editor.js lines 40-56

    Scenario: Keyword provenance through a label save - the standard seed keeps its keyword
      Given an image has the keyword "Harbour"
      Then media-api reports original keywords "Harbour" and indexed keywords "Harbour" for the image
      And the metadata editor has no saved keyword override for the image
      When I open the single image view of that image
      Then the keywords are listed as "Harbour"
      When I add the label "keyword provenance"
      Then the image's labels are saved as "keyword provenance"
      And media-api reports original keywords "Harbour" and indexed keywords "Harbour" for the image
      And the metadata editor has no saved keyword override for the image
      When I reload the page
      Then the keywords are listed as "Harbour"

    Scenario: Keyword provenance through a label save - adding a keyword keeps the image's existing keywords
      Given an image has the original and indexed keywords "Harbour"
      And I have opened the single image view of that image
      Then media-api reports original keywords "Harbour" and indexed keywords "Harbour" for the image
      And the metadata editor has no saved keyword override for the image
      When I add the keyword "Coastline"
      Then the keywords are listed as "Harbour" and "Coastline"
      And the image's keywords are saved as "Harbour" and "Coastline"
      And media-api reports original keywords "Harbour" and indexed keywords "Harbour" and "Coastline" for the image
      And the metadata editor has saved the image's keyword override as "Harbour" and "Coastline"
      When I add the label "keyword provenance"
      Then the image's labels are saved as "keyword provenance"
      And media-api reports original keywords "Harbour" and indexed keywords "Harbour" and "Coastline" for the image
      And the metadata editor has saved the image's keyword override as "Harbour" and "Coastline"
      When I reload the page
      Then the keywords are listed as "Harbour" and "Coastline"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1162-1170
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 229-241, 301-310, 318-326, 334
    # Evidence: kahuna/public/js/edits/service.js lines 254-292, 345-352
    # Evidence: kahuna/public/js/edits/list-editor.js lines 40-56

    Scenario: Adding comma-separated keywords adds each one, trimmed
      Given an image has no keywords
      And I have opened the single image view of that image
      When I add the keyword text "Harbour ,  Coastline,Pier"
      Then the keywords are listed as "Harbour", "Coastline" and "Pier"
      And the image's keywords are saved as "Harbour", "Coastline" and "Pier"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 238-241, 318-326
    # Evidence: kahuna/public/js/edits/service.js lines 277-282

    Scenario: Saving an empty keyword adds nothing
      Given an image has the keyword "Harbour"
      And I have opened the single image view of that image
      When I add the keyword text ""
      Then the keywords are listed as only "Harbour"
      And the image's keywords are saved as only "Harbour"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 318-326
    # Evidence: kahuna/public/js/edits/service.js lines 277-282

    Scenario: Adding a keyword the image already has does not duplicate it
      Given an image has the keyword "Harbour"
      And I have opened the single image view of that image
      When I add the keyword "Harbour"
      Then the keywords are listed as only "Harbour"
      And the image's keywords are saved as only "Harbour"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 318-326
    # Evidence: kahuna/public/js/edits/service.js lines 277-292
    # Evidence: common-lib/src/main/scala/com/gu/mediaservice/model/ImageMetadata.scala lines 22, 72, 95

  Rule: Users who may edit the image can remove keywords

    Scenario: An editor removes a keyword
      Given I am signed in with edit metadata permission
      And an image has the keywords "Harbour" and "Coastline"
      And I have opened the single image view of that image
      When I remove the keyword "Coastline"
      Then the keywords are listed as only "Harbour"
      And the image's keywords are saved as only "Harbour"
    # Evidence: kahuna/public/js/edits/list-editor-info-panel.html lines 17-22
    # Evidence: kahuna/public/js/edits/list-editor.js lines 90-105
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 301-316, 333
    # Evidence: kahuna/public/js/edits/service.js lines 254-292, 345-352

  Rule: Keywords cannot be added while a metadata template is being previewed

    Background:
      Given I am signed in with edit metadata permission
      And a metadata template that sets the credit to "The Guardian" is configured
      And I have opened the single image view of an image with a different credit

    Scenario: The add keyword button is hidden while a metadata template is previewed
      When I choose that metadata template
      Then I am not offered to add a keyword
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1150
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 588-597

    Scenario: The add keyword button returns when the metadata template preview is cancelled
      Given I have chosen that metadata template
      When I cancel the metadata template
      Then I am offered to add a keyword
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1150
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 647-655
