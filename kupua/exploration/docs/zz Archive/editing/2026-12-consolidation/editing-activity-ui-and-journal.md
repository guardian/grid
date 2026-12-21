> Archived on 18 December 2026. Historical evidence and decisions, not current instructions.
> Start with the [comparison overview](2026-12-20-editing-performance-overview.md),
> [work plan](2026-12-19-editing-performance-work-plan.md),
> [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md)
> and [comparison playbook](../../../browser-playbook/editing-comparisons.md).

---

# Editing activity, messaging and journal: current machinery and plan

Status: orientation and planning document, checked against the code and recent Kupua commits on 30 November 2026. Section 18 holds a proposed executor prompt for section 14. This document distinguishes current machinery from planned work and owns the open supersede follow-ups (Retry in pill editors, closing a retry need on a later read, persisting retry needs). Message wording belongs to the Activity and messaging rework.

Related: [editing-queue-design.md](editing-queue-design.md) (requirement 7 and "Phase 5 as built"), [editing-supersede-plan.md](../editing-supersede-plan.md) (decisions 10, 12, 14), [review-supersede-correctness.md](../../../review-supersede-correctness.md) (closed), [00 Architecture and philosophy/component-detail.md](../../../00%20Architecture%20and%20philosophy/component-detail.md).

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
| `retries` (`RetryNeed`) | same | Per (save, image): `fieldId`, `intent`, `reason` (uncertain, not-visible), `safe`, `availableAt` | Until retried, a later edit of the field, or `dismissRetry` | **Lost** (the open follow-up; section 5) |
| `derivedOwners`, `arrowSaves`, `removedPills`, `formRightsSaves`, `formLeaseSaves` | same | Presentation links: which Rights save owns a derived Byline/Credit/Image type value, batch-arrow saves, pills removed for the batch arrow, tracked form saves | Page life | Lost |
| Re-assert windows, `lastSaveFor`, `sentAt`, `sentImages`, `superseded`, `stopped` | same (closures) | Ordering and supersede bookkeeping | Page life | Lost, except re-assert markers (journalled) |
| `fullFrameBatches` | `stores/image-action-store.ts` | Up to 5 batches of per-image receipts (queued, preflight, working, acknowledged, saved, unchanged, rejected, uncertain, unsent, skipped) | Page life; `inspectFullFrame` drops finished ones | Lost; an unfinished batch is re-created from the journal |
| Image freshness facts | `lib/image-read-freshness.ts` | Per-image operation ordering, grant withholding, metadata witnesses (`metadataWitness`, `otherWitnesses`) | Page life, bounded by `maxTouchedImages` | Lost by design |
| Drafts | Details panel: `DetailsDrafts.tsx` (`useDetailsDraft`, component state per mounted panel); Upload form: `stores/metadata-drafts-store.ts`; labels: `stores/label-drafts-store.ts` | Unsent field values and label text | Page life | Details single-image text (overwrite mode, not Date Taken) is also stored in `kupua:drafts:v1` and comes back after a reload (section 3.2). Everything else is lost; a `beforeunload` prompt warns while a draft exists (`metadata-drafts-store.ts`, `DetailsDrafts.tsx`, `LabelEditor.tsx`) |
| Toasts | `stores/toast-store.ts` | Queue of at most `TOAST_QUEUE_MAX` (5) ordinary toasts plus one Share slot; categories information, warning, error, success, announcement. Default transient lifespan is 5 s; Share and Download also use `session` | Transient toasts auto-dismiss; session toasts do not auto-dismiss, but can be dismissed or evicted | All lost on page unload; lifespan does not imply storage |
| Upload activity membership | `stores/upload-jobs-store.ts` (`activityAttemptIds`, `reportedProblems`) | Which attempts show in the Activity popover; console-report dedupe | Page life; rebuilt on load from persisted batches | Rebuilt from attempts that need attention and are not dismissed |
| Crop `landed` handlers, `awaiting` polls | `crop-save-store.ts`, `image-action-store.ts` | Callbacks and poll timers | Page life | Lost |

## 3. Persistent machinery (survives reload)

All of it is `sessionStorage` (per tab) unless stated. `sessionStorage` can be copied by "Duplicate tab" and history restore. Journal and upload continuation use the reload and Web Lock rules described below; manual crop recovery has different gating and must not be assumed to have the same protection.

### 3.1 Work journal (`lib/work-journal.ts`)

The journal owns unfinished metadata and Full frame work, not terminal Activity: it closes when work finishes or is abandoned on a storage failure. Metadata uses a header, state string and bounded detail pages; Full frame uses a single record. See [journal layout](../editing-journal-layout.md) for keys, encoding and recovery mechanics, and [supersede review](../../../review-supersede-correctness.md) D1 for the removal of the old post-reload lane lock.

On a real reload with editing enabled, recovery requires the work's Web Lock; non-reload startups discard copied records before claiming them. A failed claim can also mean Web Locks are unavailable, so today's "another tab" message overstates the cause. Manual crop recovery is separate (section 3.2). Metadata recovery continues provably unsent work and a separately guarded derived Rights step; missing or unreadable state is unknown, and potentially sent requests are observed rather than resent. Full frame uncertain work is protected by its crop lock. The journal's metadata `checkpointAt` is an upper bound on send time, not an individual send time (section 5).

The journal provides `onAbandon`, `inspectRecordedWork`, `classify` and `discardRecordedWork`, consumed by `lib/recovery-issues.ts` (slice 3, built): write failures, discards after a real reload and unreadable-record counts become `recovery` entries, and a resumed save with an incompatible payload version is now classified before it is closed. Nothing displays them yet. Classification and user-facing treatment are in O9 (section 12).

### 3.2 Other persisted editing-related state

| Key or prefix | Owner | Holds | Period | Notes |
|---|---|---|---|---|
| `kupua:uploadBatch:v2:<id>` | `lib/local-batch-storage.ts`, `upload-jobs-store.ts` | Compact upload batch descriptor: attempts with phase, statusId, imageId, submission outcome (and `lostAt` when a loss left it unsent), message, `notificationDismissed`, `presets` (preset labels kept until follow-ups are sent), `followupNeeds` (per kind: not sent, in flight, unconfirmed; cause editing-off or session-lost), `serverError`, and a flag that follow-ups needed attention | Dropped after `UPLOAD_BATCH_MAX_AGE_MS` (24 h) unless it still has pending work or undismissed problems; budget 2 MiB; invalid records are skipped with a `descriptorIssue` note. Legacy descriptors are not migrated or removed automatically | Survives reload. In-flight phases come back as `interrupted` with "Nothing was resumed or resubmitted". Accepted uploads re-read status under the Web Lock `kupua-work:upload:<id>` (`resumeUploadWork`). `File` objects are never persisted, so unsent files cannot be resent. Presets are stripped on a copied (non-reload) tab |
| `kupua.crop.saving` | `crop-save-store.ts` | Manual crop saves in flight: `imageId`, `startedAt`, `expectedId`, `priorDate`, frame, optional `receipt`, `lockedUntil` | Removed when the save finishes; resume waits up to `CROP_SAVE_TIMEOUT_MS` (10 min) | Recovery reads the image until the crop appears; startup checks editing is enabled, not whether navigation was a reload. Terminal outcomes (not recovery progress) become `crop` Activity entries, recorded after a recovery only when the navigation is a reload |
| `kupua.crop.locks` | same | `{ imageId, until }` for uncertain crops | Until `until` (`CROP_UNCERTAIN_LOCK_MS`, 2 min) | Blocks a second crop on that image |
| `kupua.crop.draft` | `lib/crop/crop-draft.ts` | Crop editor frame | Until saved or cleared | Not messaging; included for completeness |
| `kupua:drafts:v1` | `lib/details-draft-persistence.ts`, `MetadataTextEditor.tsx` | Details panel single-image text drafts: per image and field `baseline`, `value`, `revision`, `savedAt` | 24 h; at most 50 images, 16 KiB per draft, 128 KiB total (UTF-8 bytes) | Own key, not the Activity key. Written 1 s after the last change, on leaving the form and at `pagehide`. Restored only after a real reload, in idle; the editor reopens with the text, unsent and unfocused. A copied tab deletes its copy. Text that cannot be stored stays in the editor and is flagged `unrestorable` (state only). The system records `changedSince` when the image no longer holds the stored baseline; nothing is displayed yet. Never logged, never in Activity |
| `kupua-selection` | `stores/selection-store.ts` | Selected ids and anchor (zustand persist, debounced); not the metadata cache | Tab | A warning toast fires when hydration finds the selection above the cap |
| `kupua-collection-store` | `stores/collection-store.ts` | Collection tree and counts | Tab | |
| Preferences | `kupua-density`, `kupua-upload-density`, `kupua-sb-total` (sessionStorage); `kupua-ui-prefs`, `kupua-panel-config`, `kupua-column-config`, `kupua-allow-editing`, `kupua-allow-uploads`, `kupua.crop.circularMask`, `kupua.crop.*` options (localStorage or sessionStorage as noted in each file) | Presentation and feature flags | Tab or browser | Not messaging |
| `kupua-silent-reauth-failed` | `lib/session-renewal.ts` | Time of a failed quiet renewal (localStorage) | 24 h suppression window | Shared across tabs; no session credentials or request bodies |
| History and offsets | `kupua:histSnap:*`, `kupua:imgOffset:*` | Scroll and position snapshots | Tab, LRU capped | Not messaging |

