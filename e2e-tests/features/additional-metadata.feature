Feature: Viewing an image's additional metadata
  This lets a user reveal the metadata of a single image that isn't shown elsewhere in the
  panel, such as supplier details, configured search aliases and identifiers linking it to
  other images, and search for other images sharing those values.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Rule: The section appears only for a single image that has additional metadata

    Scenario: The additional metadata section is shown for an image with additional metadata
      Given the image has the supplier's reference "ABC123"
      When I open the single image view of the image
      Then I see the additional metadata section
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 743
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 75, 80, 86-88, 456-459, 662-668
    # Evidence: kahuna/public/js/image/view.html lines 169-172

    Scenario: The additional metadata section is hidden when the image has no additional metadata
      Given the image has no additional metadata
      When I open the single image view of the image
      Then I do not see the additional metadata section
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 743
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 342-347, 439-443, 662-668

    Scenario: The additional metadata section is hidden when several images are selected
      Given two images with the supplier's reference "ABC123" are shown in search results
      When I select both images
      Then I do not see the additional metadata section
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 743
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 75, 456-459
    # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55

  Rule: The section is collapsed until the user shows it

    Background:
      Given the image has the supplier's reference "ABC123"

    Scenario: The additional metadata section is collapsed by default
      When I open the single image view of the image
      Then the additional metadata section is collapsed
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 744-752
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 363, 385-391, 433-435

    Scenario: Showing the additional metadata section reveals its fields
      Given I have opened the single image view of the image
      When I show the additional metadata section
      Then the "Suppliers Reference" additional metadata field shows "ABC123"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 744-760
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 427-435

    Scenario: Hiding the additional metadata section collapses it again
      Given I have opened the single image view of the image
      And I have shown the additional metadata section
      When I hide the additional metadata section
      Then the additional metadata section is collapsed
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 744-752
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 427-435

    Scenario: A shown additional metadata section stays shown after a reload
      Given I have opened the single image view of the image
      And I have shown the additional metadata section
      When I reload the page
      Then the "Suppliers Reference" additional metadata field shows "ABC123"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 744-752
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 363, 385-391, 427-435

  Rule: Metadata not shown elsewhere in the panel is listed under a readable name

    Scenario Outline: A metadata field is listed under a readable name
      Given the image has the <field> "<value>"
      When I view the image's additional metadata
      Then the "<label>" additional metadata field shows "<value>"

      # title-format: the <field> is listed as <label>
      Examples:
        | field                | value          | label               |
        | supplier's reference | ABC123         | Suppliers Reference |
        | source               | Rex Features   | Source              |
        | byline title         | Staff reporter | Byline Title        |
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 752-760
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 80, 439-443, 515-524
    # Evidence: kahuna/public/js/main.js lines 443-450

    Scenario: Metadata shown elsewhere in the panel is not repeated
      Given the image has the credit "Reuters"
      When I view the image's additional metadata
      Then I do not see the "Credit" additional metadata field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 753
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 342-347, 439-443

    Scenario Outline: Searching by a metadata value finds images sharing it
      Given the image has the <field> "<value>"
      And I am viewing the image's additional metadata
      When I search by the "<label>" additional metadata value
      Then I see search results for the query "<query>"

      # title-format: searching by the <field> searches with <query>
      Examples:
        | field                | value        | label               | query                     |
        | supplier's reference | ABC123       | Suppliers Reference | suppliersReference:ABC123 |
        | source               | Rex Features | Source              | source:\"Rex Features\"   |
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 756-758
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

    Scenario Outline: Narrowing or excluding by a metadata value refines the current search
      Given an image with the supplier's reference "ABC123" is shown in search results for "boats"
      And I am viewing the additional metadata of that image in the search results
      When I <action> the current search by the "Suppliers Reference" additional metadata value
      Then I see search results for the query "<query>"

      # title-format: <action> the current search by a metadata value searches with <query>
      Examples:
        | action  | query                            |
        | narrow  | boats suppliersReference:ABC123  |
        | exclude | boats -suppliersReference:ABC123 |
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 756-758
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 670
    # Evidence: kahuna/public/js/search/query-filter.js lines 24-52
    # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55

  Rule: A search alias is listed under its label only when configured for additional metadata

    Background:
      Given the image has the supplier's reference "ABC123"

    Scenario: A search alias configured for additional metadata is listed under its label
      Given a "Fixture reference" search alias for the supplier's reference is shown in additional metadata
      When I view the image's additional metadata
      Then the "Fixture reference" additional metadata field shows "ABC123"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 762-769
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 353-361, 558

    Scenario: A search alias not configured for additional metadata is not listed
      Given a "Fixture reference" search alias for the supplier's reference is not shown in additional metadata
      When I view the image's additional metadata
      Then I do not see the "Fixture reference" additional metadata field
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 353-361, 558

    Scenario: Searching by a search alias value searches by the alias
      Given a "Fixture reference" search alias for the supplier's reference is shown in additional metadata
      And I am viewing the image's additional metadata
      When I search by the "Fixture reference" additional metadata value
      Then I see search results for the query "fixtureReference:ABC123"
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 765-767
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 353-361
    # Evidence: kahuna/public/js/search/query-filter.js lines 7-22, 55-57

  Rule: Identifiers are listed, and those naming other images link to them

    Scenario: An identifier is listed as plain text under a readable name
      Given the image has the Picdar URN "GD*12345"
      When I view the image's additional metadata
      Then the "Picdar URN" additional metadata field shows "GD*12345"
      And it does not lead to another image
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 771-774, 782
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 351
    # Evidence: kahuna/public/js/main.js lines 443-447

    Scenario: Each image an image was derived from is listed separately
      Given the image was derived from two other images
      When I view the image's additional metadata
      Then the "Derivative of Media ID(s)" additional metadata field lists each of them separately
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 771-778
    # Evidence: kahuna/public/js/main.js lines 443-446

    Scenario: Searching for an image it was derived from
      Given the image was derived from two other images
      And I am viewing the image's additional metadata
      When I search for the second image it was derived from
      Then I see search results for that image's id
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 775-778

    Scenario: Going to the image it replaces
      Given the image replaces another image
      And I am viewing the image's additional metadata
      When I go to the image it replaces
      Then I see the single image view of the replaced image
    # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 779-781
    # Evidence: kahuna/public/js/main.js lines 443-447
