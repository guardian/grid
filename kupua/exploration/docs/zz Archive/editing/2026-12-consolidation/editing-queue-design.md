> Archived on 18 December 2026. Historical evidence and decisions, not current instructions.
> Start with the [comparison overview](2026-12-20-editing-performance-overview.md),
> [work plan](2026-12-19-editing-performance-work-plan.md),
> [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md)
> and [comparison playbook](../../../browser-playbook/editing-comparisons.md).

---

# Editing Queue Design (28 November 2026)

**Status:** design record with as-built decisions. Field-level supersede,
per-image and per-family ordering, interactive lane promotion, journal and Rights
permit release/reacquisition are implemented. The blanket uncertainty hold was
removed; explicit eligible Retry shipped, attributable repair did not. Lease adds
retain their replay lock. Freshness retains parent-side grant checks and selection
hydration guards; these are not editor locks for this tab's own writes. Rights
re-assertion is journaled per image and does not revive unsent or refused work.

Crop remains on its own execution plane. The proposed universal observer was
not selected; shared read budgets and Rights readback cover the selected scope.
Section 11's complete stress programme has not run. Selected December overlap
checks are [recorded separately](editing-performance-evidence.md#manual-batch-correctness-follow-up-8-december).
Current persistence and ownership are described in the
[mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md).
Evidence stays in the
[evidence ledger](2026-12-20-editing-performance-overview.md); feature scope and prerequisites
stay in the [editing steps plan](gradually-growing-teeth.kupua-edits-steps.md).
Read the [decision summary](editing-performance-evidence.md#decision-summary-matched-rights-bracket-28-november)
first if the numbers below are unfamiliar.

## 1. What users must be able to trust

Kahuna users wait for everything to finish and then repeat their edits, because
they cannot trust it. Kupua's queue should make that habit unnecessary:

1. **What I asked for is what gets done.** An action applies to the images it
   captured when I pressed the button. Later arrivals are never silently added.
2. **A later edit to the same image wins.** Edits to one image happen in the order
   I made them. Nothing I did earlier overwrites something I did later.
3. **Nothing is sent twice behind my back.** If Kupua cannot know whether a write
   reached Grid, it says so. It does not resend that write automatically.
4. **I am never stuck waiting for unrelated work.** While a 500-image batch runs,
   I can search, browse, open another image and save a field on it in about the
   same time as when Kupua is idle.
5. **Batches are at least as fast as Kahuna's**, wherever Kahuna gets the result
   right at that scale.
6. **Work continues while I move around the app.** Navigating, searching, changing
   density and opening detail views do not pause, cancel or hide work. Surviving a
   tab reload is desirable, but less important (Section 8).
7. **Every outcome is known and can be shown.** Each image in each action ends as
   saved and visible, saved but not yet visible, rejected, not sent (with a reason),
   stopped or uncertain. A future persistent messaging surface displays these
   states. That surface is out of scope here, but it needs this data.

These promises apply to one browser tab. They do not provide cross-client
transactions. Another user or tab can still change the same image.

## 2. Why the current queue cannot meet them

The code is correct in the cases it covers. Its structure is the bottleneck.

| Constraint today | Where | Effect |
|---|---|---|
| One active action for metadata and labels, plus one waiter; the next arrival is refused as busy | [`createBatchQueue`](../../../../../src/lib/batch-execution.ts) `maxQueued: 1`; [`admitLabelObservation`](../../../../../src/lib/image-read-freshness.ts) caps active groups at 2 and observation targets at 200 | Users cannot queue a third action. Ordering is global rather than per image. |
| Each Rights command holds a dispatch slot through index readback and the derived write | [`executeGridCommand`](../../../../../src/lib/grid-commands.ts) edit-rights path; `dispatchConcurrency` of 5 in [the editor store](../../../../../src/stores/metadata-editor-store.ts) | Five slots spend most of their time waiting for indexing. 100 Rights take about 40s locally; Kahuna takes about 6s. |
| Unrelated manual edits enter only at 100-target group boundaries, through loans and borrowed turns | `lendWaiting`, `borrowTurn`, details/settled/upload turns in `runSave` | A Description waited 6.7–35s behind a Rights batch, versus about 1s in Kahuna. Every new case adds another special turn. |
| Each operation has its own readback timers and requests | `createRightsReadback` per operation; per-operation `startObservation` | Polling does not scale with the number of concurrent actions. |
| Labels, metadata and crops each have their own queue and ordering code | label store grouped path, metadata store `runSave`, image-action store | Every family repeats the same ordering logic, with small differences. |

The research isolated the two causes. A synthetic model that released the Rights
slot during readback finished the same 100 images in 6.3–6.6s, rather than
9.8–11.0s, with the same peak of 25 writes. A synthetic independent lane started
a manual write in about 0.66s instead of 6.65–7.60s. Neither model enforced
same-image ordering. This design keeps both gains and makes ordering explicit.

## 3. The model: actions, image lanes, a transport pool and a shared observer

```mermaid
flowchart LR
  UI[Form / arrows / selection / Upload follow-ups] -->|submit| L[Edit ledger: actions and items]
  L --> LN[Image lanes: per-image order]
  LN -->|lane head ready| S[Scheduler: classes and fairness]
  S -->|permit| T[Write pool: N concurrent writes]
  T -->|ack + witness| LN
  T -->|awaiting index| O[Shared observer: batched reads]
  O -->|matched| S
  O -->|observed / deadline| L
```

### 3.1 Ledger: actions and items

Every save becomes one **action**: id, sequence, family, intent, class, immutable
target IDs and authority captured at submission. Each target becomes one **item**
with a single state machine:

`waiting → preparing → writing → acknowledged → observing → observed`

The terminal alternatives are `rejected`, `not-sent(reason)`, `stopped`,
`uncertain`, `superseded` and `deadline`. A `deadline` item that Grid acknowledged is saved: readback is a quiet correction, not a user-facing state, so it creates no retry need, issue or upload attention.
Rights items have one internal step between their two writes:
`writing(rights) → awaiting-index → writing(derived) → acknowledged`.

The existing `MetadataReceipt` items, label receipts and Full-frame receipts are
projections of this ledger. The current UI keeps working, and the future
messaging surface reads the same source.

### 3.2 Image lanes: correctness

Each image has one ordered lane. Items join it in action-sequence order. An item
may begin to write only when it is at the head of its lane. It leaves the head
once its **last write is acknowledged with a known witness**, or it ends without
writing (rejected, not sent or stopped).

- The lane does not wait for Elasticsearch visibility. A successor reads its
  source from the metadata-editor resource and checks it against the
  predecessor's witness. This already happens in `executeGridCommand` through
  `getMetadataWriteWitness` and the source-read retries. Waiting for indexing
  would serialise unrelated work behind index latency without making it safer.
- An `uncertain` write blocks its lane. It is uncertain whether that write was
  made and when it might land. Later items for that image become
  `not-sent: an earlier change to this image could not be confirmed`. Like a crop
  lock, the block expires after the command timeout plus a margin. The user can
  then repeat the action deliberately. Kupua never repeats it automatically.
- All families share one lane per image: metadata fields, Rights, labels,
  collections, archive, leases and photoshoot. Some are separate server resources
  and could safely overlap, but same-image overlap is rare. One rule is easier to
  reason about and to test.
- Crops do not use the metadata lanes. They use cropper, change only exports, and
  already have per-image crop locks (`beginCropSave`). Future **Delete** uses the
  lane as an exclusive terminal item. It waits for earlier items on that image.
  When it is acknowledged, later items become `not-sent: image deleted`. Restore
  uses the same lane and, as in Grid, archives the image (Add to Library) before it
  clears the soft-delete marker, so the reaper cannot take it straight back
  ([inventory](../../../01%20Research/01-kahuna-editing-inventory.md), Delete and Undelete). **Download** is a read and never uses a lane or a write permit.
- **Photoshoot is a barrier.** Through syndication rights, it can affect images
  other than its targets (Step 16). A photoshoot action waits until every earlier
  Rights or photoshoot action has finished writing. Later Rights or photoshoot
  actions wait until it has finished writing. This replaces the `shoot-rights`
  rules in `canLendEdit`.

The lane needs no new per-image facts. It sits on top of the existing freshness
facts (`hasImageCommandConflict`, metadata witnesses and grants). Fresh-merge
rules, grant checks and fingerprints stay as they are.

### 3.3 Scheduler and write pool: speed and fairness

One tab-wide **write pool** allows up to N concurrent network write phases. A
write phase is the source read plus its PUT or POST. **No item holds a permit
while it waits for indexing.** That change produces the read-wait gain.

When a permit is free, the scheduler picks the next item whose lane is ready, in
this order:

1. **Continuations.** A Rights item whose indexed Rights matched, and now needs
   its derived write. Finishing started work first limits half-finished Rights.
2. **Interactive.** A single-image user save: Form field, arrow on one image, Pill
   or Rights editor on one image.
3. **Automatic.** Upload follow-ups: filename description and preset labels.
4. **Bulk.** Items from multi-image actions. Active bulk actions take turns, so a
   5-image action is not stuck behind a 500-image one.

Two guards prevent starvation. Bulk is always guaranteed at least half of N when
it has ready items. Interactive and automatic share at least R reserved permits,
so a manual save never waits for bulk permits to drain. Throttling (429) applies
a pool-wide backoff and temporarily reduces N, then recovers gradually. The
existing `throttleDelayMs` becomes this backoff.

Across images, sequence is not a correctness promise, so a later manual edit to a
different image may overtake a batch. The current "earlier waiter" rule becomes:

- **per image:** strict order (lanes);
- **across actions:** fair progress, with one exception. Photoshoot barriers
  keep strict order.

**Starting values, which are not capacity claims:** N = 24 writes, R = 4 reserved
permits and at most 2× N items started but unfinished per action. Local evidence
reached about 6.3–6.6s with a peak of 25 combined writes. Kahuna peaked at 44–60
combined writes. These are tuning constants in `constants/tuning.ts`. Shared-service
safety needs the operator-run campaign before rollout.

### 3.4 Shared observer: index visibility

One observer serves all actions. It collects every item that is waiting for index
visibility: Rights before the derived write, and every item after
acknowledgement. It reads them in batched multi-ID requests of up to 50 IDs, with
at most 2 requests in flight. Each item's cadence comes from the current policy,
including the retained 1s early Rights read and existing deadlines. The matching
predicates (`matches`, Rights/metadata/grant fingerprints, crop export matching)
are unchanged. Only ownership of the timers and requests moves.

The observer replaces per-operation `createRightsReadback` instances and
per-operation `startObservation` loops. With several concurrent actions, the
number of requests stays bounded instead of growing with each action.

## 4. Stop, failure and session expiry

- **Stop an action:** its items that have not begun writing become `stopped` and
  leave their lanes. Items already writing finish. A Rights item whose Rights
  write has already been sent also completes its derived write. That avoids
  leaving creator, credit and image type out of step with the new Rights. Stop
  never retracts a write.
- **Rejected or blocked item:** it ends, and its lane moves to the next item.
  Other items in the action continue. Grouped all-or-nothing actions (archive,
  photoshoot, label-list additions to many images) keep their rule: an
  ineligible member stops the rest.
- **Uncertain write:** this follows Section 3.2. Uncertainty does not stop the
  rest of the action unless the response indicates a session or service failure.
- **Session expiry (401/419) anywhere:** this halts the whole pool, as
  `invalidateGridSession` does today. No new write phases start. Unsent items
  become `not-sent: reload required`. Items awaiting their derived write report
  "Rights saved; metadata from Rights not sent". The existing reload-reason fix
  is kept.
- **Read failures in the observer:** affected items fall back to
  `deadline` or `unavailable`, as today. They never turn into resent writes.

## 5. Concrete scenarios

| Scenario | Today | Design |
|---|---|---|
| 100-image Rights, nothing else running | About 40s at 5 slots, observed locally; Kahuna about 6s | Each permit is held for about 100ms of write time and released during indexing. Target: within a small tolerance of Kahuna on the matched cohort. |
| A Description on an unrelated image during that batch | Waits for a 100-target boundary: 6.7–35s | Interactive class with reserved permits: write starts in under 1s. |
| A Description on an image the batch has not reached yet | Global FIFO | Sequence decides. The batch item goes first if it was submitted first. Its lane releases after its writes are acknowledged, not after indexing, so the user's edit follows within about a second of the batch writing that image. |
| 30 uploads finish while Rights runs | Experimental filename turn at group boundaries | Automatic class receives free permits but cannot take bulk's guaranteed half. Special turns are not needed. |
| A third action while two are active | Refused as busy (labels) or queued behind everything | Accepted, up to a generous action/target bound, then progresses fairly. |
| Same image edited twice quickly | Witness check plus global order | The lane keeps the order, and the witness check keeps the fresh merge. |
| An earlier write times out (uncertain) | `hasImageCommandConflict` blocks later items as conflict | Same rule, with a clear time-boxed lock and reason. |

## 6. What happens to the existing code and the uncommitted work

**Kept as they are:** `executeGridCommand` validation and per-command protocols,
freshness facts and witnesses, matching predicates, publication, Form pending-authority
presentation, and crop save resumption.

**Replaced:** `createBatchQueue` (slots, loans, borrowed turns, private heads),
the lending and grouping parts of `runSave`, the label store's grouped path, the
per-operation dispatch in `createMetadataEditExecution`, the per-operation Rights
readback, and the 2-group/200-target admission ceiling.

The Rights command splits into two pool-scheduled write phases separated by an
observer wait. This is the one protocol-level change. Its order of requests,
predicates and outcomes stays the same.

**Uncommitted work:**

- The *reload-reason fix* and the *Upload Form disabled-controls fix* are keepers.
  They are independent of this design.
- The *early 1s Rights read* is kept. It becomes part of the observer's Rights cadence.
- The *filename upload turn* is useful now, but the automatic class replaces it.
  Keep it until Phase 2 lands, then delete it with its lending code and tests.
- The experimental code is coherent and validated, apart from the unresolved E2E
  restoration flakes. Committing it as a checkpoint before Phase 1 is reasonable.
  The operator decides.

## 7. Build phases

Each phase leaves the app working and the full required suites green.

1. **Scheduler core.** Add a pure module for ledger items, lanes, classes, permits,
   Stop, halt and barriers, with fake-clock unit tests. It is not wired into the
   app. Its tests encode the guarantees in Sections 3–4: same-image order,
   uncertainty lock, Stop, halt, barrier and anti-starvation.
2. **Metadata and labels on the scheduler.** Route the metadata and label editor
   stores through it, initially with unchanged Rights command behaviour. Delete
   loans, turns, the filename turn and the busy ceiling. Existing component tests
   for ordering, Stop and session failure are the regression net. Update
   assertions that expect busy refusals or 100-target boundaries, and record each
   change.
3. **Split Rights and add the shared observer.** Release permits during indexing
   and centralise readback. Then rerun the matched Kahuna bracket once: same
   cohort, with independently verified final values and request counts. Run the
   manual-overlap check once.
4. **Full-frame crops in the same pool,** in their own family and without lanes,
   so one tab has a single request budget. Keep per-image crop locks.
   *Superseded by the operator's decision of 28 November; see "Phase 4 as built".*
5. **Reload journal** (Section 8), after operator confirmation. *Built 28 November; see "Phase 5 as built".*
6. **Delete/restore and Download** join through their feature steps, using the
   lane and the read path described in Section 3.2. Undelete archives first (Grid sets `archived` before clearing the marker).

Phases 1–3 deliver the speed and responsiveness goals. Phases 4–6 are independent.

**Phase 5 as built (28 November):** one per-tab journal (`src/lib/work-journal.ts`) serves metadata saves, label-editor saves and Full frame batches. Kupua marks an item as sending when it passes its Stop check just before the write, or for a crop, as its POST starts. It records Rights acknowledgements before the indexing wait and the derived write just before it is sent. The editor and batch receipts mirror acknowledgements and outcomes. A reload resumes each record in submission order under a Web Lock. The action reappears with its earlier items in place. Unsent items go through the usual preflight. A Rights item with an unsent derived write sends a `derivedAfter` command: it reads the source again and waits for the shared readback's Rights, metadata and grant predicates, then POSTs only the derived write. An item recorded as sending is shown uncertain, watched for visibility and lane-locked (scheduler `lockLane`; for Full frame, a crop lock). Label-editor records resume as equivalent metadata-editor `labels` saves, so their progress appears in the selection panel rather than as label receipts.

Uploads cannot resend unsent files, because `File` objects do not survive a reload. Accepted uploads resume status reads under a per-batch lock, and their captured follow-up intents are kept in the batch record until sent. Files that were waiting or mid-transfer stay interrupted, as before.

Once a page really unloads (a `pagehide` that is not persisted), the journal accepts only new sends and keeps its records. Without this, a source read aborted by the unload recorded a provably unsent item as "not sent", and the reloaded page never continued it; the browser journey caught this. Hosted cross-origin keepalive with a CORS preflight works in Chromium 151 (local two-origin probe), so `sendWrite` keeps keepalive for those writes. Other browsers are untested.

Known limits:

- After a reload, an uncertain metadata write is matched only where its predicate needs no recorded `expected` value. For example, an uncertain scalar edit stays uncertain even if it landed.
- The upload row's follow-up summary still says "not confirmed before reload" while the resumed follow-up saves run.
- Form draft tracking (`formRightsSaves`, captured drafts) is not restored.

**Cold review of Phase 5 (28 November), all fixed:**

- **Duplicated tab could resend work (S1).** A copied record can be stale once the original tab finishes, so a lock alone was not enough. Only a reload navigation now resumes work; any other load (duplicated tab, restored tab, history) forgets copied records.
- **"Check again" could send preset follow-ups in a tab that does not own the upload (S1).** Only the owning tab now sends them.
- **A restored uncertain crop unlocked too early (S1).** Its lock now runs for the crop request's full timeout.
- **Large resumed saves were refused (S2).** Restored items now count towards observation only, not the send limit.
- **A failed resumed preflight dropped earlier outcomes (S2).** Restored outcomes are now kept.
- **A new Full frame batch could take the slot during restoration (S2).** The slot is now held while the record is claimed.
- **A restored save refused for capacity kept its record (S2).** The record is now closed.
- **Accepted uploads left uncertain did not resume (S2).** They now resume their status reads.

**Phase 3 as built (28 November):** a Rights item calls `release()` after its Rights PUT is acknowledged. It waits in one shared Rights readback per tab, which keeps the 1s early read, deadlines and exact predicates. It then calls `reacquire()` for the derived POST. The lane and gate stay held throughout. A halt while it waits yields `"halted"`, which is reported as acknowledged, `metadataFromRights: "not-sent"` and reload required. The readback follows the session latch instead of keeping its own, so `resume()` after re-authentication works. Two parts of Section 3.4 are not built. Non-Rights observation still runs one loop per operation, bounded by the shared read budget. A single observer for every item was not needed to fix the bounded-read finding. One matched local bracket gave Kahuna 6.47/6.50s and Kupua 9.26/7.92s, all values verified, with Kupua's peak at 20 writes against Kahuna's 52–54. A manual Description started its PUT 0.86s after input. Parity is limited by the bulk permit share and by readback cadence after the early read; see the [evidence ledger](editing-performance-evidence.md#phase-3-scheduler-matched-rights-bracket-28-november). Changing either is an operator decision.

**Cold review of Phase 3 (28 November), all fixed:** lease and collection commands now check Stop before the write rather than before their reads (S1). A user's own preflight read bypasses the shared read budget, so background reads cannot time it out (S2). A shared Rights poll's read timeout follows its latest deadline, so an older image's deadline no longer cuts short a younger one's last read (S2). A poll covers at most one mget request's worth of IDs, so each budget slot is one HTTP request (S2); the single-image standalone confirmation read remains outside the budget. An item that started before a halt can never take a continuation permit, even after `resume()` (S3). Pool size, reserved permits and `BATCH_POLICY` now live in `constants/tuning.ts`.

**Phase 4 as built (28 November):** the operator decided crops run on their own plane, not in the metadata write pool. Cropper is a separate service, and one crop POST can take minutes while every rendition is generated. Holding metadata permits for that long would starve edits. Crops share no gate, scheduler, read budget or lane with metadata and label editing, and they don't wait for or hold up that work. Full frame stays at one active batch of at most 50 images. A new batch is refused while one saves; a briefly built multi-batch queue was reverted at the operator's request. The unused one-waiter `createBatchQueue` is deleted. The crop ceiling, batch size and visibility window are in `constants/tuning.ts`. A saved crop's extra Detail refresh no longer delays confirming the batch's other crops. Progress stays observable per item in `fullFrameBatches`, and for manual crops in the crop-save store. Following the operator's decision, Full frame no longer waits for a pending metadata save on the same image. It acts on the image's last-known crop permission as if that save succeeded. The crop command rereads the image and cropper validates the request, so a wrong guess makes that image not sent rather than duplicated. Download, Delete and Library still wait.

**Phase 2 as built (28 November):** a shared gate enforces ordering per *action*,
not per item. A save waits for every earlier unfinished save that shares any of
its images. This is coarser than Section 3.2: an edit to an image inside a running
batch waits for that whole batch's writes, not just the writes to that image. It
is simpler and still correct. The scheduler's per-item lanes remain as a second
guard. Move to per-item admission only if measured waits justify it.

**Cold review of Phase 2 (28 November).** These findings are fixed:

- **Grouping deadlock.** Grouping waited on reservations that were still blocked, so two saves could each wait for the other. Only already-admitted singles are now grouped.
- **Stopped saves showing "Saving".** A member stopped while queued could reappear as Saving. It is now dropped from its group.
- **Leaked label reservation.** A small label save could leave its reservation held if confirmation threw. It is now released.

These findings remain open. None is a regression from the old queue unless marked:

- **Stop after a send has begun (fixed in Phase 3).** Stop now also covers items that hold a permit but haven't sent a write: every command, including leases and collections, checks immediately before its first mutation and the item reports stopped.
- **Session expiry (fixed 28 November).** Session invalidation now halts the shared pool, and halted unsent items report `not-started`/`reload-required`. The halt is reversible: `editing.resume()` re-opens the pool for new work after a future in-app re-authentication, and halted work is never replayed. That re-authentication must also reset the session latch in `grid-api-instance.ts`.
- **Uncertain writes block the image for the rest of the session.** The freshness facts still refuse a conflicting later save, unlike Section 3.2's timed lock. This is conservative and unchanged from before.
- **Disposal releases ordering barriers early.** Disposing an editor releases its Rights/photoshoot barrier while writes may still be in flight. This only happens during teardown.
- **Preflight reads are bounded (fixed in Phase 3).** Preflight and visibility reads from both editors share a budget of `BATCH_POLICY.maxConcurrentReads` concurrent reads. Rights visibility uses one shared batched readback per tab. Per-operation `startObservation` loops remain, each running one read at a time.
- **Early release before a label successor (fixed 28 November).** The early release after witnessed metadata writes now admits only later metadata-editor saves, which preflight-read their targets after admission. Label-editor saves reuse the edit grant captured at submission, which the pending observation has not refreshed, so they wait for the metadata save to complete. Previously they could be refused as "not saved" without being sent.
- **Overlapping bulk scalar preflight.** While the final bounded reread is pending, a newer accepted observation can overtake it. Preflight may use that observed body and its current grant only if the reread succeeded and agrees on version, metadata projection and edit link. A denial, different body or failed reread does not qualify. This does not change the read budget, ordering gates or dispatch checks.

## 8. Reload: what survives

> **Status:** built in Phase 5; see "Phase 5 as built" in Section 7.

Kupua already restores selections, search position and single crops after a
reload. Editing work should behave the same way, without risking duplicate writes.

| State at reload | After reload |
|---|---|
| Acknowledged, awaiting visibility | Resume observation only, as crops do. |
| Rights acknowledged, derived write provably not sent | Re-read and recheck all Rights predicates. If they still match, continue the derived write. Otherwise mark it not sent. |
| Recorded as "sending" before the write, with no acknowledgement recorded | **Uncertain.** Lock the image's lane for the timeout window and never resend. |
| Never sent | **Continue.** The journal proves it was not sent, and the user did not cancel. Recheck freshness and grants first, as on any first dispatch. |

**Mechanism.** Use a per-tab `sessionStorage` journal, as crop saves already do.
It is written before every write phase and after every acknowledgement, and it
expires with the tab. The browser's "Duplicate tab" command copies
`sessionStorage`. Each resumed action therefore first claims a cross-tab
Web Lock (`navigator.locks`) named after its journal id. A tab that cannot claim
it shows the work as owned elsewhere and does nothing.

A `beforeunload` prompt while writes are actually in flight is a cheap extra
safeguard. The browser's prompt wording is generic.

**Operator decision (28 November):** no prompt. Instead, Grid writes are sent with `fetch` keepalive (built), so a sent write survives a reload. A write in flight at reload is still recorded as uncertain and never resent; observation after reload normally confirms it.

Durable cross-session storage is not proposed.

## 9. Validation and measurement

- **Unit:** scheduler guarantees (Phase 1), and store wiring including Stop,
  session expiry, same-image succession, uncertainty and barriers. Write a
  failing regression first for each behavioural change.
- **E2E:** the existing editing journeys, with no new suites unless a behavioural
  gap has no owner. These surfaces need a browser: navigation during an active
  batch, and a manual save during a batch.
- **Matched local measurement, once, after Phase 3:** a K/new/new/K bracket on the
  same 100-image cohort, and one manual-during-batch check. Record completion,
  manual write start, request counts, peak concurrent writes and independently
  verified final values in the evidence ledger. Do not repeat adequate baselines.
- Formal performance and shared-capacity campaigns remain operator-run.

## 10. Operator decisions (28 November)

1. **Cross-image order:** accepted. A manual edit on another image may overtake a
   batch; same-image order stays strict.
2. **Reload continuation:** continue provably unsent work automatically (option a).
3. **Checkpoint commit:** none; the uncommitted repairs are subsumed into this work.
   The long-standing E2E flakes are attributed to resource contention; genuine
   errors still need separate investigation.
4. **Rights-derived field lock:** accepted. GNM Rights write Byline, Credit and
   Image type themselves. Those fields are read-only while the derived write is
   pending.
5. **Future re-authentication:** an in-app re-authentication is planned. Halts must
   be reversible (`editing.resume()`), but must never replay halted or uncertain
   work.

## 11. Stress sessions before Delete (proposed, 28 November)

Phases 1–5 replaced most of the editing path. Before Delete joins the lanes
(Phase 6), a set of agent-led sessions in a real browser should try to break it
and measure it. Unit tests and the E2E suite use fixtures and single, scripted
paths. These sessions use the real local Grid stack, overlapping work and
deliberate interruptions, and they judge results only by what Grid actually
stored.

### Rules for every session

- **Local only.** Local Grid services and local Elasticsearch, never TEST,
  CODE or PROD. Use a cohort created for the session. Reset it between arms.
- **One mindset per session.** A bug hunt or a measurement, never both. Each
  session writes one findings document and changes no product code.
- **The server is the witness.** Keep a write ledger of every PUT, POST and
  DELETE that reaches the metadata, cropper, collections and leases services,
  with time, image and body digest. Verify final values with independent reads,
  not with Kupua's UI. "Sent twice" is judged from the ledger.
- **Severity by what the code did.** S1: a duplicate or resent write, a lost or
  wrong value, or a crash. S2: a wrong reported outcome, or work that silently
  did not continue. S3: latent. Cite `file:line` for any suspected cause. Delete
  refuted suspicions.
- **Kahuna arms** use the same cohort, the same machine and the same actions.
  They are for comparison, not regression. Record where Kahuna is wrong as well
  as where it is faster.
- **Bounded.** Each session has a fixed script, a time box and a stop rule:
  stop and report on the first S1, with a reproduction.

### Bug-hunting sessions

| Session | Actions | Failure looked for |
|---|---|---|
| **B1 Overlap** | 100-image Rights batch. During it, on an image in the batch: Description, then Byline while that image's Rights save is pending, then a label, a collection and a lease; the same Description on an image outside the batch; a label on images in and out of it; then Stop on the batch. Repeat with a photoshoot batch. | Later edit lost or overwritten by an earlier one; a superseded item still sent; the Rights category lost when only its derived Byline was superseded; derived Byline/Credit out of step with Rights; a field locked or an edit refused for an image in flight; an edit on an image in the batch waiting for the other images; Stop sends anything new; lane stuck after the batch. |
| **B2 Reload chaos** | Reload at five points of a 50-image Rights batch: before the first send, mid-PUTs, during indexing, mid-derived POSTs, during observation. Repeat for a Description batch, a label batch, Full frame and an upload batch with presets. Then duplicate the tab mid-batch, Back to another site and Forward, and close and reopen the tab. | Any second write for one item in the ledger; an unsent item never continued after a reload; a duplicate or restored tab doing anything; progress disagreeing with the ledger. |
| **B3 Failure injection** | A local proxy injects 401/419 mid-batch, 429 bursts, 5xx, responses dropped after the server applied the write, very slow indexing and a slow cropper. After a 401, reload the page, confirm halted work is reported not sent, then start new work. | A resent write after an uncertain or dropped response; halted work replayed after the reload; wrong outcome classes; throttling that never recovers; new work refused after re-authentication. |
| **B4 Crops and uploads** | Full frame on 50 images while editing them; manual crops during the batch; a second Full frame (must be refused); 30 uploads with presets while a Rights batch runs. | Crop lock bypassed; a refused batch partly sent; upload follow-ups sent twice or lost. |
| **B5 Soak** | 30 minutes of mixed scripted work across densities, Detail and navigation, with periodic reloads. | Growth in timers, listeners, permits held, gate reservations, `sessionStorage` journals or heap; any lane or permit that never frees. |
| **B6 Last-edit-wins fuzz** | A 20-image cohort. A script issues several hundred random manual and batch edits across fields and families (metadata, Rights, labels, keywords, Location, leases, collections, photoshoot, Library) with random timing, some while a 100-image batch runs. A model replays the intents in submission order per image and field and predicts the final server state. Repeat with random reloads and a 429/5xx burst. | Any final value that is not the last submitted intent for its field; a lost update between fields of one image; a superseded item that reached the ledger; a sent write that was not the latest for its field; `edited` still set after every override was reverted to its original. |

### Measurement sessions

| Session | Arms (Kahuna/Kupua/Kupua/Kahuna unless noted) | Measures |
|---|---|---|
| **P1 Rights 100** | Matched bracket, reusing the Phase 3 cohort method | Completion, peak concurrent writes, request counts, values verified |
| **P2 Bulk text 500** | Description on 500 images (Kahuna arms included) | Completion, requests per image, verified values |
| **P3 Manual during batch** | One Description during P1 and P2 (Kahuna arms included), on an image inside the batch and on one outside it; a 5-image Description edit during P2; a label add on an image inside the P1 batch | Time from input to its PUT; time to visible; for each case separately. The 5-image case decides whether multi-image manual edits stay in the bulk class (see the supersede plan). |
| **P4 Browsing during batch** | Kupua only: Grid, Justified and Table scrolling while P2 runs | rAF intervals over 33ms, long tasks; compare with the same scroll when idle |
| **P5 Reload cost** | Kupua only: reload mid-P2 | Time to restored progress; total completion against an uninterrupted run |
| **P6 Supersede saving** | Kupua only: Description on 500 images, then 50 of them re-edited mid-flight with a different value | Writes avoided, completion time, final values verified, superseded items absent from the ledger |

Existing baselines are reused where the method matches (see the
[evidence ledger](2026-12-20-editing-performance-overview.md)); a session repeats a
measurement only to answer a named question.

After the supersede plan, B1 also covers: a Byline edit while that image's Rights save is pending (the Rights category must still be stored and only the derived Byline cancelled), a label and a Library change on an image inside the batch (immediate, no refusal), and add-then-remove of a keyword (no override and no `edited` afterwards). Where Kahuna overwrites a field, as it can when two fields of one image are edited at once, record it as Kahuna being wrong, not as a regression target.

### Output

Each session writes `editing-stress-<id>.md` next to this document: script,
environment, ledger summary, findings by severity, measurements and their limits.
Fixes happen in separate sessions, one bug per session, with a failing test
first. Delete (Phase 6) starts when B1–B3 report no open S1 or S2.