No IndexedDB and no `BroadcastChannel` exist; cross-tab coordination is `navigator.locks` only.

**Not persisted anywhere:** finished metadata saves and their receipts, retry needs, toasts, Full frame receipts after the batch finishes, label drafts, Upload form drafts and Details drafts other than single-image text, and finished metadata-edit outcomes after a reload. Crop drafts and upload descriptors are separate persisted records described above.

## 4. UI surfaces and what each shows

### 4.1 Existing surfaces

| Surface (component, mount) | Fed by | Transient or persistent |
|---|---|---|
| Field note: `FieldSaveNote` in text-in-form, Location, Usage Rights and Lease editors (`MetadataEditing.tsx`); "Saving…" glyph after 150 ms, then "Not saved", "Not confirmed" or "Partially saved" as text, plus **Retry** beside "Not confirmed" for single-image saves | `useSubmittedField` (tracked save) and `retries` | Transient: clears when the save confirms or the form is closed |
| Field signal: `FieldSignal` popover on the edit tool (text editor, editing mode and pending/derived state): glyph, "Couldn't verify the change. It may have saved.", **Retry**, Dismiss/Close | same | Transient |
| Batch arrow / source: `MetadataBatchArrow` (Details and Form, multi-image apply): glyph, popover with source state, batch issue summary, **Retry** (source), "Apply newer value", Dismiss | `saves`, `arrowSaves`, `retries` | Transient |
| Upload Form note: `MetadataSaveFeedback` (pill, Lease, Rights and Library button on the Upload Form): plain text "Not saved", "Not confirmed", "Label changes: …", "Metadata from rights: 1 not confirmed" | `latestSingle` or a tracked save | Transient. **No Retry here yet** |
| Selection save indicator: `SelectionSaveIndicator` in the status bar (desktop) or the compact bottom sheet and in Detail (`SelectedEditStatus`, `LabelEditor.tsx`): selected count, then a progress bar after 1.5 s (`n/total confirmed`), then, when finished with problems, `EditIssueDisclosure` ("2 issues": per-field counts "not saved", "not confirmed", label steps, "Reload page", up to ten per-image **Retry** buttons, "Select only these") | `panelSaves`, finished `saves`, `retries`, Full frame `extra` | Transient. Issues clear on success, a repair, or after inspection |
| Toasts (`ToastContainer`, `routes/__root.tsx`) | `addToast` callers | In-memory only; transient or non-auto-dismissing session lifespan, subject to queue eviction |
| Download notices | `image-download.ts`, `ToastContainer` | In-memory session toasts for ZIP progress and failures; skipped or failed images can be selected from a toast. No reload persistence |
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
| Collections | Toast from `CollectionActionPopup` / `RootCollectionsAdmin`; label-style steps in the panel | Toast "warning" if not observed; a refused, lost or unconfirmed create or delete is also recorded as a `collection` Activity entry (not displayed yet) | No |
| Library (archive/unarchive), Photoshoot | Inline Library buttons (Grid, Table, Detail); Photoshoot is a text-editor field (not re-read for this document) | Library on the Upload Form: `MetadataSaveFeedback`; elsewhere the issue disclosure | Recorded; Upload Form shows none |
| Upload (transfer) | `UploadProgress` rows: phase glyph, filename link, phase or error label, per-row actions | Failed, blocked, uncertain, interrupted phases; copyable server error | Check status / Dismiss per attempt (not re-read in detail for this document) |
| Upload follow-ups (filename Description, preset labels) | Follow-up rows inside the upload attempt (`reportUploadFollowups`: label, summary, pending, attention) | "Metadata: Check the image: one or more edits were not confirmed before reload."; the descriptor now also records which kind (description or labels) was not sent, in flight or unconfirmed, and why (editing off, session lost); with editing off the row stays non-attention | No |
| Full frame crops | Selection indicator `extra` (progress and per-image issues "Full frame: n not saved") | Receipt statuses incl. uncertain and unsent, reason "Reload page"; a finished batch with rejected, unsent, uncertain or never-visible crops also records one `full-frame` Activity entry (not displayed yet) | No |
| Manual crop | Editor saving state; toasts "Crop saved but not yet visible", "Could not confirm whether the crop was saved", "Grid rejected the crop", "Crop was not sent" | Crop lock after uncertainty; each of those outcomes also records one `crop` Activity entry per image (not displayed yet) | No |
| Session expiry | Quiet renewal first (nothing shown); only when it fails: `reloadRequired` on affected items, existing "Reload page" wording, fenced editors and the centred `SessionNotice`. An in-flight change refused by authentication is held for sign-in and then resent; no auth address or a different account requires reload. See [reauth.md](../../../00%20Architecture%20and%20philosophy/reauth.md) | Fence clears on verified same-account sign-in; already-halted unsent work is not resumed | n/a |
| Superseded | Counted in `metadataSaveStatus` ("1 superseded"); `observation: "superseded"` items are routine, not issues; upload follow-ups report it with `attention: false` | Wording left to the messaging rework (plan decision 14c) | n/a |

### 4.3 Surfaces that could carry planned items (not built)

| Candidate | Suited for | Notes |
|---|---|---|
| A persistent Activity panel (shell exists for upload activity and, per `gradually-growing-teeth.editing-ui-decisions.md`, a dismissible "activity panel" for Not sent previews) | All plane outcomes: finished metadata saves with receipts, retry needs, Full frame and crop outcomes, upload outcomes | Needs a store that outlives `saves` (section 5) |
| Session or persistent toast lifespan (already in the type) | Page-lifetime notices, including edits not confirmed before a reload | Session lifespan is already used by Share and Download; neither lifespan persists a toast across reload, and queue eviction still applies |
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
2. Persist open needs as entries in the shared, versioned Activity record, separate from the work journal; do not create a second retry key. Write changes using the bounded, coalesced policy in section 10; restore only after a real reload and discard copied-tab entries. A retry is a new explicit edit, not a replay of a stored request.
3. Apply the shared bounds and 24-hour expiry in sections 10 and 12.
4. Preserve unresolved outcomes and their historical session-loss cause. Derive available actions from the live session; never show a stale reload instruction because a previous session expired or a reload already happened.

Related follow-ups owned here:

- **Retry in the pill editors.** Details and selection panels already list pill needs through the panel disclosure; the Upload Form uses `MetadataSaveFeedback`, which has no Retry. Add the same `useRetryAction` there.
- **Close a need on a later confirming read.** Needs close only on retry, a later edit of the field, or dismissal. A later read that shows the value should close it; hook it where reads are accepted (`acceptImageRead`) or compare during panel render.
- **One uncertainty clock (done, 29 Nov).** The per-image `uncertainUntil` fact and `getUncertainUntil` were unused after D1 and are deleted. The retry window uses the per-item `sentAt` because it belongs to one write, not to an image. The journal records a send-time upper bound (`checkpointAt`), but resumed saves do not yet use it; restoring the retry clock remains planned above.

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
| `Toast.lifespan` `session`/`persistent` | Both avoid the transient timer. Share and Download use `session`; `persistent` has no production caller. Neither survives page unload; ordinary toasts can be evicted, while Share has its own slot |
| `reapplied` | Surfaced only as text inside `metadataSaveStatus` |
| `MetadataSave.sequence` | Read by the panel to order issues (`MetadataEditing.tsx`); otherwise ordering is by lanes and the gate |
| `UploadAttempt.presets` | Wired: kept until follow-ups are sent, so a reload can send them |
| `UploadAttempt.followupNeeds`, `submission.lostAt` | Wired (A7): wanted follow-up kinds with not-sent, in-flight or unconfirmed status and cause, in the upload descriptor; display only, no UI reads them |
| History write failure (`historyIssue`) | Wired (A8): shown through `useLocalPersistenceStore` by `UploadNotices`; clears when each failed key is stored, deleted or evicted |
| Journal storage failure | Recorded as a `recovery` entry (A12, built); no UI shows it yet |
| Manual crop, Full frame and collection outcomes | Recorded as `crop`, `full-frame` and `collection` entries at terminal points (A6, A5, A17, built in `lib/operation-issues.ts`); no UI shows them yet |
| Finished metadata save history | Not persisted and not listed anywhere; the panel shows only issues, then forgets them after inspection or success |

