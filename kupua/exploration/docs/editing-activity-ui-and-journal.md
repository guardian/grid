# Editing activity, messaging and journal: current machinery and plan

Status: orientation and planning document, 29 November 2026. **Section 18 holds a ready-to-paste prompt for the fresh executor that builds section 14.** It describes what exists in `kupua/src` (read, not assumed), what is wired to a UI and what is not, and what is planned. It owns the open follow-ups of the supersede correctness review (Retry in pill editors, closing a retry need on a later read, persisting retry needs). It does not decide message wording; that belongs to the Activity and messaging rework.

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
| Key | Metadata action: `kupua:workJournal:<uuid>:h` (header, written once), `:s` (state string) and `:d<n>` (detail pages of 64 targets); Full frame batch: the single key `kupua:workJournal:<uuid>`. Lock name `kupua-work:<uuid>`. Layout, codes and safety rules: [editing-journal-layout.md](zz%20Archive/editing-journal-layout.md) |
| Record | Decoded by `readJournals`/`inspectRecordedWork` as `{ id, kind: "metadata" \| "full-frame", createdAt, payload, items: { imageId -> item }, ids?, checkpointAt? }` (metadata: every target has an entry); metadata payload is `{ intent, origin, v }` with `v = METADATA_JOURNAL_VERSION` (3), the header's `ids` is omitted because `payload.intent.targetIds` is the id list; Full frame payload is `{ commands, skipped }`. `checkpointAt` is the time of the last state write: an upper bound for when any item was sent |
| Item | State string: one character per target (`u` unsent, `s` sending, `k` sent with an unconfirmed result, `r` Rights acknowledged, `d` derived dispatched, `a` acknowledged awaiting observation, and one character per terminal state and observation pair); detail only for what a character cannot say (result fragments, `reloadRequired`, a 16-character hash of the Rights `before`, `reassert` markers). Decoded back to `s` (`unsent`, `sending`, `acked`, `rights`, `derived`, `done`), `result`, `before`, `final`, `reassert`. There is no per-item `at` for metadata; Full frame items still carry `at` |
| Written | The header and an all-`u` state at open; the state string on every state change (before each send, `sending` via the stop-check hook; after each acknowledgement; for Rights before the indexing wait (`r`) and just before the derived write (`d`); on terminal outcomes), with any detail page it depends on written first. Each write is a plain string of one character per target plus at most a 64-target page, so write volume is linear in targets (5,000 labels: about 57M characters, previously 9G) |
| Closed (record deleted) | When the action's `runSave` finishes (`closeJournal` in the `finally`), when a queued save is stopped, or on a storage write failure (the record is abandoned so an unrecorded send never looks unsent) |
| Period | Only while an action is unfinished. **A finished save leaves no journal record**; its outcome is not persisted by the journal |
| Reload | `main.tsx` resumes only after a real reload (`continuesRecordedWork()` checks the navigation type) and only when editing is enabled; otherwise `discardRecordedWork(reason)` classifies and then deletes every journal record |
| Tab duplicate / history restore | Not resumed: not a reload, and `resumeJournal` needs the Web Lock; a copy that cannot claim it gets a "Not continued here: another tab is completing this save" finished save (metadata) or an `unsent` Full frame batch |
| During unload | After a non-persisted `pagehide` the journal keeps marks (`sending`, `derived`) and genuine acknowledgements, and drops only the stopped, not-started and unsent endings that aborted reads produce, so they cannot mark provably unsent work as not sent. A failed write abandons the record also during unload; if the stale record cannot be removed the send is vetoed |
| Version guard | `resumeWork` still closes (deletes) a metadata record whose payload `v` differs; this path does not yet go through `discardRecordedWork`, so it is not classified. A header of another layout version, an unreadable header or invalid JSON is deleted by `readJournals` and counted as unreadable (no ids). Leftover state or detail keys with no header are swept |
| Journal interface (journal side built) | `openJournal(..., { onAbandon })` reports `{ id, kind, count, lastCheckpointAt }` once when a record cannot be started or a write fails (the save proceeds unrecorded and non-resumable); `inspectRecordedWork(kind?)` returns decoded views of the records in this tab's storage (it does not test the Web Lock); `classify(view)` returns `{ counts, ids }` for `safe`, `notApplied`, `mayHaveLanded` and `unknown` (exact counts, at most 500 ids each); `discardRecordedWork(reason)` returns `{ classified: [{ record, classification }], unreadable }` and deletes. No Activity code consumes them yet |

