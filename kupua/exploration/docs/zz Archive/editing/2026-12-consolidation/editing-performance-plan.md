> Archived on 18 December 2026. Historical evidence and decisions, not current instructions.
> Start with the [comparison overview](2026-12-20-editing-performance-overview.md),
> [work plan](2026-12-19-editing-performance-work-plan.md),
> [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md)
> and [comparison playbook](../../../browser-playbook/editing-comparisons.md).

---

# Editing Performance: Evidence and Policy Plan

## Next Editing Check (15 December)

**Start with where Kahuna is faster on a correct, comparable outcome.**
Prioritize metadata edits, uploads, and Delete/Undelete, not small crop batches.

**Implemented: verified peers no longer wait for standalone Detail.** The
[opt-in fixture](editing-performance-evidence.md#verified-peers-behind-standalone-detail-read-15-december)
verified that a follow-up save actually sends on the peer during the held
full read, with the same read and write count and exact results. Preserve
the Detail freshness gate and keep verified-peer publication independent of
that read. No typical live latency or broad throughput claim follows.
The [transport control](editing-performance-evidence.md#browser-transport-discriminator)
also reproduced six-at-a-time queueing on the local HTTP/1.1 proxy; do not
tune product concurrency to compensate for it.

**Implemented: one counted row request for a fitting Upload batch.** The
[mounted Form comparison](editing-performance-evidence.md#counted-upload-form-page-15-december)
proved the separate count can delay editability. Keep the optimization to
one forward, unfiltered first submitted-order page, with strict exact-row
validation and the existing lower-section fallback. The fixture isolates a
held count; it does not establish a deployed latency estimate.

1. **Keep both small Label Add reads.** The [ten-target pair](editing-performance-evidence.md#small-label-add-ten-target-pilot-13-december)
  first sampled all ten correct at 2.145 s in Kupua and 1.198 s in Kahuna.
  This was one pair, not a continuous visibility measurement; the singleton
  did not show the same deficit. The [later startup attribution](editing-performance-evidence.md#ten-image-label-startup-and-indexed-readback-14-december)
  places the first POST immediately after preflight and the owning GET.
  [Kahuna posts from the image's existing label link](../../../../../../kahuna/public/js/services/label.js#L44).
  Kupua's fresh preflight is an indexed snapshot, not a substitute for the
  owning service's validated label link and membership. An indexed list can
  miss a newer add or retain a newer removal's old value. Keep no-op suppression
  and the owning read; do not reopen generic polling retiming or copy Kahuna's
  direct send on this evidence.
2. **Large-file uploads: no read or transfer policy change on this evidence.**
  The [15 December attribution](editing-performance-evidence.md#mixed-format-upload-transfer-and-processing-attribution-15-december)
  found Kahuna transferred 12.2 s sooner, but the server's final processing
  markers were only about 2.7 s apart from input and Kahuna missed two filename
  Descriptions. Preserve observation through slow processing. Do not count
  faster partial completion or higher poll traffic as parity. Reopen this path
  only with a new discriminator for a material, correct user wait. Do not repeat
  the small 20-file JPEG pair; its gap was small and its app signals differ.
  In the [2 December comparison](editing-performance-evidence.md#matched-large-file-upload-comparison-2-december)
  and [12 December bracket](editing-performance-evidence.md#upload-parity-local-bracket-12-december),
  Kahuna reached the common status-or-filename acknowledgement boundary about
  6-8 s sooner for 17 large mixed-format files, with exact final Descriptions
  verified in those arms. Do not infer a transfer bottleneck from last storage time alone,
  retune the rejected tail timer, or match Kahuna by adding unbudgeted reads.
3. **Keep lifecycle overlap.** The [500-target repeat](editing-performance-evidence.md#shipped-source-shape-repeat-500-lifecycle-targets-14-december)
  put Kupua ahead on Delete completion and near historical Kahuna on Undelete.
  Its acknowledgement gap is not itself a confirmed-completion deficit. Reopen
  only with comparable evidence of a material remaining user wait.

**Parked for small Full frame batches: service discovery reuse.**
The [opt-in comparison](editing-performance-evidence.md#full-frame-batch-discovery-reuse-15-december)
removed 19 of 20 discovery requests with the same per-image checks and crop
outcomes. A read-only local check found repeat lookups took 13-17 ms, too
little to justify a small-batch implementation on this evidence. Reopen only
for a workload where repeated lookups plausibly matter. Use one guarded,
unmodified trace to separate discovery GET latency
and overlap from per-image preflight, rendition and observed completion;
count only lookup time on the critical path. Stop if it is immaterial. If
it repeats across waves, qualify batch-only reuse of a validated successful
destination; if only overlapping requests matter, prefer in-flight sharing.
Keep all write/verification gates and independently verify exports and an
untouched control. No reset or deployed TEST comparison needed.

1. **Keep the Keywords arrow gated on observation.** The
  [mounted check](editing-performance-evidence.md#form-keywords-arrow-with-held-observation-15-december)
  confirmed the wait, but the ACK does not prove current effective Keywords or
  authority. The existing same-image executor witness is for replacement
  ordering, not copying a source value to peers. Do not reopen without a
  different, sufficiently fresh source signal already available before
  publication. Keep temporary trials out of the routine app suite; retain
  durable regression coverage there only for behavior the product should keep.
2. **Bulk: keep current rollover.** The
  [offline reconstruction](editing-performance-evidence.md#offline-handler-reconstruction)
  found all six reconstructed write handlers stalled together for 54-70 s
  per 3,910-target arm; receipt still followed the last ACK by 1.45-1.87 s.
  Neither interval is a savings estimate. The
  [held-write fixture](editing-performance-evidence.md#bulk-rollover-with-held-write-and-readback-15-december)
  confirmed that two later groups can write while the first group's last write
  and observation are held. Reopen only with evidence of ready work waiting
  despite free permits and fresh grants. If a new live comparison becomes
  necessary, first specify how to separate browser send and service ingress
  from handler time; browser-outstanding counts are not enough. Do not repeat
  the bulk-label bracket.

## Safe Speed Priorities (14 December)

1. **Small edits: keep prerequisite reads serial for now.**
  The [rendered local bracket](editing-performance-evidence.md#replacement-read-overlap-in-local-grid-14-december)
  advanced first PUT at five and fifteen targets, but did not consistently
  shorten independently verified completion. No live expansion or size cutoff
  follows from this result.
  The [controlled comparisons](editing-performance-evidence.md#small-edit-counterfactuals-14-december)
  rejected the Label Add first-read hold and demonstrated earlier PUT
  dispatch with the same healthy request count and replacement. Keep serial
  as the default. The [volume sweep](editing-performance-evidence.md#replacement-read-overlap-by-volume-14-december)
  tested 5 through 5,000 targets: unrestricted overlap roughly doubled peak
  reads, while a fixed speculation budget retained some fixture benefit. If
  new evidence warrants reopening, use one shared budget, not size thresholds
  or field lists. A trial must retain the lock,
  grant and witness checks, cancel unused reads, preserve Stop and session
  outcomes, and measure independently confirmed completion and peak reads.
  Do not enable bulk overlap or remove either read on this evidence. Before
  expanding, check real service contention and browsing during a rendered
  large save; a store-only fixture cannot establish either.
2. **Upload: keep the current retry cadence.** The
  [readiness witness](editing-performance-evidence.md#r040-result-serial-observer-readiness-witness-20-november)
  proved a client-side tail in one run. The [retry phase check](editing-performance-evidence.md#upload-tail-retry-phase-check-14-december)
  showed why moving one retry can worsen confirmation and keeping both can
  add work. Reopen with a specific readiness signal or an explicit read
  budget, not general polling concurrency. Signed duplicate
  transfer avoidance stays parked because preparation writes status before the
  current lookup can be used to skip it.

Keep the verified Delete/Undelete improvement and the current Rights ordering,
verification and recovery. Don't repeat a baseline unless it can distinguish
specific causes. The [evidence ledger](2026-12-20-editing-performance-overview.md) owns
the measurements and their limits.

## Current Direction (12 December)

Keep observation and delivery separate; earlier latency results are not current
acceptance gates. The [evidence ledger](2026-12-20-editing-performance-overview.md) owns
measurements, and the [queue design](editing-queue-design.md) records as-built
scheduling decisions. Relevant dispositions:

- **Fixed, bounded:** [KUP-058](../../../bug-backlog.md#kup-058) compacted and paged the
  journal; its 5,000-target serialization cost fell sharply, but other long
  tasks remained. [KUP-059](../../../bug-backlog.md#kup-059) serialized the Rights/derived
  race within one client; that is not a cross-client guarantee.
- **Still open:** [KUP-060](../../../bug-backlog.md#kup-060) has targeted repairs but the
  separate peer-exclusion residual is unexplained. December overlap success
  neither reproduced nor closed that residual.
- **Not revalidated:** earlier Rights completion, U0 no-auto, label-add and
  settled Credit timing gaps predate later changes. December overlap checks
  are bounded correctness evidence, not a rerun of the comparative benchmarks
  or full B1-B6 stress programme. Do not rerun them without a named decision.
- **Selected:** ordinary signed duplicate detection does not deliberately wait.
  The 12 December local probe supports that starting policy, not production
  hit rate, throughput, or server-side savings from browser cancellation.

## Workflow Decisions and Acceptance Gates

There is no one faster app. Compare when the update appears, when the service
acknowledges it, and when an independent read proves the intended value. Never
count a faster failure or optimistic display as a correctness win. The
following rows route decisions, not a mandate to rerun every workload.

| Workflow | What the evidence supports | Next action |
| --- | --- | --- |
| Ordinary metadata | [Description](editing-performance-evidence.md#settled-singleton-description-13-december) showed that the existing PUT body and a separate by-ID read can match before Search. Neither the field-only UI experiment nor the mixed retiming result established a repeatable confirmed speedup. | Keep the cadence. Reopen for a measured editor wait that an existing read can shorten without declaring Search current early. |
| Labels and bulk metadata | [Small Label Add](editing-performance-evidence.md#small-label-add-ten-target-pilot-13-december) showed a modest repeatable first-send cost, but only 32 ms singleton settlement difference. In the [larger label series](editing-performance-evidence.md#label-add-scale-1162-image-corpus-12-december), independent completion was close at 100 and 500. | Keep current reads and batching; use bulk as a regression gate rather than multiply singleton GETs across selections. |
| Rights and overlapping edits | The [100-target bracket](editing-performance-evidence.md#rights-parity-local-comparison-12-december) puts most of the comparable gap after the initial Rights write. The [phase traces](editing-performance-evidence.md#rights-phase-attribution-13-december) found little delay once an indexed body matched. The read-only review found no redundant read or removable wait supported by the evidence. | Park the gap. Keep the existing check, later recovery, edit-grant verification and ordering. No wider polling or permit increase on this evidence. |
| Delete and Undelete | The committed one-group pipeline improved verified local completion in the [101/201 pairs](editing-performance-evidence.md#bounded-lifecycle-overlap-local-101-and-201-14-december) and [500-target repeat](editing-performance-evidence.md#shipped-source-shape-repeat-500-lifecycle-targets-14-december). Correctness was checked in the full browser suite. | Keep the committed bound. Reopen for a named regression or a shared-service decision, not another baseline. No wider pipeline or permit increase. |
| Library and Upload | [Library](editing-performance-evidence.md#library-add-and-remove-1510-image-corpus) strongly favored Kupua at 100; [500 JPEG uploads](editing-performance-evidence.md#upload-scale-series-20-100-and-500-files-12-december) also settled sooner. A [mixed upload](editing-performance-evidence.md#mixed-upload-34-files-12-december) finished sooner in Kahuna only with missing follow-up descriptions. | Preserve these gains and verifications. Reopen transfer or admission only for a named workload gap. |
| Collections, leases and crops | Existing [collection](editing-performance-evidence.md#collections-local-membership-and-tree-witness-12-december), [lease](editing-performance-evidence.md#leases-cross-client-replacement-witness-12-december) and [crop](editing-performance-evidence.md#manual-crop-cross-client-local-witness-12-december) witnesses cover distinct correctness contracts, not speed parity. | No shared timing policy implied; measure each when a specific bottleneck could change a decision. |

**Policy acceptance:** require a reduction in independently confirmed completion
or in a measured wait for the user's next action, not just earlier presentation.
For ordinary metadata, test the same-image successor, an independent edit during
a representative batch, and navigation while confirmation is pending. Preserve
fresh merge, eligibility, ordering, unrelated fields, Search correctness and
uncertain-outcome handling. Compare batch completion and completed read/write
work as well as small-edit latency. An earlier by-ID match is not proof of an
earlier indexed match; do not use it to declare Search current. No new timing
policy is selected.

**Shared-service budget, not a zero-growth rule.** A measured, bounded increase
can be worthwhile for a meaningful improvement to correctly confirmed work.
Use the [load and correctness evidence](editing-performance-evidence.md#backend-work-and-correctness-13-december)
as workload-specific context, not a fleet budget or a Kahuna allowance. Judge
completed work per correctly finished action, peak and sustained work on the
affected service, and interference with unrelated users and workloads. A smaller
browser request count or a lower overall resource share does not prove headroom
on the particular service at peak. Local, bounded trials can establish the
marginal request and target counts; adopting extra shared-service load requires
headroom evidence for that service and an agreed limit. Correctness safeguards
are not negotiable even when capacity is available. Backend changes remain out
of scope.

**Scale gate for any shared policy.** A candidate must preserve correctness
throughout the supported range; a small comparison only identifies a mechanism.
Test materially different paths, not every possible count: a single edit; an
ordinary multi-target action with a competing independent edit; the first
rollover of the 100-target write group and the 200-ID read boundary where
applicable; and a representative large action bounded by the configured
selection cap. At large scale include a late tail, Stop or uncertain outcomes,
and browsing and field edits during the batch. Use controlled tests at hard
limits and realistic local comparisons for throughput; neither proves shared
deployment capacity. If small and large workloads trade off differently, use
distinct policies only with evidence for the cutoff, tests on both sides, and
an explicit service budget. Do not infer a new size threshold from one run.

The [one-read retiming bracket](editing-performance-evidence.md#one-indexed-read-retimed-13-december)
found one earlier confirmation and one non-improvement with a 250 ms delay of
the second read. Keep the current cadence: faster Search availability in one
arm did not establish a repeatable timing gain, and the change can delay values
already searchable at the original check. Do not add polling to rescue this
candidate. Any extra read remains a separate trade-off requiring a named
benefit and explicit budget.

## Candidate Follow-Up

**Earlier round complete (14 December):** keep the
verified Delete/Undelete improvement and current policies elsewhere. This is
not a parity claim. Reopen for a repeatable user-visible wait, regression, or
new evidence that names work we can remove while preserving correctness. Start
with existing traces; don't run another baseline just to find a task. Commission
one question at a time on disposable local Grid, not shared-system mutations.

1. **Measured and parked: the 100-image Rights save.**
  The [correct-versus-correct gap](editing-performance-evidence.md#rights-parity-local-comparison-12-december) remains:
  independent verification took roughly 9.1-9.7 s in Kupua and 6.3-7.4 s in
  Kahuna in one local bracket. Kupua releases the write permit during indexed
  readback. That read checks both the new Rights and the edit grant; the final
  receipt read comes after the derived write and cannot replace it. The
  [24-target traces](editing-performance-evidence.md#rights-phase-attribution-13-december)
  showed dispatch within 4 ms of a match, not what held up the 100-target tail.
  The [100-target tail study](editing-performance-evidence.md#100-image-rights-tail-attribution-14-december)
  found eight early matches outside the final eight derived acknowledgements.
  On the final eight, a matching shadow response decoded only 22 ms before
  the app's matching response. That does not show a material removable wait
  on the tail; advancing the optional check previously exceeded the read budget.
  Reopen only with a concrete way to reuse equivalent fresh evidence or remove
  a measured wait. Then compare current versus candidate on disposable local
  Grid at 100 targets. Require earlier independent confirmation of exact Rights
  and derived values, unchanged unrelated fields and control, no unexplained
  extra work, and usable browsing and unrelated editing. Apply the scale gates
  above before adopting shared policy.
2. **Measured: immediate Description then Credit on the same image.**
  [Kupua accepted Credit before Description ACK and preserved both edits](editing-performance-evidence.md#immediate-same-image-description-then-credit-14-december).
  Kahuna reached Credit Commit sooner but constructed a replacement missing
  the new Description. The guard blocked it, so this is not a two-client
  completion-time result. Keep Kupua's ordering; don't repeat this bracket to
  find a speed win or count the blocked save as faster.
3. **Measured: an unrelated Description save during a Rights batch.**
  The [100-target local bracket](editing-performance-evidence.md#description-during-100-rights-edits-disposable-local-grid)
  found a repeatable first-PUT delay in slower prerequisite reads, not a
  demonstrated admission hold. Keep admission unchanged. A follow-up needs
  a specific question about the read path or service load; do not rerun the
  [mixed-edit run card](../../../browser-playbook/editing-comparisons.md#description-during-rights-run-card)
  simply to recheck admission. Keep this distinct from KUP-060 and from Rights
  throughput tuning. No new Kahuna baseline is needed for this decision.
4. **Upload: conditional repeat.** The [17-file matched bracket](editing-performance-evidence.md#matched-large-file-upload-comparison-2-december)
  has a reusable workload and endpoint. Rerun only to answer a transfer or
  follow-up question, with equivalent bytes, formats, embedded Description mix,
  unique fresh identities and paired arms.
5. **Reviewed and parked: signed duplicate transfer avoidance.** The
  [no-wait lookup](editing-performance-evidence.md#signed-re-upload-lookup-timing-12-december)
  answered before the storage PUT for known matches in the normal local arms,
  not before `/prepare`. The [client](../../../../../src/lib/upload-commands.ts#L165)
  starts preparation without waiting for that lookup, and the
  [loader](../../../../../../image-loader/app/controllers/ImageLoaderController.scala#L273)
  writes a `PREPARED` row keyed by the image hash before replying. Suppressing
  the PUT at that point can leave a misleading status or overwrite another
  attempt's status. Ordinary duplicates can also have requested preset labels
  or a missing Description; silently dropping those follow-ups is not parity.
  No local mutation trial on this candidate. Reopen only with fresh authorized
  evidence available before preparation without deliberately delaying fresh
  files, and an explicit outcome for requested metadata. Then compare known
  matches and fresh controls for exact receipts, preserved fields, bytes
  avoided and lookup work. No backend or direct-upload change is selected.

Keep bug-finding separate from timing. Report a reproducible user-visible case
and its smallest witness in the backlog or visual ledger; don't reopen editing
acceptance for every historical gap. The older sections below retain methodology
and evidence context, not instructions to resume their execution sequence.

## Historical Direction (27 November)

The goal extends beyond Upload: one user should be able to browse smoothly from
arbitrary positions, preserve position and focus, edit, and continue working
while earlier actions reconcile. Preserve captured targets, same-image ordering,
fresh metadata merges, honest acknowledgement versus observation, and no automatic
replay of uncertain writes. These are not cross-client transaction guarantees.

The filename-turn and early Rights-read changes are present in the working tree
but remain experimental, not accepted rollout or shared-capacity policy. The
fresh-keys position-map prototype was withdrawn. Independent review repairs and
the Upload Form pending-authority presentation fix are also in the working tree.
Full units, build, E2E typecheck and a retry-free 602-test browser run passed on
the retained source. Two later retry-free browser runs each passed 601/602;
their distinct detail-restoration failures passed individually but the latest
full browser gate is not clean. Details are recorded in the ledger.
The worklog is retained and must not be committed. No commit is selected yet.

Next, use the existing [evidence assessment and ordered questions](editing-performance-evidence.md#single-user-reconciliation-evidence-assessment-27-november):
the [combined comparison](editing-performance-evidence.md#combined-filename-turn-and-early-rights-read-27-november)
found the filename turn still helps locally with the early read present, including
a bounded Form overlap witness. A [manual Description during a 100-image Rights action](editing-performance-evidence.md#manual-description-during-100-image-rights-save-27-november)
waited 35.179s from enqueue to start in one verified local observation. The
[same-cohort Rights study](editing-performance-evidence.md#rights-throughput-manual-priority-and-kahuna-28-november)
found Kupua's limited in-flight commands and indexed-read waits contribute to a
substantial local gap to Kahuna. More concurrency helped but did not establish
shared capacity; unconditional 25-image groups and an extra 500ms read were
withdrawn after their local trade-offs. Next investigate an efficient, bounded
approach that improves both single-batch completion and independent manual work
without weakening freshness, ordering or failure handling. The operator confirmed that following the ordered batch start as
earlier files arrive is correct. Broaden evidence-led checks to browsing and editing beyond
Upload when a concrete decision requires them. Defer messaging changes until
the wider evidence clarifies what can be truthfully communicated; don't rerun
unchanged baselines merely to expand coverage. Live work, policy adoption and
commit still require the appropriate operator authorization.

The independent [tuning-or-redesign experiment program](editing-performance-evidence.md#tuning-or-redesign-experiment-program-28-november)
compares bounded tuning, staged dispatch and manual admission against the actual
Kupua and Kahuna contracts. Its recommendations are research, not implementation approval.

The [matched decision summary](editing-performance-evidence.md#decision-summary-matched-rights-bracket-28-november)
now shows a local Rights gap even at cap 50, rejects the measured 30/20 staged
counterfactual, and demonstrates a material manual delay in both a comparable
single-tab workflow and a five-acknowledgement control. Separate synthetic probes
found substantial gains from releasing a Rights dispatch slot during readback and
from admitting an independent manual edit. Both bypass shared ordering and are
not shippable implementations. The next design should investigate these two
ownership changes while preserving same-image ordering, earlier waiters, Stop,
session and uncertain outcomes, and measure batch and upload trade-offs. Neither
the higher cap nor either synthetic model is accepted shared-service policy. Crop
and filename-overlap checks are recorded with their single-observation limitations.

## Executive Summary (20 November, historical)

**Metadata editing is implemented for the agreed scope.** Keep the current
local candidate; do not resume general tuning or change the backend. Read the
[headline evidence](editing-performance-evidence.md#executive-summary-20-november)
before the historical plan below.

- **What worked:** one fresh 100-file captioned upload finished in 28.048s
  versus Kahuna's 29.601s, with all captions preserved and 100 redundant reads
  removed. Kupua also won both acknowledgement comparisons on the same
  300-image settled batch. Neither result establishes general parity.
- **What did not:** faster transfer or polling alone did not improve full
  completion. During-upload edits acknowledged more slowly in Kupua; the
  measured Kahuna run lost five descriptions. Different targets and timing
  limit that comparison. Same-tab safeguards are not cross-user conflict control.
- **Before commit:** review and fix Upload messaging (Kahuna-style arrow
  placement, clear action progress distinct from upload counters). Full E2E
  is not clean: 596/598, both failures passed in isolation. Review evidence
  before selecting more tests or changes; no rollout or commit implied.

**Owner:** cross-workflow performance decisions for Upload, selections and editing.
**Established:** 19 November 2026. This is a research/execution plan, not permission
to reset data, activate an unimplemented operation, access shared infrastructure or
deploy experimental settings. The operator selects live work and destructive setup.

**Operator constraint, 19 November: NO backend changes at this stage.** Work with
existing contracts. Backend limitations and future improvement ideas may be documented,
including strong source-backed cases in the bug backlog; they are not implementation
permission or new prerequisites. The earlier strong-read backend recommendation was
declined. Frontend-only research and tests below supersede that routing.

Read this with the [evidence ledger](2026-12-20-editing-performance-overview.md) and the active
[worklog](../../../worklog-current.md). The [editing capability plan](gradually-growing-teeth.kupua-edits-steps.md)
still owns feature scope and safety prerequisites; the
[Upload workplan](gradually-growing-teeth.upload-workplan.md) owns Upload behavior.
Do not create another competing plan or rely on session memory as the only evidence.

## Operator-Agreed Execution Priority (19 November 2026)

**Parity or better across connected workflows. Operator clarification, 19 November:**
where Kahuna is correct and can operate at the tested scale, Kupua must be the same
speed or faster, permitting only tiny differences. Earlier "provisional ballpark"
assessments do not accept material slowdowns. If Kupua can be faster while preserving
data integrity, it should be. Broad coverage remains the route to tuning, not a
substitute for meeting this finish line or a new research programme.

Slower operation is permitted only for the workload/scale where Kahuna demonstrably
loses data at that speed, or cannot operate at that scale. R014's concurrent data loss
does not waive parity for correct no-edit uploads or label edits. Report acknowledgement,
usable/confirmed state and correctness together; do not pick whichever timing hides a gap.

The operator reports Kahuna becoming unusable around a few hundred selected images
(roughly300, explicitly inexact), while Kupua can select5000. This is scale context,
not a measured crash threshold or proof of every5000-target editing workflow. Progressive
throttling at genuinely unsupported Kahuna scale is acceptable; it does not excuse
slowness at shared supported sizes or authorize changing existing action limits.

Tune the frontend, fix discovered bugs and make proportionate arrow/message UX repairs.
Record strong backend cases as GRID entries; do not modify backend code during tuning.
Aim for a coherent commit after parity-or-better criteria and validation are met;
confirm the acceptance/commit point with the operator, never push, and do not commit now.

- The near-term finish line is parity-or-better speed and correct final values across
  uploads without automatic edits, uploads with them, individual saves, batch arrows
  and selection edits. Use representative checks through the existing shared owners,
  not a campaign per field. Unimplemented rights, collection and lifecycle operations
  retain their own prerequisites but do not gate this performance work.
- Concurrent editing is the next gap, not a new perfection project. Reuse the prepared
  capture if still valid, then address material waits or correctness failures and
  check the other connected paths. Reuse adequate Kahuna and selection evidence.
- Choose one reasonable common candidate before exploring a settings matrix. Zero
  fixed write spacing has local support; finite polling and short typing debounce
  remain candidates, with explicit commits immediate and concurrency initially retained.
  Four zero timers are diagnostic settings, not an adopted policy.
- Timing and ownership are different: the measured baseline held the shared queue
  through readback; guarded metadata now has bounded earlier execution release.
  If unacceptable waiting persists, repair that specific ownership problem rather
  than repeatedly reducing timers. Preserve same-image ordering, fresh merges,
  truthful outcomes and no automatic replay; do not claim cross-client protection.
- Each additional experiment must change a concrete engineering decision. No repeated
  unchanged baselines, new planning document, generic scheduler or mandatory exact-file
  reset/profiling campaign. Use focused checks while experimenting, then required full
  regression and independent review gates on the coherent adoption candidate.
- Always report both speed and correctness against the relevant Kahuna evidence.
  Acknowledgement time is not successful completion when final values are wrong.
  After R012, the operator selected the missing100-image Kahuna concurrent comparison
  (R013) before further Kupua tuning; the earlier20-image witness is not its matched
  speed comparator. This does not reopen the adequate upload-only baseline.

Retain results in the existing ledger and current work in the worklog. A new agent
continues from the next unresolved behavioral gap; it does not restart policy design.

**Historical checkpoint, 20 November:** R042 was the latest 100-file U0 result.
One run beat the existing valid Kahuna baseline; no further upload tuning is
selected. Keep first-slot behavior, messaging, and cross-user robustness as
separate questions. See the executive summary above for the pre-commit gates.

## 1. Objective and Current Decision

Kupua must match or beat correct Kahuna operation at shared supported scales, while
preserving metadata more reliably during overlapping work. Tiny differences are
permitted; material slowdowns remain open unless one of the scoped exceptions above
is established. Small file/network variation is not a blanket acceptance tolerance.
Correctness, responsive interaction and completion time matter together. A fast
counter or HTTP acknowledgement cannot substitute for correct final state.

- Uploads with automatic descriptions have sufficient local ballpark evidence for
  now: zero-delay Kupua 38.468s and current Kahuna 43.267s, both 100/100 correct.
  Do not repeat unchanged Kahuna upload-only baselines without a new question.
- Concurrent zero-delay editing now has R012's bounded correctness witness: all100
  final intended values passed, with three peers per arrow plus the source. Manual
  completion took2.92/3.56/5.31s and total completion82.13s (ingestion79.76s), so
  performance is not accepted. The811-910 capture is completed/stopped, not waiting.
- Kahuna's valid100-image concurrent comparator R014 is now available after R013's
  driver failure. Credit/Byline/individual acknowledgements took0.53/0.35/0.27s
  versus Kupua2.27/3.33/4.84s, but Kahuna lost five descriptions. Arrow targets differ
  (5/6 including source versus3peers). Kupua's pre-execution waits dominate its manual
  acknowledgement times: that is the next concrete target, not another unchanged
  baseline or an assumption that finite polling fixes it.
- The first acknowledgement-release candidate was rejected and removed after cold
  review: an owning metadata GET is eventually consistent, so a same-image successor
  can build a replacement from pre-write overrides. See the ledger's rejected probe.
  Subsequent research found the existing PUT response supplies actual stored overrides;
  the guarded frontend implementation now uses those as temporary comparison evidence
  with bounded owning reads, reservation lifetime and confirmation fallback. It has
  unit/build/review evidence and R015's preliminary two-image settled-save witness;
  see the ledger checkpoint and its non-clean full-E2E result. R015 acknowledgements
  took0.494/0.371s and final metadata passed, but its first segment was interrupted
  by driver readiness handling. It is not full rapid-chain, bulk or upload-overlap
  parity. R016-R019 provide subsequent selected-edit evidence below; do not repeat R015 merely for a fresh session.
  Do not reinstate unguarded release or assume GETs
  are fresh. The guard covers active/pending chains, not future independent saves.
- R021/R022 now cover uploads without automatic edits: both100captions correct,
  zero metadata mutations. Kupua all images available39.457s/follow-ups40.662s versus
  Kahuna32.804s; first-image times4.711/4.805s are comparable. The roughly20% full-batch
  availability deficit is an OPEN PARITY GAP, not an accepted result. Storage32.643s
  versus4.160s identifies transfer/preparation for tuning. Current-candidate upload overlap remains next;
  do not repeat successful settled/U0 baselines. R018/R019 settled100-Credit edits preserve metadata in both:
  Kupua ACK5.454s/observed6.541s; Kahuna3.277/12.841s after its arrow (101writes
  including sourceblur versus Kupua100). This is mixed: faster confirmation does not
  erase the slower acknowledgement boundary. Assess/close the relevant wait without
  blindly copying Kahuna's peak101outstanding writes. R017 character-by-character native browser input passed resumed
  typing across autosave:21characters retained,602msdebounce, final blur ACK131ms
  and observed1758ms, unrelated metadata preserved. Scripted cadence is not physical
  keyboard/IME coverage; no extra typing matrix is required before advancing.
  R016 selected-label add now passes100-target
  correctness at3.473s ACK/5.031s observed versus historical Kahuna2.15/2.70s:
  an OPEN PARITY GAP at a shared supported scale where Kahuna preserved all values.
  Finish the remaining overlap check, then tune these known gaps rather than accept them.
  Label removal was not rerun; reuse earlier selection evidence where applicable.
- P-ZERO is historical diagnostic evidence, not the current candidate. P-GUARDED
  keeps write spacing0/concurrency3, uses500ms readback and600ms typing debounce, and
  restores the established2000ms Upload retry interval. Its source reconciliation
  has3reads/100ms spacing/one15sdeadline. No overall shared-deployment policy or live
  parity claim is adopted; previous zero-delay timings do not validate this candidate.
- The local index is disposable: do not restore experimental values as housekeeping.
  Keep useful browser instrumentation/results, stopping active recording between runs.

## 2. Workloads, Not One Universal Benchmark

Start with the existing 100-image workload for comparable bulk work. A single target
is the low-cost latency/correctness control. Add another size only to answer an
observed scaling question; do not generate every combination of size and settings.

| Case | User workflow | Required result / important distinction | Readiness |
|---|---|---|---|
| U0 | Fresh uploads without automatic metadata writes | Ingestion/readability and first useful image; verify zero metadata writes | R021/R022 complete; both100correct/zero writes, Kupua full-batch availability about20% slower |
| U1 | Fresh uploads with automatic descriptions/presets | Ingestion plus correct intended metadata, separately timed | Description-only baseline available; presets are a separate addition if needed |
| U2 | Uploads plus rapid field arrows and an individual newer edit | Actual captured recipients, last intended source value, preserved descriptions/unrelated fields, queue and control-readiness waits | R012 correctness passed at bounded scope; material waits remain |
| M1 | Ordinary single-image typing and explicit saves | No dropped characters, preserved draft revisions, immediate explicit commit, no replay of uncertain writes | Test real typing, not only whole-value injected input |
| S0 | Select images and load/display their metadata | Immediate membership feedback, coherent panel data, no duplicate hydration or disruptive movement | Read-only selection path, not a mutation benchmark |
| S1 | Add/remove a label on a settled selection | Immutable target set, exact label result and preserved other labels; setup excluded from action timing | Existing 100-target evidence available |
| S2 | Edit ordinary fields on a settled selection; overlap with another save | Field preservation, offscreen targets, same-image ordering and unrelated-image waiting | Existing common metadata owner; timing still to establish |
| C1/C2 | Add/remove collection memberships | Correct canonical membership, permission handling and independent concurrent membership changes | Connected feature/contract selection required; removal has GRID-011 limits |
| C3 | Create/delete a collection-tree node | Tree, membership and counts are different outcomes; no invented cascade | Separate feature and populated-leaf decisions required |
| D1/D2 | Soft delete / restore | Authoritative lifecycle outcome, protected-target refusal, selection/focus behavior, no false success or automatic undo | Step 17 prerequisites and explicit destructive authorization required |

Hard deletion, crop/usage removal and partner publication are not ordinary performance
tests. Rights, leases, archive, crops and other multi-step families acquire their own
case only when selected; do not silently inherit an ordinary metadata policy.

For U0, use supported controls or an immutable fixture corpus with already-embedded
descriptions and no presets so both apps naturally perform no metadata writes.
Declare and verify the mechanism before timing. Do not fake successful writes, block
requests while claiming normal behavior, or call a duplicate reupload a fresh U0 test.
An existing-image reupload is a separately labelled workload if it becomes relevant.

For U2, trigger actions at a declared readiness/ingestion state, not by assuming that
the same elapsed second gives the same overlap in both apps. Record state at every
action. Kupua arrows exclude the source and save it separately; Kahuna includes it
and may include older current-upload jobs. Record actual IDs privately and counts
publicly. If membership differs, keep the correctness witness but qualify timing.
If overlap has ended, do not claim a concurrent test. Controlled held-response fixtures
can prove ordering; they cannot supply natural speed measurements.

## 3. Ordered Questions and Stop Conditions

| Question | Next smallest useful check | What the result decides |
|---|---|---|
| Q1: Does zero-delay overlapping Upload editing preserve values and remain usable? | R012 completed: values correct, no recorded displacement; individual save5.31s and overall82.13s | Bounded correctness established, speed not accepted; proceed to candidate policy, not another identical zero-baseline run |
| Q2: Which zero settings should survive? | Test ordinary typing; compare a finite read interval against zero using existing settled targets/shared observation, then the affected workflow | Keep immediate explicit actions; choose a bounded read budget and coalesced autosave without sacrificing useful speed |
| Q3: Is remaining Upload delay transfer or observation serialization? | Use the recorded waterfall; trial one bounded concurrency change only in the limiting stage | Whether to change transfer concurrency, observation concurrency or neither |
| Q4: Does the same write policy make selection edits fast? | Reuse S1 evidence and exercise S1/S2 with the candidate shared policy; distinguish selection hydration from command timing | Shared default versus an evidence-backed operation override |
| Q5: Does shared queue ownership create unacceptable contention? | Contrast a same-image successor with an unrelated save during bounded delayed readback | Whether a targeted ownership change is justified; queue release alone is not sufficient |
| Q6: Do other services require different policies? | For each newly connected family, establish its contract and request fan-out, then single-target and representative bulk behavior | A family/service profile only where measured cost or semantics justify it |

Use these questions as diagnostic routing under the execution priority above, not
six mandatory research phases. Record each result and move on once it is sufficient
for the engineering decision; pursue finer tuning after broad ballpark coverage.
R012's concurrent witness is complete. Any future prepared witness is not a mandatory
prerequisite to an operator-chosen reset: stop an unstarted recorder and record it as not run.
Do not silently lose or reset any in-flight mutation; record settled or unknown outcomes.

## 4. Exact-File Comparisons and Reset Epochs

Use a fixed corpus manifest per workload: version/name, ordered sample filenames,
file count, total bytes, size distribution, embedded-description expectation and an
aggregate content fingerprint. Compute identities privately for deduplication; do not
publish per-image Grid hashes or payloads. The original sample files stay unchanged.
**Operator-selected refinement, 19 November:** for future fresh-ingestion comparisons,
prefer paired copies of the same100 source images with distinct, equal-length metadata
markers. Keep image payload, dimensions and compression unchanged; verify actual
per-file sizes/byte totals, distinct content hashes and absence from the local catalogue
before each arm. Equal-length text alone is not proof of equal output size or freshness.
This reduces file-mix differences without resetting Grid; it does not equalize caches,
server load or prior processing history and is not an exact-byte/reset-controlled test.

Keep the marker neutral to the workload: U0 copies retain embedded descriptions in
both arms; automatic-filename-description tests must leave Description missing and
put the marker elsewhere. Freeze and record the prepared pair before timing, rather
than changing fixture policy between arms. Finish the already-prepared R021/R022 pair
first; do not repeat adequate baselines just to adopt this refinement. Original files
remain untouched and fixture generation stays within the approved Kupua directory.

Every destructive setup gets a reset-epoch ID. Exact-byte reuse is necessary but not
sufficient for equal starting state. Confirm, for the selected dedicated local stack:

1. Exact environment, compose project/working directory, endpoints and operator-approved
   scope. Distinguish Grid's ES from Kupua's isolated E2E ES. Preserve custom configuration.
2. Relevant image/search records, stored originals/derivatives, authoritative edits and
   upload statuses are in the declared starting state. For collection/delete cases also
   account for memberships, lifecycle state and other affected source stores.
3. Pending streams/queues/consumers cannot repopulate stale data after the reset. Record
   how quiescence and successful fresh setup were checked, without storing secrets.
4. Old app batches, drafts and cached results cannot be mistaken for the new epoch.
   Rebind live stores and verify runtime settings after reload; preserve authentication
   and reusable instrumentation where possible. Do not clear cookies indiscriminately.
5. Independently verify the starting state before timing. An empty search response alone
   is not proof that all authoritative state and storage were reset.

[Grid setup](../../../../../../dev/script/setup.sh) currently implements `--clean` by deleting
local LocalStack data and calling `docker compose down -v`, followed by rebuilding and
setup. This is broader than an index deletion; compose scope depends on execution
context, and setup also regenerates configuration. Do not invoke it automatically or
assume this description proves every required baseline. The operator chooses/runs the
approved reset after its actual effects and configuration preservation are established.

For an exact-byte fresh-ingestion A/B comparison, reset/reseed the same declared state before EACH
arm. Do not compare the first fresh upload with a deduplicated second upload. Renaming
files, clearing descriptions, soft deleting, or deleting only ES is not equivalent.
The matched-source metadata-copy method above uses different content identities and
does not require a reset; do not describe it as an exact-byte comparison.
For settled edits, prepare the same logical before-state and target cohort for each arm;
setup is outside timing. Necessary preparation for the next named case is distinct from
gratuitous post-test value restoration. Never quietly reintroduce restoration as cleanup.

Default to an ordinary warm app with explicitly recorded backend/cache conditions.
Same files do not guarantee cold caches. Browser reload/cache bypass does not establish
cold decoded media, proxies or backend caches. A cold-start campaign needs its own question.

## 5. Experiments Without a Combinatorial Matrix

- Before a run, name the question, workload, control, changed setting, expected outcome
  and a result that would refute the hypothesis. Check the ledger for existing evidence.
- Change one control for causal diagnosis. A named bundle can be tested as an overall
  candidate policy, but do not attribute its result to one constituent change.
- Use a comparable pair, then reversed order/corroboration only when uncertainty affects
  the decision or before promoting an otherwise weak result. Reuse adequate independent
  evidence. Do not impose repeated Kahuna runs or a fixed campaign quota on every change.
- Record normal variation with per-run values/ranges. Do not compute a batch p95 from two
  runs or pool target latency across different workflows. Per-target p50/p95 is separate.
- Declare batch sizes, byte workload and partial failures. Do not divide a mixed workload
  by target count and pretend that makes it an upload-only comparison.
- If a candidate is wrong, record it and stop. Do not weaken assertions, hide an invalid
  capture, omit failed items, replay unknown writes or change the workload to make it win.
- Preserve failure witnesses. A genuine value-loss outcome is a valid failed result,
  not automatically an invalid performance capture. Instrumentation failure is different.

## 6. Keep a Small Set of Meaningful Controls

Do not remove every knob because one experiment set it to zero. Retain existing central
controls during research, distinguish their purposes, and add a new dimension only for
a demonstrated need. Do not build a configurable scheduling platform in advance.

| Control | Question / likely scope | Rule |
|---|---|---|
| Write concurrency | How much independent per-image work can the relevant services sustain? | Includes prerequisite reads and writes; same-image ordering remains mandatory |
| Fixed start spacing / admitted rate | Does capacity require a rate cap beyond concurrency? | Zero is a valid disabled setting; remove the fixed-spacing mechanism only if no supported profile needs it; preserve server backoff |
| Transfer/hash concurrency | How many file pipelines fit bandwidth, CPU and memory? | Separate from edit concurrency; bound whole-file hashing/memory, not just request count |
| Upload observation concurrency/interval | Is status/readability checking delaying availability or generating redundant work? | Distinct from transfers and metadata readback; no upload replay |
| Grouped edit readback interval/window | How quickly can we confirm visibility without excessive reads? | Query remaining targets, no overlapping reads in a group, stop promptly; keep acknowledgement distinct from visibility |
| Typing debounce | How do we coalesce a human's incomplete input? | Separate from backend throttling; explicit Save/blur/arrow actions should not wait for the typing timer |
| Target/cost bounds | What is a safe admitted action for this operation? | Not the selection-size or cache limit; do not raise it merely to improve throughput |

The current zero policy is diagnostic. A finite read interval around 500ms and the
existing 600ms typing debounce are reasonable NEXT CANDIDATES, not measured optima or
adopted defaults. No fixed write spacing is the leading local candidate; the recorded
selection timings already show its cost. Keep the current write concurrency while
testing spacing/readback before independently increasing pressure.

Profile dimensions are justified by evidence, not by the existence of an enum:

- **Operation:** record semantic conflicts, request fan-out, per-target cost and what
  counts as complete. Metadata replacement, collection removal and deletion are not
  interchangeable; fresh reads mitigate but do not prevent cross-client replacement races.
- **Backend/service:** competing operation families may share the same constrained store
  or stream. Do not give each its own full budget and call their sum safe. Local absence
  of 429s is not a production capacity certificate; GRID-019 remains a separate rollout
  constraint, not a reason to block authorized local experiments.
- **Batch size:** only add size-sensitive behavior after a reproducible change in cost,
  latency or responsiveness. First compare single-target and the representative bulk
  case; probe near an observed transition, not every possible size.
- **UI/context:** selection membership/hydration is not an editing queue. Preserve its
  immediate membership updates, coalesced reconciliation and stable publication. Upload
  and selection metadata/label edits already share the startup queue and operation owners.

No new policy may bypass capabilities, fresh owning data, immutable recipients,
same-image ordering, unknown-outcome fences, source/visibility distinctions or Stop.
Collections need their own membership/tree contracts (including GRID-011); soft delete
and restore need Step 17's lifecycle/acknowledgement decisions. A client-only timing
policy cannot repair a server lost-update or lifecycle-ordering race.

## 7. Required Measurements and Validity

Use the ledger's run record. Minimum useful measurements:

- Submission/action time, input/control readiness, queue wait, first dispatch, last
  acknowledgement, canonical confirmation and usable UI completion. Uploads also need
  first useful image, last storage acknowledgement and ingestion/readability completion.
- Per-service/route requests, outcomes, outstanding work and target/byte workload;
  separate command preparation, writes, observation, unrelated browsing and verification
  where reliably identifiable. Route alone does not identify a caller; otherwise say unknown.
- Independent final postconditions: exact intended fields/membership/lifecycle, preserved
  unrelated data, excluded targets and partial/unknown failures. Do not verify a receipt
  merely by reading back the receipt's own success flag.
- Source/build variant, actual runtime policy, data mode and local topology, corpus/epoch,
  app/viewport/foreground state and cache/seed conditions. HEAD alone is insufficient in
  this dirty worktree; retain a sanitized source fingerprint/patch reference where available.
- Capture limits, errors and cutoff. Report pending/aborted traffic and right-censored
  tails. Completion-window traffic and whole-capture traffic are different measures.

The template is not a demand to instrument every dimension on every run. Reuse the
existing bounded collectors; leave optional measurements explicitly unmeasured.
CPU/memory profiling, frame traces and backend metrics need a named unanswered question
and any applicable permission. Do not build a benchmark platform or delay an adequate
comparison merely to fill every field.

Align transport boundaries where possible: fetch headers and XHR loadend are not the
same timestamp. Do not interpret browser round trips as isolated server CPU time.
Use monotonic in-page clocks, actual action boundaries and observable readiness, not
controller round-trip time or arbitrary sleeps. Check live store identity and runtime
settings; the served source alone previously missed a stale 600ms autosave instance.

Keep instrumentation bounded and similar across arms; verify it before file selection.
Record foreground transitions. Position/paint probes can perturb layout; do not silently
add them to one arm and claim a precise performance comparison. Retain reusable installers
and private browser records, but stop owned listeners/timers/wrappers when a capture ends.

Persist only allowlisted aggregates, public synthetic filenames and sanitized evidence.
Never store cookies, credentials, signed URLs, real emails, raw live payloads, image IDs
or HARs in this public repository. Browser-private data is not a durable evidence record;
preserve the sufficient sanitized result before losing the session or resetting services.

## 8. How Evidence Becomes Policy

For each family, record one of: untested, contract-blocked, candidate, provisionally
supported locally, or adopted for a named deployment. There is no universal green flag.

1. Reject candidates that lose data, misreport success, drop input, replay uncertain writes
   or break browsing/selection. Preserve their failure record before repair.
2. Prefer the simplest candidate that gives acceptable useful-screen/save latency and
   total completion without unnecessary requests, memory growth or sustained overload.
3. Require parity or better against correct Kahuna operation at shared supported
  scales, allowing tiny differences only. Record evidence for any workload-specific
  data-loss or unsupported-scale exception; do not extend it to other workloads.
  Investigate material slowdowns without chasing noise or discarding adequate baselines.
4. Record the selected values, evidence IDs, limits, rejected alternative and unresolved
   capacity assumptions. Do not turn a local candidate into a shared default by implication.
5. Before adopting code, run the required coherent implementation/review/regression gates.
   Temporary knob experiments need appropriate focused checks/builds, not a new full E2E
   run every time. Do not claim earlier full gates validate later temporary settings.

## 9. Multi-Session Protocol

At session start, follow the fresh-agent rules and read the worklog's Current Task,
this plan's current decision, and the ledger's decision/question tables. Inspect the
actual browser for an already-armed/running capture and verify temporary source settings.
Choose the next unanswered question; do not rerun evidence merely because this agent
did not collect it. Missing live authority or feature support is a blocker, not permission.

After each experiment, append its result or explicit invalid/not-run outcome to the
ledger BEFORE treating the question as answered. Update the decision/question status
and worklog's current action. Keep IDs and old observations stable; correct errors with
an explicit superseding note rather than silently rewriting measurements. Record
temporary settings and unresolved work so a fresh agent cannot accidentally ship them.

Memory files are discovery aids, not the canonical run database. The worklog remains
populated throughout this investigation and is reset only before an approved commit,
after durable results/decisions have been retained here and in the ledger. No planning
or audit-only entry belongs in the implementation changelog.