@syndication-rights
Feature: Syndication rights in the search results panel
  The single image view and the search results panel share the syndication rights section.
  syndication-rights.feature covers it in depth in the single image view. These scenarios
  check that the search results panel passes the selected image to the section, and that
  the section is only shown when exactly one image is selected.

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  # Smoke: the search results panel passes the selected image to the section.
  Scenario: The syndication rights of the selected image are shown in the search results panel
    Given an image with syndication rights information with one acquired right is shown in search results
    When I select the image
    Then the syndication rights section shows "Syndication rights have been acquired for this image."
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 1129-1138
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 74-75, 456-460
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.html lines 6-8
  # Evidence: kahuna/public/js/components/gr-syndication-rights/gr-syndication-rights.js lines 21-26

  # The section needs a single image, so it is hidden when several are selected.
  Scenario: Syndication rights are not shown when several images are selected
    Given 2 images with syndication rights information are shown in search results
    When I select both images
    Then I see an "Image metadata" region
    But I do not see a "Syndication rights" region
  # Evidence: kahuna/public/js/components/gr-info-panel/gr-info-panel.html lines 50-55
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html lines 355, 1129
  # Evidence: kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js lines 74-75, 456-460
