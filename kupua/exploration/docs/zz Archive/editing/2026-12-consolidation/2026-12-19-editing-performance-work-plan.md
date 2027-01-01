> Archived on 21 December 2026. Historical assessment and decisions, not current instructions.
> See the [current comparisons](../../../editing-kupua-kahuna-comparisons.md) and the
> [gap-closure workplan](../../../editing-gap-closure-workplan.md).

# Editing: Work Plan

**19 December 2026.** Working direction, not permission for live mutations,
shared-system access, destructive setup, backend changes, policy adoption or a
commit. Read the [graphical overview](2026-12-20-editing-performance-overview.md) first;
the [comparison playbook](../../../browser-playbook/editing-comparisons.md) owns execution.
This replaces the [historical plan](editing-performance-plan.md).

## Goals and Finish Line

1. Establish a comprehensive Kupua-versus-**Kahuna** comparison across editing
   families and representative volumes, with honest gaps and source versions.
2. Improve material deficits against correct Kahuna operation and demonstrated
   avoidable Kupua waits, without weakening correctness or responsiveness.
3. Find and fix concrete editing correctness bugs, independently of timing wins.

**Prototype decision rule:** Kupua has no users and its editing implementation
is recent. There is no compatibility obligation to its current architecture,
UX, queues, grouping, polling or tuning values. Preserve the correctness already
established, not the mechanisms that happen to provide it. Compare tuning with
replacement and choose the simplest design that meets correctness and performance
goals, even when that means a substantial rewrite. A small diff is not the goal.

