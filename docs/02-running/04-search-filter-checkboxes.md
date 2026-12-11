# Search filter checkboxes and URL parameters

The classic search top bar has four filter checkboxes. Each one is shown in its own circumstances, has its own default,
keeps its state in the page URL in its own way, and behaves differently on reload and when you click the Grid logo.
The search controller in [`kahuna/public/js/search/query.js`](../../kahuna/public/js/search/query.js) handles all of
this, and the checkboxes are defined in [`query.html`](../../kahuna/public/js/search/query.html).

| | AI search | Free to use only | My uploads | GNM-owned |
|---|---|---|---|---|
| **When it's shown** | AI search is turned on in config | Classic layout only | User can upload | Org-owned filter is turned on in config |
| **Default** | Unticked | **Ticked** | Unticked | Unticked |
| **How the URL records the change** | `useAISearch=true` | `nonFree=true` (added when **unticked**) | `uploadedBy=<my email>` | `is:GNM-owned` chip in `query` |
| **URL → checkbox** (link, back/forward) | Its own watcher on `useAISearch` | Shared parameter watcher, which treats a missing value as ticked | Shared parameter watcher, plus a special case to stop it re-adding `uploadedBy` | Read from the chips in `query` |
| **Checkbox → URL** | Its own watcher on the checkbox | Shared filter watcher | Shared filter watcher; needs my email from the session first | Shared filter watcher; adds or removes the chip |
| **Saved for the browser tab** | No | No | Yes | No |
| **Clicking the logo** | Unticks it | Resets to what my permission allows | Unticks it | Unticks it (query cleared) |

## Saved for the browser tab

Only "My uploads" is restored for the tab. It's saved in `sessionStorage` (`isUploadedByMe`), so:

- reopening search in the same tab without `uploadedBy` in the URL restores the saved choice
- a new browser tab starts from the default
- a URL parameter always wins over the saved choice

"Free to use only" is deliberately not restored in the classic layout: opening search without `nonFree` in the URL
always shows free images only. Kahuna still keeps the current choice in `sessionStorage` (`isNonFree`), so links
elsewhere in the app (labels, collections, image metadata) carry it over. In the permissions filter layout, the "Show
payable images" toggle is restored for the tab, falling back to the user's `showPaid` permission.

## Clicking the logo

Clicking the logo goes back to a plain search and resets every checkbox. "Free to use only" is reset from the user's
`showPaid` permission: users who may see payable images get it unticked (`nonFree=true`), and everyone else gets it
ticked. A single logo click triggers several filter updates, so the reset is re-applied for a short grace period (see
[`default-non-free-filter.js`](../../kahuna/public/js/util/default-non-free-filter.js)). Changing a filter cancels
it, so a filter changed straight after clicking the logo is kept.
