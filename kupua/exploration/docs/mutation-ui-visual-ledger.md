# Mutation UI: visual comparison ledger

Local browser pass, 3 December 2026. Start with the paired comparisons below; click an image to open the full-size capture. The [source inventory](mutation-ui-inventory.md) describes the complete intended scope, and the [architecture](00%20Architecture%20and%20philosophy/mutation-architecture.md) maps the underlying owners. This is **not exhaustive**: the coverage map names states not captured.

**Provenance.** DevTools Chrome, foreground hosted Kupua on a disposable local index; loaded bundle `index-Ctq6qdcq.js`. Wide captures use a 1258 x 966 CSS-pixel viewport; compact captures use 412 x 915 with coarse pointer and the compact shell verified. The earlier inventory was checked against `dc8654051`; exact equivalence of that source and the running bundle was not established. Uploader emails are hidden in captures, and the synthetic upload's media ID is redacted in its expanded server response. Synthetic images are marked as such; other images were already in the local index. Screenshots are lossless WebP.

**Controlled states.** `422` metadata, collection and crop refusals were intercepted before dispatch; the single-image uncertain state used an eight-second hold followed by a synthetic `503`, also before dispatch. One fresh upload's real completed status was temporarily presented as prepared until **Stop checking** was clicked. The truncated images produced real local processing errors. ZIP progress held two download requests; a separate partial ZIP substituted one `503`. Crop and Full frame saving captures held real successful responses; confirmation timeouts and selected toasts were extended for capture. Storage writes for one batch were deliberately refused; its expired warning toast was reconstructed using the actual toast store. A separate tab simulated a `401` on one edit and its session checks; it was closed without sign-in or replay. These show UI under the stated intervention, not natural incidence, a real uncertain write, actual session expiry, or backend performance. Interceptors were removed; no uncertain work was replayed.

## Compare: editing and outcomes

### Draft, saving, and uncertainty

| Details: unsent draft | Details: saving, deliberately delayed |
|---|---|
| [![Title draft](mutation-ui-screenshots/02-details-title-draft.webp)](mutation-ui-screenshots/02-details-title-draft.webp) | [![Title saving](mutation-ui-screenshots/27-details-saving.webp)](mutation-ui-screenshots/27-details-saving.webp) |

The draft has explicit cancel/commit controls; saving adds a small spinner by the field. The [post-save view](mutation-ui-screenshots/03-details-title-after-save.webp) returns to an ordinary value, without a retained success receipt. The metadata editor owns both execution and observation; a draft alone is not a submitted write.

| One image: uncertain, with Retry | Batch: field says uncertain |
|---|---|
| [![Single uncertain Title](mutation-ui-screenshots/28-details-uncertain.webp)](mutation-ui-screenshots/28-details-uncertain.webp) | [![Batch Title signal](mutation-ui-screenshots/06-selection-partial-disclosures.webp)](mutation-ui-screenshots/06-selection-partial-disclosures.webp) |

The single-image synthetic `503` offers Retry and Dismiss. The batch screenshot is **not** the same outcome: one of three writes received a synthetic `422`, yet its field disclosure says it may have saved. Its [selection disclosure](mutation-ui-screenshots/14-selection-issue-disclosure.webp) calls that same peer **not saved** and offers selection of the affected image. Compare the meaning and available actions, not just the triangle. The [collapsed batch state](mutation-ui-screenshots/05-selection-title-partial.webp) and [selection context](mutation-ui-screenshots/04-selection-overview.webp) show where the two notices live.

### Same editor, different place

| Selection: one peer not saved | Upload Form: one manual Title not saved |
|---|---|
| [![Selection issue](mutation-ui-screenshots/14-selection-issue-disclosure.webp)](mutation-ui-screenshots/14-selection-issue-disclosure.webp) | [![Upload form rejection](mutation-ui-screenshots/09-upload-form-rejection-expanded.webp)](mutation-ui-screenshots/09-upload-form-rejection-expanded.webp) |

Both refusals were synthetic `422`s. Selection exposes a count and image-selection action; the Upload Form's field disclosure says **Title not saved** and offers Dismiss. It does not expose Retry there. The [unexpanded form signal](mutation-ui-screenshots/08-upload-form-title-rejected.webp) and [normal form](mutation-ui-screenshots/07-upload-form-overview.webp) show the surrounding controls. Manual form edits still use the metadata editor; the Upload transfer list is a different owner.

