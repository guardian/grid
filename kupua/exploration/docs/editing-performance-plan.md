# Editing: Work Plan

**18 December 2026.** Working direction, not permission for live mutations,
shared-system access, destructive setup, backend changes, policy adoption or a
commit. Read the [graphical overview](editing-performance-evidence.md) first;
the [comparison playbook](browser-playbook/editing-comparisons.md) owns execution.
This replaces the [historical plan](zz%20Archive/editing/2026-12-consolidation/editing-performance-plan.md).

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
redesign. Known limits remain explicit in the [mutation architecture](00%20Architecture%20and%20philosophy/mutation-architecture.md#write-contracts-and-conflicts).

At shared supported volumes, aim for parity or better on correctly completed
work, allowing only tiny differences. Kahuna data loss or inability to operate
is a workload-specific exception, not a waiver for unrelated operations.
Accepted shipped scope does not close improvement work or certify every test.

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

### 1. Explain the 10-File Description Tail

**Why first:** two ten-file observations have close final processing-status
times but a roughly two-second final Description-ACK gap. This is a concrete,
bounded unanswered question, unlike another general scheduler experiment.

**Deliverable:** a per-target boundary breakdown from COMPLETED through
image/edit-grant readiness, metadata admission, prerequisite reads, Description
dispatch/ACK and accepted publication. Include the actual last-target path;
subtracting batch maxima does not establish a per-target wait.

Reuse retained traces and recorder evidence first. If they lack those boundaries,
commission one authorized ten-file diagnostic on disposable local Grid using
the existing comparator. Qualify any added instrumentation before live use;
its current upload-only scope is not permission for manual overlap trials.
No new Kahuna baseline is needed to attribute Kupua's own delay.

**Decision:** if ready work is waiting on an avoidable client dependency, propose
a tuning change or a replacement of the responsible frontend mechanism, with a
failing witness. If the wait belongs to readiness or service work, establish
whether the client needs that particular signal or can use another equally
correct contract. If no frontend lever is established, record the limit. Loader
status alone does not prove safe edit readiness. Compare a candidate with baseline
only after a real lever is identified.

### 2. Find a Safe Lever for the Largest Gap: Rights

The recent 100-target bracket confirms a material confirmation-path difference.
The latest local shadows, however, found **no early match on final-eight
targets**, and dispatch after a match was already prompt. More polling is not
the default next step.

**Deliverable:** identify the constraint binding the completion-critical targets,
then compare tuning with a different execution/confirmation design. Inspect write
permits, unfinished-command capacity, lane eligibility, read occupancy, retry
scheduling and evidence availability. The current 24-permit scheduler has a
separate default 48-unfinished-command bound; `observationIntervalMs: 500` is a
minimum, not a fixed cadence. Those are source facts, not proof that either
constraint causes the measured gap.

Any replacement must establish the intended Rights, current edit authority and
correct derived metadata without weakening ordering or outcome reporting. It need
not retain the current queue, read route, grouping or sequence of client checks.
Return a concrete candidate with a falsifiable mechanism, or "no safe frontend
lever established" with the precise missing evidence. Do not rerun the completed
passive bracket merely to reproduce the gap.

A live candidate bracket needs a new tail-relevant discriminator. Additional
reads require an explicit action/tab budget; changed retry timing needs bounded
failure handling and evidence that it does not exchange an early win for a worse
late tail. Preserve Stop, session-loss handling and uncertain derived outcomes,
not the existing timer values for their own sake. Adoption
requires earlier independent exact Rights/derived verification, no material
regression for unrelated editing/browsing, and explicit service-budget approval.
Eight early matches outside the completion tail do not meet that gate.

### 3. Complete Representative Coverage

Use the overview's [coverage table](editing-performance-evidence.md#coverage-still-needed)
as the register; do not create a parallel audit or benchmark matrix. This is
deliberate comparison work, not a rule that an unmeasured family must first
prove it has a bug. Existing adequate comparisons count.

| Order | Work package | What distinguishes it / required output |
| --- | --- | --- |
| A | Label removal/list replacement; ordinary overwrite versus Description append/if-empty | Fresh membership versus whole-map merge; compare mixed starting values and an overlapping same-image successor. Reuse add/overwrite controls instead of benchmarking every field. |
| B | Date, Location and pill metadata | One representative comparison per materially different merge/match rule; retain ordered Subjects and source-to-peer semantics. |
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

### 4. Fix and Verify One Demonstrated Problem at a Time

Correctness work can interrupt any package. Use the [bug backlog](bug-backlog.md)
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

After a study, update the overview's affected row and add a compact dated result
there; preserve contrary/invalid evidence. Record bugs in the backlog, reusable
procedure in the playbook and changed implementation in architecture/changelog
as appropriate. Keep transient work in the worklog. No completed build diary,
new plan or mandatory baseline should be added merely for another agent session.