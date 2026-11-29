# Editing activity, messaging and journal: current machinery and plan

Status: orientation and planning document, 29 November 2026. It describes what exists in `kupua/src` (read, not assumed), what is wired to a UI and what is not, and what is planned. It owns the open follow-ups of the supersede correctness review (Retry in pill editors, closing a retry need on a later read, persisting retry needs). It does not decide message wording; that belongs to the Activity and messaging rework.

Related: [editing-queue-design.md](editing-queue-design.md) (requirement 7 and "Phase 5 as built"), [editing-supersede-plan.md](editing-supersede-plan.md) (decisions 10, 12, 14), [review-supersede-correctness.md](review-supersede-correctness.md) (closed), [00 Architecture and philosophy/component-detail.md](00%20Architecture%20and%20philosophy/component-detail.md).

## Aim of the consolidated Activity UI (operator, 29 November 2026)

1. **Status of ongoing operations.** Mostly one per-page progress surface shared between pages; occasionally inline where an editor is locked. Successes clear automatically from every surface. Data: transient (section 2).
2. **Persisted information and the ability to act on errors.** Lives in the shared per-page surface and inline where the user must act (and where correctness requires it). This is what must be persisted so the user is aware of it and can act at their convenience. Data: retry needs and unconfirmed or failed outcomes (sections 3 and 5).

The two parts already differ by surface and will keep doing so: part 1 reads live store state; part 2 needs a store that outlives `saves` and the journal.

## 1. The picture in one diagram

```mermaid
flowchart LR
  subgraph Producers
    E[Metadata, label, lease, rights, collection, photoshoot, Library edits]
    F[Full frame crops]
    C[Manual crop save]
    U[Uploads and their follow-up edits]
  end
  E --> MS[metadata-editor-store: saves, panelSaves, retries]
  F --> IA[image-action-store: fullFrameBatches]
  C --> CS[crop-save-store: saves]
  U --> UJ[upload-jobs-store: batches]
  U -. follow-ups are metadata saves .-> MS
  MS --> J[(work journal, sessionStorage)]
  IA --> J
  CS --> CSS[(kupua.crop.saving and locks, sessionStorage)]
  UJ --> UBS[(kupua:uploadBatch:*, sessionStorage)]
  MS --> UI1[Field notes, batch arrow, selection panel, Upload form notes]
  IA --> UI1
  UJ --> UI2[Upload activity, upload notices]
  MS & IA & CS & UJ --> T[Toasts, in memory]
```

Four independent "planes" each hold their own state and have their own persistence. There is no shared Activity store yet; the planned Activity UI reads the metadata editor store's `saves` and `retries`, plus the three other planes.

## 2. Transient machinery (memory only; gone on reload)