| Upload: batch arrow failure | Upload: automatic filename follow-up failure |
|---|---|
| [![Batch arrow failure](mutation-ui-screenshots/13-upload-batch-arrow-disclosure.webp)](mutation-ui-screenshots/13-upload-batch-arrow-disclosure.webp) | [![Automatic follow-up failure](mutation-ui-screenshots/35-upload-followup-expanded.webp)](mutation-ui-screenshots/35-upload-followup-expanded.webp) |

The arrow copies a manually chosen Description to another image; its simulated refusal says **not saved on 1 other image** and offers Dismiss. The other capture is an automatic filename Description whose simulated refusal appears as **Uploaded; metadata needs attention**, with a summary, while the form also shows a Description warning. Upload owns the attempt and follow-up notice; metadata owns the save. This is a concrete place to decide whether two signals should refer to one visible issue, without removing the useful image context. See also the [arrow collapsed](mutation-ui-screenshots/12-upload-batch-arrow-error.webp) and [follow-up collapsed](mutation-ui-screenshots/34-upload-followup-warning.webp) states.

## Compare: Upload and adjacent actions

| Mixed Upload activity | Processing error expanded |
|---|---|
| [![Upload activity with success and error](mutation-ui-screenshots/10-upload-activity-mixed.webp)](mutation-ui-screenshots/10-upload-activity-mixed.webp) | [![Upload processing error detail](mutation-ui-screenshots/11-upload-processing-detail.webp)](mutation-ui-screenshots/11-upload-processing-detail.webp) |

The truncated file genuinely failed processing; two synthetic siblings completed and have filename links. Activity sorts the problem first, offers dismissal and exposes a structured server error with Copy. This is an attempt list, not the [batch/history destination](mutation-ui-screenshots/07-upload-form-overview.webp). Compare it with the compact field disclosures above: one is a file-processing error, not an editable metadata value.

| Upload processing | User stopped checking |
|---|---|
| [![Upload processing](mutation-ui-screenshots/29-upload-processing.webp)](mutation-ui-screenshots/29-upload-processing.webp) | [![Upload checks stopped](mutation-ui-screenshots/30-upload-checks-stopped.webp)](mutation-ui-screenshots/30-upload-checks-stopped.webp) |

The processing state was held by substituting `PREPARED` for real completed status responses for one ID. Stop checking is an actual UI action, not proof that processing stopped or that the file was absent. The paused row says Grid may finish and offers Check again. Compare this ongoing work and explicit recheck with the error dismissal above.

### Upload notices across reload and storage deletion

| Before reload: two failed uploads | After reload: the same notices |
|---|---|
| [![Two upload errors before reload](mutation-ui-screenshots/50-upload-errors-before-reload.webp)](mutation-ui-screenshots/50-upload-errors-before-reload.webp) | [![Two upload errors restored](mutation-ui-screenshots/51-upload-errors-after-reload.webp)](mutation-ui-screenshots/51-upload-errors-after-reload.webp) |

In a new tab, two fresh deliberately corrupt files produced real local processing failures. Their batch contained **0 images**, but both undismissed notices and the batch descriptor survived reload. Other images remained in the local index: this did **not** reproduce a globally empty index or establish what happened in the operator's earlier incident. The source [restores Activity from stored attempts](../../src/stores/upload-jobs-store.ts#L470), not from the current search result count.

| Descriptor removed, notices still in memory | One remaining after dismissal and another reload |
|---|---|
| [![Notices remain after storage deletion](mutation-ui-screenshots/52-deleted-storage-live-notices.webp)](mutation-ui-screenshots/52-deleted-storage-live-notices.webp) | [![One notice restored again](mutation-ui-screenshots/54-undismissed-after-second-reload.webp)](mutation-ui-screenshots/54-undismissed-after-second-reload.webp) |