Restore rules for a metadata record (`restoreJournalItems`, `resumeWork`): `unsent` continues through the normal preflight; **a missing, short or unreadable state or detail restores as `unknown` (never `unsent`), and so does an id with no entry**; `acked` and `done` are shown and (for `acked`) observed, never resent; `rights` with `before` sends only the derived write (`derivedAfter`) and counts as sent; `sending`, `derived` or an unanswered state is shown as `unknown` or "acknowledged, derived unknown" with observation pending and is **never resent**; items the user has since edited (`wasEditedSinceLoad`) are stopped rather than revived. Since review decision D1 nothing locks the image's lane for 30 s after such a restore. `editing-queue-design.md` "Phase 5 as built" still describes that lane lock; it predates D1 and is stale on that point.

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
| Session expiry (reload required) | Quiet renewal first (nothing shown); only when it fails: `reloadRequired` on items, "Reload page" in disclosure, "Reload before saving again." in popovers, editors fenced, and the centred `SessionNotice` with Sign in. A change in flight is held for sign-in and then sent, not failed. Built 30 November 2026: [reauth.md](00%20Architecture%20and%20philosophy/reauth.md) | Fenced until sign-in succeeds (the loss now clears without a reload) or a different account signs in | n/a |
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
- A save that was unfinished at the reload is resumed with items restored as `unknown` or "acked, observation pending"; `recordRetries` runs again when that resumed save finishes. Those needs reappear but their send time is lost: `availableAt` becomes (reload time + 30 s) instead of (send time + 30 s). The journal now keeps no per-item send time for metadata; its `checkpointAt` (the last state write) is a conservative upper bound for when any item was sent, so an `availableAt` computed from it errs late, never early.
- For needs of saves that finished before the reload, nothing carries them.

Planned wiring (to be built after this document is accepted):

1. Pass the journal's `checkpointAt` (an upper bound for the send time) into the resumed save so `sentAt` is restored and `availableAt` is correct or late, never early.
2. Persist open needs in their own record (a separate session key, versioned, schema-validated like the journal): the `RetryNeed` fields only, without values larger than the intent; written when a need opens, is retried, dismissed or closed; read at boot after a real reload only; deleted by `discardRecordedWork` on a copied tab so a duplicate cannot retry the original's work. Because a retry is a new explicit edit, a stale copy is harmless but misleading, so the same reload-only rule applies.
3. Bound it: cap the number of persisted needs and expire them (proposal: drop after 24 h, matching upload batches).
4. Keep needs for session expiry separate from the UI: persisted needs for a reload-required save must say so.

Related follow-ups owned here:

- **Retry in the pill editors.** Details and selection panels already list pill needs through the panel disclosure; the Upload Form uses `MetadataSaveFeedback`, which has no Retry. Add the same `useRetryAction` there.
- **Close a need on a later confirming read.** Needs close only on retry, a later edit of the field, or dismissal. A later read that shows the value should close it; hook it where reads are accepted (`acceptImageRead`) or compare during panel render.
- **One uncertainty clock (done, 29 Nov).** The per-image `uncertainUntil` fact and `getUncertainUntil` were unused after D1 and are deleted. The only clock is the per-item `sentAt` (send time) behind `RetryNeed.availableAt`, because the window belongs to one write, not to an image, and the journal records an upper bound for that send time (`checkpointAt`) so it survives a reload.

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
| A12 | Journal write failure | An edit continues while its recovery record cannot be saved (the journal now reports this once through `onAbandon`; nothing shows it yet) | Standing warning: operation id, kind, count, last trustworthy checkpoint |
| A13 | Copied tab / refused claim | "Not continued here" is in memory only, and overstates what is known (Web Locks can also be unavailable) | Page-lifetime notice for an actual failed claim; no copied-tab entry |
| A14 | Recovery discarded | A real reload discards work when editing is off, the record version is incompatible, or the record is unreadable | Receipt before discard: reason, kind/count, validated ids only; shown even with editing off |
| A15 | Drafts | Unsent metadata and label text is lost on reload despite the unload guard | Draft-store records (target, field, baseline, value, mode, revision) restored inline with Review/Discard, never as pending sends |
| A16 | Crop draft | Draft write errors are swallowed; no unload warning for reload | Standing inline warning and page-lifetime entry until saved or discarded |
| A17 | Collection admin | Create/delete refused, lost response, or accepted but unverified; feedback only in the popup or a toast | Issue key beside the collection store: operation, path/name, time, outcome; "Check Browse" |
| A18 | Late disagreement | Later read disagrees with an edit | No new persistence: covered by unconfirmed receipts and retry persistence |

Excluded after review: unaddressable label, failed range selection, unavailable AI search, Share fallback and history retention (each has an immediate next step).

Ranked by severity: A1, A12, A14, A6, A7. Corrections to section 3 from the same report: normal non-reload startup deletes copied metadata and Full frame records before any claim is attempted; "Not continued here" arises when a claim fails (Web Locks may also be unavailable); manual crop recovery checks that editing is enabled, not that the load was a reload; selection persists ids and anchor, not the metadata cache.

Proposed build order: (1) a reload-safe Activity entry for a finished metadata batch with rejected or not-sent items (A1, A2), which proves terminal issues survive journal cleanup without duplicating retry needs; (2) make recovery failures and discards visible (A12, A14, A13); (3) reuse the pattern for crops and collection admin (A6, A5, A17); (4) extend the upload descriptor (A7, A8); (5) drafts last (A15), because they must preserve unsent values and baselines, not just a receipt.

## 10. Performance constraints on any wiring (performance is the first requirement)

Kupua's core is smooth browsing in millions of images; editing state must never cost frames while scrolling or typing. Measured or read facts about today's code, then the rules they imply.

### 10.1 What the existing machinery already costs (read from code)

