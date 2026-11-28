# Last edit wins: field-level supersede plan (draft, 28 November 2026)

Status: **planning draft, not approved, nothing implemented.** Written for independent challenge and detail-filling by other agents. Implementation starts only after the stress sessions in [editing-queue-design.md](editing-queue-design.md) §11 are finished, edit speed is tuned and the current uncommitted editing work is committed.

## 1. Problem

On the search page, in image detail and on the Upload Form, a manual edit is blocked or delayed by this tab's own earlier work on the same image, even when the two touch different fields. Observed (B1): a 100-image Usage Rights batch runs; the user selects one image from it and cannot edit its Description until the batch settles.

Two mechanisms, both found by reading code (not by running):

1. **Authority fence** (committed, `image-read-freshness.ts`). Admitting an operation marks the image `command: "submitted"` and withholds its edit grant until a newer read arrives. Every editor for that image disables with it. Labels additionally refuse with `conflict` while the image's own command is in flight (`hasImageCommandConflict`, `admitLabelObservation`).
2. **Whole-action ordering** (uncommitted gate in `edit-scheduler.ts`). A later save touching any image of an earlier action waits for the whole earlier action, not for that image's item. The per-image lanes described in [editing-queue-design.md](editing-queue-design.md) §3.2 exist in the scheduler but the metadata store does not use them for ordering.

A stepping-stone change (28 November) lets metadata editors stay usable while only the fence withholds the grant, locking only fields with pending work (`isEditGrantRetained`, `useRetainedFieldAccess`, `hasPendingFields`). It does not change queueing.

## 2. Operator decisions (28 November)

- **Last explicit intent wins, always.** A manual edit is never blocked or locked because other edits for that field are incoming, running or queued. Not for any field, including Photoshoot, Labels and Library.
- **The system must know** that a field has pending edits and, ideally, what the latest of them is.
- **Supersede per item, where an item is one field on one image**, not one image. Queues should be of items. A new edit for a field invalidates earlier waiting items for that field, so it is naturally first; nothing "jumps".
- **No dialogs, no confirmation, no layout shift.** Indication is deferred to UI design (ideas: different pencil colour, inline message without CLS). There is no Undo: adding a new edit supersedes the incoming one.
- **Rights, derived fields:** editing Byline, Credit or Image type while a Rights save for that image is pending cancels only that derived write; the Rights category still saves.
- **Multi-image manual edits** supersede per item. Whether they also get interactive priority is open (§6).
- **Photoshoot barrier:** the operator does not understand why it exists. Research and reason it here before designing (§5).
- **Labels are in the first implementation** unless real reasons are found to defer them. (§4 records what the code shows.)
- Kupua has no users; half-built intermediate states are acceptable.

## 3. Target model (to be challenged)