**Correctness is a veto, not a score to trade for speed.** Preserve exact intent,
captured recipients, current authority, fresh merges, unrelated fields, ordering,
partial outcomes and no replay of uncertain writes. Absolute cross-client
transactional protection is not available from the existing backend contracts;
do not claim it, weaken safeguards, or turn this into an unauthorized backend
redesign. Known limits remain explicit in the [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md#write-contracts-and-conflicts).

At shared supported volumes, aim for parity or better on correctly completed
work, allowing only tiny differences. Kahuna data loss or inability to operate
is a workload-specific exception, not a waiver for unrelated operations.
Judge parity using [local hosted Kupua versus local Kahuna](../../../browser-playbook/editing-comparisons.md#measurement-environment)
with a verified hosted build. Use Vite to diagnose current code, not as a
substitute for hosted confirmation.
Accepted shipped scope does not close improvement work or certify every test.

## Standing Decision Rules

- **Use local backend logs first.** For questions the browser cannot answer,
   join the existing local request, publication and processing logs before
   adding probes. Use authorized temporary instrumentation only for an
   unanswered phase; remove temporary backend code and revert service settings.
   Export sanitized evidence only. Product backend changes are separate scope.
- **Disposable index, agent-owned MCP browser.** On verified disposable local
   Grid, there is no routine need to restore metadata after a valid test or to
   remove inert instrumentation, close tabs, or restore browser state for the
   operator. Restore a value only when correctness or a later arm needs that
   baseline. Stop active probes or isolate their tab if they could affect a
   subsequent test; never leave an armed write guard with uncertain work and
   then reuse the tab or replay the write. This does not relax local-only scope,
   exact write guards, independent verification, or evidence redaction.
- Compare the same correct work and user-visible boundary. Separate Save to
   ACK, confirmed completion, ability to keep editing, and Search visibility.
   Record a legacy correctness exception as a bug with its own evidence, not
   as a fast sample or permission to weaken another operation.
- Prefer field-agnostic mechanisms. Use one field to qualify an experiment;
   select shipped eligibility by confirmation contract and original intent, not
   field names or the size of a narrowed chunk. Check applicable and excluded
   paths, without multiplying every field by every volume and surface.
- Use the smallest decisive controls: mounted Search and Upload, singleton,
   an ordinary group, a real chunk boundary, overlapping work, and standalone,
   recovery or uncertain outcomes where their contracts differ. For Activity,
   check monotonic confirmed counts and a stable total for each individual save
   through overlap and handoff. A header aggregate over changing work is not
   the same progress contract.
- Establish a correctness witness before comparing time. Bound work, verify
   the served build and starting states, retain negative results, and measure
   competing-work cost before enabling a shared optimization. A Vite fixture
   proves routing or correctness, not hosted parity. A local capacity result is
   not a production capacity result.
- Run affected E2E cases during iteration. Reserve the full E2E suite for the
   final validation gate before adoption.
- Reuse the [playbook](../../../browser-playbook/editing-comparisons.md#setup-and-scope),
   instruments, and existing evidence. For verified disposable local experiments
   work autonomously within operator authorization. Restore temporary source
   changes and service settings, redact auth and credentials, and never infer
   shared-system authorization from local permission.
- Close on a qualified change, a concrete blocker, or a measured reason to
   discard a candidate. Do not rerun an idle matrix to rescue mixed evidence.
   Before a review-ready commit, finish targeted verification and independent
   review, act on findings, and keep the app change, needed tests and one
   changelog entry atomic. Keep broader evidence and planning updates separate.

## Work Order

```mermaid
flowchart LR
   A[Investigate a known slow path] --> B[Tune or replace its mechanism]
   B --> D[Verify correctness and performance]
   D --> C[Choose next deficit or missing comparison]
   C --> A
   E[Correctness failures] --> A
```

Fix and verify each actionable problem without waiting for comprehensive
comparison coverage. The work packages below prioritize questions, not a
requirement to finish all investigation before adopting an improvement.

### 1. Evaluate Rights Admission Trade-offs

**Current status:** the [local ABBA counterfactual](editing-performance-evidence.md#study-rights-unfinished-counterfactual-2026-12-19)
advanced both matching Creator transitions while requesting more mget IDs. The
hook and logpoint were removed; no setting was adopted. Separate instrumented
control and candidate traces now cover completion-critical grant/poll paths,
and two overlap orders expose a possible interactive cost. Next attribute that
cost against an explicit service/read-ID budget, including relevant Stop,
session and uncertain outcomes.
Do not treat fewer mget calls or the local write peak as capacity evidence.

**Why first:** the [19 December same-target diagnostics](editing-performance-evidence.md#study-rights-completion-tail-2026-12-18)
now observe unfinished-command and shared-permit bounds on the actual completion
tail. In the second action, gate readiness was at 2 ms, read-budget waits were
0-0.1 ms and match-to-derived dispatch was 1-6 ms. Earlier Rights bodies really
missed the intended fingerprint. This identifies constraints worth testing, not
recoverable seconds or proof that increasing a limit helps.

**Candidate question:** does allowing more unfinished commands advance correct
completion without raising concurrent write/read budgets? The earlier default was
48 unfinished commands per action, distinct from 24 write permits with four
reserved. The current branch uses a bounded 100 per Rights group; unrelated edits
remain at 48. The hosted 100-target comparison improved on old Kupua, not Kahuna.
Keep write permits,
reserved capacity, read slots, group size and observation policy unchanged so
the comparison discriminates this one mechanism. A larger unfinished window can
still change traffic volume and rate; do not call it free.

**Deliverable:** assess the existing controlled current/candidate comparison and
same-target traces against an agreed budget. Attribute unrelated-edit and
browsing effects with matched instrumentation and account for overhead; do not
rerun the passive baseline or add another shadow campaign without a specific
unanswered question.

**Advance/stop:** advance only if the candidate advances completion-critical
work and independently correct completion at an agreed service cost, without
losing manual responsiveness, ordering, grants, Stop/session behavior or honest
uncertain outcomes. If write capacity replaces the unfinished bound with no
material benefit, stop this candidate rather than sweeping arbitrary values.
Read-budget capacity and post-match dispatch are not supported targets for
optimization in these observations. Earlier polling needs separate evidence of
earlier usable Rights, not inference from a later positive response.

A different execution/confirmation design is allowed if it provides the same
correctness more simply. No current mechanism is sacred, and these earlier
traces alone did not select a new architecture or tuning candidate.

**Investigation order:**

The bounded artifact recovery found no original browser epoch, network
`requestStart`, or reusable full-image/owning verifier for the historical
overlap arms. The [offline association](editing-performance-evidence.md#study-rights-offline-log-check-2026-12-19)
remains provisional. The mixed overlap recorder has since been qualified with
arm and clock mapping, separated network timing, no timed verifier reads in
lean mode, and full-image/owning verification after settlement.

The qualified [lean reversed-order comparison](editing-performance-evidence.md#study-rights-lean-fairness-2026-12-19)
now found small candidate pre-ACK delays in both matched pairs, but a large
receipt delay in only one. Matched server handlers were short. The worse pair
added about 1.8 seconds after ACK, while the other saved about half a second
after ACK. Bulk completion improved in both; more requested IDs despite fewer
mget calls is additional work, not a service-capacity guarantee. At the time,
48 remained the default and 100 was diagnostic. Do not repeat the volume matrix
or tune write limits or cadence on this evidence.

**Earlier disposition: park the Rights window decision.** The reported
[matched Description trace](editing-performance-evidence.md#study-rights-description-confirmation-2026-12-19)
found an initial stale response in each arm. The matching `mget` took 1,564 ms
candidate versus 366 ms control from fetch invocation to headers, with short
shared-slot and post-match waits. No retained join attributes the gap to
browser, transport or server work; the pair cannot establish a window effect.
At the time, 48 remained the default and 100 was diagnostic. Do not repeat this
comparison to recover missing attribution. The subsequent hosted comparison
improved on old Kupua at 100, not Kahuna; continue to assess requested read work
and editing responsiveness, and retain the ordering, authority, Stop/session
and uncertainty gates. Vite is diagnostic, not hosted parity or capacity evidence.

1. Attribute the candidate's unrelated-edit latency and requested-ID increase
   against explicit budgets. Reject it if correct bulk completion advances only
   by exceeding those budgets or degrading required interaction.
2. Consider an earlier retained-retry read only if a target-scoped control
   demonstrates earlier usable Rights and a bounded service cost. Sampled stale
   responses alone do not establish that opportunity.
3. Compare a different execution or confirmation design only against the same
   authority, ordering, uncertainty and responsiveness witnesses. The earlier
   staged-pipeline negative excludes its tested variant, not every redesign.

### 2. Review the Repeated Small-Edit Startup Cost

The [new Description, label-removal and City studies](2026-12-20-editing-performance-overview.md#what-the-new-evidence-changes)
repeatedly show Kupua sending later on small actions. The ordinary metadata
commands use fresh image and owning-map reads; label commands have a different
membership/authority contract. Their observed costs are a source-review lead,
not proof that any particular read is redundant.

**Deliverable:** use existing request traces and deciding code to identify which
fresh authority, original values and current overrides each prerequisite supplies.
Determine whether an equivalent signal can remove a sequential dependency or
support a simpler replacement. Reuse the earlier negative overlap evidence;
do not repeat that configuration or benchmark every field.

Advance to a failing witness and candidate only for a concrete redundant wait
or an equally correct alternative contract. Otherwise state the boundary and
continue representative coverage. Do not weaken merge protection, copy an
unobserved source value, or substitute optimistic UI for correct completion.

**Closed discriminator: one hosted singleton City readback.** The
[hosted City trace](editing-performance-evidence.md#study-hosted-lean-singleton-city-2026-12-19)
saw three nonmatching indexed bodies and a receipt 5 ms after the first match.
[Earlier Description shadows](editing-performance-evidence.md#study-description-by-id-shadow-2026-12-13)
showed that the existing full by-ID route can return newer single-image data
than the search-based `mget`; neither a PUT ACK nor an owning override read can
prove the same full hosted projection. This is a City read-contract test, not
an attribution of the Rights overlap gap or a new Kahuna parity pair.

Reuse the hosted Location recorder on a verified disposable local hosted
build. Stage one editable target and one untouched control. Allow one exact
City overwrite and one read-only full by-ID shadow, launched alongside the
app's normal third post-ACK `mget` for that target, the last stale poll in the
prior trace. Qualify shadow targeting and timing before writes. Compare parsed
bodies from the same save; leave cadence, freshness admission, publication and
the receipt untouched. Do not feed the shadow result to the app. Use the
existing independent full/owning checks after settlement; no restoration,
replay or repeat to force a positive result.

A lead requires a still-nonmatching paired `mget` and a by-ID body decoded
before the first accepted app match. Check target identity, effective/raw City,
exact override map, unchanged originals and unrelated fields, current edit
authority, and admissible version/read order for the still-current operation.
Require final target/control verification and clean guards. If the third poll
never runs, there is no paired sample. Both stale, both matching, a late shadow,
or unproven freshness establishes no usable lead. A positive result is evidence
for earlier single-image confirmation only; it is not proof of Search
visibility, membership or rank, or permission to add a read to every save.

**Result: no lead.** In the [returned City shadow arm](editing-performance-evidence.md#study-hosted-city-by-id-shadow-2026-12-19),
the paired `mget` matched at 1,151 ms and the app accepted it at 1,154 ms.
The by-ID shadow decoded at 1,167 ms, after the receipt finished at 1,160 ms;
shadow freshness also remained unproven. Do not add a by-ID read or repeat
that arm to find a lead. This closes the tested by-ID opportunity only.

**Rejected experiment: bounded earlier confirmation in the shared observer.**
The [same-search probe](editing-performance-evidence.md#study-hosted-city-same-search-2026-12-19)
found the exact replacement at 365 ms, 281 ms before normal acceptance, in
one guarded hosted save. Use singleton City as the first test case for one
early normal-observer read after a successful but nonmatching response. Keep
the regular retry available after a miss or failure, without parallel attempts
for the same save. Reuse shared admission, predicates, freshness and publication
checks. A deterministic fixture should cover earlier finished receipt and no
postponed fallback on miss. Measure Save-to-finished-receipt and added read work
on the hosted candidate before selecting a policy.

Any shipped policy must apply to all operations meeting the same confirmation
contract and read-budget constraints, not check for City or any named field.
Define applicability by behavior and validate a representative non-City edit
and shared-budget behavior before adoption. Treat different confirmation
contracts separately rather than assuming eligibility or excluding them by
name. Do not change the Rights window as part of this experiment.

The opt-in candidate tried halfway to the normal retry after the first stale
singleton response. It allowed one early read across the shared coordinator,
left a slot available for normal reads, and used the regular retry deadline
as its cutoff. Focused tests exercised City and Description, fallback on miss
and timeout, and the shared read budget.
The [local hosted before/after pair](editing-performance-evidence.md#study-hosted-city-early-candidate-2026-12-19)
did not demonstrate a gain: the early attempt was stale, the normal retry
started on time but was also stale, and the candidate finished at 1,125 ms
versus 616 ms on the previously served baseline. The experiment and flag were
removed and hosted Kupua rebuilt. This pair is not a same-source benchmark or
proof of a regression caused by the flag. Do not widen or sweep the timer.

**Projection trace result: search can remain stale well after the update.**
In the [joined traces](editing-performance-evidence.md#study-hosted-city-projection-clock-2026-12-19),
Thrall processing after receipt took 20/23 ms, versus 188/287 ms from ACK to
receipt. In the slower save the app's search endpoint still returned a stale
body for a read issued 641 ms after ES update completion. The 1 s local
refresh interval is consistent with this, not a measured refresh timestamp.
Do not tune client retries or treat the update return as search confirmation.
The [local refresh counterfactual](editing-performance-evidence.md#study-hosted-city-local-refresh-2026-12-19)
found candidate finishes of 602-634 ms with two reads and independent correctness.
Only one 1 s arm took extra confirmation rounds; the crossover gained 13 ms
after ACK. Keep the inherited local 1 s interval. The
[synthetic cost screen](editing-performance-evidence.md#study-local-refresh-cost-2026-12-19)
found 4x as many refreshes and 3.7-4.6x refresh time at 200 ms, with no
consistent search p95 regression at this load. Do not advance a global setting
from this evidence. The operator observed PROD at 1 s in Cerebro on 19 December;
TEST remains unverified. The index builder does not set the interval.

**Selected policy: confirm the image without waiting for Search.** Kahuna
polls an individual image and checks its edit map against the write response;
its completion does not certify search visibility. The matched Description
comparison separated by-ID, same-search and actual UI completion, with
independent full/owning verification. Prior Description by-ID leads and the
City no-lead both matter: the gain depends on which projection is current at
the scheduled read. Stored ACK alone is not equivalent to either confirmation.

The [first matched City staging](editing-performance-evidence.md#study-hosted-kahuna-city-contract-2026-12-19)
reproduced KAH-004 for a singleton: Kahuna attempted to materialize an inherited
Country and the guard allowed no write. Hosted confirmed correctly, but its
by-ID and Search probes both stayed stale through the last paired sample.
Do not count the blocked City arm as latency evidence or weaken the guard.
The [Description pair and hosted crossover](editing-performance-evidence.md#study-description-by-id-confirmation-2026-12-19)
produced correct results on both clients. The hosted by-ID substitution saved
one scheduled confirmation round in the crossover (502 ms after ACK), and
tied in the other transition. It adds no polls and changes no search ranking,
query or membership read. Eligibility is the acknowledged live singleton
image-read contract, not the edited field.

The [qualification pass](editing-performance-evidence.md#study-by-id-adoption-qualification-2026-12-19)
fixed original-intent routing, per-save Activity counts during chunk overlap,
and stale Search re-entry for an unselected confirmed image. Original live
singles qualify, including Form source and one-peer arrow; grouped saves,
bulk tails, resumed work, uncertain outcomes and standalone Detail retain the
existing contract. A live City smoke confirmed that this is not field-specific.

The mounted Search regression now saves through the panel, injects a stale
hit after simulated buffer eviction, and checks the retained body and position
before reselection. The flag-enabled Upload/Details journey also passed. When
the selection cache has no spare or unselected slot, keep normal Search
confirmation; recheck at admission, including after an asynchronous Detail
handoff. Ordinary cache fills prioritize selected metadata. This does not
guarantee continuity if later cache churn evicts the accepted copy before
Search catches up.

The [hosted contention crossover](editing-performance-evidence.md#study-hosted-by-id-contention-2026-12-19)
repeated the singleton gain under the same trigger in both orders. Bulk
latency moved in opposite directions, with no repeatable slowdown and less
observed mget ID work in both candidate arms; this is not a capacity claim.
Per-save progress stayed monotonic. The header percentage is a changing
aggregate, not a fixed cohort. The requested Claude Opus 5.5 review reported
no blocker on the unflagged diff; model identity was reported by the delegate,
not independently verified. The flag was removed and the unflagged checks
passed. The app, tests and one changelog entry landed locally in `284bf4b8f`;
the hosted rebuild passed. Measurement instrumentation and research notes
remain separate. No more confirmation sweeps.

**What this changes in the remaining plan:** package A's eligible individual
Description and list edits, and package B's eligible individual Date/Location
and pill edits, can finish a confirmation round sooner. Upload Form source
saves and one-peer arrows can benefit too; this does not explain the older
upload Description ACK gap or speed loader readiness. For package C, verify
each service's existing predicate and eligibility before crediting a gain.
Multi-image confirmation, Rights admission and its intermediate grant read,
Search membership/rank, crop, lifecycle and Download/Share are not sped up by
this reader change. The separate Activity accounting fix applies to chunked
saves even when their confirmation reader is unchanged.

**Upload remains conditional:** the older hosted ten-file Description-ACK gap
was not reproduced in the [new Vite 1/10 diagnostics](editing-performance-evidence.md#study-upload-tail-local-2026-12-18).
Those different builds/workloads and incomplete phase boundaries do not explain
or refute it. If this path is selected again, use one same-build hosted
discriminator with actual per-target decoded readiness, authority, admission and
service boundaries. Do not restart the upload-size series or retime retries from
batch maxima. Loader completion alone is not safe edit readiness.

### 3. Complete Representative Coverage

Use the overview's [coverage table](2026-12-20-editing-performance-overview.md#coverage-still-needed)
as the register; do not create a parallel audit or benchmark matrix. This is
deliberate comparison work, not a rule that an unmeasured family must first
prove it has a bug. Existing adequate comparisons count.

| Order | Work package | What distinguishes it / required output |
| --- | --- | --- |
| A | Remaining list and Description semantics | Reuse verified 1/10 label removals and ten-target append/overwrite. Focus on multi-step list replacement, prepend/if-empty and same-image succession rather than repeating the new pairs. |
| B | Date and remaining Location/pill rules | Reuse City coverage through 500 and Keywords peer preservation. Characterize Date, People, ordered Subjects and genuinely different merge/match rules; no City size sweep to infer a cutoff. |
| C | Photoshoot, leases and collection membership | Separate service contracts; inspect sibling rights effects, replacement and partial outcomes. Start with correctness, then matched timings. |
| D | Manual crop, Full frame and collection administration | Separate owners and confirmation contracts; characterize correct completion before proposing a shared timing rule. Small-batch discovery reuse is not selected. |
| E | Stale/partial comparisons: no-auto uploads, current ordinary bulk and lifecycle | Reuse history unless changed source or incomparable endpoints prevent answering today's question. Never repeat the old serial lifecycle comparison as today's baseline. |
| F | Download/Share and outstanding interactive states | Adjacent non-mutation workflows; include only their own expected outcomes, partial failures and supported limits. Use the visual ledger for UI gaps. |

For each selected package, use a singleton and an ordinary supported batch
(typically 10 or 100) where the path differs. At an actual batching boundary,
use a controlled witness; at large scale, use one representative supported
action rather than every count. Kupua's 5,000 selection capacity is not proof
Kahuna can run the same operation. Record supported, failed, explicitly deferred
and missing cases separately. Total corpus, selection size and targets differ.

**A package closes** when its row has comparable correct-outcome timings at the
selected volumes or an evidenced failure/unsupported disposition. An unexplored
gap stays open with its next action; explicit operator deferral is recorded as
deferred, not complete. A source inventory or successful fixture alone does not
turn a missing live comparison into parity.

**Next: batch Usage Rights.** Prioritize common bulk Rights workflows over
successive edits to the same image. Start with the existing 100-target
Publisher Creator evidence and identify the largest unresolved wait on the
path to correct completion. Use one verified hosted/local Kahuna comparison
only if existing evidence cannot answer it. Separate Rights and derived
writes, confirmation, read work, and unrelated edit responsiveness; verify
authority, preservation and the final outcome before crediting a speed gain.
Retain 48 for unrelated work. The larger Rights-only window is a local
uncommitted candidate, not a parity claim. Same-image succession stays a
correctness check, not the next performance campaign.

The [hosted 100-target window crossover](editing-performance-evidence.md#study-hosted-rights-window-crossover-2026-12-19)
advanced verified bulk receipts by 1.29/4.32 s against the 48-item control.
The subsequent [hosted/Kahuna comparison](editing-performance-evidence.md#study-hosted-kahuna-rights-parity-2026-12-19)
did not establish parity at 10 or 100. At ten, a [bounded post-miss shadow](editing-performance-evidence.md#study-hosted-rights-post-miss-shadow-2026-12-19)
found the exact Rights and grant on all ten targets, including the final three,
roughly two seconds before the normal fallback in one observed arm. The
[direct app candidate](editing-performance-evidence.md#study-hosted-rights-post-miss-volumes-2026-12-19)
then advanced individual images but not the completion tail across natural
hosted 10-, 24-, and 100-image comparisons and was removed. The separately
measured 100-window is [wired and verified in hosted Kupua](editing-performance-evidence.md#study-hosted-rights-window-wired-2026-12-19)
without a runtime override. No new parity or capacity result follows.

**Three-way volume table first.** Compare the ordinary 48-window hosted
build, the actual wired Rights-window hosted build, and local Kahuna on the
same correct Publisher Creator operation. Start with a matched 100-image
bracket to verify a meaningful end-to-end gain without a debugger override.
Separate final derived-write ACK and independently checked completion; never
equate the two apps' completion signals. Record requests and IDs, noting
local publication tails; no setup or verification work inside timed edits.
Populate 10, 20, 50, 100 and 500 from genuinely comparable arms, not mixed
historical topologies. Show missing rows explicitly. At 10/20 neither window
binds; 50 crosses the old limit only narrowly. The 500-image local Rights
timing was Vite/Kahuna, not hosted parity; a uniform disposable cohort is
still needed. The [first current three-way row](editing-performance-evidence.md#study-rights-three-way-window-and-capacity-2026-12-19)
at 100 shows the wired window advances verified completion in both directions,
but Kahuna remains faster. The table now also has exact ten- and 50-image
rows; the ten-image timing difference cannot be a window effect, and the
near-boundary gain varied. Kahuna preflight must verify all intermediate
positions loaded, exact form recipients, and actual edits on every image;
a selected-count badge is not evidence. Retain the archived 5,000-image loopback stress case as a
separate scale and correctness row, not as a live parity result or an
instruction to prepare 5,000 real targets.

Evaluate capacity separately from speed where both apps complete correct
work. The guarded read-only Shift-range probe found the two-second freeze
threshold between 500 and 625 selections on Kahuna with 750 results loaded;
Kupua selected the same 750 IDs in 51 ms. That is a measured interaction
limit on this workload, not a save failure, crash or universal ceiling.

**Superseded 20 December: by-ID Rights observation and confirmation.** The
binding wait was the mget index refresh, not the retry spacing. See
[the original study](editing-performance-evidence.md#study-hosted-rights-by-id-2026-12-20)
and [the audited current-build refresh](editing-performance-evidence.md#study-hosted-rights-by-id-refresh-2026-12-20).
The current 100-target comparison has no Kahuna arm clean on both write
routes. Retain `byIdMax=50` provisionally; the sweep has no clean 50-limit
arm. On a quieter disposable backend, prioritize matched 125-target Rights
pairs with the competing edit and both write-route log windows. Do not use
the fixed-limit 300-label timing to select a confirmation limit.

For current large-workflow parity, keep old results as historical baselines.
Prepare matched fresh captionless JPEG copies for a hosted 10/60 upload
refresh before qualifying 100. For hosted lifecycle, prepare a disposable
archived cohort and protected control, then qualify the mounted action and
observe exact Delete markers, archived Undelete and protected-image
preservation at 100 before expanding toward 500. Synthetic stress coverage
can identify correctness failures but does not replace those timing pairs.
The note below is historical.

**Parked client design: Opus's tab-wide Rights observation schedule.** Replace
the attempt-count-derived gaps, not add a singleton opportunity on top of
them. The current observer typically samples near 0, 1, 3.33 and 6.67 s
after a Rights ACK. Kahuna's first retry is about 510 ms after a failed
check; Kupua's late targets have missed at 1 s and needlessly waited until
the scheduled 3.33 s sample in at least one observed cohort. As a design
example only, Opus suggested deadlines near 0.5, 0.75, 1, 1.5, 2, 3, 4.5,
6.5 and 10 s after ACK, coalesced onto tab-wide 250 ms ticks. One observer
request in flight, at most 200 IDs in a grouped read, through the existing
shared read budget. Cover the whole still-unmatched cohort rather than
picking singleton subgroups that can miss the completion tail. The nine
times and implied request/ID ceiling are hypotheses, not defaults or
accepted service budgets. Offset cohorts and shared reads can change actual
work. Delaying the first sample may penalize already-visible changes, and a
denser ladder may hurt unrelated edits; neither trade-off is accepted.

Before implementing that design, use one controlled ten-image witness to
show meaningful **whole-batch** improvement despite stale first reads,
mixed visibility, missing/changed grants, and ordinary failures. Bound
total requested IDs and concurrent work, not just calls. Preserve the exact
Rights fingerprint and captured edit grant, expiration, session halt,
same-image ordering and unknown-write non-replay. Preserve the existing
rule that an acknowledged Rights write may finish its derived continuation
after Stop; unsent items must still stop. Keep final derived ACK-to-receipt
confirmation separate: advancing Rights observation alone cannot fix that
gate. If the controlled case earns live work, compare matched hosted arms
at ten before expanding to 100, including correct Kahuna and a representative
unrelated edit. Stop if it does not materially move verified completion or
exceeds the agreed read/responsiveness budget; no cadence sweep. No backend
changes are in scope.

The [hosted 12-target crossover](editing-performance-evidence.md#study-hosted-rights-isolated-by-id-retry-2026-12-19)
rejects substituting a by-ID read for an existing isolated early Rights poll.
Do not repeat that candidate without evidence that it advances the
completion-critical target consistently. This does not reject other ways to
obtain earlier usable Rights and edit authority within the current budget.

An [owning Rights read](editing-performance-evidence.md#study-hosted-owning-rights-contract-2026-12-19)
matched the settled Rights but returned no image edit grant. Do not substitute it
for the intermediate check. Conditional server-side derivation is a separate
design direction that needs its own authorization and correctness proof.

### 4. Fix and Verify One Demonstrated Problem at a Time

Correctness work can interrupt any package. Use the [bug backlog](../../../bug-backlog.md)
for concrete cases; source-only risks, controlled reproductions and natural
failures are different evidence classes. KUP-060 is closed; retain its repaired
interleaving as a control, not a general instruction to reopen its history.

Before a fix, identify existing tests that assert the changed behavior and add
the smallest failing witness to the owning suite. Prefer merge/order, stale
authority, partial failure, lost response and reload boundaries actually reached
by the selected workflow, not fabricated internal states or exhaustive matrices.
Preserve an actual value-loss result even when the timing comparison fails.

For a shared timing change, verify single edit, ordinary batch with an independent
edit, relevant group/read rollover, and a representative large action including
a late tail, Stop or uncertainty and browsing/field editing. Use synthetic hard
limits plus realistic authorized local work, not a live Cartesian campaign.
Run the required full unit/E2E surfaces for touched code under repository rules;
suggest, never autonomously run, the governed performance campaigns.

<a id="what-stays-put"></a>

## Correctness, Not Mechanisms

No existing frontend mechanism is frozen. Serial prerequisite reads, preflight
structure, arrow interaction, upload cadence, lifecycle overlap, permit counts
and queue ownership can all change. A replacement must demonstrate the same
correctness guarantees under the actual service contracts; removing a check
without equivalent protection is not a redesign.

Prior experiments are evidence about the tested variants, not prohibitions on
alternative designs. Do not repeat a rejected configuration without a new
discriminator, but do not treat its rejection as proof that the whole design
space is exhausted. Retain behavioral regression witnesses; replace obsolete
implementation-specific assertions when their mechanism is replaced.

Backend changes and shared-service load increases are separate decisions. A
bounded local request increase can be worth measuring, but browser counts are
not headroom evidence. Adoption requires completed work per correct action,
affected-service capacity and interference evidence, not Kahuna's fan-out as an
allowance. Do not optimize around local HTTP/1.1 queueing or GRID-035 stalls.

## Recording Progress

After a study, add the full dated record to
[Full Studies](editing-performance-evidence.md)
and update the overview's affected summary/coverage rows with direct links.
Preserve contrary/invalid evidence without copying detailed narratives into the
overview. Record bugs in the backlog, reusable procedure in the playbook and
changed implementation in architecture/changelog as appropriate. Keep transient
work in the worklog. No new report, plan or mandatory baseline should be added
merely for another agent session.