| State | Owner (file) | Holds | Lifetime | Reload |
|---|---|---|---|---|
| `saves` | `stores/metadata-editor-store.ts` | One `MetadataSave` per submitted edit: `intent`, `state` (queued, saving, finished), per-image `items` (state, observation, result, reloadRequired), `excluded`, `message`, `settled` counts, `reapplied` | Whole page life; never pruned | **Lost.** Only the work journal (section 3) carries unfinished work back, and only as a re-created save |
| `panelSaves` | same | Which saves belong to which selection panel (`targetKey`) | Page life | Lost; a resumed multi-image save re-registers itself |
| `retries` (`RetryNeed`) | same | Per (save, image): `fieldId`, `intent`, `reason` (uncertain, not-visible), `safe`, `availableAt` | Until retried, a later edit of the field, or `dismissRetry` | **Lost** (the open follow-up; section 6) |
| `derivedOwners`, `arrowSaves`, `removedPills`, `formRightsSaves`, `formLeaseSaves` | same | Presentation links: which Rights save owns a derived Byline/Credit/Image type value, batch-arrow saves, pills removed for the batch arrow, tracked form saves | Page life | Lost |
| Re-assert windows, `lastSaveFor`, `sentAt`, `sentImages`, `superseded`, `stopped` | same (closures) | Ordering and supersede bookkeeping | Page life | Lost, except re-assert markers (journalled) |
| `fullFrameBatches` | `stores/image-action-store.ts` | Up to 5 batches of per-image receipts (queued, preflight, working, acknowledged, saved, unchanged, rejected, uncertain, unsent, skipped) | Page life; `inspectFullFrame` drops finished ones | Lost; an unfinished batch is re-created from the journal |
| Image freshness facts | `lib/image-read-freshness.ts` | Per-image operation ordering, grant withholding, metadata witnesses (`metadataWitness`, `otherWitnesses`) | Page life, bounded by `maxTouchedImages` | Lost by design |
| Drafts | `stores/metadata-drafts-store.ts`, `stores/label-drafts-store.ts` | Unsent field values and label text | Page life | Lost; a `beforeunload` prompt warns while a draft exists (`metadata-drafts-store.ts`, `DetailsDrafts.tsx`, `LabelEditor.tsx`) |
| Toasts | `stores/toast-store.ts` | Queue of at most `TOAST_QUEUE_MAX` (5) ordinary toasts plus one Share slot; categories information, warning, error, success, announcement; lifespan type has `transient`, `session`, `persistent` but only `transient` is used for real messages; default 5 s | Auto-dismiss or manual | Lost ("No persistence. All toasts are cleared on page unload") |
| Upload activity membership | `stores/upload-jobs-store.ts` (`activityAttemptIds`, `reportedProblems`) | Which attempts show in the Activity popover; console-report dedupe | Page life; rebuilt on load from persisted batches | Rebuilt from attempts that need attention and are not dismissed |
| Crop `landed` handlers, `awaiting` polls | `crop-save-store.ts`, `image-action-store.ts` | Callbacks and poll timers | Page life | Lost |

## 3. Persistent machinery (survives reload)

All of it is `sessionStorage` (per tab) unless stated. `sessionStorage` is copied by "Duplicate tab" and by history restore, so every record that must not be resumed twice is protected by `navigator.locks` and `continuesRecordedWork()` (below).

### 3.1 Work journal (`lib/work-journal.ts`)

| Property | Value |
|---|---|
| Key | `kupua:workJournal:<uuid>`, one per action (a metadata save or a Full frame batch); lock name `kupua-work:<uuid>` |
| Record | `{ id, kind: "metadata" \| "full-frame", createdAt, payload, items: { imageId -> item } }`; metadata payload is `{ intent, origin, v }` with `v = METADATA_JOURNAL_VERSION` (2); Full frame payload is `{ commands, skipped }` |
| Item | `s`: `unsent`, `sending`, `acked`, `rights`, `derived`, `done`; plus `at`, `result`, `before` (the metadata fingerprint a derived write must still find), `final` (the finished receipt item), `reassert` (manual Byline/Credit/Image type edits to set again after the derived write) |
| Written | On open; before each send (`sending`, via the stop-check hook); after each acknowledgement; for Rights before the indexing wait (`rights`) and just before the derived write (`derived`); on terminal outcomes (`done`). Each write serialises the whole record (quadratic over a large save; noted in `gradually-growing-teeth.kupua-edits-steps.md`) |
| Closed (record deleted) | When the action's `runSave` finishes (`closeJournal` in the `finally`), when a queued save is stopped, or on a storage write failure (the record is abandoned so an unrecorded send never looks unsent) |
| Period | Only while an action is unfinished. **A finished save leaves no journal record**; its outcome is not persisted by the journal |
| Reload | `main.tsx` resumes only after a real reload (`continuesRecordedWork()` checks the navigation type) and only when editing is enabled; otherwise `forgetRecordedWork()` deletes every journal record |
| Tab duplicate / history restore | Not resumed: not a reload, and `resumeJournal` needs the Web Lock; a copy that cannot claim it gets a "Not continued here: another tab is completing this save" finished save (metadata) or an `unsent` Full frame batch |
| During unload | After a non-persisted `pagehide` the journal accepts only `sending` and `derived` writes, so aborted reads cannot mark provably unsent work as not sent |
| Version guard | `resumeWork` discards a metadata record whose payload `v` differs. Invalid JSON or schema records are deleted by `readJournals` |