## 7. Message gaps (wording belongs to the messaging rework)

| Situation | Today | Gap |
|---|---|---|
| Partial bulk success (for example 5 of 10) | Progress bar then an issue disclosure with counts; no toast | A completion summary after a long bulk save |
| Rights derived value replaced a manual Byline/Credit | Field note "Not confirmed" or silent re-assert; `reapplied` only in status text | A receipt line naming the re-apply |
| Superseded edit | Counted as "n superseded"; routine | Final wording ("Superseded by your edit", plan decision 14c) |
| Journal cannot record (storage full or blocked) | Entry recorded, not displayed | Display, once the Activity UI exists |
| Session loss | Quiet renewal first; if it fails, a non-dismissible Sign in or Reload notice and fenced editors. Some per-operation lines still say "Reload page" after same-account recovery. Unsent or unconfirmed work now also records `cause: "session-lost"` and `lostAt` on its Activity entry (not displayed) | Display and context-appropriate wording remain to be designed; the page-level notice is built |
| Unconfirmed edits from before a reload | Retry needs and `batch-issue` entries are recorded (not displayed); upload follow-ups also keep per-kind needs in the descriptor | Display only |

## 8. Maintenance notes

This document owns the messaging and persistence inventory. When a store or key is added, update sections 2 to 4.

## 9. Category 2 persistence hunt (29 November 2026)

Research-agent pass (GPT-6.2 Sol, report-only, file:line cited in its report; findings below were not individually re-verified by the author of this document). The three items in section 5 are excluded. The initial per-owner record proposal is superseded by the shared Activity record in sections 10 and 11. Entries remain separate from live-work records, are kept up to 24 h in the originating tab, cleared on resolution or dismissal, restored only after a real reload, never replayed, and never hold secrets or URLs. Where storage itself fails, show a standing in-memory warning and persist only if a write succeeds.

| Id | Plane | Situation (what the user loses today) | Proposed record and surface |
|---|---|---|---|
| A1 | Metadata, labels, leases, photoshoot, Library, collection membership | Bulk edit leaves some images rejected, excluded or not sent, or partly applied; the panel shows it, but inspection hides it and the journal closing removes it | Issue record: operation/field, affected ids, outcome class, failed step names. One Activity entry with per-image detail and "Select only these" |
| A2 | Rights | Rights accepted but derived Byline/Credit/Image type not sent or rejected; receipt vanishes | Same record with separate Rights and derived outcomes; shown beside Rights |
| A3 | Rights re-assert | A derived value replaced a manual value and the re-apply did not stick (`reapplied` counts submissions, not confirmations) | Only when unresolved: image, field, last outcome |
| A4 | Edit grants | Edit refused because a grant was withdrawn | Only as an A1 refusal entry (image, field, reason); never persist grants |
| A5 | Full frame | Finished batch with rejected, unsent, uncertain or not-visible images is inspected away or evicted; journal closed | Activity entry from the Full frame owner: batch, ids, status, receipt id |
| A6 | Manual crop | Rejected, not-sent, uncertain or not-visible crop leaves only a toast and a lock; auth failure during recovery can drop the record silently | Activity entry from `crop-save-store`: image, expected crop id, outcome, frame reference. "Check image" first |
| A7 | Upload follow-ups | File appears but filename Description or preset labels were not sent; handoff interruption can leave neither; with editing off the row is non-attention | Extend the attempt descriptor with wanted follow-up kinds and per-kind status; copies display only |
| A8 | Upload history storage | A quota or storage failure leaves newer history only in the page | Standing warning via `useLocalPersistenceStore` until storage succeeds; do not write a second history |
| A9 | Selection | Reload drops unavailable ids after a one-shot count | Acknowledgement: count, time, bounded id list beside `kupua-selection` |
| A10 | Selection | Over-cap restore and failed storage writes | Derive "reduce or clear" from persisted ids; in-tab warning for a failed write |
| A11 | Session expiry | Queued items left unsent; the page-level Sign in/Reload notice cannot say which work was interrupted after sign-in | Page-level cue is built; per-operation records still need to distinguish unsent, uncertain and acknowledged outcomes and their cause |
| A12 | Journal write failure | An edit continues while its recovery record cannot be saved (the journal now reports this once through `onAbandon`; nothing shows it yet) | Standing warning: operation id, kind, count, last trustworthy checkpoint |
| A13 | Copied tab / refused claim | "Not continued here" is in memory only, and overstates what is known (Web Locks can also be unavailable) | Page-lifetime notice for an actual failed claim; no copied-tab entry |
| A14 | Recovery discarded | A real reload discards work when editing is off, the record version is incompatible, or the record is unreadable | Receipt before discard: reason, kind/count, validated ids only; shown even with editing off |
| A15 | Drafts | Unsent metadata and label text is lost on reload despite the unload guard | Built for Details single-image text only (session 4): `kupua:drafts:v1`, restored into the editor, never sent. The plan's owner was wrong: `metadata-drafts-store.ts` is the Upload form's store; Details drafts live in `DetailsDrafts` state. Label text, prepend/append, Date Taken and batch edits are not persisted |
| A16 | Crop draft | Draft write errors are swallowed; no unload warning for reload | Standing inline warning and page-lifetime entry until saved or discarded |
| A17 | Collection admin | Create/delete refused, lost response, or accepted but unverified; feedback only in the popup or a toast | Activity entry from the collection store: operation, path/name, time, outcome; "Check Browse" |
| A18 | Late disagreement | Later read disagrees with an edit | No new persistence: covered by unconfirmed receipts and retry persistence |

Excluded after review: unaddressable label, failed range selection, unavailable AI search, Share fallback and history retention (each has an immediate next step).

Ranked by severity in the original research: A1, A12, A14, A6, A7. The startup and selection corrections from that report have been incorporated into section 3. The page-level sign-in notice in A11 is now built, and so is the per-operation cause (session 3).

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
3. **Hard bounds, declared up front.** At most 200 entries; at most 256 KiB serialised; at most 500 image ids stored per entry (plus the true count); at most 2 KiB per persisted intent value. Never truncate a value: if it exceeds the bound, retain the full value in memory and warn that it cannot be restored after reload. Preserve a bounded issue receipt without the value where possible; after reload it must not offer Retry using an incomplete value. Over budget, drop the oldest resolvable entries first and keep a visible "N older items were not kept" count; never drop an entry silently.
4. **Restore off the critical path.** Only after a real reload (`continuesRecordedWork()`), after first render in an idle callback, parsed once with the zod schema; invalid data is deleted and counted, never thrown.
5. **Push, not subscribe.** Producers call a small `recordIssue` / `resolveIssue` function at their terminal points. The Activity store does not subscribe to `saves`, `fullFrameBatches`, upload batches or crop saves (their updates are frequent and large).
6. **O(1) reads for UI.** The badge count is maintained incrementally. Per-row or per-field indicators read a per-image `Set` through a selector that returns a boolean, so a Grid or Table row re-renders only when its own image enters or leaves the set. The Activity list renders lazily (virtualised past about 50 rows) and only when open.
7. **No new work in hot paths.** No new store subscriptions in `ImageGrid`, `ImageTable`, virtualizer or scroll handlers; no new reads of `sessionStorage` while scrolling; indicators use existing row memoisation.
8. **Drafts are the only high-frequency data**, so they follow a stricter rule: persist on blur, on a 1 s idle after the last change, and at `pagehide`, never per keystroke. A draft exceeding 16 KiB or the total budget stays intact in memory but is not persisted; warn that it cannot be restored after reload. Never restore a truncated draft as complete.
9. **Validation gates.** Run the unit and e2e gates for each slice in section 14. Suggest, but do not run as the agent, a jank check for scrolling a Grid with 500 open needs and the perceived-performance procedure after touching `search-store`, scheduler or read-acceptance paths.