In that isolated tab only, removing its single batch descriptor left both notices visible. Dismissing one caused the live store to recreate the descriptor with one dismissed and one undismissed attempt; the remaining notice survived the next reload. See the [immediate post-dismissal view](mutation-ui-screenshots/53-one-notice-after-dismissal.webp). The [dismissal](../../src/stores/upload-jobs-store.ts#L164) changes the in-memory batch, and its [subscription](../../src/stores/upload-jobs-store.ts#L471) persists changed batches. Deleting browser storage is therefore not equivalent to dismissing the live notices.

Control: after the second reload, removing that descriptor and immediately reloading **without an intervening batch update** left no descriptor or Activity notice; the [batch became unavailable](mutation-ui-screenshots/55-removed-descriptor-reloaded.webp). This does not prove every deletion/reload ordering behaves that way, especially with active work.

**Design consequence:** thousands of terminal notices need a scoped bulk-dismiss/acknowledge action, not thousands of row clicks or a new tab. Dismissal must be coordinated with the live owner and persistence, and must say what it affects. Do not silently discard or retry active, paused, uncertain or recoverable work merely because the index is empty; absence from the current result set does not prove an upload was never delivered.

| Upload: successful results remain in Activity | Share: success with a destination |
|---|---|
| [![Upload results](mutation-ui-screenshots/10-upload-activity-mixed.webp)](mutation-ui-screenshots/10-upload-activity-mixed.webp) | [![Share success toast](mutation-ui-screenshots/33-share-result-toast.webp)](mutation-ui-screenshots/33-share-result-toast.webp) |

Upload's completed filenames remain in the current Activity round; Share presents a short-lived success with **Open link**. Share is not a Grid mutation. This is a useful comparison for the proposed distinction between progress, unresolved work and destinations, not a recommendation to make all successes persistent.

| ZIP download: progress | ZIP download: partial failure |
|---|---|
| [![Download progress](mutation-ui-screenshots/38-download-zip-progress.webp)](mutation-ui-screenshots/38-download-zip-progress.webp) | [![Partial download](mutation-ui-screenshots/39-download-partial.webp)](mutation-ui-screenshots/39-download-partial.webp) |

Two requests were held for the progress capture, then released. In the separate partial case one response was simulated as `503`; the warning names the failed count and offers **Select the 1**. Compare that action with the [selection edit issue](mutation-ui-screenshots/14-selection-issue-disclosure.webp). Download has its own execution and terminal issue, not a metadata write.

| Delete confirmation | Delete: not sent |
|---|---|
| [![Delete confirmation](mutation-ui-screenshots/36-delete-confirm.webp)](mutation-ui-screenshots/36-delete-confirm.webp) | [![Delete not sent](mutation-ui-screenshots/37-delete-not-sent.webp)](mutation-ui-screenshots/37-delete-not-sent.webp) |

The confirmation timer and the resulting toast were temporarily extended for the captures. The action is disconnected: confirmation prepares an intent but does not dispatch image deletion. The information toast is therefore not a successful delete or a retryable delete failure.

| Upload storage warning, reconstructed | Session interruption, simulated |
|---|---|
| [![Reconstructed storage warning](mutation-ui-screenshots/40-upload-storage-warning-reconstructed.webp)](mutation-ui-screenshots/40-upload-storage-warning-reconstructed.webp) | [![Simulated session notice](mutation-ui-screenshots/41-session-sign-in.webp)](mutation-ui-screenshots/41-session-sign-in.webp) |

The storage capture reconstructs the exact warning in the real toast host after observing repeated simulated descriptor-write failures; it is **not** a screenshot of the original short-lived toast. No quota eviction was simulated. The session capture comes from a separate tab with a simulated refused edit and refused session checks: the banner says the held change will be sent after sign-in. The tab was closed without reauthentication, so no real credentials were changed and the held edit was not resent. Compare a local durability problem with a current authentication blocker; neither means a successful write.

## Compare: collection and field tools

| Collection create form | Collection create rejected |
|---|---|
| [![Subcollection form](mutation-ui-screenshots/25-collection-subcollection-form.webp)](mutation-ui-screenshots/25-collection-subcollection-form.webp) | [![Subcollection refusal](mutation-ui-screenshots/26-collection-rejected.webp)](mutation-ui-screenshots/26-collection-rejected.webp) |

The error is inline text in the collection popup, from a simulated `422`; this operation creates a collection node, unlike an image's collection-membership metadata edit. [Collection actions](mutation-ui-screenshots/24-collection-actions.webp), [empty Browse](mutation-ui-screenshots/19-browse-empty-collections.webp), and [compact root creation](mutation-ui-screenshots/23-compact-collection-create.webp) show entry points. A real disposable root was created before the subcollection refusal.

### Crop and Full frame

| Manual crop editor | Manual crop saving |
|---|---|
| [![Crop editor](mutation-ui-screenshots/42-crop-editor.webp)](mutation-ui-screenshots/42-crop-editor.webp) | [![Crop saving](mutation-ui-screenshots/45-crop-saving.webp)](mutation-ui-screenshots/45-crop-saving.webp) |

After Credit made the local image valid, the editor offered a [square draft](mutation-ui-screenshots/43-crop-square-draft.webp). A synthetic pre-dispatch `422` produced [Grid rejected the crop](mutation-ui-screenshots/44-crop-rejected.webp), with its toast lifetime extended. A separate explicit save returned `200`; its response was held for the saving capture, then released, and the [crop appeared in Detail](mutation-ui-screenshots/46-crop-complete.webp). The underlying owners differ from metadata saves even though both show progress and issues.

| Full frame: confirm one | Full frame: mixed batch issue |
|---|---|
| [![Full frame confirmation](mutation-ui-screenshots/47-full-frame-confirm.webp)](mutation-ui-screenshots/47-full-frame-confirm.webp) | [![Full frame batch partial issue](mutation-ui-screenshots/57-full-frame-batch-partial.webp)](mutation-ui-screenshots/57-full-frame-batch-partial.webp) |

The single-image Full frame response was held for [saving](mutation-ui-screenshots/48-full-frame-saving.webp), then released after `200`; the [Full frame appeared](mutation-ui-screenshots/49-full-frame-complete.webp). In a separate two-image batch, one crop POST was synthetically refused and the other was sent. A local read found one Full frame among the two; the selection disclosure says **Full frame: 1 not saved**, alongside the earlier Title issues. Its displayed synthetic image ID is redacted. The [batch confirmation](mutation-ui-screenshots/56-full-frame-batch-confirm.webp) used an extended timeout. Compare this shared selection disclosure with the standalone crop toast; do not merge their execution or recovery rules solely because they look related.

| Location editor | Lease editor |
|---|---|
| [![Location editor](mutation-ui-screenshots/16-details-location-editor.webp)](mutation-ui-screenshots/16-details-location-editor.webp) | [![New lease editor](mutation-ui-screenshots/17-details-new-lease.webp)](mutation-ui-screenshots/17-details-new-lease.webp) |

Both are inline forms, but their operations and retry safety differ. The [multi-image label editor](mutation-ui-screenshots/32-selection-label-editor.webp) uses another input-and-commit pattern; the [single-image label capture](mutation-ui-screenshots/18-details-label-editor.webp) clips its bottom controls. The [Details overview](mutation-ui-screenshots/01-details-overview.webp) also shows the red usability warning, which is a rights/availability state, not a failed edit.

## Compare: wide and compact

| Wide selection issue | Compact issue disclosure |
|---|---|
| [![Wide selection issue](mutation-ui-screenshots/14-selection-issue-disclosure.webp)](mutation-ui-screenshots/14-selection-issue-disclosure.webp) | [![Compact selection issue](mutation-ui-screenshots/21-compact-issue-disclosure.webp)](mutation-ui-screenshots/21-compact-issue-disclosure.webp) |

The compact capture is a bottom sheet, with the same affected-image action; it was taken after deselection, while the live issue still existed. Compare reach and context, not just the popup styling. The [compact Browse overlay](mutation-ui-screenshots/20-compact-details-issue.webp) covers the sheet; its filename predates this classification.

| Wide Upload Activity | Compact Upload Activity |
|---|---|
| [![Wide upload activity](mutation-ui-screenshots/10-upload-activity-mixed.webp)](mutation-ui-screenshots/10-upload-activity-mixed.webp) | [![Compact upload activity](mutation-ui-screenshots/22-compact-upload-activity.webp)](mutation-ui-screenshots/22-compact-upload-activity.webp) |

The compact trigger is inside Settings and adds **Go to recent uploads**; the wide trigger sits beside Upload. The captures show the same mixed batch, not a test of screen-reader behavior or every responsive size.

## Coverage against the inventory

`Captured` means the named examples above, not every state or permutation. `Not captured` is a concrete gap, not a claim that the feature is absent.

| Inventory surface | Coverage and outstanding states |
|---|---|
| Scalar field tools and forms | Captured draft, delayed saving, post-save, rejected batch and simulated single uncertainty. Missing standalone single rejection, partial-success variants and all retry/dismiss outcomes. |
| Location, Rights, Lease | Captured Location and new Lease forms. Rights editor, derived Rights feedback, Lease save/lock/discard and their outcomes not captured; Rights edit was not available on the sampled images. |
| Pill, label, Library, photoshoot | Captured label entry, including multi-selection. Pending/failed pill steps, Library operations, photoshoot edits and membership outcomes not captured. |
| Batch arrow | Captured a simulated peer refusal and its disclosure on Upload Form. Details arrow, source failure, supersession and successful peer outcome not captured. |
| Selection status | Captured wide and compact partial-rejection disclosures. Running batch count, eligible Retry and mixed multi-field outcomes not captured. |
| Manual Upload Form | Captured ordinary form and a simulated Title refusal; other field families, pending and uncertain outcomes not comprehensively captured. |
| Drafts and unload | Captured an unsent Title draft. Leave confirmation, reload restoration, changed baseline and crop draft not captured. |
| Manual Crop | Captured editor, square draft, held-response saving, simulated rejection and real saved crop after the operator supplied Credit. Uncertain lock, not-visible and recovery after reload remain uncaptured. |
| Full frame | Captured single and batch confirmation, held-response saving, real single result and a simulated partial batch rejection. Other outcomes and reload recovery remain uncaptured. |
| Collection administration | Captured empty tree, real root creation form, subcollection form and simulated rejection. Success toast, delete, uncertainty and accepted-but-not-visible not captured. |
| Upload entry, toolbar and drop | Captured wide entry and compact menu; drop overlay and access loading/disabled/denied/unavailable not captured. |
| Upload Activity trigger and list | Captured wide/compact list, mixed success/error, controlled running/paused and a two-error reload/storage-deletion sequence. Thousands of rows, globally empty index and all-complete-only trigger not captured. |
| Upload attempt row | Captured completed link, real processing error, controlled Stop checking/Check again and dismissal controls. Transfer, stopped transfer, uncertain transfer, recheck result and dismissal outcome not captured. |
| Upload metadata follow-ups | Captured a simulated filename-Description refusal, collapsed and expanded. Preset labels, uncertain/restored follow-ups, explicit repair and dismissal outcomes not captured. |
| Upload batch/history | Captured empty retained-batch chooser, current batch and other uploads. Unavailable, empty-image and older/restored batch variations not captured. |
| Upload storage notices | Captured a reconstructed batch-saving warning after simulated storage refusals. Original ephemeral warning, requested-history unavailable and history-key failure not captured. |
| Session notice | Captured a simulated sign-in blocker and held edit in an isolated tab. Other-window, reload, multiple held edits and restored-session states not captured; no real session expiry or sign-in was attempted. |
| Download, Share and toasts | Captured Share success, held ZIP progress and simulated partial ZIP failure with selection action. Other download outcomes and fallback Share not captured. |
| Image Delete | Captured confirmation and **Not sent** with extended visual lifetimes. No image deletion was dispatched. |
| Selection and availability | Captured multi-selection, rights warning and disabled crop. Hydration, deleted/unavailable image and over-cap restoration not captured. |
| Shared terminal Activity | No shared list or badge was mounted in the source inventory. There is no screenshot of an absent surface; restored issues and expired/dropped counts remain a design and validation gap. |

## Design questions to carry forward

1. Which signals need a shared visual vocabulary for **saving**, **not sent**, **rejected**, **not confirmed** and **not yet visible**, while preserving their genuinely different safe actions?
2. Should a shared issue entry link back to a field, affected selection, upload attempt or collection popup, rather than duplicate each owner's underlying record and Dismiss action?
3. Which successes deserve a brief destination link, and which belong only in Upload history? Do not treat Share, rights eligibility, drafts or a disconnected Delete as mutation failures.
4. How should the same question work in a wide toolbar, compact sheet and Upload menu, including large batches and individually inspectable affected images?
5. Before showing persisted issues globally, how will later repair, partial success and supersession resolve the correct records? The screenshots alone cannot answer lifecycle or durability.
