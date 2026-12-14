# Search bar feature file plan

Plan for writing BDD feature files for the search bar in the Kahuna top nav,
using the `feature-file-from-templates` skill. Work through each item, describe
its behaviours, then write or extend the matching `.feature` file.

The `usePermissionsFilter` config setting decides which of the two layouts is used:

- **Classic**: all controls sit in one search form in the top bar
  (`kahuna/public/js/search/query.html`).
- **Permissions-filter**: the filters move to a second top bar
  (`kahuna/public/js/components/gr-search-wrapper/gr-search-wrapper.html`).

## Features in both layouts

- [x] **Search text input**: free text and `key:value` chips (broken down
      [below](#search-text-input-breakdown)).
- [x] **Suggestions**: filter field names and suggested values for a chip
      (`query-suggestions.ts`).
- [x] **CQL input**: the search box is a CQL input (`gr-cql-input`).
- [x] **Clear button**: only shows when there's a query, and clears the query.
      Feature file: [search-clear-button.feature](../../features/search/search-clear-button.feature).
- [x] **Advanced search help**: the ⓘ button shows and hides the syntax help
      panel (`gr-syntax`). Feature file:
      [search-advanced-help.feature](../../features/search/search-advanced-help.feature).
- [ ] **AI search checkbox**: only shown when `aiSearchEnabled` is on, and stays
      in step with the URL (`useAISearch`, `vecWeight`). In the classic layout
      it also hides the sort control. Clicking the logo turning it off is
      covered in
      [search-url-and-preferences.feature](../../features/search/search-url-and-preferences.feature).
- [x] **"Search filters" button**: shows and hides the filters dropdown. The
      dropdown's contents depend on the layout.
- [x] **Date range filter**: the presets (Anytime, Today, Past 24 hours, Past
      week, Past 6 months, Past year), a custom start and end date, and the
      date field (Upload time, Date taken or Last modified). Feature file:
      [search-date-range.feature](../../features/search/search-date-range.feature).
- [x] **URL and saved preferences**: for each classic-layout checkbox, when
      it's shown, its default, how the URL records it, opening a link and going
      back, whether it's saved for the browser tab, and what clicking the logo
      does. Feature file:
      [search-url-and-preferences.feature](../../features/search/search-url-and-preferences.feature).
- [ ] **Tracking**: query tracking and change events. Probably not worth
      testing in BDD scenarios.

## Classic layout only

- [x] **Cost (non-free) checkbox** (in the filters dropdown): the label comes
      from config (covered in
      [search-url-and-preferences.feature](../../features/search/search-url-and-preferences.feature)),
      and the checked/unchecked meaning flips depending on
      `costFilterChargeable`. The flip still needs a scenario.
- [x] **My uploads checkbox** (in the filters dropdown): only shown if the user
      can upload, and a URL that names another uploader is respected. Feature
      file: [search-url-and-preferences.feature](../../features/search/search-url-and-preferences.feature).
- [x] **Org-owned checkbox** (in the filters dropdown): only shown if
      `maybeOrgOwnedValue` is configured. It adds or removes the `is:<org>`
      chip, and the checkbox and chip stay in step. Feature file:
      [search-url-and-preferences.feature](../../features/search/search-url-and-preferences.feature).
- [x] **Sort control**: hidden during AI search. Feature file:
      [search-classic-sort.feature](../../features/search/search-classic-sort.feature).
  - [x] Changes the sort order. Clicking the logo puts it back to the default.
  - [x]Searching a collection (`~"..."`) switches automatically to collection sort.
    The scenarios search a collection from the Collections panel: typing
    `~"..."` into the CQL box escapes the quotes (`~"\"...\""`), which the
    sort control doesn't recognise as a collection.
    Opening a link that already has a collection query doesn't switch the
    page address; only a change to a collection query does.
  - [x] Sorting by date taken is **kept** in this layout. The revert to the default
    sort when the query has no `has:dateTaken` filter only runs when
    `usePermissionsFilter` is on (`query.js` lines 328-339), so it belongs in
    the permissions-filter layout.

## Permissions-filter layout only

- [x] **Permissions filter**: preset permission options rewrite the query
      chips, and the "Show payable images" toggle (`nonFree`) follows my show
      paid permission on a first search, a link overrides it, it's saved for the
      tab, going back restores it, and the logo resets it. Feature file:
      [search-permissions-filter-layout.feature](../../features/search/search-permissions-filter-layout.feature).
- [x] **My uploads toggle**: a component in the second bar rather than a
      checkbox. Turning it on also turns on "Show payable images".
- [x] **No sort control in the top bar**: the classic sort control isn't in
      this layout, but an extended sort control (with the date taken tabs) sits
      in the results toolbar (`results.html` lines 154-156). Feature file:
      [search-permissions-filter-layout.feature](../../features/search/search-permissions-filter-layout.feature).
  - [ ] Sorting by date taken reverts to the default sort when the query has
    no `has:dateTaken` filter.
- [x] **No cost or org-owned checkboxes**: an `is:<org>` chip can still be
      typed into the search box.

## Search text input breakdown

The search text input is split into free text, chips, and scenarios that
combine them.

The search box is the `cql-input` web component from `@guardian/cql`. Chips
render as `chip-wrapper` elements inside its open shadow root. The legacy chips
input and its `use-cql-chips` feature switch are being removed, so they aren't
tested.

Step definitions live in `e2e-tests/steps/search/`. Shared search-box locators
are in `helpers.ts`.

### Free text search

Feature file: [search-free-text.feature](../../features/search/search-free-text.feature)

- [x] **1. Placeholder text**: the CQL input shows `Search for images… (type +
      for advanced search)` only while it is completely empty. It hides as
      soon as there's text or a chip, and it ignores AI search.
- [x] **2. Focus on page load**: the input is focused with the cursor after
      any text already there. Feature file:
      [search-focus-on-load.feature](../../features/search/search-focus-on-load.feature).
- [x] **3. Typing runs a search**: the URL `query` updates and results reload
      500 ms after you stop typing. Text that hasn't changed isn't searched
      again. Feature file:
      [search-typing-runs-search.feature](../../features/search/search-typing-runs-search.feature).
- [x] **4. Emptying the input**: deleting all the text removes `query` from
      the URL.
- [x] **5. Restored from the URL**: opening a link with `?query=…` fills in
      the input. Back and forward update the text.

### Chips

- [ ] [Chip types, values, fixtures and combination tests](./search-chips-plan.md).

### Free text combined with chips

- [ ] **7. Characters that turn typing into chips**: `+`, `-` or `#` at the
      start of a word, or a valid field name followed by `:`, become a chip
      instead of text. One free-text-only scenario could check that these
      characters stay as text inside a word, for example `well-known`.
- [ ] **8. Keyboard movement**: moving between text and chips with the
      keyboard, and Backspace next to a chip. Work out the CQL input's
      behaviour before writing scenarios.

## Open questions and notes

- Run one feature against a running stack with
  `npx bddgen && npx playwright test target/.features-gen/features/search`
  (from `e2e-tests/`).