| Where | Cost | Consequence |
|---|---|---|
| `work-journal.ts` `write()` | Rebuilt 29 November (KUP-058): a write is the state string (one character per target) plus at most one 64-target detail page; no per-item key, no whole-record serialisation | An Activity store must not copy: per-item writes, stored fingerprints, per-id key schemes or prefix scans |
| `work-journal.ts` `readJournals` | Still scans **every** `sessionStorage` key (which also holds history snapshots, image offsets, selection, upload batches), once at startup, and now decodes every record it finds | Use fixed key names or one index key; never scan |
| `local-batch-storage.ts` `saveUploadBatch` | On every save it walks all keys and reads each other batch value to compute the byte budget | Budget accounting must be incremental (keep a running total), not a scan |
| `upload-jobs-store.ts` module top level | Parses and validates every stored batch at import, before first render | Restore of activity data must stay off the startup path |
| `selection-store.ts` | Debounced writes (about 250 ms) | The pattern to follow for any frequent writer |
| `metadata-editor-store.ts` `submit` | `closeRetries(...)` scans all open retry needs and computes keys for each, on every submit | With many open needs and many single-image submits this is O(needs x submits); index needs by (image, field) key before persisting thousands |
| `MetadataEditing.tsx` `SelectionSaveIndicator` | Selects `[...state.retries.values()]` through `useShallow` and uses `issues.includes(...)` (array scan) on every editor-store update, which includes every bulk progress tick | Select the `retries` map identity only (it changes when needs change, not on progress), derive in `useMemo`, and use a `Set` for membership. **Do this before persistence, as it is a cost of code already committed** |
| `image-read-freshness.ts` read acceptance | Runs for every image read while scrolling | Any "close a need when a later read confirms" hook must be a no-op unless that image id has an open need (`Set.has`) |

### 10.2 Rules for new persistence and UI

1. **Write on state change only, coalesced.** One `sessionStorage` write per change of the open-issue set, scheduled with a microtask or idle callback and capped to one write per 250 ms; a final synchronous flush on `pagehide`. Nothing writes per keystroke, per item or per progress tick.
2. **One key, one parse.** A single versioned key (`kupua:activity:v1`) holding a bounded array. One read at restore, one write per change. No key scans.
3. **Hard bounds, declared up front.** At most 200 entries; at most 256 KiB serialised; at most 500 image ids stored per entry (plus the true count); intent values clipped to 2 KiB. Over budget, drop the oldest resolvable entries first and keep a visible "N older items were not kept" count; never drop an entry silently.
4. **Restore off the critical path.** Only after a real reload (`continuesRecordedWork()`), after first render in an idle callback, parsed once with the zod schema; invalid data is deleted and counted, never thrown.
5. **Push, not subscribe.** Producers call a small `recordIssue` / `resolveIssue` function at their terminal points. The Activity store does not subscribe to `saves`, `fullFrameBatches`, upload batches or crop saves (their updates are frequent and large).
6. **O(1) reads for UI.** The badge count is maintained incrementally. Per-row or per-field indicators read a per-image `Set` through a selector that returns a boolean, so a Grid or Table row re-renders only when its own image enters or leaves the set. The Activity list renders lazily (virtualised past about 50 rows) and only when open.
7. **No new work in hot paths.** No new store subscriptions in `ImageGrid`, `ImageTable`, virtualizer or scroll handlers; no new reads of `sessionStorage` while scrolling; indicators use existing row memoisation.
8. **Drafts are the only high-frequency data**, so they follow a stricter rule: persist on blur, on a 1 s idle after the last change, and at `pagehide`, never per keystroke, and clip each draft to 16 KiB.
9. **Validation gates.** Unit and e2e after any change under `src/`; before building, add a jank check for scrolling a Grid with 500 open needs, and run the perceived-performance procedure (suggested, not run by the agent) after touching `search-store`, scheduler or read-acceptance paths.

## 11. Engineering decisions already taken (agent)

| Decision | Reason |
|---|---|
| One shared Activity issue store with a push API, persisted as one versioned key, separate from the work journal and from each plane's live-work record | The journal closes with its action and re-serialises whole records; a terminal outcome has different lifetime and size rules (section 10) |
| Keep `sentAt`-based `availableAt`; persist `sentAt` so the 30 s window is measured from the original send after a reload | One clock per write; the journal's `checkpointAt` is an upper bound for it |
| Entry kinds share a header `{ id, kind, plane, createdAt, expiresAt, count, imageIds[], outcomeClass, reloadRequired }` plus a kind-specific payload: `retry` (the `RetryNeed` fields), `batch-issue` (A1, A2), `recovery` (A12 to A14), `crop`, `full-frame`, `collection`, `upload-follow-up`, `selection` | One list and one badge across planes; each plane keeps ownership of resolution |
| Resolve = remove; dismiss = remove and remember the id for the session so a plane cannot re-open the same entry on a repeated read | Successes clear automatically (operator aim 1) |
| Persisted actions are always new explicit edits through `submit` (never a replay of a stored request); only reload-safe kinds offer Retry | Already required by decision 12 and the `safe` flag |
| Copied or history-restored tabs restore nothing actionable (consistent with the journal); upload history keeps its existing read-only copy | Avoids two tabs acting on one entry |
| Use `sessionStorage`, not `localStorage`, for the first build (see decision O3) | Same period as the journal and uploads; no cross-tab ownership problem |
| Fix the two costs in section 10.1 (retry selector and `closeRetries` scan) first | They are costs of code already committed |