- **Item** = `(imageId, fieldKey)`; `fieldKey` as in `editKey` (`location_*` components, publisher-derived fields, `labels`, `archived`, `photoshoot`, `leases`, `collections`, …).
- **Supersede on submit.** Submitting an intent for items X cancels every earlier item for the same keys that has not been sent: scheduler `stop(imageIds)` on waiting entries, receipt state `superseded` (already in the design's ledger). A sent write cannot be cancelled; the later write is ordered after it and lands last.
- **Ordering** per item key for queueing, supersede and awareness. **Write serialisation may still have to be per image** for families that share one server resource: `edit-metadata` rereads the whole image and PUTs the whole metadata object (`grid-commands.ts` ~483-566, `metadataChange`), so two concurrent writes to different fields of one image could overwrite each other. Suspected, not verified: confirm in `metadataChange` and the metadata service. If true, the model is "queue and supersede by field, write by image for the metadata resource". Families on separate resources (labels sub-resource, collections, leases, archive, photoshoot) could overlap.
- **Awareness.** The store exposes, per `(image, field)`: pending count and the latest pending intent (kind, value, origin, action id). The UI reads this; it does not infer it.
- **Authority.** The fence stays as a read-consistency device but never disables a field by itself. Writes keep their send-time re-read and grant re-check (a withdrawn grant makes that item not sent).
- **Precedents already in the code:** `flush` stops older unsent drafts of the same field; `editedSinceLoad` stops pre-reload work overwriting later edits; pending values already display optimistically while "Saving…".

## 4. Facts about families (verify before design)

| Family | Today | Needed |
|---|---|---|
| Metadata scalar, pills, Location | Metadata store; preflight re-read; edits grant checked at send. | Per-item supersede; no whole-action wait. |
| Usage Rights | Two writes (rights PUT, readback, derived POST). Reserves publisher Byline/Credit/Image type keys. | Derived-write cancel per decision; check `derivedOwners`, journal `derivedAfter` and reload resume. |
| Labels | Two paths: label store (`add-labels`/remove commands, `hasImageCommandConflict` refusal, captured authority) and metadata store (`edit-label-list`, already used by Form and pills). Authority is the same `edits` link as Keywords/People. Wire difference: labels are a metadata-service sub-resource (POST add, per-label DELETE), Keywords/People are fields of the metadata PUT. | **Operator hypothesis: Labels are no different from Keywords or People, and the label-specific code (separate store, `conflict` refusal, captured-authority path, `labelTargetKey` reservations) is a remnant of Labels being the first edit added to the app. Agents must check each label-specific branch for a real reason (server, permission, wire format) and delete those with none.** Route label edits through the metadata/lane path. |
| Leases, collections | Metadata store; per-family grants from overlay actions. | Per-item supersede; grants re-read at send already. |
| Library (archive) | Library action; `hasPendingField(id, "archived")` refuses double submit. | Trace combinations (§5); operator view: a later edit makes the image persisted anyway ("Edited"), so add-to-library and remove-from-library look benign. |
| Photoshoot | Serial dispatch; the gate (`createEditGate`) treats `photoshoot` as conflicting with `rights` and other photoshoot actions; executor reads shoot member rights before and after each change. | §5.2 research. Operator: syndication-rights recalculation (from photoshoot membership) has **nothing to do with Usage Rights**. If true, the photoshoot↔Rights ordering is unfounded. |

## 5. Research to do before design

1. **Image freshness facts** (`ImageFact`: one `operation` and one `command` per image). How should two or more concurrent operations on one image be tracked? Per-item facts, or per-operation? List every reader of `hasImageCommandConflict`, `hasNewerImageOperation`, `isLabelAuthorityCurrent`, `resolveImageOverlay`, `isImageMetadataCurrent`.
2. **Photoshoot barrier.** Written reasons found so far: a Photoshoot change recalculates syndication rights across old and new shoots, so different target IDs do not prove independence; the executor reads shoot-member rights before and after each change (kupua-edits-steps, Step 16 and the compatibility table). **Operator statement: syndication rights are internal propagation of externally acquired rights information from one photoshoot member to the others and are unrelated to Usage Rights.** Verify against metadata-editor and syndication code. If confirmed, remove the Rights↔photoshoot ordering from the gate (and the dead `shoot-rights` rules); decide separately whether photoshoot↔photoshoot ordering is needed for the executor's before/after reads, and whether it can be an ordering aid that never locks and never waits for a whole batch.
3. **Library combinations.** Table of (archive on/off requested) × (in-flight/queued: Description, Rights, lease, collection, photoshoot, label) × (outcome, persisted reasons before/after, button shown). Confirm the server archive endpoint does not itself reject.
4. **Rights derived cancel.** Mid-flight states: before rights PUT; between PUT and readback; derived queued; derived sent. What does cancel mean in each, what does the receipt show, how does reload resume behave?
5. **Multi-image supersede.** Priority class of a multi-image manual edit; partial supersede of a bulk item set; receipt wording for "99 of 100 applied, 1 superseded".
6. **Upload follow-ups** (automatic filename descriptions) are superseded by a manual edit of the same field; confirm they never resurrect after supersede or reload.
7. **Performance.** Supersede lookup must be O(items touched), not O(queue). Per-item lanes must not slow 500-image batches (matched baseline in [editing-performance-evidence.md](editing-performance-evidence.md)).

## 6. Open questions

- Priority of multi-image manual edits relative to bulk work (operator undecided between "same as single" and "queue normally").
- Photoshoot barrier outcome (§5.2).
- How the UI indicates a pending edit and what it shows about the latest pending value (deferred; no dialogs, no CLS).

## 7. Proposed slicing (each slice testable on its own)

1. **Pending-edit awareness** in the store: per `(image, field)` pending count and latest intent; no behaviour change.
2. **Per-item ordering and supersede** for metadata scalar/pill/Location/lease/collection items in scheduler and store; remove the whole-action wait. Fence no longer disables fields.
3. **Rights derived cancel** and journal/reload behaviour.
4. **Labels** onto the same path; freshness facts reworked for concurrent operations (§5.1).
5. **Library and Photoshoot** after §5.2–5.3 are decided.
6. **UI indication** once the model is settled.

## 8. Test strategy

Real-store ordering tests (no mocks of the gate): item supersede, last write order on the server fake, Rights derived cancel at each state, reload with superseded items, uncertain write locks only its own item. Browser journey: B1 itself, with an assertion on write order for the edited image. Reuse existing fixtures and journeys; amend before adding.

## 9. Risks

- Freshness facts are the lowest layer and are single-slot; changing them touches reads everywhere (search results, selection cache, overlays).
- Two label paths and two metadata paths with different grant semantics.
- Interaction with the work journal and reload resume (recorded work must not undo a later edit).
- Scope growth: keep to the sequence above and measure before each slice.
