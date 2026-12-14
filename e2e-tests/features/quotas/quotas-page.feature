Feature: Supplier quotas page
  The quotas page lists each agency supplier with how many of its images have
  been used against its quota, so picture editors can see which suppliers are
  over quota before choosing images

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth

  Scenario: The quotas page shows its heading
    When I open the quotas page
    Then the page title should be "quotas | the Grid"
    And the "Grid Quotas" heading should be shown
  # Evidence: kahuna/app/views/quotas.scala.html lines 9, 65-68
  # Evidence: kahuna/app/controllers/KahunaController.scala lines 114-116
  # Evidence: kahuna/conf/routes lines 11

  Scenario: The header links back to image search
    Given I have opened the quotas page
    When I follow the home link in the quotas page header
    Then I should be taken to the image search page
  # Evidence: kahuna/app/views/quotas.scala.html lines 65-66

  Scenario: Every known agency supplier is listed
    When I open the quotas page
    Then the quotas page should list these suppliers:
      | Getty Images |
      | Rex Features |
      | AAP          |
      | Alamy        |
  # Evidence: kahuna/public/js/quotas.js lines 36-41
  # Evidence: media-api/app/controllers/UsageController.scala lines 100-106
  # Evidence: media-api/app/lib/UsageStore.scala lines 95-96, 125-131
  # Evidence: common-lib/src/main/scala/com/gu/mediaservice/model/UsageRights.scala lines 258-264

  Scenario: A supplier below its quota is shown as not full
    Given "Getty Images" has a quota of 10 images
    And 4 "Getty Images" images have been used in the last 30 days
    When I open the quotas page
    Then "Getty Images" should be marked "quota not full"
  # Evidence: kahuna/public/js/quotas.js lines 13, 19
  # Evidence: media-api/app/lib/UsageStore.scala lines 68-69

  Scenario: A supplier that has reached its quota is shown as exceeded
    Given "Getty Images" has a quota of 10 images
    And 10 "Getty Images" images have been used in the last 30 days
    When I open the quotas page
    Then "Getty Images" should be marked "quota exceeded"
  # Evidence: kahuna/public/js/quotas.js lines 12, 19
  # Evidence: media-api/app/lib/UsageStore.scala lines 68-69

  Scenario: A supplier over its quota is shown as exceeded
    Given "Getty Images" has a quota of 10 images
    And 12 "Getty Images" images have been used in the last 30 days
    When I open the quotas page
    Then "Getty Images" should be marked "quota exceeded"
  # Evidence: kahuna/public/js/quotas.js lines 12, 19
  # Evidence: media-api/app/lib/UsageStore.scala lines 68-69

  Scenario: A supplier's usage is shown against its quota
    Given "Rex Features" has a quota of 20 images
    And 7 "Rex Features" images have been used in the last 30 days
    When I open the quotas page
    Then the usages for "Rex Features" should read "7/20"
  # Evidence: kahuna/public/js/quotas.js lines 8-10, 22-28
  # Evidence: media-api/app/lib/UsageStore.scala lines 125-131

  Scenario: A usage meter is shown when a supplier has a quota
    Given "Rex Features" has a quota of 20 images
    And 7 "Rex Features" images have been used in the last 30 days
    When I open the quotas page
    Then a usage meter for "Rex Features" should show 7 out of 20
  # Evidence: kahuna/public/js/quotas.js lines 14, 29-31

  Scenario Outline: The usage meter colour reflects how close a supplier is to its quota
    Given "Rex Features" has a quota of 10 images
    And <used> "Rex Features" images have been used in the last 30 days
    When I open the quotas page
    Then the usage meter for "Rex Features" should be <colour>

    # title-format: <used> of 10 used shows a <colour> meter
    Examples:
      | used | colour |
      | 1    | green  |
      | 8    | green  |
      | 9    | amber  |
      | 10   | red    |
      | 12   | red    |
  # Evidence: kahuna/public/js/quotas.js lines 14, 29-31
  # Evidence: kahuna/app/views/quotas.scala.html lines 56-59

  Scenario: A supplier without a quota shows its quota as unknown
    Given "Alamy" has no quota configured
    And 3 "Alamy" images have been used in the last 30 days
    When I open the quotas page
    Then the usages for "Alamy" should read "3/unknown"
    And no usage meter should be shown for "Alamy"
  # Evidence: kahuna/public/js/quotas.js lines 9-10, 27, 30
  # Evidence: media-api/app/lib/UsageStore.scala lines 69, 130-131

  Scenario: A supplier without a quota is never shown as exceeded
    Given "Alamy" has no quota configured
    And 3 "Alamy" images have been used in the last 30 days
    When I open the quotas page
    Then "Alamy" should be marked "quota not full"
  # Evidence: kahuna/public/js/quotas.js lines 13, 19
  # Evidence: media-api/app/lib/UsageStore.scala lines 68-69

  Scenario: An error message is shown when quotas cannot be loaded
    Given the quotas service is unavailable
    When I open the quotas page
    Then the quotas page should show "Error getting quotas. Are you logged in?"
  # Evidence: kahuna/public/js/quotas.js lines 1-6, 36, 42-45
  # Evidence: media-api/app/controllers/UsageController.scala lines 100, 106-112