Restore rules for a metadata record (`restoreJournalItems`, `resumeWork`): `unsent` continues through the normal preflight; `acked` and `done` are shown and (for `acked`) observed, never resent; `rights` with `before` sends only the derived write (`derivedAfter`) and counts as sent; `sending`, `derived` or an unanswered state is shown as `unknown` or "acknowledged, derived unknown" with observation pending and is **never resent**; items the user has since edited (`wasEditedSinceLoad`) are stopped rather than revived. Since review decision D1 nothing locks the image's lane for 30 s after such a restore. `editing-queue-design.md` "Phase 5 as built" still describes that lane lock; it predates D1 and is stale on that point.

Full frame restore (`resumeFullFrame`): `done` keeps its status; `acked` with a crop receipt is observed; anything else is `uncertain` with a crop lock until `at + CROP_SAVE_TIMEOUT_MS`. Only one Full frame batch runs at a time.

### 3.2 Other persisted editing-related state

| Key or prefix | Owner | Holds | Period | Notes |
|---|---|---|---|---|
| `kupua:uploadBatch:<id>` | `lib/local-batch-storage.ts`, `upload-jobs-store.ts` | Upload batch descriptor (`version: 1`): attempts with phase, statusId, imageId, submission outcome, message, `notificationDismissed`, `presets` (preset labels kept until follow-ups are sent), `serverError`, and a flag that follow-ups needed attention | Dropped after `UPLOAD_BATCH_MAX_AGE_MS` (24 h) unless it still has pending work or undismissed problems; budget 2 MiB; invalid records are skipped with a `descriptorIssue` note | Survives reload. In-flight phases come back as `interrupted` with "Nothing was resumed or resubmitted". Accepted uploads re-read status under the Web Lock `kupua-work:upload:<id>` (`resumeUploadWork`). `File` objects are never persisted, so unsent files cannot be resent. Presets are stripped on a copied (non-reload) tab |
| `kupua.crop.saving` | `crop-save-store.ts` | Manual crop saves in flight: `imageId`, `startedAt`, `expectedId`, `priorDate`, frame, optional `receipt`, `lockedUntil` | Removed when the save finishes; resume waits up to `CROP_SAVE_TIMEOUT_MS` (10 min) | Survives reload; resumes by reading the image until the crop appears |
| `kupua.crop.locks` | same | `{ imageId, until }` for uncertain crops | Until `until` (`CROP_UNCERTAIN_LOCK_MS`, 2 min) | Blocks a second crop on that image |
| `kupua.crop.draft` | `lib/crop/crop-draft.ts` | Crop editor frame | Until saved or cleared | Not messaging; included for completeness |
| `kupua-selection` | `stores/selection-store.ts` | Selected ids and metadata cache (zustand persist, debounced) | Tab | A warning toast fires when hydration finds the selection above the cap |
| `kupua-collection-store` | `stores/collection-store.ts` | Collection tree and counts | Tab | |
| Preferences | `kupua-density`, `kupua-upload-density`, `kupua-sb-total` (sessionStorage); `kupua-ui-prefs`, `kupua-panel-config`, `kupua-column-config`, `kupua-allow-editing`, `kupua-allow-uploads`, `kupua.crop.circularMask`, `kupua.crop.*` options (localStorage or sessionStorage as noted in each file) | Presentation and feature flags | Tab or browser | Not messaging |
| History and offsets | `kupua:histSnap:*`, `kupua:imgOffset:*` | Scroll and position snapshots | Tab, LRU capped | Not messaging |

No IndexedDB and no `BroadcastChannel` exist; cross-tab coordination is `navigator.locks` only.

**Not persisted anywhere:** finished metadata saves and their receipts, retry needs, toasts, Full frame receipts after the batch finishes, drafts, and the outcome of any edit whose page reloaded after the save finished.

## 4. UI surfaces and what each shows

### 4.1 Existing surfaces