## 11. Engineering decisions already taken (agent)

| Decision | Reason |
|---|---|
| One shared Activity issue store with a push API, persisted as one versioned key, separate from the work journal and from each plane's live-work record | The journal closes with its action; a terminal outcome has different lifetime and size rules (section 10) |
| Keep `sentAt`-based `availableAt`; persist `sentAt` so the 30 s window is measured from the original send after a reload | One clock per write; the journal's `checkpointAt` is an upper bound for it |
| Entry kinds share a header `{ id, kind, plane, createdAt, expiresAt, count, imageIds[], outcomeClass, cause? }` plus a kind-specific payload: `retry` (the `RetryNeed` fields), `batch-issue` (A1, A2), `recovery` (A12 to A14), `crop`, `full-frame`, `collection`, `upload-follow-up`, `selection` | One list and one badge across planes; each plane keeps ownership of resolution. Session cause is historical, not a reload instruction |
| Resolve = remove; dismiss = remove and remember the id for the session so a plane cannot re-open the same entry on a repeated read | Successes clear automatically (operator aim 1) |
| Persisted actions are always new explicit edits through `submit` (never a replay of a stored request); only reload-safe kinds offer Retry | Already required by decision 12 and the `safe` flag |
| Copied or history-restored tabs restore nothing actionable (consistent with the journal); upload history keeps its existing read-only copy | Avoids two tabs acting on one entry |
| Use `sessionStorage`, not `localStorage`, for the first build (see decision O3) | Same period as the journal and uploads; no cross-tab ownership problem |
| Fix the two costs in section 10.1 (retry selector and `closeRetries` scan) first | They are costs of code already committed |

## 11b. Engineering decisions for the executor (agent, 29 November 2026)