## 11b. Engineering decisions for the executor (agent, 29 November 2026)

| Topic | Decision |
|---|---|
| Where the first UI goes | No new visual design. Entries render through the three existing mounts of `SelectedEditStatus` (status bar on /search, `PanelLayout` compact sheet, `ImageDetail`) inside the existing `EditIssueDisclosure` popup, with plain group headings by `plane`. Pages without those mounts show nothing in this commit; the shared per-page surface and grouping are the later UI design (O5). The executor records which persistent UI it found broken and does not fix it |
| Drafts scope (slice 7) | Details panel field drafts held in `stores/metadata-drafts-store.ts`. Excluded and recorded as follow-ups: editor-local prepend/append modes in `MetadataTextEditor`, label text drafts, and the crop draft (which already persists in `kupua.crop.draft`) |
| Drafts record | Own key `kupua:drafts:v1` (not the activity key): per (image, field) `baseline`, `value`, `dateInstant`, `revision`, `savedAt`; at most 50 images, 16 KiB per draft, 128 KiB total; 24 h expiry |
| Drafts write policy | On blur, 1 s after the last change (idle), and at `pagehide`; never per keystroke. Restore only after a real reload, in idle after first render |
| Drafts restore behaviour | The value reappears in its field marked as a restored draft with Discard. It is **never sent automatically**. If the image's current value no longer equals the stored baseline, the field shows a "changed since you started" note and the user must save explicitly |
| Measurement tooling | Receipt cost uses the existing `KUPUA_RECEIPT_SCALE=1` test; the jank check (500 open needs) and the perceived-performance run are suggested to the operator, never run by the agent (directive) |

## 12. Decisions from the operator

Each is phrased as what the user sees. Recommendations were given; the operator's answers (29 November 2026) are in section 12.1, the O9 explanation in 12.2.

| # | Scenario | Options | Recommendation |
|---|---|---|---|
| O1 | You bulk-save Credit on 40 images; 3 are rejected and 2 are not confirmed; you dismiss the toast and reload. Do you see an entry "5 of 40 images need attention: Credit" with Retry and "Select only these" after the reload? | Yes, persisted entry; or only while the page stays open | **Yes.** This is aim 2 |
| O2 | The entry is 2 days old (tab left open, you reload). | Keep until you act or dismiss; or expire after 24 h and show "N older items were not kept" | **Expire after 24 h** with the visible count. Stale decisions about old edits are more confusing than helpful, and it bounds storage |
| O3 | You close the tab (not reload) and open Kupua again tomorrow. Should the entries be there? | Not kept (tab-scoped, like unsent work); or kept across tabs and days (browser-scoped) | **Not kept for now.** Browser-scoped storage needs cross-tab ownership, stale-state rules and a privacy decision (image ids stay on the machine). Revisit if users report losing needs on tab close |
| O4 | You press Dismiss on an entry. | Gone for good; or hidden until the next reload | **Gone for good.** The entry's data remains in the field's normal note if the problem is still visible there |
| O5 | One persisted list or two: the current per-selection issue badge ("2 issues") plus a separate persisted list. | One combined badge and list; or keep the selection badge for the current selection and add a separate Activity entry for persisted items | **One badge** whose popup groups "this selection" and "from earlier"; avoids two places for one problem |
| O6 | A needing-attention entry covers 3,000 images. "Select only these" would select how many? | All (large record); or the first 500 and a count | **First 500 plus the true count**, with "N more not listed". Keeps the record small and fast; the selection cap is already 5,000 |
| O7 | After a reload, may you press Retry on an uncertain edit whose original write might have landed? | Yes for safe kinds (overwrite, keyword add/remove, label add/remove, Location, lease removal/replace); never for append, prepend, lease add | **Yes**, same rule as today; the retry rereads and merges |
| O8 | The session expires while edits are queued. After you sign in again, should the list say which edits were not sent? | Yes, per-operation entries marked "not sent: sign-in needed"; or only the page-level reload cue | **Yes**, per operation, so you can see what to redo |
| O9 | A reload with editing switched off, or after an app upgrade, discards recorded work. | Show an entry "Some earlier edits could not be continued: N images"; or silent as today | **Show it.** Silent loss is the worst outcome for an editor |
| O10 | Unsent typed drafts. | Restore them after a reload with Review/Discard; or leave as today (warning only) | **Restore with Review/Discard**, built last (high write frequency; see section 10.2 rule 8) |
| O11 | Message wording and where "Retry" sits visually. | Decided in the messaging rework | Out of scope here; data model carries the facts, not the words |

## 13. Proposed record and API (for review)

### 12.1 Operator answers (29 November 2026)