| Surface (component, mount) | Fed by | Transient or persistent |
|---|---|---|
| Field note: `FieldSaveNote` in text-in-form, Location, Usage Rights and Lease editors (`MetadataEditing.tsx`); "Saving…" glyph after 150 ms, then "Not saved", "Not confirmed" or "Partially saved" as text, plus **Retry** beside "Not confirmed" for single-image saves | `useSubmittedField` (tracked save) and `retries` | Transient: clears when the save confirms or the form is closed |
| Field signal: `FieldSignal` popover on the edit tool (text editor, editing mode and pending/derived state): glyph, "Couldn't verify the change. It may have saved.", **Retry**, Dismiss/Close | same | Transient |
| Batch arrow / source: `MetadataBatchArrow` (Details and Form, multi-image apply): glyph, popover with source state, batch issue summary, **Retry** (source), "Apply newer value", Dismiss | `saves`, `arrowSaves`, `retries` | Transient |
| Upload Form note: `MetadataSaveFeedback` (pill, Lease, Rights and Library button on the Upload Form): plain text "Not saved", "Not confirmed", "Label changes: …", "Metadata from rights: 1 not confirmed" | `latestSingle` or a tracked save | Transient. **No Retry here yet** |
| Selection save indicator: `SelectionSaveIndicator` in the status bar (desktop) or the compact bottom sheet and in Detail (`SelectedEditStatus`, `LabelEditor.tsx`): selected count, then a progress bar after 1.5 s (`n/total confirmed`), then, when finished with problems, `EditIssueDisclosure` ("2 issues": per-field counts "not saved", "not confirmed", label steps, "Reload page", up to ten per-image **Retry** buttons, "Select only these") | `panelSaves`, finished `saves`, `retries`, Full frame `extra` | Transient. Issues clear on success, a repair, or after inspection |
| Toasts (`ToastContainer`, `routes/__root.tsx`) | `addToast` callers | Transient |
| Upload activity: `UploadActivity` (search toolbar and root), `UploadProgress` rows, `UploadNotices` (root) | `useUploadJobsStore` | **Persistent** (descriptor in sessionStorage, 24 h) |
| Status bar count and selection badge (`StatusBar.tsx`) | selection and search stores | Count cached across reload |

### 4.2 Representation per item type (current)

| Item type | Where it appears while saving | Failure / uncertainty | Retry today |
|---|---|---|---|
| Scalar metadata (Description, Byline, Credit, Date, …) in Details | Glyph on the edit tool (`FieldSignal`) and a value shown as pending | "Not saved" or "Not confirmed" popover, Dismiss | Yes (single image) |
| Scalar metadata, multi-image | Selection progress bar; batch arrow glyph | Issue disclosure ("N not saved · M not confirmed"); arrow popover | Panel: yes (first ten per-image); arrow: yes (source) |
| Pills (keywords, people, subjects) | Pending pills via `usePendingPillIntents`; selection progress bar | Details: issue disclosure; Upload Form: `MetadataSaveFeedback` text | Details panel yes; **Upload Form no** |
| Labels | Same selection indicator; label steps ("Label changes: …") | Issue disclosure with step status (acknowledged, rejected, uncertain, not sent per label) | Panel yes if recorded; label steps statuses are not individually retried |
| Location | `FieldSaveNote` per changed component; edit button glyph when pending | "Not confirmed" etc. | Yes |
| Usage Rights | `FieldSaveNote`; Byline, Credit, Image type show a derived "Saving…" via `useDerivedFieldState` | "Not confirmed"; derived "Metadata from rights: N not confirmed/not saved" (`derivedIssue`) | Yes (Rights save); the derived field itself offers none |
| Rights re-assert | No dedicated UI. `reapplied` appears only inside `metadataSaveStatus` text ("your edit re-applied after Rights metadata on N") | — | — |
| Leases | `FieldSaveNote` in the lease form | "Not confirmed" locks the form until Discard (replay lock) | Removal and replacement yes; **additions never** (unsafe) |
| Collections | Toast from `CollectionActionPopup` / `RootCollectionsAdmin`; label-style steps in the panel | Toast "warning" if not observed | No |
| Library (archive/unarchive), Photoshoot | Inline Library buttons (Grid, Table, Detail); Photoshoot is a text-editor field (not re-read for this document) | Library on the Upload Form: `MetadataSaveFeedback`; elsewhere the issue disclosure | Recorded; Upload Form shows none |
| Upload (transfer) | `UploadProgress` rows: phase glyph, filename link, phase or error label, per-row actions | Failed, blocked, uncertain, interrupted phases; copyable server error | Check status / Dismiss per attempt (not re-read in detail for this document) |
| Upload follow-ups (filename Description, preset labels) | Follow-up rows inside the upload attempt (`reportUploadFollowups`: label, summary, pending, attention) | "Metadata: Check the image: one or more edits were not confirmed before reload." | No |
| Full frame crops | Selection indicator `extra` (progress and per-image issues "Full frame: n not saved") | Receipt statuses incl. uncertain and unsent, reason "Reload page" | No |
| Manual crop | Editor saving state; toasts "Crop saved but not yet visible", "Could not confirm whether the crop was saved", "Grid rejected the crop", "Crop was not sent" | Crop lock after uncertainty | No |
| Session expiry (reload required) | `reloadRequired` on items; "Reload page" in disclosure; "Reload before saving again." in popovers; editors locked | Persistent for the session until reload | n/a |
| Superseded | Counted in `metadataSaveStatus` ("1 superseded"); `observation: "superseded"` items are routine, not issues; upload follow-ups report it with `attention: false` | Wording left to the messaging rework (plan decision 14c) | n/a |

