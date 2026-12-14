Feature: Quotas link in the secondary navigation menu
  The top bar's secondary navigation menu links to the supplier quotas page,
  opening it alongside the current Grid tab

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Scenario: The secondary navigation menu offers a Quotas link
    When I open the secondary navigation menu
    Then a "Quotas" link should be shown in the menu
  # Evidence: kahuna/public/js/common/user-actions.html lines 2-8, 13
  # Evidence: kahuna/public/js/components/gr-top-bar/gr-top-bar.js lines 41-42

  Scenario: Choosing Quotas opens the quotas page in a new tab
    Given the secondary navigation menu is open
    When I choose "Quotas" from the menu
    Then the quotas page should open in a new tab
  # Evidence: kahuna/public/js/common/user-actions.html lines 13
  # Evidence: kahuna/conf/routes lines 11
