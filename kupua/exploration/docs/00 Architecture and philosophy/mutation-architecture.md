# Mutation architecture

This guide describes editing scope, execution, ordering, delivery and recovery. The
[visual ledger](../mutation-ui-visual-ledger.md) owns visible states and UI gaps;
the [comparison playbook](../browser-playbook/editing-comparisons.md) owns
operating procedures.

## 1. The picture

```mermaid
flowchart LR
  subgraph Input
    D[Details and selection]
    F[Manual edits on Upload]
    U[Files and captured presets]
    C[Manual crop]
    B[Full frame]
    T[Collection tree administration]
    X[Soft Delete and Undelete]
  end
  subgraph Execution
    M[Metadata editor: ordered per-image edits]
    UP[Upload jobs: transfer and observe]
    MC[Manual crop save and observation]
    FF[Full frame batch and observation]
    TC[Collection command and Browse reread]
    A[Grid commands and eligible session-aware requests]
    S[Signed storage transfer]
    P[Image publication and read freshness]
  end
  subgraph Records
    J[(Unfinished work journal)]
    K[(Crop draft, pending crop and locks)]
    H[(Upload batch descriptors)]
    I[(Shared terminal Activity issues)]
    DR[(Details text drafts)]
  end
  subgraph Surface
    ED[Field and arrow feedback]
    AC[Activity: batches, entries, live saves]
    N[Toasts and session notice]
  end
  D --> M & DR
  F --> M
  U --> UP
  UP --> S
  UP -->|Live owned batch: automatic caption and labels| M
  C --> MC
  B --> FF
  T --> TC
  M & UP & MC & FF & TC --> A
  M & UP & MC & FF --> P
  M & FF --> J
  J -->|Recovery issues| I
  MC --> K
  UP --> H
  M & MC & FF & TC --> I
  DN[Download failures] --> I
  M --> ED
  H & UP & I & M & FF --> AC
  MC & TC & X & DN --> N
  A -->|When quiet renewal fails| N
```

**The important distinction:** Upload is a page and a transfer workflow. Manual metadata on that page uses the **same** editor as Search and Details. Live upload-generated Description and preset labels also use that editor, but their parent attempt and follow-up summary belong to Upload. The file transfer, metadata queue, manual crop and Full frame are **not** one queue. Shared session handling and a shared issue recorder are not shared execution, and the latter is projected, with upload batches and live saves, by the one Activity surface (`ActivityMenu`, `activity-view`, `activity-summary`). Owners push terminal entries; Activity does not copy descriptors or run work. The selection bar shows only the count and Deselect; progress and issues live in Activity. Grid acknowledgement means saved, and search-index lag is not a user-facing state. User wording comes from [`outcome-wording.ts`](../../../src/lib/outcome-wording.ts), not from internal status text.

## 2. Who owns the work