| # | Answer | Notes recorded |
|---|---|---|
| O1 | Yes | Persisted entries after reload |
| O2 | Yes | 24 h expiry with a visible "N older items were not kept" count |
| O3 | Yes | **Entries do not survive closing the tab**, only a reload. This is deliberate (tab-scoped like the journal and uploads); users who close the tab lose their entries. Revisit if that is reported |
| O4 | Yes | Dismiss removes an entry permanently |
| O5 | Yes, with careful design later | Expect **groups**: by operation type (metadata edits, crops, uploads), by message type, or both. The entry header carries both `plane` and `outcomeClass`, so either grouping works without a data change. **The UI needs care: some existing persistent UI is described as completely broken** (not yet inventoried; to be listed before the UI is designed) |
| O6 | Yes | 500 stored ids plus the true count |
| O7 | Yes | Retry after reload for safe kinds only |
| O8 | Yes | Reauth will be redone later; this work must preempt it and not make it harder to wire. Research commissioned and recorded in section 16 |
| O9 | Explained in 12.2 | Classification below; recovery receipts are persisted only when unsafe |
| O10 | Changed 29 Nov: **yes, in the same commit** | Drafts in the Details panel are included as the last slice (7). Scope in section 11b. They remain a different kind of data (high write frequency, user-typed content), so they get their own key and write policy |
| O11 | Yes | Standardise existing messages while wiring (section 17); wording itself stays with the messaging rework |

### 12.2 O9 by example: when does a discard need to be remembered?

Example: you change Credit on three images (A, B, C), the editor starts saving, and you reload the page while editing is switched off (or after an upgrade makes the old record unreadable). Today the recorded work is deleted and nothing is said. Whether that deserves a persisted entry depends on what the journal proves about each image:

| What the record shows | Example | Class | Treatment |
|---|---|---|---|
| Every image finished and was confirmed (`done`, observed) | A, B, C all saved and visible | **Safe: same as a success** | Nothing; discard silently |
| Every unfinished image provably never left the browser (`unsent`) | A confirmed; B, C were still queued | **Safe to discard, but the edit was not applied** | One transient notice (a toast that stays until dismissed, not persisted): "2 edits were not sent before the reload". Nothing to verify, so no entry |
| Any image may have been written without a recorded outcome (`sending`, `acked` not yet visible, `rights`, `derived`) | B was being sent when the page closed | **Unsafe: it may have landed** | Persisted entry (O1 to O7 rules): operation, field, ids, outcome class "uncertain" or "not-visible"; Retry only for safe kinds |
| The record cannot be read or is from an incompatible version | Old build, corrupt storage | **Unsafe: unknown** | Persisted entry saying recovery was unavailable, with no ids unless validated |

The classification is computed from the journal when the discard happens (before `discardRecordedWork` deletes, or the version guard runs, which does not yet classify), so it costs one pass over a record that is about to be deleted anyway. `classify` is built (journal side); `unsafe` in earlier wording is `mayHaveLanded` in code, and a missing item or unreadable state or detail is counted as `unknown`, not `mayHaveLanded`.

## 13. Proposed record and API (for review)

```ts
// lib/activity-issues.ts (sketch)
type ActivityEntry = {
  id: string;                       // stable: plane + operation + image set key
  kind: "retry" | "batch-issue" | "recovery" | "crop" | "full-frame" | "collection" | "upload-follow-up" | "selection";
  plane: "metadata" | "full-frame" | "crop" | "upload" | "collection" | "selection" | "journal";
  createdAt: number; expiresAt: number;   // createdAt + 24 h
  sentAt?: number; lostAt?: number;       // distinct clocks: send time, and when the session was lost (section 16)
  count: number; imageIds: string[];      // at most 500 stored; count is true
  outcomeClass: "not-sent" | "rejected" | "uncertain" | "not-visible" | "partial" | "discarded";
  cause?: "session-lost" | "storage-failed" | "recovery-unavailable"; // historical cause, never the current remedy
  payload?: unknown;                      // kind-specific, clipped; for retry: the RetryNeed fields
};
// recordIssue(entry), resolveIssue(id), dismissIssue(id), useActivityBadge(), useActivityEntries(), useImageHasIssue(imageId)
```

Persistence: `kupua:activity:v1`, `{ v: 1, entries: ActivityEntry[], dropped: number }`, restored only after a real reload and only if editing is enabled for actions (entries about recovery still show when editing is off, decision O9).

## 14. Build slices and validation

**One commit for all slices, 0 to 7 (operator, 29 November 2026).** Drafts (O10), first deferred, were brought in on the same day and are slice 7. The agent still runs the unit tests per slice while working, and the full unit and e2e suites plus the performance checks once at the end, before asking to commit. Because one commit makes a regression harder to bisect, each slice must keep the tree green when it is finished.

| Slice | Content | Gate |
|---|---|---|
| 0 | Performance fixes in section 10.1 (retry selector, `closeRetries` index); pass the journal's `checkpointAt` (send-time upper bound) into resumed saves; **measure** the receipt cost of large non-scalar saves (section 15) and fix it only if measured | Unit and e2e |
| 1 | `activity-issues` store and persistence adapter (bounds, idle restore, copied-tab rule); retry needs persisted; one badge combining current and earlier issues (O5, UI details deferred) | Unit with storage stubs and fake timers; e2e reload journey; jank check with 500 open needs |
| 2 | A1 and A2: terminal batch issues recorded at save finish | Unit and e2e |
| 3 | A12 to A14 and A13: recovery failures and discards visible, using the O9 classes | Unit; one reload journey with editing off |
| 4 | Crops, Full frame, collection admin (A6, A5, A17) | Unit and e2e |
| 5 | Upload follow-ups and storage warnings (A7, A8) | Unit and e2e |
| 6 | Session expiry per operation (O8) with `cause` and the per-operation record. **Re-authentication itself and its seams are already built** (30 November 2026, see section 16 and [reauth.md](00%20Architecture%20and%20philosophy/reauth.md)): the loss snapshot (`getGridSessionLoss`: `lostAt`, `status`) and the "restored" notification (`subscribeGridSessionRestoration`) exist; what remains is recording `cause`, `lostAt` and `sentAt` on the operation record at the owner's terminal transition, and the "review and submit a new edit" path for work that was never sent | Unit and e2e |
| 7 | Details panel drafts (A15, O10), scope and write policy in section 11b | Unit and e2e reload journey; typing latency check |