### 4.3 Surfaces that could carry planned items (not built)

| Candidate | Suited for | Notes |
|---|---|---|
| A persistent Activity panel (shell exists for upload activity and, per `gradually-growing-teeth.editing-ui-decisions.md`, a dismissible "activity panel" for Not sent previews) | All plane outcomes: finished metadata saves with receipts, retry needs, Full frame and crop outcomes, upload outcomes | Needs a store that outlives `saves` (section 5) |
| Session or persistent toast lifespan (already in the type) | "Reload required" and edits not confirmed before a reload | Today unused; toasts are 5 s and never persist |
| Per-row indicator in Grid, Table and Detail (badge or dot) | Images with open retry needs | Row cells exist for archive state; no edit-health indicator |
| Selection bottom sheet (`BottomSheet.tsx`) | The compact version of the panel issue list | Already hosts `EditIssueDisclosure` in compact mode |
| Upload Form note (`MetadataSaveFeedback`) | Retry for pills, Library, leases removal on the Upload Form | Single place to add Retry for the form variants |

## 5. Persisting retry needs across reloads (planned, next step)

Facts established above that shape the design:

- A finished save leaves no journal record and `retries` is in memory, so any need is lost on reload today.
- A save that was unfinished at the reload is resumed with items restored as `unknown` or "acked, observation pending"; `recordRetries` runs again when that resumed save finishes. Those needs reappear but their send time is lost: `availableAt` becomes (reload time + 30 s) instead of (send time + 30 s). The journal item's `at` already holds the send time, and `restoreJournalItems` receives it but does not pass it on.
- For needs of saves that finished before the reload, nothing carries them.

Planned wiring (to be built after this document is accepted):

1. Pass the journal item's `at` into the resumed save so `sentAt` is restored and `availableAt` is correct.
2. Persist open needs in their own record (a separate session key, versioned, schema-validated like the journal): the `RetryNeed` fields only, without values larger than the intent; written when a need opens, is retried, dismissed or closed; read at boot after a real reload only; deleted by `forgetRecordedWork` on a copied tab so a duplicate cannot retry the original's work. Because a retry is a new explicit edit, a stale copy is harmless but misleading, so the same reload-only rule applies.
3. Bound it: cap the number of persisted needs and expire them (proposal: drop after 24 h, matching upload batches).
4. Keep needs for session expiry separate from the UI: persisted needs for a reload-required save must say so.

Related follow-ups owned here:

- **Retry in the pill editors.** Details and selection panels already list pill needs through the panel disclosure; the Upload Form uses `MetadataSaveFeedback`, which has no Retry. Add the same `useRetryAction` there.
- **Close a need on a later confirming read.** Needs close only on retry, a later edit of the field, or dismissal. A later read that shows the value should close it; hook it where reads are accepted (`acceptImageRead`) or compare during panel render.
- **One uncertainty clock (done, 29 Nov).** The per-image `uncertainUntil` fact and `getUncertainUntil` were unused after D1 and are deleted. The only clock is the per-item `sentAt` (send time) behind `RetryNeed.availableAt`, because the window belongs to one write, not to an image, and the journal already records that send time (`at`) so it survives a reload.

## 6. What is wired and what is not

| Item | Status |
|---|---|
| Journal write, resume, ownership by Web Lock, reload-only gating for metadata and Full frame | Wired and tested (`work-journal.test.ts`, `metadata-edit-execution.test.ts`, `image-action-store.test.ts`) |
| Journal `reassert` markers | Wired: written by `captureReassert`/`writeMarkers`, read by `restoreJournalItems`, cleared on fire or Stop |
| Journal `before` | Wired: the fingerprint a resumed derived write must find |
| Journal version (`METADATA_JOURNAL_VERSION`) | Wired for metadata (`resumeWork`); no version on the Full frame payload or the upload batch beyond `descriptor.version = 1` |
| `holdWork` | Used once: upload batches take their Web Lock at creation (`upload-jobs-store.ts`); not used by the journals themselves |
| `retries` and `retry()` | Wired to field notes, FieldSignal, batch-arrow source and the panel list; memory only |
| `getUncertainUntil` / `uncertainUntil` | Deleted (see section 5) |
| `Toast.lifespan` `session`/`persistent` | Type only; no message uses them |
| `reapplied` | Surfaced only as text inside `metadataSaveStatus` |
| `MetadataSave.sequence` | Read by the panel to order issues (`MetadataEditing.tsx`); otherwise ordering is by lanes and the gate |
| `UploadAttempt.presets` | Wired: kept until follow-ups are sent, so a reload can send them |
| Journal storage failure | Silent: the record is abandoned and that work cannot resume; the user gets no note (listed in `gradually-growing-teeth.kupua-edits-steps.md`) |
| Finished metadata save history | Not persisted and not listed anywhere; the panel shows only issues, then forgets them after inspection or success |

## 7. Message gaps (wording belongs to the messaging rework)

| Situation | Today | Gap |
|---|---|---|
| Partial bulk success (for example 5 of 10) | Progress bar then an issue disclosure with counts; no toast | A completion summary after a long bulk save |
| Rights derived value replaced a manual Byline/Credit | Field note "Not confirmed" or silent re-assert; `reapplied` only in status text | A receipt line naming the re-apply |
| Superseded edit | Counted as "n superseded"; routine | Final wording ("Superseded by your edit", plan decision 14c) |
| Journal cannot record (storage full or blocked) | Silent | A note that reload will not resume this work |
| Reload required | "Reload page" lines and locked editors; no toast | A persistent notice |
| Unconfirmed edits from before a reload | Only upload follow-ups report "Check the image…" | A recorded need (section 5) |

## 8. Maintenance notes

- This document is the single place for the messaging and persistence inventory. When a store or key is added, update sections 2 to 4.
- `editing-queue-design.md` "Phase 5 as built" still says a recorded item is lane-locked after a reload; D1 removed the lock (see section 3.1). Left unchanged as historical text.

## 9. Category 2 persistence hunt (29 November 2026)

Research-agent pass (GPT-6.2 Sol, report-only, file:line cited in its report; findings below were not individually re-verified by the author of this document). The three items in section 5 are excluded. Common convention proposed: a separate terminal-issue record per owner (next to, not inside, the live-work record), kept up to 24 h in the originating tab, cleared on resolution or dismissal, restored only after a real reload, never replayed, never holding secrets or URLs. Where storage itself fails, show a standing in-memory warning and persist only if a write succeeds.

