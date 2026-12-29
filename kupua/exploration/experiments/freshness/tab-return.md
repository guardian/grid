# Separate experiment: returning to an already-open Detail tab

28 December 2026 · baseline at `c368ec78f` · isolated in-memory media-api fixture. This is **not** the [warm Detail-open experiment](README.md): the image is already open before switching away and is never reopened in the observed tab.

## Result

These observations are from **before the fix**. The [probe](tab-return.probe.ts) now witnesses the new behaviour: an open image is read again on return, after any unsaved edit ends. A window that loses focus and gets it back counts too, even while it stays visible. See [After the fix](return-and-082.md#after-the-fix).

Stock Chrome emitted actual `visibilitychange` transitions **hidden → visible** in both cases. While the first tab was hidden, the probe used separate fixture HTTP requests to change the Description and add a Deny syndication lease. An independent by-ID read verified both changes before returning. The second tab was only the foreground target, not a second authenticated editor; it did not perform the writes through the UI.

| State when switching away | Seen after returning |
| --- | --- |
| Detail with no active editor | Old Description still shown; new Description and Deny lease absent. |
| Detail with an unsaved Description | Draft text and input focus preserved; Deny lease absent. Canceling the draft still showed the old Description. |

From just before leaving until 1.2 seconds after return, both cases recorded `/api/images/count` but **no** by-ID or grouped image read. The request window does not attribute the count request to the tab switch. No product code or real Grid data changed.

## Rerun

```bash
set -o pipefail; npm --prefix kupua run test:e2e -- --config exploration/experiments/freshness/playwright.config.ts --workers=1 --retries=0 tab-return.probe.ts 2>&1 | tee "$TMPDIR/kupua-test-output.txt"
```

Verified: **1 passed in 8.4 s**, with two `TAB_RETURN_EVIDENCE` records. The [probe](tab-return.probe.ts) starts its own stock Chrome process and test profile, and shuts down the process and fixture. It defaults to the macOS Google Chrome executable; set `CHROME_BIN` if installed elsewhere. Earlier Playwright-managed, headed attempts changed the foreground target but still reported `visible` in the original page, so they do **not** count as evidence. The stock-Chrome run used native tab activation; it did not patch visibility or inject synthetic events.

## Implication for a later decision

Tab return is a verified opportunity to refresh an already-open image without making the user navigate away. The baseline also establishes the draft text and focus that a future refresh must preserve. It does **not** establish that refreshing during a draft is safe. If approved, re-use the Detail refresh and verify that a returned image updates the read-only lease display without changing the draft or focus. If that cannot be preserved, defer the refresh until editing ends. Then test rapid tab switches with a delayed response: count by-ID reads, and verify a late response cannot update a different image. Rapid switches, candidate timing, production frequency, and real service propagation were not measured here.