Slice 1 is the smallest that proves persistence end to end; slices 2 onward only add producers.

## 15. Receipt rebuild cost for very large saves (earlier flag "M2")

The label "M2" does not appear in the repository docs (it came from an earlier agent handoff). The substance is recorded in the archived [editing-cost-ledger.md](zz%20Archive/2026-11-23-editing-audit/editing-cost-ledger.md) item P3 (copying the accumulated items at each settlement) and the review's Q5 note on receipt-scale tests.

**Is it related to the Activity work? Yes, for aim 1 (live status).** Current code, read on 29 November 2026:

- `runSave` in `stores/metadata-editor-store.ts` has two progress modes. `boundedProgress` is true for grouped actions (Library, Photoshoot) and for `scalarFields` saves above `BATCH_POLICY.maxTargets` (100). It publishes only the current chunk's receipt plus a `settled` counter record.
- Every other large save, **including Usage Rights, keyword, people, subject, label and Location saves of more than 100 targets, takes the unbounded path**: on each receipt event it builds `[...own.items, ...every chunk's snapshot items filtered to this save]`, and then `new Map(state.saves)`. For a 5,000-image Rights save that copies the accumulated items array at every item event (millions of references over the save) and runs on the main thread while the user browses.
- The Activity UI's live part (the selection indicator) reads `save.items` for those saves on every editor-store update, so the cost is paid again by each reader. Terminal recording (slice 2) reads items once at finish and is not the problem.

**Do we have a fix?** A plausible one, not yet measured: use the bounded path (`settled` counters plus the current chunk) for every save above `maxTargets`, and keep the full items array for the finished receipt only. Risks to check before switching: consumers that read per-item `observation` or label step results while a large non-scalar save is still running (`usePendingPillIntents`, `derivedIssue`, `labelStepStatus` in the panel, `reapplied`, Rights `derivedOwners` updates).

**What we need before changing it:**

1. A measurement. `MultiImageMetadata.test.tsx` already has a receipt-scale test gated by `KUPUA_RECEIPT_SCALE=1` (201 or 5,000 targets); extend its field list to Rights, keywords and labels and record, per size, the number of item copies and wall time. The same test should assert the progress counts and finished receipt are identical before and after the change.
2. A list of readers of `save.items` for unfinished saves (grep `saves.get` and `.items` in `components/` and `stores/`) so the bounded path can supply what each needs.
3. A decision on the live display for a 5,000-item non-scalar save: counts only (as scalar saves already show) is the proposal.

This is slice 0 in section 14: measure first; change only if the numbers justify it.

**Measured (29 November 2026):** see "Editing Baseline: M1-M5 and New Cases" in [editing-performance-evidence.md](editing-performance-evidence.md). The unbounded path is quadratic in `setState` time (Rights 1,000 to 5,000: 222ms to 3,975ms; labels 338ms to 3,178ms; Description, on the bounded path, is linear). The same run found the work journal's whole-record rewrite was also quadratic at that size (about 10G characters for 5,000 labels or Rights); that was fixed by the new layout (KUP-058: about 57M characters, journal cost about 1s in a real browser, no quota error; see the evidence ledger), so the journal no longer hides the receipt cost, which has not been measured on its own in a real browser.

**Generic, not Activity-only (operator preference, 29 November 2026).** If the measurement justifies a fix it is made in `runSave`'s progress publication, which every editor save passes through (metadata, labels, Rights, leases, collections, Library, Photoshoot), so all of them benefit and Activity simply reads the cheaper shape. It is not a separate projection built for Activity. Selection hydration and range walks have their own, separately recorded costs (`selection-store.ts`, `useRangeSelection.ts`, `01 Research/selections-kahuna-findings.md`); they are not touched by this change and would need their own measurement if wanted.

## 16. Re-authentication: research findings and the seams Activity must leave (O8)

Commissioned 29 November 2026 (GPT-6.2 Sol, report-only; claims cite file:line in its report and were not individually re-verified here). Summary of facts that shape the Activity design:

