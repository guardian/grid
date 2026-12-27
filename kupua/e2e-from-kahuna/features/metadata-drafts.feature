Feature: Protecting unfinished metadata edits
  Unfinished text stays available until the user chooses whether to save it.

  Scenario: A title draft survives reload without being saved
    Given I am signed in with edit metadata permission
    And the image has the title "Harbour at dawn"
    And I have opened the single image view of the image
    And I watch for metadata saves
    When I start editing the title and enter "Harbour at dusk"
    And I reload with an unfinished edit
    Then the title editor shows a text field containing "Harbour at dusk"
    And the stored title is still "Harbour at dawn"
    And no metadata save has been sent
    When I cancel the open title editor
    Then the title shows "Harbour at dawn"
    And the stored title is still "Harbour at dawn"
    When I reload the page
    Then the title shows "Harbour at dawn"
    And the title edit button is shown

  Scenario: A restored description is saved only when confirmed
    Given I am signed in with edit metadata permission
    And the image has the description "Boats moored in the harbour"
    And I have opened the single image view of the image
    And I watch for metadata saves
    When I start editing the description and enter "Fishing boats at rest"
    And I reload with an unfinished edit
    Then the description editor shows a text area containing "Fishing boats at rest"
    And the stored description is still "Boats moored in the harbour"
    And no metadata save has been sent
    When I save the open description editor
    Then the description shows "Fishing boats at rest"
    And the image still has the description "Fishing boats at rest" after a reload

  Scenario: Description change modes keep their separate unfinished text
    Given I am signed in with edit metadata permission
    And 2 images with the descriptions "Boats" and "Cars" are shown in search results
    And I have selected both images
    When I start editing the description and enter "Replacement"
    And I choose the "Add before" description option
    And I enter "Old" in the open description editor
    And I choose the "Overwrite" description option
    Then the description editor shows a text area containing "Replacement"
    When I choose the "Add before" description option
    Then the description editor shows a text area containing "Old"
    When I save the open description editor
    Then the images have the descriptions "Old Boats" and "Old Cars"