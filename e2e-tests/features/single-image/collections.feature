@collections
Feature: Viewing and managing an image's collections in the single image view
  This lets a user see which collections an image belongs to, jump to a search for the rest
  of a collection, and add the image to or remove it from collections. It also previews the
  collection a metadata template would add. collections-surfaces.feature covers the search info panel.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: An image's collections are shown as full paths

    Scenario: An image in no collections shows an empty Collections section
      Given an image is in no collections
      When I open the single image view of that image
      Then I see a "Collections" region
      And no collections are listed
      And I see an "Add image to a collection" button
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1055-1063, 1074-1076
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 1-9
    # Evidence: kahuna/public/js/image/view.html lines 169-172

    Scenario: A nested collection is shown as its full path
      Given an image is in the collection "Sport/Football"
      When I open the single image view of that image
      Then the collection is listed as "Sport ▸ Football"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1074-1081

    Scenario: An image in several collections lists each of them
      Given an image is in the collections "Sport/Football" and "News"
      When I open the single image view of that image
      Then the collections "Sport ▸ Football" and "News" are listed
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1074-1076, 1080

  Rule: A collection leads to a search for the images in it

    Scenario: Following a collection link searches for that collection
      Given an image is in the collection "Sport/Football"
      And I have opened the single image view of that image
      When I follow the "Sport ▸ Football" collection link
      Then I see search results for '~"sport/football"'
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1077-1081
    # Evidence: kahuna/public/js/search/query-filter.js lines 81-83
    # Evidence: kahuna/public/js/search-query/query-syntax.js lines 29-31
    # Evidence: common-lib/src/main/scala/com/gu/mediaservice/lib/collections/CollectionsManager.scala lines 13
    # Evidence: media-api/app/lib/querysyntax/QuerySyntax.scala lines 98-101

    Scenario: Shift-clicking a collection link searches by collection
      Given an image is in the collection "Sport/Football"
      And I have opened the single image view of that image
      When I shift-click the "Sport ▸ Football" collection link
      Then I see search results for "collection:sport/football"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1078
    # Evidence: kahuna/public/js/search/query-filter.js lines 18-22, 27-38, 40-51
    # Evidence: kahuna/public/js/image/index.js lines 26

    Scenario: Alt-clicking a collection link searches for images outside that collection
      Given an image is in the collection "Sport/Football"
      And I have opened the single image view of that image
      When I alt-click the "Sport ▸ Football" collection link
      Then I see search results for "-collection:sport/football"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1078
    # Evidence: kahuna/public/js/search/query-filter.js lines 27-33, 40-51

  Rule: Any signed-in user can add an image to a collection

    Scenario: Opening the collection picker lists the available collections
      Given the collections "Sport" and "News" exist
      And I have opened the single image view of an image
      When I choose to add the image to a collection
      Then the collection picker is shown with the heading "Select a collection to add image to"
      And the collection picker lists "Sport" and "News"
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 1-9, 10, 22-38
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.js lines 23-38
    # Evidence: kahuna/public/js/services/api/collections-api.js lines 21-27
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel-node.html lines 23-27

    Scenario: Expanding a collection in the picker reveals its sub-collections
      Given the collection "Sport/Football" exists
      And I have opened the collection picker on an image
      When I expand "Sport" in the collection picker
      Then the collection picker lists "Football" under "Sport"
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel-node.html lines 14-21
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel.js lines 193-235

    Scenario: Choosing a collection adds the image to it
      Given the collection "Sport/Football" exists
      And an image is in no collections
      And I have opened the collection picker on that image
      When I choose "Football" under "Sport" in the collection picker
      Then the collection picker closes
      And the collection is listed as "Sport ▸ Football"
      And the image is saved in the collection "Sport/Football"
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 33-38
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.js lines 42-46
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel-node.html lines 23-27
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel.js lines 180-184
    # Evidence: kahuna/public/js/services/api/collections-api.js lines 90-110
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-176
    # Evidence: collections/app/controllers/ImageCollectionsController.scala lines 36-43

    Scenario: Closing the collection picker leaves the image's collections unchanged
      Given the collection "Sport" exists
      And an image is in no collections
      And I have opened the collection picker on that image
      When I close the collection picker
      Then the collection picker closes
      And no collections are listed
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 12-15

    Scenario: A user without edit metadata permission can add an image to a collection
      Given I am signed in without edit metadata permission
      And the collection "Sport" exists
      And an image uploaded by someone else is in no collections
      And I have opened the collection picker on that image
      When I choose "Sport" in the collection picker
      Then the collection is listed as "Sport"
      And the image is saved in the collection "Sport"
    # Evidence: media-api/app/lib/ImageResponse.scala lines 191, 200-213
    # Evidence: collections/app/controllers/ImageCollectionsController.scala lines 36-43
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1055-1063

    # Note: openCollectionTree passes an error callback to then(), which swallows the rejection, so
    # the following catch() never sets collectionError and the error message is never shown.
    # This scenario records the current (legacy) behaviour.
    @known-defect
    Scenario: A failure loading collections shows no error in the picker
      Given loading collections will fail
      And I have opened the single image view of an image
      When I choose to add the image to a collection
      Then the collection picker is shown with no collections
      And the collection picker does not show "There was an error loading the collections."
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 18-21
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.js lines 26-39

  Rule: Collections can be created from the picker's edit mode

    Scenario: Editing the picker offers to add sub-collections
      Given the collection "Sport" exists
      And I have opened the collection picker on an image
      When I choose to edit the collection picker
      Then the picker's edit control shows "Finished"
      And "Sport" offers to add a new sub-collection
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 10-11, 22-31, 33-38
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel-node.html lines 43-50

    Scenario: Adding a sub-collection from the picker creates it
      Given the collection "Sport" exists
      And I have opened the collection picker on an image
      And I have chosen to edit the collection picker
      When I add the sub-collection "Cricket" under "Sport"
      Then the collection picker lists "Cricket" under "Sport"
      And the collection "Sport/Cricket" is saved
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel-node.html lines 43-50, 72-92
    # Evidence: kahuna/public/js/components/gr-collections-panel/gr-collections-panel.js lines 126-130
    # Evidence: kahuna/public/js/services/api/collections-api.js lines 37-54

  Rule: Any signed-in user can remove an image from a collection

    Scenario: Removing an image from a collection shows progress while it saves
      Given an image is in the collection "Sport/Football"
      And I have opened the single image view of that image
      When I remove the image from the "Sport ▸ Football" collection
      Then the collection shows "Removing…" instead of its remove control
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1083-1091
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 560-564

    Scenario: Removing an image from a collection takes it out of that collection
      Given an image is in the collections "Sport/Football" and "News"
      And I have opened the single image view of that image
      When I remove the image from the "Sport ▸ Football" collection
      Then only the "News" collection is listed
      And the image is no longer saved in the collection "Sport/Football"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1084-1091
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-176, 560-564
    # Evidence: kahuna/public/js/services/api/collections-api.js lines 122-143
    # Evidence: media-api/app/lib/ImageResponse.scala lines 487-494
    # Evidence: collections/app/controllers/ImageCollectionsController.scala lines 46-63

    Scenario: A user without edit metadata permission can remove an image from a collection
      Given I am signed in without edit metadata permission
      And an image uploaded by someone else is in the collection "Sport"
      And I have opened the single image view of that image
      When I remove the image from the "Sport" collection
      Then no collections are listed
      And the image is no longer saved in the collection "Sport"
    # Evidence: media-api/app/lib/ImageResponse.scala lines 487-494
    # Evidence: collections/app/controllers/ImageCollectionsController.scala lines 46-63
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1084-1091

  Rule: A metadata template's collection is previewed before it is applied

    Background:
      Given I am signed in with edit metadata permission
      And the collection "Sport/Football" exists
      And a metadata template adds images to the collection "Sport/Football"

    Scenario: Selecting a metadata template previews its collection first, highlighted
      Given an image is in the collection "News"
      And I have opened the single image view of that image
      When I select that metadata template
      Then "Football" is listed first, highlighted as a preview
      And the existing "News" collection is still listed
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1064-1072
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 588-589, 608-617
    # Evidence: kahuna/public/js/metadata-templates/metadata-templates.js lines 85-98, 129-138

    # Note: during the preview, collections are listed by their own name rather than full path.
    Scenario: A metadata template preview shows existing collections by name only
      Given an image is in the collection "Sport/Cricket"
      And I have opened the single image view of that image
      When I select that metadata template
      Then the existing collection is listed as "Cricket"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1065-1072
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 610-613

    Scenario: Collections cannot be changed while a metadata template is previewed
      Given an image is in the collection "News"
      And I have opened the single image view of that image
      When I select that metadata template
      Then I do not see an "Add image to a collection" button
      And the collections have no remove controls
      And the collections are not links
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1059-1072
    # Evidence: kahuna/public/js/components/gr-collection-overlay/gr-collection-overlay.html lines 4

    Scenario: A metadata template for a collection the image is already in previews no change
      Given an image is in the collection "Sport/Football"
      And I have opened the single image view of that image
      When I select that metadata template
      Then the collection is listed as "Sport ▸ Football" with a remove control
      And I see an "Add image to a collection" button
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 608-617
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1074-1091

    Scenario: Clearing the metadata template selection ends the collection preview
      Given an image is in the collection "News"
      And I have opened the single image view of that image
      And I have selected that metadata template
      When I clear the metadata template selection
      Then only the "News" collection is listed, as a link with a remove control
      And I see an "Add image to a collection" button
    # Evidence: kahuna/public/js/metadata-templates/metadata-templates.js lines 129-130, 140-148
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 647-649
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1064, 1074-1091

    Scenario: Applying a metadata template adds the image to its collection
      Given an image is in no collections
      And I have opened the single image view of that image
      And I have selected that metadata template
      When I apply that metadata template
      Then the collection is listed as "Sport ▸ Football" with a remove control
      And the image is saved in the collection "Sport/Football"
    # Evidence: kahuna/public/js/metadata-templates/metadata-templates.js lines 151, 166-168, 194
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 173-176, 638-640
    # Evidence: kahuna/public/js/services/api/collections-api.js lines 90-110

  Rule: A metadata template naming a missing collection previews no collection

    Scenario: A metadata template whose collection does not exist leaves the collections unchanged
      Given I am signed in with edit metadata permission
      And a metadata template adds images to the collection "Archive/Missing", which does not exist
      And an image is in the collection "News"
      And I have opened the single image view of that image
      When I select that metadata template
      Then only the "News" collection is listed, as a link with a remove control
    # Evidence: kahuna/public/js/metadata-templates/metadata-templates.js lines 85-98, 132
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 589, 608