- **Kahuna has silent reauth.** On a `419` the Pandular/panda-session wrapper opens a hidden iframe to auth `/login` with a 7 s timeout, polls the frame's document, and on apparent success retries the failed request once, **including writes**. A `401` or a failed renewal shows a global banner with a same-tab link; startup `401`/`419` navigates the whole page to the auth URL. Its flakiness sources are substantiated: success is inferred from any readable frame body (not from an authenticated `/session` read), third-party-cookie blocking makes the frame time out, and one renewal can release many unpaced retries.
- **The auth service gives clients a usable contract:** missing or invalid credential `401` (`authentication-failure`), expired `419` (`authentication-expired`), unauthorised `403` (`principal-not-authorised`), with Argo `errorKey`; there is no lifetime or refresh endpoint and `/session` reports identity and permissions only. A grace period accepts recently expired credentials for ordinary actions.
- **Kupua now renews and recovers (built 30 November 2026; supersedes the earlier "no renewal" finding).** `lib/session-renewal.ts` wraps `fetch`: any credentialed Grid request refused with 401/419 gets one quiet renewal (a fresh `/session` read, then a hidden login frame polled for up to 7 s; success is only a fresh authenticated read of the same account) and is sent once more, so every operation, including future deletions, is covered without per-operation code. The loss latch in `lib/grid-api-instance.ts` closes only when that fails; it records `{ lostAt, status }` (`getGridSessionLoss`), is cleared by `restoreGridSession`, and has three subscriptions: loss only (halt handlers), restoration only (scheduler resume, refetch of permissions, identity and collection access) and either (readers of `isGridSessionInvalidated`). A refused change (not GET/HEAD) is held while the centred notice offers Sign in (popup, polled every second) and is sent once on success; a different account gets the original refusal and a reload prompt. `scheduler.resume()` is now wired to restoration. Halted work that never started stays unsent and is never replayed; work already in flight is the held work above. Full design and limits: [reauth.md](00%20Architecture%20and%20philosophy/reauth.md).
- **What to copy from Kahuna:** restore access without replacing the page, with one shared renewal attempt and one clear notice. **What not to copy:** the iframe success heuristic, and automatic replay of writes after renewal.

Rules for the Activity work so a later reauth can be wired without migration:

1. Store the **cause** (`session-lost`), `lostAt` (observation time) and optional raw status/source; never `reloadRequired` as a persisted discriminator or as current truth. "Sign in" versus "Reload" is derived from the live auth state when shown.
2. Keep three clocks distinct: `sentAt`, `lostAt` and the entry's `createdAt`. Keep delivery outcome (never sent, rejected, uncertain, acknowledged, partial or per-step) separate from the cause. Preserve per-step distinctions such as Rights accepted but derived write not sent.
3. The entry is a receipt, not a request: no cookies, signed URLs, cached grants or serialised request bodies, and no assumption that the next signed-in user is the same person.
4. Keep the entry after a successful sign-in until the user resolves it, dismisses it, or it expires; restored access changes which actions are offered, not what happened.
5. Capture at the owner's terminal transition before the journal closes, bounded and coalesced (section 10); Activity does not subscribe to every progress update.
6. Do not make Activity depend on iframe, popup, redirect or reload.

