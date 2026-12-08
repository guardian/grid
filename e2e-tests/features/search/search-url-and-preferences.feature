Feature: Search filters kept in the page address and saved preferences
  Each search filter checkbox is shown in its own circumstances, has its own
  default, keeps its state in the page address in its own way, may be saved for
  the browser tab, and is reset when I click the logo

  #                     | AI search                    | Free to use only                     | My uploads            | GNM-owned
  # --------------------------------------------------------------------------------------------------------------------------------------------------
  # When it's shown     | AI search is turned on in    | Classic layout only                  | User can upload       | Org-owned filter is turned on
  #                     | config                       |                                      |                       | in config
  # Default             | Unticked                     | Ticked                               | Unticked              | Unticked
  # How the address     | useAISearch=true             | nonFree=true (added when unticked)   | uploadedBy=<my email> | is:GNM-owned chip in query
  #   records it        |                              |                                      |                       |
  # Address to          | Link or back/forward         | Link or back/forward                 | Link or back/forward  | Link or back/forward
  #   checkbox          |                              |                                      |                       |
  # Saved for the tab   | No                           | Yes                                  | Yes                   | No
  # Clicking the logo   | Unticks it                   | Resets to what my permission allows  | Unticks it            | Unticks it (query cleared)

  Background:
    Given the application stack is running
    And I am signed in through pan-domain auth
    And I have opened the image search page

  Scenario Outline: The "<checkbox>" checkbox should <visibility> when <circumstance>
    Given <circumstance>
    Then the "<checkbox>" checkbox should <visibility>
  # Evidence: kahuna/public/js/search/query.html lines 2-10, 36-52, 66-72, 76-83
  # Evidence: kahuna/public/js/search/query.js lines 63, 67-71, 120
  # Evidence: kahuna/app/controllers/KahunaController.scala lines 84-90
  # Evidence: dev/script/generate-config/service-config.js lines 44

    # title-format: The "<checkbox>" checkbox should <visibility> when <circumstance>
    Examples:
      | checkbox            | circumstance                                                             | visibility   |
      | AI search           | AI search is enabled                                                     | be shown     |
      | AI search           | AI search is disabled                                                    | not be shown |
      | Free to use only    | the classic layout is enabled                                            | be shown     |
      | Free to use only    | the permissions filter layout is enabled                                 | not be shown |
      | Hide payable images | the cost checkbox is labelled "Hide payable images" in the configuration | be shown     |
      | My uploads          | I am signed in with upload permission                                    | be shown     |
      | My uploads          | I am signed in without upload permission                                 | not be shown |
      | GNM-owned           | the GNM-owned filter is turned on                                        | be shown     |
      | GNM-owned           | the GNM-owned filter is turned off                                       | not be shown |

  Scenario Outline: The "<checkbox>" checkbox should <default state> by default
    Given all the search filter checkboxes are shown
    Then the "<checkbox>" checkbox should <default state>
    And the page address should <default address>
  # Evidence: kahuna/public/js/search/query.html lines 2-10, 47-52, 66-72, 76-83
  # Evidence: kahuna/public/js/search/query.js lines 79-81, 100-127, 698-743

    # title-format: The "<checkbox>" checkbox should <default state> by default
    Examples:
      | checkbox         | default state | default address            |
      | AI search        | not be ticked | not ask for AI search      |
      | Free to use only | be ticked     | not include payable images |
      | My uploads       | not be ticked | not have an uploader       |
      | GNM-owned        | not be ticked | not have a query           |

  Scenario Outline: Changing the "<checkbox>" checkbox updates the page address
    Given all the search filter checkboxes are shown
    When I <change> the "<checkbox>" checkbox
    Then the page address should <changed address>
  # Evidence: kahuna/public/js/search/query.html lines 2-10, 47-52, 66-72, 76-83
  # Evidence: kahuna/public/js/search/query.js lines 162-193, 226-247, 319-349, 660-681

    # title-format: Changing the "<checkbox>" checkbox updates the page address
    Examples:
      | checkbox         | change | changed address               |
      | AI search        | tick   | ask for AI search             |
      | Free to use only | untick | include payable images        |
      | My uploads       | tick   | have me as the uploader       |
      | GNM-owned        | tick   | have the query "is:GNM-owned" |

  Scenario Outline: Opening a search link <link> changes the "<checkbox>" checkbox
    Given all the search filter checkboxes are shown
    When I open a search link <link>
    Then the "<checkbox>" checkbox should <changed state>
  # Evidence: kahuna/public/js/search/query.html lines 2-10, 47-52, 66-72, 76-83
  # Evidence: kahuna/public/js/search/query.js lines 63-67, 100-116, 120-127, 553-574, 727-743
  # Evidence: kahuna/app/controllers/KahunaController.scala lines 84-90

    # title-format: Opening a search link <link> changes the "<checkbox>" checkbox
    Examples:
      | checkbox         | link                                    | changed state |
      | AI search        | that asks for AI search                 | be ticked     |
      | Free to use only | that includes payable images            | not be ticked |
      | My uploads       | that has me as the uploader             | be ticked     |
      | My uploads       | that has another person as the uploader | not be ticked |
      | GNM-owned        | with the query "is:GNM-owned"           | be ticked     |

  Scenario Outline: Going back restores the "<checkbox>" checkbox
    Given all the search filter checkboxes are shown
    And I have <changed> the "<checkbox>" checkbox
    When I go back in the browser
    Then the "<checkbox>" checkbox should <default state>
    And the page address should <default address>
  # Evidence: kahuna/public/js/search/query.html lines 2-10, 47-52, 66-72, 76-83
  # Evidence: kahuna/public/js/search/query.js lines 100-106, 567-600, 646-658

    # title-format: Going back restores the "<checkbox>" checkbox
    Examples:
      | checkbox         | changed  | default state | default address            |
      | AI search        | ticked   | not be ticked | not ask for AI search      |
      | Free to use only | unticked | be ticked     | not include payable images |
      | My uploads       | ticked   | not be ticked | not have an uploader       |
      | GNM-owned        | ticked   | not be ticked | not have a query           |

  Scenario Outline: The "<checkbox>" checkbox is <saved> for the browser tab
    Given all the search filter checkboxes are shown
    And I have <change> the "<checkbox>" checkbox
    When I open the image search page again
    Then the "<checkbox>" checkbox should <state after reopening>
    And the page address should <address after reopening>
    When I open the image search page in a new browser tab
    Then the "<checkbox>" checkbox should <default state> in the new tab
  # Evidence: kahuna/public/js/search/query.js lines 162-193, 319-324, 698-743
  # Evidence: kahuna/public/js/util/storage.js lines 5-24

    # title-format: The "<checkbox>" checkbox is <saved> for the browser tab
    Examples:
      | checkbox   | saved     | change  | state after reopening | address after reopening | default state |
      | AI search  | not saved | ticked  | not be ticked         | not ask for AI search   | not be ticked |
      | My uploads | saved     | ticked  | be ticked             | have me as the uploader | not be ticked |
      | GNM-owned  | not saved | ticked  | not be ticked         | not have a query        | not be ticked |

    # @fixme: in the classic layout Kahuna's filter watcher saves the default "free only" value on
    # page load, before getSession() reads the saved choice back, so reopening search ticks the
    # checkbox again (kahuna/public/js/search/query.js lines 319-324, 698-738).
    @fixme
    Examples:
      | checkbox         | saved | change   | state after reopening | address after reopening | default state |
      | Free to use only | saved | unticked | not be ticked         | include payable images  | be ticked     |

  Scenario Outline: After clicking the logo <permission> show paid permission the "<checkbox>" checkbox should <state after logo>
    Given I am signed in <permission> show paid permission
    And all the search filter checkboxes are shown
    And I open a search link <link>
    When I click the logo
    Then the "<checkbox>" checkbox should <state after logo>
    And the page address should <address after logo>
  # Evidence: kahuna/public/js/search/index.js lines 112-125
  # Evidence: kahuna/public/js/search/query.js lines 206-224, 249-252
  # Evidence: kahuna/public/js/util/default-non-free-filter.js lines 1-18
  # Evidence: auth/app/auth/AuthController.scala lines 54, 69

    # title-format: After clicking the logo <permission> show paid permission the "<checkbox>" checkbox should <state after logo>
    Examples:
      | checkbox         | permission | link                          | state after logo | address after logo         |
      | AI search        | with       | that asks for AI search       | not be ticked    | not ask for AI search      |
      | Free to use only | with       | that excludes payable images  | not be ticked    | include payable images     |
      | Free to use only | without    | that includes payable images  | be ticked        | not include payable images |
      | My uploads       | with       | that has me as the uploader   | not be ticked    | not have an uploader       |
      | GNM-owned        | with       | with the query "is:GNM-owned" | not be ticked    | not have a query           |
