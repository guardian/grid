> Archived on 18 December 2026. Historical evidence and decisions, not current instructions.
> Start with the [comparison overview](2026-12-20-editing-performance-overview.md),
> [work plan](2026-12-19-editing-performance-work-plan.md),
> [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md)
> and [comparison playbook](../../../browser-playbook/editing-comparisons.md).

---

**Pursue one targeted Rights comparison.** I would not start another general benchmarking campaign or change the shared scheduler.

There is substantial evidence that Kupua can outperform Kahuna while preserving edits. There is not yet evidence that one scheduling change would consistently improve all editing operations.

## 1. Operation-Family Coverage

Evidence below is predominantly disposable-local Grid, not production capacity evidence. Timings are Kupua versus Kahuna unless otherwise specified.

| Family | Current execution and confirmation | Evidence and assessment |
|---|---|---|
| Text, date, Location, Keywords, People, Subjects | Shared editor, original and owning reads, fresh whole-map replacement PUT, field-specific matching. [Command](../../../kupua/src/lib/grid-commands.ts#L540), [matching](../../../kupua/src/lib/metadata-operation.ts#L176) | Singleton Description settlement 1.361 vs 0.697s. Replacement-read overlap advanced dispatch but did not consistently improve completion. [Singleton](../../../kupua/exploration/docs/editing-performance-evidence.md#L1222), [overlap](../../../kupua/exploration/docs/editing-performance-evidence.md#L768). No reason for separate field benchmarks. |
| Rights and derived fields | Shared editor; separate Rights PUT, grouped Rights/grant observation, continuation permit and derived POST. [Observer](../../../kupua/src/lib/metadata-operation.ts#L16), [command](../../../kupua/src/lib/grid-commands.ts#L585) | Strongest repeatable performance deficit: 100-target independent checks 9.124–9.726 vs 6.253–7.409s. [Matched bracket](../../../kupua/exploration/docs/editing-performance-evidence.md#L2032). |
| Labels | Shared editor; distinct add/remove/list commands, membership checks and incremental writes. [Commands](../../../kupua/src/lib/grid-commands.ts#L637) | Ten-target pilot 2.319 vs 0.852s; clean singleton 0.748 vs 0.716s. At 1,500, 35.503 vs 50.528s. [Small](../../../kupua/exploration/docs/editing-performance-evidence.md#L1114), [scale](../../../kupua/exploration/docs/editing-performance-evidence.md#L1776), [1,500](../../../kupua/exploration/docs/editing-performance-evidence.md#L1667). Mixed, not universally faster. |
| Library | Shared editor, separate archive authority and PUT; archive-state matching. [Command](../../../kupua/src/lib/grid-commands.ts#L498) | At ten targets slower; at 100 dramatically faster, approximately 4.4 vs 30s. Kahuna's lease-refresh amplification materially contributes. [Evidence](../../../kupua/exploration/docs/editing-performance-evidence.md#L1710). |
| Collection membership | Shared editor, collection-service commands, exact membership and applicable filing-date checks. [Transport](../../../kupua/src/lib/grid-commands.ts#L411), [matching](../../../kupua/src/lib/metadata-operation.ts#L144) | Successful add/remove and cross-client display. No matched timing in the examined witness. [Evidence](../../../kupua/exploration/docs/editing-performance-evidence.md#L2182). |
| Leases | Shared editor; lease-service read and operation-specific POST/PUT/DELETE, expected lease-set matching. [Transport](../../../kupua/src/lib/grid-commands.ts#L351), [matching](../../../kupua/src/lib/metadata-operation.ts#L155) | Cross-client replacement/removal succeeded; retained lease IDs changed. Not timing parity or concurrent safety. [Evidence](../../../kupua/exploration/docs/editing-performance-evidence.md#L2205). |
| Delete / Undelete | Independent lifecycle store; three-write execution with one preceding verification group overlapping. [Pipeline](../../../kupua/src/stores/image-lifecycle-store.ts#L100) | Implemented 500-target repeat completed 14.901/23.009s vs historical Kahuna 18.442/22.431s. Strong local improvement, not a newly matched pair. [Original](../../../kupua/exploration/docs/editing-performance-evidence.md#L1475), [repeat](../../../kupua/exploration/docs/editing-performance-evidence.md#L1635). |
| Manual crop / Full frame | Separate single-save and batch owners; shared crop command, different observation and recovery. [Manual](../../../kupua/src/stores/crop-save-store.ts#L120), [batch](../../../kupua/src/stores/image-action-store.ts#L70) | Successful cross-client exports, refusal and duplicate prevention. No matched speed result. Discovery reuse has insufficient real-workload benefit. [Crop](../../../kupua/exploration/docs/editing-performance-evidence.md#L2157), [cross-client](../../../kupua/exploration/docs/editing-performance-evidence.md#L2237), [discovery](../../../kupua/exploration/docs/editing-performance-evidence.md#L433). |
| Collection tree | Independent administrative command and Browse rereads, not membership scheduling. [Owner](../../../kupua/src/lib/collection-tree-command.ts#L43) | Successful creation/deletion witness, not comparable performance evidence. [Evidence](../../../kupua/exploration/docs/editing-performance-evidence.md#L2182). |

## 2. What the Code Corrects

**Shared execution is already substantial.** The metadata editor routes these operations through common coordination, admission and execution, but preserves different conflict keys, write contracts and confirmation predicates. See [coordination](../../../kupua/src/stores/metadata-editor-store.ts#L121), [command dispatch](../../../kupua/src/lib/metadata-operation.ts#L112) and [mutation architecture](../../../kupua/exploration/docs/00%20Architecture%20and%20philosophy/mutation-architecture.md#L64).

Three distinctions materially affect the decision:

- **The three-write limit is not the general editor limit.** The editor has 24 permits, four reserved, with 100-target groups and a separate six-read budget. Lifecycle uses the ordinary three-execution policy. [tuning.ts:442](../../../kupua/src/constants/tuning.ts#L442).
- **The ledger's default-on progress-batching narrative is not the current execution path.** [Default enablement](../../../kupua/exploration/docs/editing-performance-evidence.md#L606) describes an experimental state. Current dispatch publishes immediately and the store synchronously reconstructs progress. [Execution](../../../kupua/src/lib/metadata-edit-execution.ts#L495), [store](../../../kupua/src/stores/metadata-editor-store.ts#L1176). The subsequent 3,910-target bracket reduced publications without repeatable completion or scrolling benefit. [Results](../../../kupua/exploration/docs/editing-performance-evidence.md#L236).
- **Kahuna also waits for Rights synchronization.** It does not simply skip confirmation before deriving metadata. Its synchronization uses individual image GETs and resource equality, whereas Kupua uses grouped indexed reads. [Kahuna workflow](../../../kahuna/public/js/usage-rights/usage-rights-editor.js#L212), [synchronization](../../../kahuna/public/js/edits/service.js#L46), [derived write](../../../kahuna/public/js/edits/service.js#L174).

That last difference is more promising than another concurrency adjustment.

## 3. Contingent Follow-ups

**A. Measure the Rights confirmation-path difference.**

Once the correctness investigation is resolved or bounded, this is the strongest remaining performance opportunity.

The decision is whether users could finish a 100-image Creator change materially sooner **with the same correct derived Byline, Credit and Image Type**, without substantially increasing service work.

The November and December brackets independently establish a gap. Yet the 24-target attribution found only 2–4ms from matching Rights body to derived dispatch, and the later 100-target tail found 1–4ms. Advancing an optional read exceeded its agreed ID budget. [November bracket](../../../kupua/exploration/docs/editing-performance-evidence.md#L4152), [phase attribution](../../../kupua/exploration/docs/editing-performance-evidence.md#L1391), [tail attribution](../../../kupua/exploration/docs/editing-performance-evidence.md#L927).

What remains unanswered is whether Kahuna's individual read path obtains usable Rights evidence consistently earlier **on the targets governing final completion**, and whether equivalent evidence could be obtained economically in Kupua.

I would propose one authorized, matched, same-category 100-target bracket on verified current builds, recording both clients' per-target Rights acknowledgement, matching response, derived dispatch, final acknowledgement, receipt and independent final state. Start with passive instrumentation. Only consider bounded shadow reads if the observed difference warrants them.

Do not add per-image polling, bypass indexed grant checks, or raise permit limits on the existing evidence.

**B. Only investigate another family when a concrete discrepancy emerges.**

The recent hosted upload series identifies a separate small-file automatic-Description delay, particularly at ten files. It does not establish ordinary editor latency. The valid 500-file overlapping Credit comparison also records a real Kahuna Description loss; the earlier guard-aborted arm is invalid. [Hosted comparison](../../../kupua/exploration/docs/editing-performance-evidence.md#L3), [500-file overlap](../../../kupua/exploration/docs/editing-performance-evidence.md#L122).

I would keep that as upload-specific work, not turn it into a new general editing campaign.

## 5. Safeguards and Limits

Any subsequent comparison should preserve exact target membership, authority, unrelated raw and effective metadata, protected controls, Stop, session-loss handling and unknown-outcome non-replay. Record application completion separately from HTTP acknowledgement and independent verification. Count requests, requested IDs, outstanding work and unrelated interactive latency.

Local timing is additionally distorted by documented [GRID-035](../../../kupua/exploration/docs/bug-backlog.md#L1790) stalls and browser transport queueing. Neither browser concurrency nor isolated local improvements establishes shared-service capacity.

**Evidence gaps:** I found no adequate matched speed evidence in the examined records for leases, collection membership/tree or crops, nor comprehensive current-build parity across ordinary metadata types. I did not exhaustively inspect historical experiments, every Kahuna implementation, backend internals or every recovery test. Those are uninspected boundaries, not claims that evidence does not exist.

**Bottom line:** preserve the existing architecture. Resolve the specific residual correctness question, then investigate Rights synchronization as the best-supported performance opportunity. A per-field/cohort matrix or generalized scheduler rewrite would currently cost more than the evidence justifies.

Read-only research completed. No files changed, tests run, live systems contacted or work delegated.