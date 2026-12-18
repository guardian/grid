# Editing code assessment: reuse, adapt, rewrite or delete (29 November 2026)

> **Archived 12 December 2026: implementation completed at selected scope.** See the [queue design](2026-12-consolidation/editing-queue-design.md) for as-built decisions.

Status: **planning assessment; implemented 29 November 2026 except where [editing-supersede-plan.md](editing-supersede-plan.md#implementation-status-29-november-2026) records a deviation (notably the freshness exports `isEditGrantRetained` and `isPendingFormGrant` were kept).** The verdicts below describe the code as it was before implementation. Answers: before implementing [editing-supersede-plan.md](editing-supersede-plan.md), which editing and mutation code is kept, adapted, rewritten, collapsed or deleted, and in what order. The plan's decisions (§2), Grid rules (§3) and target model (§4) are taken as given. Line numbers are from the working tree on 29 November 2026; sizes are `wc -l` physical lines. Caller counts are production reference lines outside the owning file and its tests unless stated. No tests were run.

## 1. Summary

The editing code is **not a general mess**. Transport (`grid-commands`), the scheduler's permit/priority/lane machinery, the executor, journal, upload and crop paths are sound and already per-item. The accretions sit in four places:

1. **The metadata store's dispatch** (`metadata-editor-store.ts` `submit`/`pump`/`runSave`, ~330 dense lines): whole actions wait on the gate, then run in sequential chunks that each wait for observation before the next. Per-item supersede cannot be patched into this loop. **Rewrite.**
2. **The gate** (`createEditGate`, `edit-scheduler.ts:243-283`) and the scheduler's cross-action `ordering` (`:4-5`, `:104-109`). The gate orders saves **before** their preflight read; the scheduler only sees items after preflight (`metadata-editor-store.ts:485`, `:512`), and the command's witness check compares against already-recorded evidence rather than waiting for an in-flight predecessor (`grid-commands.ts:469`, `:497`). The concept (order at submit, before preflight) stays; the whole-action ID intersection goes. **Rewrite** as a per-(image, family) reservation taken at submit, released by a family-specific readiness rule (§6.3).
3. **The single-slot freshness fact** (`image-read-freshness.ts`). `admitLabelObservation` (`:272-286`) is the **shared admission for every metadata and label save** and refuses the whole action with `conflict` if any target already has a submitted or unknown command (`:276`, via `hasImageCommandConflict` `:259-262`). This is why the plan's slice order needs one change (§6).
4. **Fence compensation in the editors**: `retainedGrant`, `fenced`, `pendingForm`, `lastReady`, `holding`, `pendingGrant`, `deferDraft`/`settleDraftGrant`, `useRetainedFieldAccess`, `allowQueuedAdd`. Each is a local approximation of "this image is only fenced by our own work". **Delete** with the fence; replace reads with the per-(image, field) awareness API.

The **standalone label writer** (`label-editor-store.ts`, `label-operation.ts`) has no Grid reason to exist: both label paths already converge on the same executor and dispatcher. **Collapse** into the metadata store; keep the label UI and its target-keyed drafts.

**Recommendation: hybrid (strategy iii), implemented in one go** (operator, 29 Nov: no users, one implementation, whatever is easier). Keep and adapt the lower layers in place, rewrite the metadata store's dispatch core and the gate behind the store's existing public surface, collapse the label writer into it, change Rights for option C, and strip fence props from the editors. Inside that single change, the freshness operation set is built first because admission depends on it (§6.2); the search-side witnesses gate the whole change.

An independent review (§12) refuted three of the first draft's claims: the gate is not redundant, Rights cannot keep its current readback under option C, and label collapse must order same-label operations. They are corrected below.

| Verdict | Files | Lines in those files | Lines expected to change or go |
|---|---:|---:|---:|
| KEEP (editing surface) | 18 | ~2,090 | ~0 |
| KEEP (protected consumers: search, selection, enrichment stores) | 3 | 5,902 | ~0 (witness-only) |
| ADAPT | 23 | ~6,930 | ~700-1,000 (estimate) |
| REWRITE (store dispatch core; gate as per-key reservation) | 1 (+ gate inside scheduler file) | 737 | ~330 + ~40 |
| COLLAPSE then DELETE file | 2 | 257 | 257 |
| COLLAPSE (UI kept, write path merged) | 1 | 284 | ~60 |
| DELETE inside kept files | — | — | ~260 (scheduler ordering ~12, four freshness exports ~33, fence props/branches ~150-200, Library own-work refusals, unused `inUse` 1) |

Estimates of changed lines are from reading, not from a diff.

## 2. Measurements

Editing core, first-commit dates from local history (all 2026):

| Area | File | Lines | Exports | First commit |
|---|---|---:|---:|---|
| Scheduling | `src/lib/edit-scheduler.ts` | 287 | 12 | 28 Nov |
| Execution | `src/lib/metadata-edit-execution.ts` | 530 | 15 | 21 Nov |
| Freshness | `src/lib/image-read-freshness.ts` | 441 | 39 | 6 Nov |
| Transport | `src/lib/grid-commands.ts` | 642 | 21 | 4 Nov |
| Batching | `src/lib/batch-execution.ts` | 113 | 3 | 10 Nov |
| Journal | `src/lib/work-journal.ts` | 135 | 10 | 28 Nov |
| Labels | `src/lib/label-operation.ts` | 38 | 4 | 5 Nov |
| Metadata mapping | `src/lib/metadata-operation.ts` | 195 | 7 | 20 Nov |
| Actions | `src/lib/image-actions.ts` | 196 | 11 | 12 Nov |
| Publication | `src/lib/image-publication.ts` | 147 | 8 | 6 Nov |
| Upload storage | `src/lib/local-batch-storage.ts` | 98 | 6 | 14 Nov |
| Route policy | `src/lib/grid-mutation-policy.ts` | 111 | 15 | 4 Nov |
| Stores | `metadata-editor-store` 737, `label-editor-store` 219, `image-action-store` 226, `crop-save-store` 192, `upload-jobs-store` 376 | 1,750 | — | 5-27 Nov |
| Editors and surfaces | 19 components/hooks + `routes/search.tsx` | 5,617 | — | — |
| Protected consumers | `search-store` 5,046, `selection-store` 733, `enrichment-store` 123 | 5,902 | — | Mar-May |

The whole editing surface was written in about four weeks (4-28 November). The oldest layer (transport, route policy) is the most stable; the newest (scheduler 28 Nov, journal 28 Nov) is already per-item. The single-slot freshness fact (6 Nov) and label store (5 Nov) predate the per-item model.

Test witnesses: 27 files (unit and E2E) cover this surface; largest are `MultiImageMetadata.test.tsx` (2,663 lines, 95 cases), `metadata-edit-execution.test.ts` (1,289/47), `grid-commands.test.ts` (904/36), `search-store-api-mode.test.ts` (2,351/66) and `e2e/local/grid-mutations.spec.ts` (5,333/41). Full disposition in §8.

## 3. Dependency graph

```mermaid
flowchart TD
  subgraph UI[Editors and surfaces]
    IM[ImageMetadata] --> ME[MetadataEditing hooks]
    MIM[MultiImageMetadata] --> ME
    TE[MetadataTextEditor / Pill / Location / Rights / Lease] --> ME
    LE[LabelEditor] --> LS
    LE --> MS
    RLE[ResultLabelEntry] --> LS
    IA[ImageActions / useResultLibrary] --> IAct[image-actions]
    IA --> MS
    UP[UploadActivity / UploadProgress] --> UJ[upload-jobs-store]
  end
  ME --> MS[metadata-editor-store]
  LS[label-editor-store] --> LO[label-operation]
  LS --> EC[EditingCoordination: gate + scheduler]
  MS --> EC
  MS --> MO[metadata-operation]
  LO --> EX[metadata-edit-execution]
  MO --> EX
  EX --> BE[batch-execution]
  BE --> SCH[edit-scheduler lanes/permits]
  EX --> GC[grid-commands]
  EX --> FR[image-read-freshness]
  GC --> FR
  MS --> WJ[work-journal]
  UJ --> MS
  IAS[image-action-store crop] --> BE
  IAS --> GC
  FR --> SS[search-store]
  FR --> SEL[selection-store]
  FR --> ENR[enrichment-store]
  FR --> IM
  FR --> MIM
  FR --> IAct
```

Key edges (from imports): `metadata-editor-store` imports scheduler, gate, execution, freshness, journal, operation, and **label-editor-store** (`labelTargetKey`, and `createEditingCoordination` is consumed by the label store at `label-editor-store.ts:42`). Two cycles exist: label-store ↔ metadata-store, and `local-batch-storage` ↔ `upload-jobs-store` (type-only one way). Freshness is imported by 25+ production files including search, selection, enrichment, detail and both metadata panels.

## 4. Inventory and verdicts

Legend: callers = production reference lines outside the file; slice = plan slice where the change belongs (bracket = plan's original number); the work order is §6.2. Confidence H unless marked M.

### 4.1 Lib

| File | Lines | Unit / function | Callers | Tests | Verdict | Reason | Slice |
|---|---:|---|---|---|---|---|---|
| edit-scheduler.ts | 287 | `createEditScheduler` permits, priorities, continuations, halt/resume, `stop` | 2 (store) | `edit-scheduler.test.ts` 7 cases | **ADAPT** | Per-image lanes are already the §4 ordering domain; key lanes by (image, family) and stop by item. | 3 [2] |
| | | `orderingReady` (`:104-109`) | 0 effective: pooled submit never passes `ordering` (`batch-execution.ts:92`) | `edit-scheduler.test.ts:131` | **DELETE** | Dead on the live path. `EditOrdering` is still used by the live gate (`:249`, store `:352`) and goes with the gate rewrite; replace the test with a real-store disjoint Rights/photoshoot check. | 0 |
| | | Lane `lockedUntil` + `lane-uncertain` (`:79-82`, `:198`) | 2 (`lockLane` on resume, store) | `edit-scheduler.test.ts:82` | **ADAPT** | Decision 10: uncertainty holds only value-dependent edits in the metadata family; an overwrite is sent. | 2 [4] |
| | | `inUse()` (`:280`) | 0 | none | **DELETE** | Unused. | 0 |
| | | `createEditGate`, `EditReservation` (`:243-283`) | 1 reserve (`metadata-editor-store.ts:352`), 2 `isOpen`, 1 `ready`, `releaseFresh` (`:588-592`); label store via coordination | `MultiImageMetadata.test.tsx` 615, 1746, 1767, 1900 reserve the real gate directly | **REWRITE** | Ordering before preflight is still needed (review §12 #2); whole-action ID intersection and Rights/photoshoot barrier go. New: reservation per (image, family) at submit; supersede cancels waiting reservations; release by family readiness rule. | 3 [2] |
| metadata-edit-execution.ts | 530 | Executor (`createMetadataEditExecution`), receipts, observation, settlement | 2 (label-operation, metadata-operation) | `metadata-edit-execution.test.ts` 47 cases | **ADAPT** | Per-item and family-agnostic already; change admission and outcome recording to the operation set. | 2 [4] |
| | | `captured` grant mode, `metadataEditTargetCounts` captured branch (`:50-58`, `:344`, `:385`) | 4 | execution 693, 710 | **DELETE** captured-grant branch; **KEEP** target capture | Labels need authentication only (decision 9). | 4 [4] |
| | | `captureUnsentLabelTargets` use (`:349`, `:361`, `:388`) | 3 | execution 463 | **ADAPT** | Unsent rollback removes only its own entry; never lowers the cutoff (A1). | 2 [4] |
| | | Readback `ids.includes` loop (`:279`), receipt `map` per event (`:141`) | hot | — | **ADAPT** | O(n·m) per group; use a Set and indexed update (§6 performance). | 3 |
| grid-commands.ts | 642 | Transport, schemas, send-time reread, witness wait, grant re-check | 4 | `grid-commands.test.ts` 36 | **KEEP** | Already the per-item send path §4 requires; strongest real-store scaffold (`:497`). | — |
| | | `metadataChange` list comparison (`~166`) | 1 | `grid-commands.test.ts:643` | **ADAPT** | Decision 11: sets. | 0 |
| | | Label branch: `edits` link discovery and `retainsEditGrant` for labels (`:467`, `:511`, `:602`) | 2 producers | 749, 759, 800, 858 | **ADAPT** | Labels need authentication only. | 4 [4] |
| batch-execution.ts | 113 | Standalone batch (crop full-frame) | 1 (`image-action-store.ts:117`) | image-action-store 3 | **KEEP** | Crop plane unaffected. | — |
| | | Pooled adapter, stop callbacks filtering all items per ID (`:96`) | 1 | execution | **ADAPT** | O(n²) stop; photoshoot `dispatchConcurrency: 1` serialises the whole action, not one image (`metadata-editor-store.ts:549`). | 3 |
| work-journal.ts | 135 | Per-item record, ownership, resume | 5 | `work-journal.test.ts` 5 | **ADAPT** | Add `superseded` terminal state and pending re-assert record; `set` serialises the whole action per event (`:65`), batch the writes. | 3, 4 |
| label-operation.ts | 38 | `createLabelOperation`, `validLabelIntent`, types | 5 (label store only), `LabelReceipt` in 3 UI files | execution 964, 979 | **COLLAPSE → DELETE file** | Same executor and dispatcher as metadata labels; keep validation predicates in `metadata-operation`. | 4 |
| metadata-operation.ts | 195 | Intent mapping, match | 2 | execution, primitives | **ADAPT** label mapping | Becomes the single label mapping; plain adds emit `add-labels` and bypass the already-present filter of `edit-label-list` (`:129`, `grid-commands.ts:581`): one membership contract needed; observe requested change, not a full-set snapshot. | 3 |
| | | Rights readback poll (`:15-32`, `:95`) and Rights receipt match (`:156`) | 1 | grid-commands 411 | **ADAPT** | The poll requires the pre-Rights metadata fingerprint, so a manual write during the poll can suppress the derived POST; the match expects derived fields to equal Rights values, which the option C re-assert changes. Split Rights visibility, derived-write ordering and re-assert confirmation. | 4 |
| image-read-freshness.ts | 441 | see §5 | 25+ files | regression net | **ADAPT** (4 exports **DELETE**) | Lowest layer; search depends on the cutoff. | 2 |
| image-actions.ts | 196 | `describeImageAction` Library branch, `target.pending` guard (`:141-148`) | 3 | `image-actions.test.ts` 12 | **ADAPT** | Decision 8: last server-known `persisted`; keep Delete/Download rules. | 5 |
| image-publication.ts | 147 | Publication; `createLabelReadback` | 2 | detail, search | **KEEP** (rename readback) | Not label-specific in behaviour. | — |
| local-batch-storage.ts | 98 | Upload descriptors | 4 | upload | **KEEP** | Duplicates storage plumbing with the journal but not semantics; no shared abstraction worth building. | — |
| grid-mutation-policy.ts | 111 | Route predicates, label parsing | 12+ | grid-commands, E2E proxy | **KEEP** | Write allowlist and parsing are separate contracts from grants. | — |
| lease-change, collection-eligibility, collection-tree-*, upload-commands, editing-preference, refresh-results, crop/* | 382 + crop | — | — | — | **KEEP** | Out of the supersede path; collection eligibility reads Grid relations, not a fence. | — |

### 4.2 Stores

| File | Lines | Unit | Verdict | Reason | Slice |
|---|---:|---|---|---|---|
| metadata-editor-store.ts | 737 | Intent normalisation (`:312-316`), `flush` supersede of drafts (`:402-416`), pending index `pendingByField`/`pendingImagesByField` (`:331-350`), `latestSingle`, journal resume (`:249-279`), upload follow-up report (`:722`) | **KEEP/ADAPT** | Already the precedents the plan names. | 1, 3 |
| | | `submit` gate reservation, `pump` grouping by `isOpen`, `runSave` chunk loop awaiting observation per chunk (`:352`, `:445-470`, `:472-620+`), `releaseFresh` early release (`:588-592`), JSON.stringify dedupe (`:318`), full `saves` Map copies per update (`:438`, `:504`) | **REWRITE** | Whole-action admission and sequential chunk-observe loop are the B1 delay; per-item supersede and per-family order need item-level dispatch. Keep the public store API (§7). | 3 |
| | | `deferDraft`, `settleDraftGrant`, `deferredDrafts` (`:383-396`) | **DELETE** | Exist only to hold a draft while the fence withholds the grant. | 3 |
| | | `hasPendingFields` (`:234-248`) | **ADAPT** | Becomes the awareness API (count, latest intent) on the same index. | 1 |
| | | `pendingArchiveIds` | **ADAPT** | Library uses last server-known `persisted` (decision 8). Keep identical-intent dedupe; delete refusal of a **different** explicit intent (`useResultLibrary.ts:62`, `ImageActions.tsx:206`), which would keep the own-work lock decision 1 removes. | 5 |
| | | `groupedAction` all-or-nothing for photoshoot/archive batches (`~537`, `~545`) | **DELETE** | Operator, 29 Nov: per image like Kahuna; send to readable images, report the rest. | 3 |
| label-editor-store.ts | 219 | Writer: `prepare`, captured grant, large-group chunking, conflict refusal (`:107-160`), `stopRemaining`, `dispose` | **COLLAPSE → DELETE** | No Grid reason (atomic, authentication only); both paths reach the same dispatcher. | 4 |
| | | Draft state `setDraft` (`:67-73`) | **KEEP, move** | Real unsent input across remounts (E2E `grid-mutations.spec.ts:4868`). | 4 |
| | | `labelTargetKey` (`:11`), 20 callers | **ADAPT, move** | A target-set identity used by every editor, not a label concept. | 4 |
| image-action-store.ts | 226 | Full-frame crops | **KEEP** | Separate plane with its own uncertain-POST lock. | — |
| crop-save-store.ts | 192 | Crop saves | **KEEP** | Out of scope. | — |
| upload-jobs-store.ts | 376 | Transfer, follow-up handoff (`:267-342`) | **ADAPT** | `superseded` reaches the report; preset add uses `labels` key with already-present no-op. | 3 |
| enrichment-store, selection-store, search-store | 5,902 | Freshness-gated publication | **KEEP (protected)** | Contract with freshness must not change (§5). | witnesses at 2 |

### 4.3 Editors, surfaces and hooks

Each row lists the fence-only items to delete and what stays. Details from a bounded audit of every prop and branch; links are file:line.

| File | Lines | DELETE (fence-only) | ADAPT | KEEP |
|---|---:|---|---|---|
| ImageMetadata.tsx | 600 | `retainedGrant`, `grantSource`, `fenced`, `lastReady`, `holding`, `pendingForm`, `pendingFormPresentation`, lease `showAdd/showRemove` latch (`:236-262`, passes at `:395-524`) | split `refreshing/editDataReady` into real loading vs editing activity | real lease action checks, `editingPending` wrong-image lock (`ImageDetail.tsx:880`) |
| MultiImageMetadata.tsx | 686 | `fenced`, `holdingSelection`, `retainReading` as authority, `allowQueuedAdd`, `holdLease` (`:569-602`, `:670`) | membership/reconciliation vs awareness | target equality, real denial, unavailable recipients |
| MetadataTextEditor.tsx | 349 | `pendingGrant` focus exception, `deferDraft` calls, `data-grant-pending`, `rightsWriting` lock (`:98-165`) | optimistic draft/status from awareness; derived-owner read | IME handling, 600 ms autosave, no replay |
| MetadataPillEditor.tsx | 178 | own-work bypass, `lastSettledVisible` latch (`:41-83`) | pending pill status from awareness | membership, addressability, no-op validation |
| MetadataLocationEditor.tsx | 123 | edit/commit gates on own pending (`:67-120`) | partial-Location waiting moves to dispatch (decision 10) | validation, mixed values |
| UsageRightsEditor.tsx | 153 | `pendingGrant`, `pendingPresentation` (`:36-97`) | same-field busy without dropping drafts | catalogue, schema |
| LeaseEditor.tsx | 122 | `pendingGrant` | same-family busy | advertised lease actions, dates |
| MetadataEditing.tsx | 461 | `useRetainedFieldAccess` (`:237`), Photoshoot exception, `useSubmittedField.locked` as a lock on new intent | `usePendingPanelIntent`, `usePendingPillIntents`, batch arrow `sourcePending` read awareness | reload-required auth, `useMetadataCommit` |
| LabelEditor.tsx | 284 | writer switch (`:154-176`), dual receipt reads, metadata `edits` eligibility | submit via metadata store | input, suggestions, IME, coverage, drafts |
| ResultLabelEntry.tsx / useResultLibrary.ts | 72 / 87 | `resultLabelTarget` overlay + `edits` requirement (`:15`), Library own-work busy (`useResultLibrary.ts:62`) | shared label submit | anchor identity, pointer checks |
| ImageActions.tsx | 264 | Library `libraryBusy` own-work disable (`:138`) and click-time refusal of a different intent (`:206`) | target pending split from own-work | Download `metadataSaving` policy (separate rule), crop/delete constraints |
| routes/search.tsx | 622 | label grant/fence part of `currentPanelLabelEditing` (`:544-559`) | keep click-time identity, cap, retained snapshot | — |
| EditIssueDisclosure.tsx | 101 | — | label step status renamed into shared receipts | — |
| UploadProgress.tsx | 196 | — | show superseded follow-ups | — |
| DetailsDrafts, MetadataFormActions, ResultLibraryBadge, UploadActivity, UploadSections, metadata-primitives, useEnrichedImage | 937 | — | — | **KEEP** (no fence-specific control found) |

Duplication: single, multi, pill, Rights and Library each cache their own "last settled view" (`ImageMetadata.tsx:251`, `MultiImageMetadata.tsx:602`, `MetadataPillEditor.tsx:66`, `UsageRightsEditor.tsx:66`, `ImageActions.tsx:167`). Do not replace them with a new shared lock; once the fence no longer disables, most become unnecessary. Keep presentation continuity only where a witness shows layout shift.

## 5. Freshness layer: what must be protected

Every export classified (39): **KEEP 22, ADAPT 13, DELETE 4**.

- **DELETE**: `isPendingFormGrant` (`:127`), `captureUnsentLabelTargets` (`:238`, replace with own-entry removal), `hasImageCommandConflict` (`:259`), `isEditGrantRetained` (`:268`).
- **ADAPT**: `admitLabelObservation` (register per op, no `conflict`; rename), `recordLabelOutcome` (record against the actual op, keep older unknowns), `releaseLabelObservation`, `recordObservedMetadataWitness`, `getMetadataWriteWitness` (select predecessor in dispatch order per family), `hasNewerImageOperation`, `watchQueuedLabelTargets`, `acceptObservedImages` (op membership), `needsImageRead` (any active op), `isActionAuthorityPending`, `isLabelAuthorityCurrent` (narrow to grant-gated families), `recordImageAvailability`, `resetImageFreshnessForTests`.
- **KEEP unchanged contract** (search, selection, enrichment, detail rely on them): `captureImageRead`, `stampImageRead`, `getOrderingRevision`, `hasOrderingUncertainty`, `hasImageFence(s)`, `acceptImageRead`, `acceptImageOverlay`, `resolveImageOverlay`, `isImageMetadataCurrent`, `protectsImageOmission`, `copyImageRead`, `ensureImageRead`, `retainsEditGrant`, availability helpers, `editKey`, `noteEditedSinceLoad`, `wasEditedSinceLoad`.

Invariants (extend Appendix A1 of the plan):
1. The cutoff is the **maximum ever admitted** op id, kept after completion and after unsent stop. Today `captureUnsentLabelTargets` can lower it (`:248-252`).
2. A1's "overlapping observations already work" is only partly true: refetch suppression in `needsImageRead` checks only the newest group (`:326`), collection confirmation rejects non-owners (`:347`), lease confirmation is latest-slot-qualified. These need the op set, not only admission.
3. `hasOrderingUncertainty`/`hasImageFences` mean fact presence, not writes outstanding; emptying `ops` must not delete the fact while floors/availability/reservations exist.
4. Search publication is O(buffer) per publication when any fact exists (`search-store.ts:2245`); do not multiply by ops per image.
5. History is unbounded per image today only because there is one slot; the op map needs its own bound (open question in plan §10).

## 6. Strategy

### 6.1 Options

| | (i) Patch in place along plan slices | (ii) Rewrite core (scheduler, gate, execution, stores) behind editors | (iii) Hybrid (recommended) |
|---|---|---|---|
| Code touched | ~1,000-1,300 lines across ~30 files, all inside existing structures | ~2,300 lines of core replaced (scheduler 287, execution 530, freshness 441, stores 956, batch 113) plus all editor wiring | ~330 rewritten (store dispatch), ~300 deleted, ~700-1,000 adapted |
| Fit to plan | Poor for slice 2: per-item supersede inside `runSave`'s chunk-await loop multiplies special cases; gate stays as a shim | Good on paper | Good: lanes, executor and commands are already per-item |
| Risk to search | Same as (iii) | **High**: freshness rewrite touches 25+ consumers at once | Freshness contract for read consumers unchanged; op set built first and checked against the regression net before dispatch work |
| Test cost | Many execution/editor tests stay half-valid; gate tests linger | ~1,800+ test lines rewritten at once (execution, editor, scheduler) with no stable net | Rewrites the tests listed in §8; lower layers keep their suites |
| Rollback | Per commit, but each commit leaves more shim | One large revert | One implementation (operator choice); revert the branch. Internal checkpoints below keep a working tree. |

**No to (ii).** The scheduler (28 Nov), executor, journal and transport already implement the per-item model; rewriting them is waste, and rewriting freshness together with dispatch removes the only stable net search has. **No to pure (i)** for the store: the chunk loop is the defect, not a detail.

### 6.2 Recommended work order inside the one implementation (amends plan §7)

The operator will implement in one go (29 Nov). The order below is therefore a work sequence with internal checkpoints, not a series of separately released slices. It still matters, for one reason found in the code: every metadata and label save is admitted through `admitLabelObservation`, which refuses the whole action with `conflict` if **any** target has a submitted or unknown command (`image-read-freshness.ts:276`; called from `metadata-edit-execution.ts:361`, `:389`). Today the gate hides `submitted` overlap by making the later save wait; it does not cure `unknown`. Removing the wait before the op set would turn B1's "Description waits" into "Description is refused". So the op set comes first.

| Checkpoint | Contents | Deletes | Must pass before moving on |
|---|---|---|---|
| **0** Baseline (separate, cheap session) | On the current tree, before any change: a vitest timing test with the real metadata store and scheduler against a fake transport, at `SELECTION_CAP` (`constants/tuning.ts:286`, currently 5,000): submit one batch, stop 50 targets, settle all, plus time per store update with ~20 mounted editors subscribed. Supersede and awareness don't exist yet, so measure them after D against the same setup. Record medians in plan §8; commit the test so D reruns it. | — | numbers recorded; no product change |
| **A** Small fixes (plan 0) | Sets in `metadataChange`; delete scheduler `orderingReady` and `inUse` | ~15 lines; `edit-scheduler.test.ts:131` replaced by a real-store disjoint Rights/photoshoot check | unit; add-then-remove keyword leaves no override |
| **B** Freshness op set, passive (plan 4, freshness part) | `ops` map + `uncertainUntil`; outcomes recorded per op (older unknowns kept); own-entry unsent removal; `needsImageRead` any-active; witness retained per op and selected in metadata-map dispatch order; **admission still refuses** (behaviour unchanged) | `captureUnsentLabelTargets` | **failing-first** plan §8 search-side witnesses; full regression net §8; unit |
| **C** Awareness API (plan 1) | Count and latest intent per (image, field) on `pendingByField` | — | unit |
| **D** Dispatch rewrite + label collapse (plan 2 and 4) | Gate rewritten as per-(image, family) reservation at submit, before preflight; supersede cancels waiting reservations per key; store dispatch per item (no chunk-await-observation loop); labels through the metadata store with one membership contract, unserialised except same-label ops on one image; delete `conflict` refusal and `hasImageCommandConflict`; `busy` capacity becomes back-pressure, not refusal; photoshoot/Library batches per image; journal `superseded`, old records discarded; upload follow-ups superseded | gate whole-action intersection, `releaseFresh`, chunk loop, label writer + `label-operation` (257) with its provider and consumers in the same change, `groupedAction` | real-store ordering tests (extend `grid-commands.test.ts:497`) incl. held preflights completing in reverse order; B1 core; label add during an unrelated batch is immediate; held add/remove of the same label ends with the later intent; intervening label admission does not lose an older metadata witness; per-family readiness (§6.3); observation saturation does not refuse valid edits or starve interactive; B finishes before A without losing A's outcome; 5,000-item timing test with a recorded baseline |
| **E** Rights option C (plan 3) | Split Rights visibility, derived-write ordering and re-assert confirmation (`metadata-operation.ts:15-32`, `:95`, `:156`) | — | manual write acknowledged during the held Rights poll; exactly one derived POST and one re-assert; unrelated fields preserved; reload |
| **F** Editors and Library | Delete fence props (§4.3) together with `deferDraft`/`settleDraftGrant` and their Form callers; editors read awareness; Library uses last server-known `persisted` and no longer refuses a different intent; label `edits` grant removed in `grid-commands` and UI | ~150-200 lines, `isPendingFormGrant`, `isEditGrantRetained`, `useRetainedFieldAccess` | editor tests (§8); E2E U5 journey amended; layout witnesses unchanged |
| **End** | — | — | unit + E2E full; then plan §11 sessions |

Why labels collapse in D: the label store consumes the gate through `createEditingCoordination` (`label-editor-store.ts:42`); adapting it to the new reservation would be work that is then deleted.

**Rollback:** revert the branch. If checkpoint B fails any regression witness, stop: everything after it depends on B.

### 6.3 Rewrite candidate: metadata store dispatch

Interface it must keep (callers: `MetadataEditing.tsx`, `LabelEditor.tsx` after collapse, `main.tsx` boot, `upload-jobs-store` follow-ups, journal resume):
- `submit(intent, newRevision?, pillSource?, origin?) → id | undefined`; `flush`, `schedule`, `pause`, `stop(id)`, `dispose`, `submitArrow`, `resumeWork(record, journal)`, `trackFormLease`, `trackFormRights`.
- State: `saves: Map<id, MetadataSave>` with the existing receipt shape (items, excluded, settled, message), `derivedOwners`, `panelSaves`, `arrowSaves`, `formRightsSaves`, `formLeaseSaves`, `removedPills`, `latestSingle`, `pendingFieldIds`, `hasPendingField`, plus the new awareness reads.
- Exported helpers: `metadataIntent`, `metadataSaveStatus`, `createMetadataEditorStore`, `resumeMetadataWork`, `reportUploadFollowups`, `MetadataSave`.
- Behaviour: send-time reread and grant re-check stay in `grid-commands`; preflight eligibility read stays per chunk; halt on session expiry; no automatic replay; `editedSinceLoad` on resume.
- Behaviours encoded only in the dense `runSave` that must survive (name each as a case before rewriting): interactive preflight outside the shared budget and Stop aborting it (`:508`, `:516`); restored items carried in the first chunk but never resent (`:493`); grouped singles sharing one preflight read (`:445-470`); partial results reported per item; pill-removal history (`:637`); collection count invalidation after acknowledged or evidenced partial work (`:671`); `derivedOwners` bookkeeping (`:560-566`).

Change: reservation per (image, family) taken at submit, **before** the preflight read, so a later save cannot read before an earlier one has written; a preflight invalidated only by this tab's own later admission is refreshed, not excluded. Supersede marks waiting items `superseded`. Release rules per family (the metadata witness covers only the metadata map):
- **metadata map** (scalars, lists, Location, Rights-derived): predecessor's write witness recorded, or its outcome known; successor rereads at send (today's `grid-commands.ts:497` loop).
- **leases**: acknowledgement plus the lease set read back (stale UUIDs fail, `grid-commands.ts:308-324`).
- **collections**: removes per image after the previous membership change is visible in the owning service (`:365-378`); add versus remove covered.
- **photoshoot**: per image only; the no-op check uses a fresh read (`:519`).
- **labels**: unserialised, except an operation on the same label on the same image waits for the in-flight one (operator, 29 Nov).

Receipts updated per item without copying the whole `saves` Map per item event (batch into one update per tick).

## 7. Deletion list with safety evidence

| Item | Where | Evidence it is safe | Witness after deletion |
|---|---|---|---|
| Gate whole-action intersection, `releaseFresh`, gate's Rights/photoshoot rule | `edit-scheduler.ts:243-283`; store `:352`, `:588-592` | Replaced by per-(image, family) reservation at submit with per-family release (§6.3); decision 7 | Real-store ordering tests, including held preflights completing in reverse order |
| `orderingReady` | `edit-scheduler.ts:104-109` | Never passed by live submit (`batch-execution.ts:92`) | Real-store disjoint Rights/photoshoot check replaces `edit-scheduler.test.ts:131` |
| `inUse()` | `edit-scheduler.ts:280` | 0 callers | — |
| `hasImageCommandConflict`, `captureUnsentLabelTargets` | freshness `:259`, `:238` | Replaced by op set; callers listed in §5 | search regression net |
| `isPendingFormGrant`, `isEditGrantRetained` | freshness `:127`, `:268` | Callers only in ImageMetadata/MultiImageMetadata fence branches | editor tests rewritten; fresh-grant-withdrawal witness `MultiImageMetadata.test.tsx:2232` kept |
| Label writer | `label-editor-store.ts` (writer part), `label-operation.ts`, with provider (`main.tsx:114`) and consumers (`ResultLabelEntry.tsx:27`, `useResultLibrary.ts:27`, `MultiImageMetadata.tsx:572`) in the same change | Both paths converge on the same dispatcher; no Grid reason | label E2E 4777, 4789, 4856, 4868; execution 979; new held add/remove same-label test |
| `deferDraft`, `settleDraftGrant`, `deferredDrafts` | store `:366-396`; `MetadataTextEditor.tsx:107`, `:159` | Exist only for withheld grant; delete **with** their Form callers (checkpoint F), not before | Form autosave witnesses |
| `groupedAction` all-or-nothing | store `~537-545` | Operator: per image, like Kahuna | photoshoot/Library batch with one unreadable image sends the rest |
| `useRetainedFieldAccess`, fence props (§4.3) | `MetadataEditing.tsx:237` and 5 readers | Replaced by awareness API | editor tests 1462, 1945, 1986, 2013, 2187 rewritten |

Not to delete (look like remnants but are not): permit `continuation` (Rights → derived; the old loan is already gone, `b19dbc712`), standalone `batch-execution` (crops), `local-batch-storage` vs journal (different semantics), `retainsEditGrant` (grant-gated families), Download's `metadataSaving` rule, `labelTargetKey` (moves, 20 callers), label draft state.

## 8. Test disposition

| File | Lines / cases | Disposition |
|---|---:|---|
| `edit-scheduler.test.ts` | 146 / 7 | Survives except `:131` (dies → no-wait) and `:82` (rewrite → overwrite vs dependent hold); `:23` rewritten for per-family lanes |
| `metadata-edit-execution.test.ts` | 1,289 / 47 | Dies: 693, 710 (label grant), conflict asserts at 296, 480, 1093. Rewrite: 369, 396 (inverted wait), 427 (two label routes), 483, 531, 789, 859, 1066, 1125, 1267. Survives: no replay (817), exact label readback (979), expiry, observation |
| `grid-commands.test.ts` | 904 / 36 | Survives; amend 132, 800 (auth-only labels); extend 497 (real-store ordering), 643 (sets), 411 (Rights re-assert) |
| `work-journal.test.ts` | 83 / 5 | Extend 19 with superseded and re-assert |
| `MultiImageMetadata.test.tsx` | 2,663 / 95 | Dies: 356 permanent conflict, 1734, 1763 label grant permutations, 2322. Rewrite: 320, 361, 460, 504, 555, 611, 1462, 1945, 1986, 2013, 2187; direct gate reservations at 615, 1746, 1767, 1900 must become real submissions. Survives: 2232 grant withdrawal, drafts, IME, focus |
| `metadata-primitives.test.tsx` | 205 / 9 | Survives |
| `upload-jobs-store.test.ts`, `UploadProgress.test.tsx` | 516 / 18, 204 / 8 | Extend 71, 325, 140 with superseded |
| `image-actions.test.ts`, `StatusBar.test.tsx` | 210 / 12, 695 / 28 | Library cases 187, 266, 288 rewritten (last-known `persisted`); Delete/Download unchanged |
| **Regression net** `search-store-api-mode.test.ts` (514, 542, 584, 624, 679, 773, 854, 897), `search-store-position-map.test.ts:107`, `selection-store.test.ts` (494, 536, 594, 799), `useEnrichedImage.test.ts` (16, 32), `ImageDetail.test.tsx` (1379, 1537), `useRangeSelection.test.ts:290`, `image-actions.test.ts:27` | — | Must pass unchanged at every checkpoint; extend with the four plan §8 witnesses at checkpoint B |
| `e2e/local/grid-mutations.spec.ts` | 5,333 / 41 | Amend U5 journey: 571, 581, 618 (locks removed); 290 fence marker dies; 3624 disabled label control dies; keep 3543, 3764, 4777-4868, 5156 |
| crop, collection tree, enrichment, image-action-store, history-snapshot, useDataWindow, selections E2E | — | Survive unchanged |

No test mocks the gate or scheduler module; four editor tests reserve the real gate directly and so do not witness two real submissions interacting. Strongest existing scaffold: `grid-commands.test.ts:497` (real store and executor against a stateful fake transport).

## 9. Hot paths that scale with item count

| Where | Cost | Step |
|---|---|---|
| Gate `reserve` / `release` (`edit-scheduler.ts:247-277`) | O(held × min ids); scans held on release | replaced in D by per-key counts |
| Scheduler `settle` `splice(indexOf)` (`:76`, `:86`), `stop(imageIds)` scans action (`:204`) | O(lane), O(action) | 3 |
| Pooled stop filters all items per stopped id (`batch-execution.ts:96`) | O(n²) per group | 3 |
| Readback/preflight `ids.includes` per image (`metadata-edit-execution.ts:279`, store `:527`) | O(n·m) per chunk | 3 |
| `saves` Map copy per state change (store `:438`, `:504`, `update`) and receipt `map` per item event (execution `:141`) | O(saves) / O(items) per event | 3 |
| Journal `set` serialises whole action per event (`work-journal.ts:65`) | O(items) per event | 3 |
| `editKey` = `JSON.stringify` in pending lookups; submit dedupe stringifies intents (store `:318`) | per lookup | 1, 3 |
| `admitLabelObservation` reduces over active groups (`:275`) | O(groups) per admission, bounded | 2 |

None measured; checkpoint D's exit includes the 5,000-item timing test from plan §8, which needs a baseline recorded on the current code first.

## 10. Risks

1. **Ordering before preflight is lost.** Replacing the gate with scheduler lanes alone would let a later save read before an earlier one writes (review #2). Mitigation: reservation at submit, per-family release rules (§6.3), held-preflight reverse-order test.
2. **Freshness op set breaks search publication, selection cache or older outcomes.** Mitigation: checkpoint B passive first (admission unchanged), failing-first witnesses, keep the cutoff as the maximum ever admitted, record outcomes per op.
3. **Rights option C suppresses or duplicates the derived write.** The current poll keys on the pre-Rights fingerprint (`metadata-operation.ts:32`). Mitigation: checkpoint E's three separate contracts and witnesses.

Others: store rewrite drops a behaviour only `runSave` encodes (§6.3 list); label collapse changes receipts and drafts on three surfaces (move drafts and `labelTargetKey` unchanged; keep E2E 4777-4868); per-item bookkeeping at 5,000 items; one large change is harder to review (mitigated by the checkpoints and their witnesses).

## 11. Decided and open

Decided by the operator on 29 November during this assessment:
- Implementation in one go; the checkpoint order in §6.2 is a work order, not separate releases.
- Labels: an operation on the same label on the same image waits for the in-flight one; otherwise labels are unserialised.
- Photoshoot and Library batches run per image (send to readable images, report the rest), like Kahuna.
- Unfinished-work records written by the old store are discarded after the rewrite.

Open:
- None blocking. Settled 29 Nov: observation capacity queues instead of refusing; the op map keeps only unfinished or uncertain operations plus the maximum admitted id (settled ones are dropped); the §6.3 release rules stand, with the set comparison of keywords, people and subjects (decision 11) applying to every pill path; edits stay tied to the selection cap (expected to be lowered), and the timing test measures at that cap, baseline first.

## 12. Independent review (29 November)

A challenge review of the first draft (static, no tests) returned eleven findings. Integrated: #1 reorder agreed, with the qualification that the gate does not cure `unknown`; #2 gate is **not** redundant (refuted the first draft) → rewrite as submit-time reservation; #3 the witness is single-slot and must be retained per op, selected in dispatch order; #4 Rights readback must change for option C; #5 per-family release rules; #6 label membership contract and same-label race (operator decided); #7 Library click refusal of a different intent must go; #8 only the scheduler's `orderingReady` is dead, `EditOrdering` lives in the gate; #9 preservation list for `runSave`; #10 delete `deferDraft` with its callers and move label consumers in the same change; #11 saturation and older-outcome exit gates. Its cheaper slicing (passive op tracking first, then metadata dispatch, then Rights, then Labels/Library/UI) is reflected in §6.2.