| Id | Plane | Situation (what the user loses today) | Proposed record and surface |
|---|---|---|---|
| A1 | Metadata, labels, leases, photoshoot, Library, collection membership | Bulk edit leaves some images rejected, excluded or not sent, or partly applied; the panel shows it, but inspection hides it and the journal closing removes it | Issue record: operation/field, affected ids, outcome class, failed step names. One Activity entry with per-image detail and "Select only these" |
| A2 | Rights | Rights accepted but derived Byline/Credit/Image type not sent or rejected; receipt vanishes | Same record with separate Rights and derived outcomes; shown beside Rights |
| A3 | Rights re-assert | A derived value replaced a manual value and the re-apply did not stick (`reapplied` counts submissions, not confirmations) | Only when unresolved: image, field, last outcome |
| A4 | Edit grants | Edit refused because a grant was withdrawn | Only as an A1 refusal entry (image, field, reason); never persist grants |
| A5 | Full frame | Finished batch with rejected, unsent, uncertain or not-visible images is inspected away or evicted; journal closed | Terminal issue record beside its journal: batch, ids, status, receipt id |
| A6 | Manual crop | Rejected, not-sent, uncertain or not-visible crop leaves only a toast and a lock; auth failure during recovery can drop the record silently | Terminal record owned by `crop-save-store`: image, expected crop id, outcome, frame reference. "Check image" first |
| A7 | Upload follow-ups | File appears but filename Description or preset labels were not sent; handoff interruption can leave neither; with editing off the row is non-attention | Extend the attempt descriptor with wanted follow-up kinds and per-kind status; copies display only |
| A8 | Upload history storage | A quota or storage failure leaves newer history only in the page | Standing warning via `useLocalPersistenceStore` until storage succeeds; do not write a second history |
| A9 | Selection | Reload drops unavailable ids after a one-shot count | Acknowledgement: count, time, bounded id list beside `kupua-selection` |
| A10 | Selection | Over-cap restore and failed storage writes | Derive "reduce or clear" from persisted ids; in-tab warning for a failed write |
| A11 | Session expiry | Queued items left unsent; the page flag cannot say which work was interrupted after sign-in | One page-level cue; per-operation records keep reload-required and unsent vs uncertain vs acknowledged |
| A12 | Journal write failure | An edit continues while its recovery record cannot be saved (and `close()` returns during unload; removal errors swallowed) | Standing warning: operation id, kind, count, last trustworthy checkpoint |
| A13 | Copied tab / refused claim | "Not continued here" is in memory only, and overstates what is known (Web Locks can also be unavailable) | Page-lifetime notice for an actual failed claim; no copied-tab entry |
| A14 | Recovery discarded | A real reload discards work when editing is off, the record version is incompatible, or the record is unreadable | Receipt before discard: reason, kind/count, validated ids only; shown even with editing off |
| A15 | Drafts | Unsent metadata and label text is lost on reload despite the unload guard | Draft-store records (target, field, baseline, value, mode, revision) restored inline with Review/Discard, never as pending sends |
| A16 | Crop draft | Draft write errors are swallowed; no unload warning for reload | Standing inline warning and page-lifetime entry until saved or discarded |
| A17 | Collection admin | Create/delete refused, lost response, or accepted but unverified; feedback only in the popup or a toast | Issue key beside the collection store: operation, path/name, time, outcome; "Check Browse" |
| A18 | Late disagreement | Later read disagrees with an edit | No new persistence: covered by unconfirmed receipts and retry persistence |

Excluded after review: unaddressable label, failed range selection, unavailable AI search, Share fallback and history retention (each has an immediate next step).

Ranked by severity: A1, A12, A14, A6, A7. Corrections to section 3 from the same report: normal non-reload startup deletes copied metadata and Full frame records before any claim is attempted; "Not continued here" arises when a claim fails (Web Locks may also be unavailable); manual crop recovery checks that editing is enabled, not that the load was a reload; selection persists ids and anchor, not the metadata cache.

Proposed build order: (1) a reload-safe Activity entry for a finished metadata batch with rejected or not-sent items (A1, A2), which proves terminal issues survive journal cleanup without duplicating retry needs; (2) make recovery failures and discards visible (A12, A14, A13); (3) reuse the pattern for crops and collection admin (A6, A5, A17); (4) extend the upload descriptor (A7, A8); (5) drafts last (A15), because they must preserve unsent values and baselines, not just a receipt.
