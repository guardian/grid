@syndication-rights
Feature: Viewing an image's syndication rights
  This lets a user see whether syndication rights have been acquired for an image, according
  to the rights information supplied by RCS. The section is read-only. These behaviours are
  covered in depth here, and syndication-rights-surfaces.feature checks the search results panel.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Scenario: The syndication rights section is shown on the Metadata tab
    Given an image has no syndication rights information
    When I open the single image view of that image
    Then I see a "Syndication rights" region
    And it is labelled "Syndication Rights (from RCS)"
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1129-1138
  # Evidence: kahuna/public/js/image/view.html lines 169-172

  Scenario: An image without information from RCS says no information is available
    Given an image has no syndication rights information
    When I open the single image view of that image
    Then the syndication rights section shows "No information available."
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.html lines 2-4
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.js lines 21-26
  # Evidence: kahuna/public/js/image/service.js lines 42
  # Evidence: kahuna/public/js/services/image-logic.js lines 107-110
  # Evidence: kahuna/public/js/services/image-accessor.js lines 85-87
  # Evidence: media-api/app/lib/ImageResponse.scala lines 459, 462

  Scenario Outline: An image with an acquired right says syndication rights have been acquired
    Given an image has syndication rights information with <rights>
    When I open the single image view of that image
    Then the syndication rights section shows "Syndication rights have been acquired for this image."

    # title-format: Syndication rights are acquired when the image has <rights>
    Examples:
      | rights                                      |
      | one acquired right                          |
      | one acquired right and one unacquired right |
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.html lines 6-8
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.js lines 21-26
  # Evidence: kahuna/public/js/image/service.js lines 42-43
  # Evidence: kahuna/public/js/services/image-logic.js lines 107-118
  # Evidence: common-lib/src/main/scala/com/gu/mediaservice/model/SyndicationRights.scala lines 10-16, 56-59

  Scenario Outline: An image with no acquired right says syndication rights have not been acquired
    Given an image has syndication rights information with <rights>
    When I open the single image view of that image
    Then the syndication rights section shows "Syndication rights have not been acquired for this image."

    # title-format: Syndication rights are not acquired when the image has <rights>
    Examples:
      | rights                                 |
      | one unacquired right                   |
      | one right with no acquired status      |
      | no rights                              |
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.html lines 6-8
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.js lines 21-26
  # Evidence: kahuna/public/js/image/service.js lines 42-43
  # Evidence: kahuna/public/js/services/image-logic.js lines 107-118
  # Evidence: common-lib/src/main/scala/com/gu/mediaservice/model/SyndicationRights.scala lines 10-16, 56-59