| Owner | What it runs and how it knows the result |
|---|---|
| [Metadata editor](../../../src/stores/metadata-editor-store.ts#L727), [execution](../../../src/lib/metadata-edit-execution.ts), [coordination](#admission-dispatch-and-observation) | Scalar text and date, location, pill fields, labels, usage rights and derived fields, leases, Library, photoshoot and collection membership. Captures intent and targets, checks fresh data and authority, orders conflicting writes within this client, and observes readback. Rights can include a separate derived write and later re-assertion of a newer explicit edit. Neither client ordering nor a read-before-write gives atomicity across independent clients. Retry is an explicit new edit, with current authority and eligibility, not replay of a stored HTTP request. **A Grid acknowledgement means saved.** Readback afterwards is a quiet correction that lets the value show; a readback that has not seen the write when its short window ends is not a user-facing state: no retry need, issue or "not confirmed", and no upload follow-up attention. Only sent-but-unknown, rejected and not-sent outcomes are reported. |
| [Upload jobs](../../../src/stores/upload-jobs-store.ts#L234), [commands](../../../src/lib/upload-commands.ts), [follow-up wiring](../../../src/main.tsx#L99) | Owns file queue, preparation/identity, signed transfer, notification and loader/image observation. A storage response, loader status and a visible image are separate milestones. Live observation can overlap later file transfers. Once visible, an owning live attempt can submit an if-empty filename Description and captured preset labels through the metadata editor. Signed uploads require a pre-transfer miss for the filename, not for labels. The command preserves stored captions (including blanks) and refuses a fresh deletion. Automatic follow-ups suppress generic metadata Activity issues/retries: the upload descriptor owns their terminal feedback and dismissal. Manual Upload-form edits retain normal metadata issues. |
| [Manual crop](../../../src/stores/crop-save-store.ts#L108) and [Full frame](../../../src/stores/image-action-store.ts#L123) | Separate controllers. Manual sends the editor frame for one image; Full frame queues per-image work, including skip/unchanged cases. Crop acknowledgement is followed by readback because the user needs the crop to appear: a manual crop stays saving (spinner, session record, lock) until it shows or two minutes pass, then says "Crop saved, but Grid isn't showing it yet" with a read-only Check again for that attempt. A Full frame crop acknowledged but unseen when its poll ends is saved. Uncertainty can lock further crop submission rather than permitting a second write. Both record applicable terminal issues; a later successful manual crop clears that image's manual-crop issue, not a Full frame batch issue. |
| [Collection membership](../../../src/components/CollectionTree.tsx#L68) versus [tree commands](../../../src/lib/collection-tree-command.ts#L42) | Membership is a metadata edit, whether triggered from a pill, selection action or drop. Creating or deleting the collection node is a separate command with capability checks and Browse verification; it records dispatched failures/uncertainty, not every local refusal. Neither path deletes an image. |
| [Image lifecycle](../../../src/stores/image-lifecycle-store.ts) and [downloads](../../../src/lib/image-download.ts#L185) | Delete and Undelete use paced submission and explicit projection checks (by ID for small rounds, item 6). Activity projects live work and records unresolved outcomes; it does not retry lifecycle writes. Download is adjacent read/packaging work, not a Grid mutation; failures record in shared Activity. Share is clipboard/URL work, not a mutation. |

[Grid commands](../../../src/lib/grid-commands.ts), the [API contract](../../../src/dal/grid-api/README.md) and [mutation policy](../../../src/lib/grid-mutation-policy.ts) own transport and admission. [Image publication](../../../src/lib/image-publication.ts) and [read freshness](../../../src/lib/image-read-freshness.ts#L417) reconcile reads and cached views without treating stale bodies/grants as current. Delivery and observation are different dimensions: **never sent**, **rejected**, **send outcome unknown**, **acknowledged**, **observed**, **unchanged**, **superseded**, and **skipped/excluded** are not interchangeable. An observed value can make a repair unnecessary without retroactively confirming delivery of a lost response. A bulk operation can combine several outcomes, including within one image (e.g. Rights and its derived fields).

Accepted image updates replace resident bodies at the same buffer indices and update enrichment and selected-image metadata. Same-ratio replacements preserve geometry; freshness fences prevent stale reads from undoing accepted updates. Selection membership and anchor are independent of body updates.

### Admission, Dispatch and Observation

The [metadata editor](../../../src/stores/metadata-editor-store.ts),
[admission gate and item scheduler](../../../src/lib/edit-scheduler.ts) and
[operation/execution](../../../src/lib/metadata-operation.ts) are distinct layers:

1. Capture intent and immutable recipient IDs on admission. A later selection
  change cannot retarget the save; a completed autosave clears only its own
  draft revision. Details commits and Upload per-image autosaves remain
  different input workflows over the same execution owner.
2. The gate orders conflicting image/family scopes; label conflicts can be
  scoped to overlapping member keys. The scheduler grants bounded permits
  across interactive, automatic and bulk items while preserving lane order.
  [Tuning](../../../src/constants/tuning.ts) owns limits. A write group is not
  a selection cap. Ordinary selection
  edits use captured targets up to the configured selection limit.
3. Fresh group preflight establishes bodies and current authority. Commands
  retain their last send checks and read owning state where the write depends on it.
  A failed preflight preserves completed groups and leaves the remainder
  unsent; it does not authorize replay. Shared read budgeting is separate
  from write permits; interactive preflight bypasses that read budget.
4. An acknowledged replacement with usable metadata write evidence can release
  an ordered successor before Search catches up. The successor still reads
  and validates its merge; the evidence is not a replacement image, a current
  effective-field source for a peer arrow, or a cross-client transaction.
5. Rights releases its write permit during tab-wide Rights readback, then
  reacquires one for the derived write. Matching requires the intended
  Rights fingerprint **and the command's edit grant**. Readback runs on one
  tab-wide schedule of short steps after each Rights acknowledgement,
  coalesced onto shared ticks. Final metadata
  observation cannot replace that intermediate authority check. Publisher
  fields have explicit ordering/re-assertion handling; a rejection must not
  become a later implicit retry.
6. Other metadata observations retain their operation-specific predicates.
  **Read path for confirmation.** media-api's grouped read (`POST /images/mget`)
  and by-ID read (`GET /images/{id}`) are both realtime reads by ID with the same
  visibility rules: each sees a write as soon as it is stored, which is how
  Kahuna confirms. Search results can still lag until the index refreshes. The
  shared [confirmation read](../../../src/lib/confirmation-read.ts) reads by ID
  when at most 50 images are due in one eligible round, so results arrive per
  image, and uses one grouped read above that. Grouped bodies are treated like
  Search hits as possibly lagging. The
  [tuning guide](tuning-knobs.md) records why 50 is the retained default. The
  cutoff applies to the due round, not the original selection.
  Each by-ID result is handed to its owner as it returns. At most six by-ID
  reads are in flight per round. One failed read does not end observation for
  the others, but a session refusal anywhere in the round halts it before any
  later result can release further work. Rights readback, final metadata
  confirmation and the preflight reread of images a newer confirmation has
  overtaken use it, each with its own predicate; metadata bodies carry a
  version floor, so a later but unrefreshed Search hit cannot undo a by-ID
  confirmation. Full frame and Delete/Undelete use it too. Their changes need a
  different fence: Delete and Undelete do not change the image's version and a
  crop changes it but is not part of the metadata floor. A by-ID or grouped
  confirmation therefore records the confirmed state itself (deletion marker present or
  absent; crop present). For a short hold (`stateHoldMs`, 5 s against Search's
  roughly 1 s lag) a Search hit or grouped body that contradicts it is ignored
  unless the image's version is newer; the shown copy, or the confirming body if
  it passes every other fence, stays. Realtime by-ID reads are never held, so another user's
  reversal shows as soon as any by-ID read sees it, and this tab's own next
  acknowledged Delete/Undelete replaces its earlier state. Kahuna has no such
  guard: a stale Search result shows the old state until the index catches up.
  A by-ID confirmation is not vetoed by a later but lagging Search copy, but a
  later realtime copy still wins publication. A restored Upload duplicate keeps
  its special batch place until an ID-scoped ordinary search shows it restored,
  because the batch then reads it through Search; a restored confirmation,
  grouped or Detail body only prompts that check. Manual crop already confirms its single image by ID. Photoshoot
  edits confirm only the edited image; Grid then recalculates syndication rights
  on its shoot siblings server-side, which no client observes ([GRID-029](../bug-backlog.md#grid-029)). Metadata
  by-ID reads go through the shared read budget, except a user's own
  interactive preflight, which bypasses it as before. Final confirmation reads by ID
  only for live, non-resumed work whose due images are all acknowledged and
  can be retained safely. Resumed work, uncertain outcomes and a current
  standalone Detail owner keep the grouped path. Because results are accepted
  as they return, Activity advances image by image. Search membership and ordering still come from
  Search. An older indexed hit can reuse a retained fresher image at the hit's
  position; that continuity depends on the bounded cache still holding it.
  Verified peers can publish before an unrelated standalone Detail full read
  returns; Detail still needs its own full projection/freshness checks.
  Group rollover need not wait for an earlier group's final ACK or readback
  when admission, permits and observation capacity allow progress.

Dispatch progress publishes immediately. Execution, journal truth, Stop/session
control and terminal outcomes do not depend on a display callback being delivered.
Activity's per-save confirmed count includes settled and other live chunks even
when only one chunk's items are displayed. An image only moves from pending to
observed, never back, so the count never decreases. The header aggregates current work,
so its percentage can change when work enters or leaves that set.

### Write Contracts and Conflicts

One editor does not make these one write contract. Authority is operation-specific:
edit, archive, restore, crop and administrative capabilities are not interchangeable.

| Family | Stored unit / side effect | Correctness boundary |
| --- | --- | --- |
| Ordinary metadata, including date, Location and pill fields | Replaces the image's whole ordinary override map, not one scalar cell. | Fresh original/owning reads and merge/witness checks preserve unrelated values in this client. Different fields can still overwrite each other across clients: [GRID-020](../bug-backlog.md#grid-020). Date, Location, ordered Subjects and append/if-empty have distinct matching/merge rules. |
| Usage Rights | Rights object plus a separate derived ordinary-metadata write. | Record each step's delivery and observation; one acknowledgement does not prove the other. Current grant, ordering and explicit newer publisher edits remain protected. |
| Labels | Set-member add/remove, with list changes composed of steps. | Explicit adds do not read current membership. Removals resolve the exact advertised member; clear and mixed edits still use current membership. Opposite changes to the same member are ordered in this tab. A partly applied list is not atomic success. |
| Collection membership | Addition appends a filing record; removal reads, filters and replaces the list. | Explicit filing keeps the fresh image action and tree checks, then verifies the filed paths and dates rather than the whole collection list. Fill-missing and removal still reconcile membership. Concurrent removal can lose an independent add: [GRID-011](../bug-backlog.md#grid-011). Tree administration is separate. |
| Leases | Individual create/delete versus replacing a set; syndication addition can also replace. | Retain lease identity and set checks; clear/recreate can partially fail or change IDs: [GRID-027](../bug-backlog.md#grid-027). |
| Library | Sets/removes the explicit archive flag. | Other persistence reasons are not that flag; unarchive is not image deletion. |
| Photoshoot | Membership change can recalculate syndication rights on old/new shoot siblings. | Disjoint image IDs do not prove independence from another Photoshoot/Rights action. Preserve conservative compatibility; [GRID-029](../bug-backlog.md#grid-029) owns the observed server side effect. |
| Lifecycle, crops and uploads | Separate service commands and owners above. | Never infer deletion from absence, replay an uncertain transfer/crop, or substitute another owner's confirmation predicate. |

The [Grid commands](../../../src/lib/grid-commands.ts) own per-family construction;
the [legacy inventory](../01%20Research/01-kahuna-editing-inventory.md) maps
Kahuna's corresponding operations. These safeguards reduce reachable client
errors; they do not make server read-modify-write atomic across users/tabs.

#### Replacing a syndication lease

Before asking "Replace existing syndication leases", the lease editor reads
every target again by ID ([recheck](../../../src/lib/image-recheck.ts)) and
publishes what it read. The question and the approved lease IDs both come from
those reads. A failed or timed-out read falls back to the images shown.

The save-time guard reads each image's leases again. If the syndication lease is
not the approved one, nothing is sent for that image. Activity and the form say
that the syndication lease changed. Activity can select those images; selecting
from that row reads them again after the selection's own read.

#### Why an ordinary metadata save reads first

Grid has no "change only this field" request: a save replaces the image's whole
set of saved edits. Every client must therefore work out that complete set.
Kupua makes three reads, then one write:

| Read | Source | Purpose |
| --- | --- | --- |
| 1. Pre-check, shared by a group | media-api (search index, by ID) | The image still exists and may be edited. |
| 2. Original metadata, per image | media-api (search index, by ID) | The current value of a field nobody has edited; dropping an edit that merely repeats the original. Also rechecks the edit link. |
| 3. Saved edits, per image, last | metadata-editor (its database) | The set to change. Unrelated edits are carried over untouched. |

Do not replace read 3 with media-api's composite `metadata` or its copy of the
saved edits. Both come from the search index, which receives an edit after the
database does, so even a fresh copy can miss a save made a moment ago.

The **fingerprint** (`metadataWitness` in code) is a separate check, not the merge.
Grid's reply to a save contains the edits it stored, and Kupua keeps a summary
while another edit to that image is active or queued. Read 3 of the next edit must
match it, because metadata-editor's database read is not guaranteed current. After
three mismatched reads the edit is not sent.

For example, a colleague's Credit correction made after you opened an image is
preserved when you edit Description. This is not a lock: a change landing between
read 3 and the write can still be overwritten, and same-tab ordering does not cover
another tab or user. The merge belongs in the backend; the
[deviation entry](../deviations.md#ordinary-metadata-saves-read-before-writing-28-december-2026)
compares Kahuna, records the cost and says which backend change would remove what.

Explicit label adds ask Grid to add the specified members without touching
unrelated labels. Explicit additions of Labels, Keywords, People and Subjects,
including Upload copies to peers, send a write even if all requested values
are already present and can advance the indexed Last modified date. Keywords,
People and Subjects still merge from fresh original and override reads.
Collection fill skips existing membership; explicit re-filing records a new
filing date used by Added to collection. Neither timestamp is an edit history.
Success feedback does not separately count already-present members; failed,
unsent and uncertain writes still retain their own outcomes.

Bulk metadata saves reconstruct an exceptional terminal receipt from execution outcomes and send records. A sent target without a known outcome stays uncertain; deliberately stopped targets stay out of persistent Activity failures. Recovery retains recorded outcomes without resending them. A newer edit can supersede older unsent work, but does not erase a restored rejection merely by being submitted.

Soft Delete and Undelete share one editing-gated lifecycle owner across Search selection, Details and Upload. An acknowledgement is not a refreshed image: readback confirms Delete with an explicit deletion marker and Undelete with the marker cleared and Archive confirmed. An omitted image, singleton 404, or failed read does not prove deletion. A complete result set that fits can compact after confirmed deletion; scrolling lists retain the slot, withhold media and actions, and skip it in traversal. An unavailable captured target is not silently dropped to dispatch an eligible subset. A deleted re-upload can join its batch by exact ID without qualifying for ordinary Search; confirmed restore reconciles that membership. There is no Activity Undo.

Signed Upload deduplicates within a submission before transfer. At storage PUT dispatch, either the concurrent exact-ID lookup or the conditional transfer-recovery read can establish an ordinary prior image. A positive response takes precedence over a miss. Only a verified ordinary match supplies attribution; a missing or inconclusive lookup alone cannot authorize a filename caption. Transfer recovery requires its own miss without conflicting positive evidence. The attempt persists the match flag, not original attribution or proof of transfer success.

The [Upload page reader](../../../src/dal/upload-page-reader.ts) combines submitted images and `My other uploads` in one scrolling list. Both the lower count and lower rows exclude the entire selected batch. When following a small fresh submission at the top of the default Form, the first window can fetch fewer lower rows without reducing the total or dropping submitted images. A forward refill completes the ordinary window. Page delivery, an editable field, a write acknowledgement and Activity settlement are distinct events. [The upload contract](../../../src/dal/grid-api/README.md#upload-transport-and-jobs) describes eligibility and paging; [the visual ledger](../mutation-ui-visual-ledger.md#how-activity-reads) owns presentation details.

## 3. What is remembered, and where

| State | Lifetime and recovery contract |
|---|---|
| Live metadata saves, panel/arrow bindings, retries, Full frame receipts, upload observers, crop callbacks, freshness facts, toasts | In memory. The page loses these instances on unload. Some work and safe retry context are reconstructed from the stores below, not by persisting the live UI. Finished metadata receipt history is not recreated. |
| [Unfinished-work journal](../../../src/lib/work-journal.ts#L372) | Per-tab session storage for metadata and Full frame. Real reload and Web Lock claim gate continuation; copied/non-reload startup discards these records. Metadata can continue provably unsent work and the separately guarded derived step; potentially sent work is not blindly repeated. Full frame preserves uncertainty/locks. Closing a journal is not acknowledging the terminal issue. [Recovery issues](../../../src/lib/recovery-issues.ts) report noteworthy write failures, unavailable recovery and unsafe/unknown discards, not every discard. |
| [Crop save, locks](../../../src/stores/crop-save-store.ts#L148) and [frame draft](../../../src/lib/crop/crop-draft.ts) | Separate session keys. Startup with editing enabled can recheck a pending crop without resending; it does not use the journal's reload-only Web Lock gate. Recovery terminal issues are recorded only on real reload. Draft geometry is not a receipt. |
| [Upload descriptors](../../../src/lib/local-batch-storage.ts) | Per-tab `kupua:uploadBatch:v2:<id>` records phases, identities when known, submission evidence, presets, typed follow-up needs and dismissal. No file bytes. 2 MiB budget; old batches ordinarily age out after 24 hours unless outstanding work or undismissed problems protect them. Failed saves can leave a stale descriptor while transfers continue. Same-tab reload automatically rechecks eligible accepted uploads with known status IDs under ownership rules. Copied tabs do not inherit live follow-up authority. Restored upload checks are read-only, including an explicit recheck without original live ownership. Never automatically resend a file or infer nothing was sent from a missing saved ID. Automatic follow-up edits record no metadata Activity entry (Upload owns them); if the descriptor cannot be stored and the page then reloads, that follow-up outcome is lost, an accepted limit. |
| [Collection tree administration](../../../src/lib/collection-tree-command.ts) | After an acknowledged change Browse is re-read immediately and twice more (about 3 s and 10 s), dropping any read older than one already shown. Acknowledged is saved: there is no not-visible issue or lag message. Rejected and uncertain outcomes have distinct feedback. |
| [Terminal Activity issues](../../../src/lib/activity-issues.ts) | Separate bounded, coalesced `kupua:activity:v1` session record (24 hours, 200 entries, serialized string length capped at 256 × 1024, up to 500 stored image IDs per entry with true count). Idle restore after real reload, not copied-tab continuation. Owners push terminal facts; producers include metadata retry and batch issues, recovery, crop, Full frame, collection administration, image lifecycle and download. No durable successful-work ledger. Metadata [reconstructs eligible retry needs](../../../src/stores/metadata-editor-store.ts#L322) under synthetic save IDs, but restore is **not** evidence of a visible Retry control. A later confirmed edit can reconcile earlier matching live issues and restored complete, single-outcome overwrite receipts; ambiguous restored receipts stay visible. Upload transfers and automatic follow-ups remain owned by Upload. |
| [Details text drafts](../../../src/lib/details-draft-persistence.ts), [selection](../../../src/stores/selection-store.ts#L749) | Separate session records. Supported single-image overwrite drafts reopen unsent after real reload (not Date Taken, prepend/append, labels, batch or Upload autosave drafts). Changed baseline and unrestorable states are known but not shown. Selection restores IDs and anchor, not image bodies or grants. |
| [Session handling](reauth.md) | Quiet renewal first (also re-checked quietly when the tab regains focus while the notice shows); eligible auth-refused in-flight Grid requests can be held and resent after verified same-account sign-in. Metadata/Full frame work halted before send on session loss is not automatically replayed on sign-in; this is different from ordinary journal continuation on reload. An already-dispatched signed storage transfer is outside this resend path. A receipt's recorded cause/time is not the live session state and does not imply a permanent Reload instruction. The short local-storage quiet-renewal cooldown is not work or credential storage. |

An upload status ID identifies the image, not a transfer receipt. Manual rechecks can find an image without clearing its uncertain-transfer notice. Live signed-queue recovery is narrower: verified availability lets the queue continue without a transfer warning, while retaining the uncertain receipt internally. The original live session can start the usual metadata follow-ups. Pending follow-ups are published with image completion, before Activity can show success. On reload, unsent recovered follow-ups stay unsent; dispatched work may be checked without resending. Dismissal changes presentation, not the recorded outcome or permission to resend.

An accepted exact API selection read can resolve an acknowledged-but-unseen lifecycle warning for the matching action and image. Activity's Select it can request one fresh check for those IDs even if cached, waiting for overlapping selection reads first. A newer lifecycle action invalidates only overlapping checks. Live locks are independent of persisted Activity rows and are not released by dismissal or by reconciling an unknown write.

Here **after reload** means in the originating browser tab, including after same-account reauthentication where applicable. It does not promise survival across closing the tab, a different tab or device, or a different account. Browser restoration is not a product-wide history contract. Payloads are not an audit log: never retain credentials, signed URLs, cached grants or replayable requests for Activity. Do not put persistence, broad subscriptions or per-item issue aggregation in scroll/render hot paths.

## Capability Scope

| Available operation | Boundary |
| --- | --- |
| Ordinary metadata, date, Location, Keywords/People/Subjects and labels | Configured-domain editors are separate. Description modes and batch arrows retain their own semantics; no per-field scheduler. |
| Guardian Rights and derived metadata; manual leases; Library; Photoshoot | No category-triggered leases, direct syndication/Photo Sales writes or templates in this scope. |
| Collection membership, drops and bounded tree create/delete | Administrative node operations never delete images; [server concurrency limits](../bug-backlog.md#grid-011) apply independently of client ordering. |
| File upload/re-upload, local batches, Form, automatic filename/preset follow-ups and manual edits | API-only Upload; combined ordered batch/other-upload sections have independent paging/counts. No URL import, retained file bytes, durable browser-wide batches or Upload selection. The [API contract](../../../src/dal/grid-api/README.md#upload-transport-and-jobs) and [component guide](component-detail.md) own mechanics. |
| Soft Delete/Undelete | No hard delete or automatic crop/usage cleanup. Restore also archives, not a byte-for-byte undo. |
| Rectangular manual crop, bounded Full frame and saved-crop browsing | Manual saves and Full frame use separate execution and observation owners. Saved-crop download is not connected. |
| Original single/ZIP download, original/saved-crop drag and Share with URL | These are not ordinary metadata mutations; partial download and URL limits remain distinct outcomes. |

Hard delete, privileged crop/usage removal and guided takedown are not connected
commands. Templates and configured-domain editing are outside the mutation
surface described here.