| Topic | Decision |
|---|---|
| Where the first UI goes | No new visual design. Entries render through the three existing mounts of `SelectedEditStatus` (status bar on /search, `PanelLayout` compact sheet, `ImageDetail`) inside the existing `EditIssueDisclosure` popup, with plain group headings by `plane`. Pages without those mounts show nothing in this commit; the shared per-page surface and grouping are the later UI design (O5). The executor records which persistent UI it found broken and does not fix it |
| Drafts scope (slice 7) | Details panel single-image text drafts. Correction (session 4): they are held by `DetailsDrafts` component state, not by `stores/metadata-drafts-store.ts` (the Upload form's store, left as is: it auto-saves). Excluded and recorded as follow-ups: editor-local prepend/append modes in `MetadataTextEditor`, label text drafts, Date Taken (a partial date is not a complete value), batch edits and the crop draft (which already persists in `kupua.crop.draft`) |
| Drafts record | Own key `kupua:drafts:v1` (not the activity key): per (image, field) `baseline`, `value`, `dateInstant`, `revision`, `savedAt`; at most 50 images, 16 KiB per draft, 128 KiB total; 24 h expiry. Persist full values only; warn when a draft cannot be retained |
| Drafts write policy | On blur, 1 s after the last change (idle), and at `pagehide`; never per keystroke. Restore only after a real reload, in idle after first render |
| Drafts restore behaviour | The value reappears in its field for Review/Discard. It is **never sent automatically**. If the image's current value no longer equals the stored baseline, the field shows a "changed since you started" note and the user must save explicitly |
| Measurement tooling | Receipt cost uses the existing `KUPUA_RECEIPT_SCALE=1` test; the jank check (500 open needs) and the perceived-performance run are suggested to the operator, never run by the agent (directive) |

## 12. Decisions from the operator

Operator decisions of 29-30 November 2026; these govern the plan, not authorization to implement it.

| # | Decision |
|---|---|
| O1 | Persist unresolved rejected, unsent and unconfirmed outcomes after reload, with appropriate Retry and "Select only these" actions. |
| O2 | Expire entries after 24 hours and show a count of older items not kept. |
| O3 | Keep entries tab-scoped: they do not survive closing the tab. Revisit browser-wide storage only if needed. |
| O4 | Dismiss removes an entry permanently; the normal field note may still show the problem. |
| O5 | Use one badge and list for current selection and earlier issues, with grouping by operation, message type or both. Detailed UI design is deferred; inventory the reported broken persistent UI first. |
| O6 | "Select only these" selects at most the first 500 stored ids; show the true count and how many are not listed. |
| O7 | Retry after reload only for safe kinds: overwrite, keyword and label add/remove, Location, and lease removal/replace. Never retry append, prepend or lease add. Retry rereads and merges. |
| O8 | Record unsent work per operation so it can be reviewed and redone after session recovery; keep historical cause separate from current actions (section 16). |
| O9 | Show discarded recovery work according to the classification below; persist a receipt only for unsafe or unknown outcomes. |
| O10 | Restore Details panel drafts with Review/Discard in the same commit, as slice 7; separate key and write policy in section 11b. |
| O11 | Standardise existing messages while wiring; detailed wording and Retry placement remain for the messaging rework (section 17). |

### 12.2 O9 by example: when does a discard need to be remembered?

Example: you change Credit on three images (A, B, C), the editor starts saving, and you reload the page while editing is switched off (or after an upgrade makes the old record unreadable). Today the recorded work is deleted and, apart from a `recovery` entry for the unsafe rows (built in slice 3, not displayed yet), nothing is said. The treatment below is built except the transient notice; it depends on what the journal proves about each image:

| What the record shows | Example | Class | Treatment |
|---|---|---|---|
| Every image finished and was confirmed (`done`, observed) | A, B, C all saved and visible | **Safe: same as a success** | Nothing; discard silently |
| Every unfinished image provably never left the browser (`unsent`) | A confirmed; B, C were still queued | **Safe to discard, but the edit was not applied** | Nothing recorded or shown. The transient "2 edits were not sent before the reload" toast planned here is dropped (operator, 30 November, session 2): nothing to verify, so no entry |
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
  payload?: unknown;                      // kind-specific; complete retry intent only, or an issue without Retry
};
// recordIssue(entry), resolveIssue(id), dismissIssue(id), useActivityBadge(), useActivityEntries(), useImageHasIssue(imageId)
```

Persistence: `kupua:activity:v1`, `{ v: 1, entries: ActivityEntry[], dropped: number }`, restored only after a real reload and only if editing is enabled for actions (entries about recovery still show when editing is off, decision O9).

## 14. Build slices and validation

**One commit for all slices, 0 to 7 (operator, 29 November 2026).** Drafts (O10), first deferred, were brought in on the same day and are slice 7. Run the required unit and e2e gates as each slice finishes, and the full unit and e2e suites at the end before asking to commit. Suggest the performance checks to the operator; do not run them as the agent. Because one commit makes a regression harder to bisect, each slice must keep the tree green when it is finished.

| Slice | Content | Gate |
|---|---|---|
| 0 | Performance fixes in section 10.1 (retry selector, `closeRetries` index); pass the journal's `checkpointAt` (send-time upper bound) into resumed saves; use the existing receipt-cost measurements (section 15), measure any remaining question, and fix only if justified | Unit and e2e |
| 1 | `activity-issues` store and persistence adapter (bounds, idle restore, copied-tab rule); retry needs persisted; one badge combining current and earlier issues (O5, UI details deferred) | Unit with storage stubs and fake timers; e2e reload journey; suggest an operator-run jank check with 500 open needs |
| 2 | A1 and A2: terminal batch issues recorded at save finish | Unit and e2e |
| 3 | A12 to A14 and A13: recovery failures and discards visible, using the O9 classes | Unit; one reload journey with editing off |
| 4 | Crops, Full frame, collection admin (A6, A5, A17) | Unit and e2e |
| 5 | Upload follow-ups and storage warnings (A7, A8) | Unit and e2e |
| 6 | Session expiry per operation (O8) with `cause` and the per-operation record. **Re-authentication itself and its seams are already built** (30 November 2026, see section 16 and [reauth.md](../../../00%20Architecture%20and%20philosophy/reauth.md)): the loss snapshot (`getGridSessionLoss`: `lostAt`, `status`) and the "restored" notification (`subscribeGridSessionRestoration`) exist; what remains is recording `cause`, `lostAt` and `sentAt` on the operation record at the owner's terminal transition, and the "review and submit a new edit" path for work that was never sent | Unit and e2e |
| 7 | Details panel drafts (A15, O10), scope and write policy in section 11b | Unit and e2e reload journey; typing latency check |

Slice 1 is the smallest that proves persistence end to end; slices 2 onward only add producers.

**Revised order (operator and agent, 30 November 2026), superseding "one commit for all slices".** One commit per session; every commit keeps the tree green and runs only the relevant tests, with the full suites before a risky commit.

| Session | Content | Status |
|---|---|---|
| 1 | Slices 0, 1, 2 and the download producer | Built in `lib/activity-issues.ts` (store, one key, bounds, idle restore after reload), the metadata editor (retry needs persisted and restored under negative synthetic save ids, `batch-issue` entries at save finish, resumed send time from `checkpointAt`) and `image-download.ts`. No UI reads the entries yet |
| 2 | Slice 3 (A12 to A14, A13 recovery failures and discards, O9 classes), then slice 4 (A6, A5, A17 crops, Full frame, collections) | Slice 3 built in `lib/recovery-issues.ts` (journal write failures, discards classified by O9, unreadable counts, Web Locks missing), cold-reviewed and committed. Slice 4 built in `lib/operation-issues.ts` and cold-reviewed (crop saves and recovery, finished Full frame batches, collection create and delete); nothing displays the entries |
| 3 | Slices 5 and 6 (upload follow-ups and storage warnings; session-loss cause per operation) | Built: `followupNeeds` and `submission.lostAt` in the upload descriptor, the history warning that now clears, and `cause`/`lostAt` on metadata, crop, Full frame and collection entries (`sessionCause` in `lib/operation-issues.ts`, `getLastGridSessionLoss`). Cold-reviewed; nothing displays the data. Silent renewal plus resend records nothing |
| 4 | Slice 7 (Details drafts) | Built in `lib/details-draft-persistence.ts` and `MetadataTextEditor`; see "Decisions from session 4". Cold-reviewed; the display UI is still to be designed |

Decisions from session 1: downloads and a future deletion owner are producers like the others, and `plane` and `kind` are open strings. Success never records an entry. Reload restore skips any need whose field was edited since the page loaded, and recomputes `safe` from the intent rather than trusting the stored flag. Known gaps: nothing displays stored entries (the disclosure joins on live saves); a `batch-issue` entry clears only on dismissal or the 24-hour expiry, not on a later successful edit; an entry that expires does not close the editor's open need; an all-excluded save records a count with no selectable ids; restore does not enforce the size bounds on stored entries.

Decisions from session 2 (slice 3, built in `lib/recovery-issues.ts`): a failed Web Lock claim records an entry only when Web Locks are missing, because when another tab holds the work that tab owns the outcome. Nothing is recorded for a non-reload discard (a copied tab cannot be told from a same-tab navigation that unloaded in-flight work, so that case stays unreported). Ids, field names and record ids that do not look like identifiers are counted, never listed. After a reload the Activity store merges what is stored before its first write (`expectRestore`), and discard receipts are recorded at startup rather than at idle, so an early write or a second reload cannot lose them. `lastCheckpointAt` is the last write that succeeded. Known gaps: nothing displays `recovery` entries; one does not clear when its work later finishes; a Full frame batch refused because another batch is active is classified but its journal is still closed; there is no jank or perceived-performance run for this slice (suggested to the operator, not run).

Decisions from session 2 (slice 4, built in `lib/operation-issues.ts`): the receipts are recorded by the owners at terminal points, never by subscription. Manual crops record rejected, not-sent, uncertain and not-visible outcomes, one open entry per image (`crop:<imageId>`); a later successful crop of that image, live or recovered, clears it. The recovery paths record too (a refused recovery read, the give-up at the deadline, a stored save older than the resume window), but only when the navigation is a reload: a copied tab did not submit the crop. A Full frame batch records one entry when it ends, listing rejected, unsent, uncertain and acknowledged-but-never-seen images; skipped, saved and unchanged images, and a second batch refused while one is active, record nothing. A collection create or delete records rejected, uncertain and accepted-but-unconfirmed outcomes with `sentAt`; refusals before anything was sent (permission, a changed tree) record nothing, since there is nothing to check. Collection path segments are kept only when each is at most 100 printable characters; otherwise only the depth is kept. A resolve or dismiss that arrives before the idle restore now sticks: the stored copy is not brought back. Corrections to section 9: "not-visible" is not a Full frame receipt status, it is an `acknowledged` receipt still unseen when the batch ends; and the collection receipt belongs to `lib/collection-tree-command.ts`, not `collection-store.ts`. Declined: a stricter URL filter on collection names (they are shared taxonomy labels typed by the user, already shown in toasts, and not credentials) and collision-proof ids (batches and collection writes are serialised and take far longer than a millisecond). Known gaps: nothing displays these entries; crop and Full frame entries do not clear when the affected image is later cropped by another route (Full frame batch entries clear only on dismissal or the 24-hour expiry); a collection entry does not clear when a later change succeeds; a crop whose stored lock lapses across a reload records nothing new (its original terminal entry stands); the `session-lost` cause is not yet set on these entries (slice 6).

Decisions from session 3 (slices 5 and 6): `lib/operation-issues.ts` owns `sessionCause(outcome, since, status)`, fed by `getLastGridSessionLoss()` (the latest loss survives restoration; `getGridSessionLoss()` does not). A cause is recorded only for work that ended unsent, uncertain or not visible after the loss began, or refused with an explicit 401 or 419; quiet renewal never latches a loss, so resent work records nothing. Metadata `batch-issue` entries read `reloadRequired` (and 401/419 statuses) only to set the cause and take `lostAt` from the last loss; they now also cover a single image the loss left unsent or refused (operator, 30 November). Downloads got no cause: they never observe the session (signed URLs), so attribution would be a guess; ask before adding one. Upload transfers and follow-ups stay in the upload descriptor, not in Activity (operator, 30 November): that store already persists, dismisses and surfaces them, and a second copy would disagree after one was dismissed. A7 is `followupNeeds` per attempt (description, labels; not-sent, in flight, unconfirmed; editing-off or session-lost) plus `submission.lostAt`; text, attention rules and the generic "Check the image" flag are unchanged, and with editing off the row stays quiet. The in-flight need carries no count so label progress does not rewrite the descriptor. A8 was mostly built (`batchIssues` for batch writes, with a toast and console line); the gap was `historyIssue`, which never cleared. It now clears when every failed key is stored, deleted or evicted. Declined: a separate "review and submit a new edit" function (the entry keeps ids and count for the O6 button), automatic resend of unsent work after sign-in (see the operator decision in section 16), and making `saveUploadBatch` budget accounting incremental (it still scans keys, unchanged; nothing was added to it). Known gaps: nothing displays any of this; the upload attempt's session cause is inferred from a loss during the transfer, not from the failing request, so a refusal for another reason during an unrelated loss can carry it; a metadata `batch-issue` can take `lostAt` from the last loss even when the explicit flag came from an older loss (the flag is the cause, the time is best effort); a Full frame entry mixing a session refusal with other failures carries one cause for the whole batch.

Decisions from session 4 (slice 7, `lib/details-draft-persistence.ts`): the plan's owner was wrong (sections 9 and 11b corrected). `metadata-drafts-store.ts` serves the Upload form, which auto-saves 600 ms after typing, so its drafts linger only while a save is pending or failed; Details drafts are `DetailsDrafts` component entries. Operator decision: build for Details only, leave the Upload form store alone (it also holds the displayed pending value, so it is not just a deauth aid; removing it is a separate redesign). Restore reopens the single-image editor with the text, unfocused and never committed; it only happens after a real reload and in idle, and a copied tab deletes its copy of the key. The system KNOWS when the image changed under a restored draft: `changedSince` (state) and a `data-changed-since` attribute on the form record that the stored baseline differs from the current value; nothing is displayed, and the user must commit explicitly (operator, option 1). A stored value the image already holds is deleted. Limits count UTF-8 bytes; a draft that cannot be stored is flagged `unrestorable` and no older copy is left to restore. Declined: prepend/append, labels, Date Taken, batch edits, the crop draft; A16 was not touched. Known gaps: nothing displays `changedSince` or `unrestorable`; a save confirmed after the editor unmounted does not clear its stored draft; a draft for an image that is never opened again waits until expiry (24 h) and opens its editor on the next visit to that image after a reload.

## 15. Receipt rebuild cost for very large saves

The unbounded `runSave` progress path repeatedly rebuilds accumulated receipts for large non-scalar saves; grouped and large scalar saves already have a bounded path. Existing measurements and their limits are in "Editing Baseline: M1-M5 and New Cases" in [editing-performance-evidence.md](2026-12-20-editing-performance-overview.md); the related code finding is P3 in [editing-cost-ledger.md](../2026-11-23-editing-audit/editing-cost-ledger.md). Receipt cost alone has not been measured in a real browser.

For slice 0, use that evidence and measure only an unanswered question before changing publication. A possible generic fix is bounded progress with full items retained for the finished receipt, not a separate Activity projection. First inventory readers of unfinished `save.items`, including pending pills, derived Rights and label steps; preserve their behavior and decide whether counts-only live display is acceptable for large non-scalar saves. Use the existing `KUPUA_RECEIPT_SCALE=1` test for progress counts and final receipts. Selection hydration and range walks are separate, out-of-scope costs.

## 16. Re-authentication and Activity (O8)

Kupua's quiet renewal and interactive same-account recovery are built. Authentication-refused changes can be held and resent after recovery; work halted before it started remains unsent. The [reauthentication guide](../../../00%20Architecture%20and%20philosophy/reauth.md) owns the protocol, fallback behavior and known limits. The existing session-loss snapshot and restoration notification provide the inputs for slice 6 (built in session 3); nothing displays the records yet.

Rules for the Activity work to coexist with the built reauth:

1. Store the **cause** (`session-lost`), `lostAt` (observation time) and optional raw status/source; never `reloadRequired` as a persisted discriminator or as current truth. Keep real issues visible and actionable, but never tell the user to reload because of a past session loss or an already completed reload. Derive available actions, including sign-in when needed, from the live auth state; the existing global notice handles cases where the session cannot be restored.
2. Keep three clocks distinct: `sentAt`, `lostAt` and the entry's `createdAt`. Keep delivery outcome (never sent, rejected, uncertain, acknowledged, partial or per-step) separate from the cause. Preserve per-step distinctions such as Rights accepted but derived write not sent.
3. The entry is a receipt, not a request: no cookies, signed URLs, cached grants or serialised request bodies, and no assumption that the next signed-in user is the same person.
4. Keep the entry after a successful sign-in until the user resolves it, dismisses it, or it expires; restored access changes which actions are offered, not what happened.
5. Capture at the owner's terminal transition before the journal closes, bounded and coalesced (section 10); Activity does not subscribe to every progress update.
6. Do not require an iframe, popup, redirect or reload to see unresolved Activity issues; reload restoration remains subject to section 10.

**Operator decision (30 November 2026, session 3): unsent work is recorded, not resumed.** After a same-account sign-in, only requests that were already in flight and refused are resent (held changes, reauth.md). Work that had not started when the session was lost (later chunks of a bulk edit, queued edits, fenced editors) is marked "not sent" and is NOT resent automatically; the entry keeps its ids and count so the user can select them (O6) and re-apply the edit by hand. Reason: queued work was built from reads taken before the loss and could overwrite another user's or tab's later change, and the account may differ. If this should change, the place is the queue's halt path (`subscribeGridSessionInvalidation` in `metadata-editor-store.ts`, `notSent(..., "reload-required")` in `runSave`, and the Full frame equivalent), plus resuming from the restoration notification; entries would then resolve on that resend. No separate "review" function was built: the entry's ids and count are the path.

Slice 6 used the built loss snapshot (`getLastGridSessionLoss`). The "review and submit a new edit" path is the stored ids and count of the entry plus the user re-applying the edit through the normal editor under fresh grants, without resuming halted items; no separate function was built. Uncertain items use the Retry rules.

## 17. Standardising messages while wiring (O11)

Rule: all text produced by Activity entries, and every existing message the wiring touches, comes from one module (proposed `lib/activity-messages.ts`: state labels, outcome sentences, group titles, action labels). Wording is not redesigned in this work; strings are moved and deduplicated, and where the same fact is said two ways the more complete form is kept and the other is recorded in the changelog. Inconsistencies already visible (to be reconciled as touched): "Not saved" and "not saved" and "Not sent" (field note, disclosure, upload rows); "Not confirmed" versus "Couldn't verify the change. It may have saved."; "Reload page" versus "Reload before saving again."; the crop toasts; `metadataSaveStatus` sentences versus panel lines. The messaging rework later changes wording in one place.

## Uploads: Activity and interruption questions

These observations and questions are for the later Activity UI wiring, not
authorization to implement it. The operator's existing decision in section 14
keeps upload transfers and automatic follow-ups in the upload descriptor rather
than creating a second Activity record with independent dismissal.

- **Progress, history and issues are separate.** Summarise clean completions
  once per round; keep the images in batch history, not in a list of problems.
  A confirmed image is not a problem just because its transfer receipt is
  uncertain. Show verified missing metadata as the actionable issue instead.
  One underlying problem should have one owner and one dismissal: reconcile
  upload-origin metadata retry records with the upload record, and clear a
  restored warning when recovery proves the edit landed. A stale warning must
  not indefinitely protect a whole batch from history culling.
- **Reload recovery presentation (2 December):** after reloading the old local
  3,000-file batch into the KUP-062 fix, 1,168 previously unconfirmed attempts
  automatically rechecked and Activity eventually showed 1,168 completed. The
  operator observed messages changing rapidly and wants this flow addressed in
  later Activity work. Recovery is read-only and does not authorize filename
  edits; completion is not proof that missing Descriptions were repaired. The
  messaging observation was not captured frame by frame.
- **Storage warnings belong to the affected batch.** While history cannot be
  saved, keep the reload consequence visible, not just in a toast. After reload,
  distinguish an unknown outcome with no usable ID from a file proven never
  sent by this attempt. Do not treat filenames as
  identities. Live automatic metadata does not depend on history saving.
- **Stale receipt can undo a later edit (KUP-063).** A synthetic browser fixture
  saved an accepted receipt, refused later descriptor writes, and let the live
  upload apply its preset label. A separate explicit fixture DELETE removed the
  label; on reload the stale receipt caused a second label POST and restored
  it. The fixture independently checked the label after each step; there was
  one transfer and no Description write. This is a controlled reproduction,
  not incidence evidence. The repair leaves live labeling alone and makes
  reload recovery read-only. It cannot treat the absence of a label as proof
  it was never applied. An upload that becomes visible only after reload may
  need manual metadata review; do not create an issue solely from stale intent.
- **Large Upload recovery ([KUP-063](../../../bug-backlog.md#kup-063), 1 December, local run):** a 3,480-file
  hosted batch exceeded the 2 MiB local descriptor budget while transfers
  continued. At 607 seconds all 3,480 storage PUTs had returned 200, but the
  retained descriptor had status IDs for only 2,992 of the 3,480 attempts whose
  IDs were known in memory. The other 488 were still processing in the mounted
  store. Reload was deliberately not performed: the older descriptor implies
  those IDs would not be available for per-item recheck, but this was not a
  reload reproduction. The storage boundary records an issue and the current
  notice emits an `Upload history saving error` toast; assess whether the
  consequence and a durable warning are sufficiently clear during a long batch.
  Do not silently discard other active records or treat a missing saved ID as
  proof that no transfer occurred.
- **Large Upload observation deadline ([KUP-062](../../../bug-backlog.md#kup-062), same run):** many accepted transfers
  became uncertain after the five-minute observation window. A first sample
  of 43 uncertain images was already indexed with no filename Description;
  ten sampled loader statuses were COMPLETED. Later, an evenly spaced sample
  of 200 uncertain attempts had 145 indexed, again with no filename Description
  on those 145. One actual Activity `Check again` remained pending for at least
  15 seconds, later completed, and an independent read matched its filename
  Description. After indexing caught up, independent mgets returned all 3,500
  submitted images: all 2,528 uncertain large-batch images had no Description,
  while the 20 pilot and 952 completed large-batch images matched their filename
  Descriptions. No upload was replayed; the other uncertain attempts were not
  rechecked. Differentiate accepted transfer, indexing, pending automatic
  metadata and uncertain outcomes, and retain safe per-item recovery. This is
  one instrumented local run, not a natural failure-rate estimate.
- **Later Activity UI: batch recheck for unconfirmed uploads.** Offer one
  explicit `Check N unconfirmed uploads` action per batch, rather than making
  users recheck each row. Include only eligible accepted transfers with known
  status IDs; keep per-item recheck available. Pace reads across the whole
  recheck so fresh uploads still get timely checks. Explain that files are
  never resent and that verified images may receive pending filename and preset
  metadata through the existing readiness, permission and batch-ownership
  checks. IDs missing from saved history are a separate KUP-063 recovery issue.
- **Details partial-rejection control (1 December):** on Search, a Title edit
  targeted three selected images. A browser probe returned a synthetic HTTP 422
  without dispatching one metadata PUT; the other two PUTs returned 200.
  Independent reads showed the rejected image unchanged and both peers updated.
  The selection disclosure correctly said `Title: 1 not saved`, and `Select
  only this image` selected the rejected image. The field signal instead said
  `Title not confirmed` and `Couldn't verify the change. It may have saved.`
  [The submitted-field state](../../../../../src/components/MetadataEditing.tsx#L68)
  tests whether every item is not saved, including successful peers, so a mixed
  successful/rejected batch falls through to not confirmed. Reconcile the
  surfaces in the messaging work while retaining genuinely uncertain outcomes.
  This is a controlled response, not evidence of a natural rejection rate.
- **Details Rights supersession (1 December):** on three selected local images,
  submit GNM Photography Rights, then submit an explicit Byline at the first
  Rights PUT acknowledgement. All three Rights PUTs and derived metadata POSTs
  returned 200; the Byline was re-applied after the derived writes. Independent
  reads matched the submitted Rights and the later Byline on all three images,
  with checked unrelated metadata unchanged. The mounted editor's finished
  Rights receipt recorded all three items `superseded`, with derived writes
  acknowledged and three re-applications; the later Byline and re-applications
  were observed. Nevertheless, the Rights form said `Not confirmed`, and the
  selection disclosure said `Category: 3 not confirmed`. The
  [field success check](../../../../../src/components/MetadataEditing.tsx#L68) and
  [selection issue aggregation](../../../../../src/components/MetadataEditing.tsx#L365)
  treat these superseded observations as issues. Keep genuinely unconfirmed
  Rights or derived writes visible, but do not report routine supersession as
  a failure. The Byline and creator values used were concatenated by the browser
  input driver; the comparison is against the actual submitted values.
- **Incomplete selection after recovery (1 December):** after a controlled
  interrupted append, Details showed `Empty` field placeholders and disabled
  editing while only two of three selected images were cached. Independent
  reads showed all three images and nonempty Descriptions. Distinguish unknown
  selection metadata from genuinely empty fields; the underlying recovery and
  hydration investigation, including its clean-reload control, is [KUP-061](../../../bug-backlog.md#kup-061).
- Automatic filename descriptions and preset labels use the metadata editor
  ([submission](../../../../../src/main.tsx)), while their upload attempt also records
  follow-up needs. An unconfirmed automatic save can create a metadata retry
  entry through the generic [recorders](../../../../../src/stores/metadata-editor-store.ts)
  and a need in the upload descriptor. Whether wiring both surfaces would show
  a duplicate is unverified: trace presentation, resolution and dismissal before
  choosing a filter, and do not remove a needed retry action to hide a message.
- A manual batch edit made on Upload is distinct from an automatic follow-up;
  ensure its unresolved metadata outcomes remain available in the shared UI.
- **Manual batch response loss (1 December):** in the local Vite Upload form,
  the real Description arrow targeted two other images. A probe converted one
  real HTTP 200 response into a transport error after the server replied; the
  other write returned 200 normally. Both values were subsequently observed by
  the app and independently read back, with other effective metadata unchanged.
  The arrow nevertheless said `Description edit needs attention` and its
  disclosure said `Description not confirmed on 1 other image`, with Dismiss
  only. Reload removed the warning; both displayed values remained correct. No
  write was repeated. This was a controlled lost response, not a natural outage.
  [The form success check](../../../../../src/components/MetadataEditing.tsx#L255)
  treats an unknown write as unsuccessful even when observed, whereas
  [retry recording](../../../../../src/stores/metadata-editor-store.ts#L727) skips an
  observed item. Reconcile these states without presenting an obsolete issue
  after the system establishes success. A matching later value alone is not an
  acknowledgement of the original write; retain genuinely unresolved outcomes.
- **Manual batch preflight failure (1 December):** after a normal source Byline
  save, a synthetic failed read stopped the real arrow before either peer write.
  The form showed `Byline not saved on 2 other images`, with Dismiss only;
  independent reads found both peers unchanged. The receipt and stored Activity
  entry classified both as `not-sent`, but after reload the Upload form showed
  no notice although the entry remained stored and neither peer had the value.
  The [preflight failure path](../../../../../src/stores/metadata-editor-store.ts#L888)
  marks work not started; the [issue summary](../../../../../src/components/EditIssueDisclosure.tsx#L7)
  groups it as not saved. The planned Activity UI should expose unresolved
  not-sent work and an explicit review path, without automatically submitting it.
- **Later success must not resurface the old issue (1 December):** after the
  preceding preflight failure, a user-driven arrow action submitted a fresh
  Byline edit for the two known-unsent peers. Both writes returned 200, the app
  observed both, independent reads matched both values, and other effective
  metadata was unchanged. The original two-image `not-sent` Activity entry
  remained in session storage even after another reload, although the Upload
  form no longer showed an issue. The current
  [retry cleanup](../../../../../src/stores/metadata-editor-store.ts#L717) resolves retry
  entries, while [batch-issue recording](../../../../../src/stores/metadata-editor-store.ts#L753)
  has no corresponding success resolution. Do not surface that stale entry
  when wiring Activity. A partial later success must not erase unresolved
  peers; preserve the distinction between confirmed, unresolved and never-sent
  work, and do not replay uncertain edits.
- **Manual batch unresolved response (1 December):** for a separate Title
  edit, a probe rejected one peer request before dispatch while the other peer
  wrote normally. The app could not know whether the failed request landed and
  classified it as unknown; independent reads showed one changed peer and one
  unchanged peer. The arrow displayed `Title not confirmed on 1 other image`
  with Dismiss only. A retry need was stored, but after reload the Upload screen
  showed no notice or action while one peer still lacked the value. No uncertain
  edit was repeated. This is a controlled transport failure, not a claim about
  natural incidence. Surface genuinely unresolved work in the planned Activity
  UI; clear it on established success rather than resurfacing stale notices.
- After interruption or reload, distinguish files not sent, transfers with an
  unknown outcome, accepted images still being processed, and images whose
  automatic metadata was not sent or not confirmed. Do not advise resubmission
  of an uncertain upload without first checking what can be checked. Selected
  file bytes are not retained across reload; accepted uploads can resume status
  reads under the existing ownership rules, not their byte transfer.
- **Observed reload gap (1 December):** with one acknowledged storage PUT held
  from the app and two files still waiting, a reload showed all three as needing
  attention. The two known-waiting files said `Not confirmed` without telling
  the user they had not been sent; the first had `Check again`. That read found
  the first image and correctly retained `transfer not confirmed`, but its
  filename Description was absent and no follow-up need or metadata warning
  appeared. The [controlled witness](editing-performance-evidence.md#upload-reload-held-storage-response-1-december)
  includes the independent reads and limits. Investigate truthful classification
  and an actionable missing-follow-up notice without replaying an uncertain
  upload or automatically overwriting metadata.
- **Large-file repeat (1 December):** a fresh synthetic 51,313,987-byte,
  12,288 x 8,192 JPEG's storage PUT returned 200 after 1,438 ms; its response
  was held while two distinct 9.3 MB siblings remained waiting, then the test
  tab reloaded. All three needed attention; the never-sent siblings again said
  `Not confirmed` without reselect guidance. The first image was independently
  indexed with the expected dimensions and byte-identical original, but no
  Description. One explicit `Check again` found it and correctly showed `Image
  available; transfer not confirmed`; the Description remained absent without
  a missing-follow-up warning. The observer recorded no post-reload transfer or
  metadata PUT, only the explicit status check. The active local nginx loader
  and storage limits were 512 MiB. This is a held-response local control, not
  an interrupted byte transfer or production-capacity measurement.
- **Ownership:** the missing filename follow-up after a verified recheck is the
  separate correctness/recovery issue [KUP-064](../../../bug-backlog.md#kup-064). This
  Upload Activity section owns the missing warning, truthful classification
  and reselect guidance; its design must preserve uncertain outcomes and must
  not automatically replay transfers or edits.
- **Huge TIFF repeat (1 December):** a fresh 450,036,702-byte uncompressed
  synthetic TIFF, 12,288 x 12,208 pixels, had its acknowledged storage response
  held across reload while two fresh small JPEGs remained waiting. The storage
  PUT returned 200 after 6,715 ms. The TIFF became indexed with matching
  dimensions and a byte-identical original, but no Description; both siblings
  remained absent. The two known-unsent siblings again said `Not confirmed`
  without reselect guidance. An explicit `Check again` reported the TIFF
  available but its transfer unconfirmed, with no missing-Description warning;
  no post-reload transfer or metadata PUT occurred. This solid-color synthetic
  TIFF is not a representative layered editorial file; the held-response test
  does not establish interruption during byte transfer or production capacity.
- **Partial-transfer reload (1 December):** in a fresh hosted v2 tab, three
  distinct synthetic JPEG hashes were absent before submission. A scoped XHR
  replacement for the first signed storage PUT, with slow-network emulation,
  reported 65,536 of 51,314,020 bytes uploaded, no response and an unfinished
  request when reload was requested; pagehide and XHR abort followed. This is
  browser-reported progress, not proof of bytes received by storage, and XHR
  is an intervention rather than the application's ordinary fetch transport.
  The operator confirmed a reload dialog during the trial. The restored v2
  descriptor recorded an uncertain transfer with a status ID and two waiting
  siblings without submission receipts. Activity showed only `Check again` for
  the first, with no explanatory status text, and `Not confirmed` without
  reselect guidance for each sibling. Independent local reads found all three
  absent from the index, with the first loader status `PREPARED` and both
  siblings' statuses absent. No file was manually resubmitted. The intended early
  post-reload write recorder did not initialize; resource timing showed no
  storage fetch/XHR entries after reload and a later guard observed no transfer,
  queued-status or metadata write attempts, but these do not prove complete
  early post-reload write accounting. No Activity recheck was started because
  the known `PREPARED` state would initiate up to five minutes of polling.
  The probe, guard and emulation were removed and the disposable tab closed.
- **Investigate-and-fix handoff:** a candidate is to record, at pagehide, the
  fact that a locally queued file was still waiting and had not been dispatched;
  only that evidence supports telling the user to reselect it. Old descriptors,
  missing identities, preparing/in-flight attempts, crashes and failed storage
  writes must remain conservative. A direct upload can be in flight without an
  identity. Separately, preserve evidence that automatic follow-ups never began
  for an uncertain transfer, and on an explicit visibility recheck report the
  still-needed Description or labels without sending either automatically.
  Check accepted sibling uploads, copied tabs, later reloads and pre-existing
  Descriptions before choosing implementation. This is a proposed direction,
  not a built fix or a reason to create duplicate shared Activity entries.
- Session renewal applies to eligible Grid requests and metadata edits, not an
  already-dispatched signed storage transfer. Check the user-visible outcome of
  a refused upload step and of a follow-up during session loss, including after
  sign-in. Keep the historical cause separate from current sign-in state; the
  upload descriptor's inferred session cause is not always definitive.
- For an interrupted upload during sign-in recovery, check that the shared
  Activity UI identifies which files remain in progress, were never sent, were
  refused or remain uncertain, and which automatic metadata still needs review.
  A restored session must not erase an unresolved outcome or imply that a
  merely acknowledged transfer is already visible and correct. These are
  questions for the existing upload record, not a second Activity copy.
- **Observed sign-in wording (1 December):** in a controlled preparation
  refusal, the session notice offered Sign in and correctly held the change,
  but Upload also said `Reload after signing in` and its activity control was
  unavailable. Simulated same-account restoration completed the held upload,
  two waiting uploads and all three descriptions without a reload. The
  [witness](editing-performance-evidence.md#upload-sign-in-recovery-held-preparation-1-december)
  did not simulate an actual provider or a refused metadata edit. Correct the
  stale reload instruction in the messaging work while preserving genuine
  permission-unavailable handling and access to relevant ongoing work.
- **Observed metadata overlap (1 December):** when one automatic Description
  was held for simulated sign-in, a later Description was halted and recorded
  as `not-sent`; it was not replayed on restoration. Activity reported metadata
  needing attention but its detail said `not saved`, not specifically `not
  sent`. A third image whose storage response arrived during the loss required
  `Check again`; that read then allowed its automatic Description to complete.
  Independent reads verified these distinct outcomes. The
  [controlled witness](editing-performance-evidence.md#upload-sign-in-recovery-metadata-and-storage-overlap-1-december)
  explains the artificial holds. The messaging work should preserve the
  difference between halted, uncertain and acknowledged work and offer a
  suitable explicit next step without automatically replaying halted edits.
- **Not-sent handoff:** the upload descriptor already owns the typed
  `followupNeeds` outcome and session-loss cause; the live row currently prints
  a generic save summary instead. In the planned messaging work, use the typed
  facts to explain that the Description was not sent and let the user open the
  image to review and edit it. Keep rejection and unconfirmed outcomes distinct,
  leave editing-disabled follow-ups quiet, and preserve one upload notice and
  its existing dismissal. Source inspection indicates that reload currently
  reconstructs a generic warning; the controlled overlap did not test reload
  or dismissal. No automatic resend or separate shared Activity entry follows.
- **Sign-in wording handoff:** the investigate-and-fix review proposes a paused
  Upload message only while interactive same-account sign-in is available or
  underway, with a neutral permission-unavailable fallback otherwise. The
  existing session notice remains responsible for Sign in or Reload; denied,
  disabled and non-session failures must remain distinct. The hidden activity
  panel is a separate issue: exposing its actions while permissions are unknown
  needs the planned Activity design, not a relaxation of upload access checks.
- **If batched preparation is considered later:** the loader's combined request
  can fail without individual failure receipts even after one status write has
  succeeded. Any future Activity design must distinguish affected files and
  uncertain versus known-unsent outcomes without suggesting an unsafe replay.
  No batching change is selected; the performance evidence and failure trade-off
  are in [the transfer-stage witness](editing-performance-evidence.md#upload-transfer-stage-witness-1-december).
- The descriptor already records per-kind follow-up needs and session-loss
  details, but these are not yet displayed as such. Check that the future UI
  offers an appropriate next action without presenting acknowledgement as
  observed or independently verified success.

## 18. Prompt for the fresh executor

Draft prompt for a future session. The recorded decisions do not themselves authorize implementation or a commit; the executor must confirm authorization and stop when a premise turns out wrong.

```text
You are a FRESH executor agent on Kupua (kupua/ in the grid monorepo). Task: build section 14 of
kupua/exploration/docs/editing-activity-ui-and-journal.md (slices 0 to 7, ONE working-tree batch, ONE commit that
the operator authorises at the end). The recorded decisions are in sections 11, 11b, 12, 16 and 17 of that
document. Confirm implementation authorization before building; the planning baseline is not that authorization.

Follow every directive in .github/copilot-instructions.md. In particular: the repository is public (never write
secrets, cookies, signed URLs, real user emails); write only inside kupua/; never commit without asking me first and
never push; stage with `git add kupua/` from the repository root; run tests exactly as the directive table says
(foreground, `set -o pipefail; npm --prefix kupua test 2>&1 | tee "$TMPDIR/kupua-test-output.txt"` and the same with
`run test:e2e`; never `cd kupua`); keep kupua/exploration/docs/worklog-current.md as your session log and reset it
to its scaffold before staging. Fresh-agent protocol: say hi, read the worklog, state your context, ask what else to
read (expect a short confirmation), and do not edit code until I confirm.

## Reading list (in order)
1. kupua/exploration/docs/editing-activity-ui-and-journal.md: ALL of it. Section 9 summarises a research-agent
  report whose findings were NOT individually verified: re-verify any claim you rely on against the code;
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
index), pass the journal's `checkpointAt` into resumed saves, and use the existing receipt-cost measurements (section
15), measuring any remaining question before changing anything; fix runSave's publication only if justified.
Slice 1 is the persistence adapter and store; later slices only add producers. Run each slice's required unit and
e2e gates, then the full unit and e2e suites at the end; ask me before committing.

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
- Persist full draft and retry values only, never truncated values. Warn when a value cannot be restored; an
  issue-only receipt must not offer Retry with incomplete intent. Do not show stale reload instructions for a
  past session loss; preserve real issues and derive actions from the live session.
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
