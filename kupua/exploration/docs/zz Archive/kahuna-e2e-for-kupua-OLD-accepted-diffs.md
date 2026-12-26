# Accepted Tiny UI/Assertion Differences (Unbridged — Do Not Re-open)

> Lookup ledger for Phase 2 failure clustering only (do not load at session startup).
> Lists operator-confirmed tiny UI/assertion differences that are intentionally left unbridged
> and red (e.g., because bridging them in `e2e-tests/` is not worth the merge-conflict cost),
> and are too small/test-specific for `deviations.md`.
> Remove an entry here if it is later bridged with an operator-approved strict Kupua expectation.

- **Photoshoot editor:** The icon buttons have exact accessible names `Commit Photoshoot` and `Cancel Photoshoot`, not Kahuna's `Save` and `Cancel`. The operator approved strict Kupua expectations, but the trial was reverted because its save/outcome story failed (`run-86bSjn`); do not treat the names as verified by a retained bridge. The suggestions failure in `run-QTvKhi` remains separately unverified.
- **Single-image collections:** Kahuna asserts a picker overlay and tree; Kupua uses a Details pill editor. Collection editing exists, but the picker is not bridged; equivalent outcomes need separate testing.
- **Selected result-card label:** Kahuna requires plain text; Kupua retains a button. In `run-0jvfk6` clicking left the query immediately unchanged but selected the image; delayed search and plain-text semantics were not established.
- **Authorised upload tools:** [An authorised user sees the upload tools](https://grid-features-ui.gutools.co.uk/#upload/an-authorised-user-sees-the-upload-tools) reaches the approved upload-entry and prompt checks, but Kupua intentionally does not render Kahuna's past-50-uploads region (`run-3J3R2J`, `run-emkIQa`); leave that assertion unchanged.
- **Upload add lease without edit permission:** [The add lease control is offered on an upload the user cannot otherwise edit](https://grid-features-ui.gutools.co.uk/#surfaces/leases-surfaces/the-add-lease-control-is-offered-on-an-upload-the-user-cannot-otherwise-edit) assumes Kahuna's legacy upload control; `run-nbXSZD` confirmed media-api withholds the `add-lease` action and Kupua shows no button. Do not bypass the server grant or bridge this assertion.