Reauth leftovers that belong to this work (from the 30 November cold review, details in [reauth.md](00%20Architecture%20and%20philosophy/reauth.md#known-limits)): (1) a change started after the session is already lost is refused on the client with the old \"Reload page\" wording instead of being held, so its draft is lost; (2) a reload while a refused change is held makes the journal classify the item as possibly landed although the server provably refused it, so the operation record needs a proven-refused, awaiting-review state; (3) a held Rights write that succeeds after sign-in can strand its derived write (scheduler continuation under a fenced epoch); (4) resending a held metadata PUT after a long delay should rebuild the command from current state rather than replay the captured replacement.\n\nSeams for slice 6: (a) built: the loss snapshot `{ lostAt, status }` with the boolean getter and the loss subscription unchanged; (b) built: the "session restored" notification, now used by renewal; (c) still to do: a path that lets the user **review and submit a new edit** for known-unsent targets under fresh grants, never resuming halted items; uncertain items use the Retry rules. A change refused while in flight is no longer lost: it is held for sign-in (see above), so "not sent: sign-in needed" entries now concern only work that had not started when the session was lost.

## 17. Standardising messages while wiring (O11)

Rule: all text produced by Activity entries, and every existing message the wiring touches, comes from one module (proposed `lib/activity-messages.ts`: state labels, outcome sentences, group titles, action labels). Wording is not redesigned in this work; strings are moved and deduplicated, and where the same fact is said two ways the more complete form is kept and the other is recorded in the changelog. Inconsistencies already visible (to be reconciled as touched): "Not saved" and "not saved" and "Not sent" (field note, disclosure, upload rows); "Not confirmed" versus "Couldn't verify the change. It may have saved."; "Reload page" versus "Reload before saving again."; the crop toasts; `metadataSaveStatus` sentences versus panel lines. The messaging rework later changes wording in one place.

## 18. Prompt for the fresh executor

Paste the block below into a new session. It assumes the operator has confirmed sections 11b, 12.1, 14 and 17 as written. Nothing else is needed to start; the executor is told to stop and ask when a premise turns out wrong.

```text
You are a FRESH executor agent on Kupua (kupua/ in the grid monorepo). Task: build section 14 of
kupua/exploration/docs/editing-activity-ui-and-journal.md (slices 0 to 7, ONE working-tree batch, ONE commit that
the operator authorises at the end). The operator has approved the design and the decisions in sections 11, 11b,
12.1, 16 and 17 of that document.

Follow every directive in .github/copilot-instructions.md. In particular: the repository is public (never write
secrets, cookies, signed URLs, real user emails); write only inside kupua/; never commit without asking me first and
never push; stage with `git add kupua/` from the repository root; run tests exactly as the directive table says
(foreground, `set -o pipefail; npm --prefix kupua test 2>&1 | tee "$TMPDIR/kupua-test-output.txt"` and the same with
`run test:e2e`; never `cd kupua`); keep kupua/exploration/docs/worklog-current.md as your session log and reset it
to its scaffold before staging. Fresh-agent protocol: say hi, read the worklog, state your context, ask what else to
read (expect a short confirmation), and do not edit code until I confirm.

## Reading list (in order)
1. kupua/exploration/docs/editing-activity-ui-and-journal.md: ALL of it. Sections 9 and 16 are summaries of
   research-agent reports and were NOT individually verified: re-verify any claim you rely on against the code;
   if one is wrong, stop and say so instead of building on it.
2. kupua/AGENTS.md, then kupua/exploration/docs/worklog-current.md.
3. editing-supersede-plan.md (Implementation status; decisions 5, 10, 12, 14), review-supersede-correctness.md
   (closed; read D1 to D3 only), editing-queue-design.md sections 1.7 and 8 (its "Phase 5 as built" still describes a
   lane lock removed by D1).
4. 00 Architecture and philosophy/component-detail.md, "Metadata Field Owners"; deviations.md entries "Last
   Explicit Edit Wins" and "Explicit Retry"; the top four changelog.md entries.

## Code pointers
- src/lib/work-journal.ts; src/main.tsx (startup, ~80-110: reload-only resume, discardRecordedWork).
- src/stores/metadata-editor-store.ts: RetryNeed, recordRetries, closeRetries, sentAt, lastSaveFor, runSave
  (boundedProgress and the per-receipt items rebuild), resumeWork, stop, the finally cleanup (closeJournal), halt
  handler. src/lib/metadata-edit-execution.ts: restoreJournalItems, createItemJournal.
- src/components/MetadataEditing.tsx (SelectionSaveIndicator, FieldSaveNote, useRetryAction, MetadataSaveFeedback),
  EditIssueDisclosure.tsx, and the three SelectedEditStatus mounts: StatusBar.tsx, PanelLayout.tsx, ImageDetail.tsx.
- src/stores/image-action-store.ts, crop-save-store.ts, upload-jobs-store.ts, src/lib/local-batch-storage.ts,
  collection-store.ts, selection-store.ts, src/lib/grid-api-instance.ts, toast-store.ts.
- Drafts: src/stores/metadata-drafts-store.ts, src/components/DetailsDrafts.tsx, MetadataTextEditor.tsx.
- Tests beside these files; MultiImageMetadata.test.tsx has the KUPUA_RECEIPT_SCALE receipt-scale test.

## Order of work (mandatory)
Slice 0, then 1 to 7 as in section 14. Slice 0: fix the two costs in section 10.1 (retry selector, closeRetries
index), pass the journal's `checkpointAt` into resumed saves, and MEASURE the large non-scalar save receipt cost (section
15) before changing anything; fix it generically in runSave's progress publication only if the numbers justify it.
Slice 1 is the persistence adapter and store; later slices only add producers. Run the unit tests per slice; run the
full unit and e2e suites once at the end, then ask me before committing.

## Rules
- PERFORMANCE IS KING. Section 10 is a set of hard constraints, not suggestions: no per-item or per-keystroke
  writes, one versioned key per store, no storage key scans, restore off the critical path after a real reload, no
  new subscriptions in grid/table/virtualizer/scroll paths, O(1) per-row reads. If a requested change is likely to
  seriously hurt performance, stop and ask.
- Failing test first; confirm it fails for the right reason. Amend existing tests before adding any; a new
  module may own one new test file (the activity-issues store). List the existing tests that assert behaviour you
  change before changing it. Never weaken an assertion to pass.
- Persisted records are receipts: no grants, URLs, cookies, request bodies; always new explicit edits through
  submit, never replay; reload-only restore; copied tabs get nothing actionable (consistent with the journal).
- Do NOT build a reauth flow: it is already built (see section 16); slice 6 only adds the per-operation record on top of it. Do NOT redesign wording (section 17:
  centralise strings, keep wording). Do NOT fix or design the broken persistent UI: wire through the existing
  mounts (section 11b), and record in the worklog and your closeout which persistent UI you found broken.
- Push back when something in the plan looks wrong; if an approach fails twice, or scope is much larger than the
  plan implies, stop and ask. One question is cheaper than two wrong attempts.
- Known flaky: src/stores/image-action-store.test.ts (unit) and, rarely, the e2e grid-mutations U5 journey (cost
  badge navigation). Do not treat them as regressions without evidence.

## Documentation when the code lands
changelog.md (one top entry), deviations.md (Activity persistence: tab-scoped; drafts persistence), component-detail.md
(new owner of the activity store), AGENTS.md only if the project's mental model changes (a new persisted store owner
is one line, no accomplishments), this document (update sections 2, 3, 6 to the built state and tick section 14),
and the plan's decision 12 status. Reset the worklog before staging. After the commit I authorise, rebuild hosted
Kupua as the directive says. Suggest (do not run) the perceived-performance run if you touched search-store,
scheduler, read-acceptance or ordering paths, and the jank run if you touched row rendering.

## Done looks like
Slices 0 to 7 built; both full suites green; docs updated; worklog reset; the closeout lists per slice the tests
added, amended or removed, the measured numbers from slice 0, and anything deferred or found broken.
```
