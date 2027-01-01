# Editing Comparisons: Search and Other Run Cards

[Comparison playbook](editing-comparisons.md) · [Shared measurement guide](editing-comparisons-setup.md#setup-and-scope) · [Upload](editing-comparisons-upload.md)

[Labels and Description](#reuse-the-label-add-and-removal-recorder) · [Keywords and Location](#stage-keywords-and-location-separately)
· [Library](#small-library-add-and-remove) · [Lifecycle](#reuse-the-lifecycle-recorder)
· [Rights](#attribute-a-rights-completion-tail) · [Mixed edits](#description-during-rights-run-card) · [Fixtures](#reuse-the-isolated-browser-checks)

Use the shared preflight and [evidence contract](editing-comparisons-setup.md#measurement-and-evidence-contract),
then run only the approved card. Keep IDs and before-state in page memory.
Check the retained result on timeout. Stop on a guard trip, mismatch or
uncertain write; keep the guard while work can still send, and never replay.

## Reuse the Label Add and Removal Recorder

Use only an authorized, verified disposable local stack and owned Search tabs.
Navigate each tab with the
[startup relay](../../experiments/mixed-fetch-bootstrap.js) as its initialization
script before the app captures fetch. With Chrome DevTools MCP, foreground each
tab and evaluate the [recorder](../../experiments/label-pilot-local.js) as a
script; require its successful installation. Use ordinary
Search and choose a disjoint target range and untouched control for each arm.
Call `window.__labelPilot.stage({start, size, control, expectedOrder})` with
zero-based positions for a small visible cohort. For a supported larger hosted or Kahuna range, use `stageEditRange({offset, size, expectedOrder})`; this range helper uses an empty `q`, not the current Search text. Verify the exact range against the intended cohort. For labels already captured in page memory, `stageCapturedLabels({cohort, expectedOrder, remove})` takes the targets followed by the excluded control. Stage checks
membership, starting labels, local edit links and independent readback without
saving. Pass the first tab's returned `order` to the other as `expectedOrder`.
Do not run an arm unless staging reports `ready: true` and both starting cohorts
are equivalent. The control must be shared and distinct from both cohorts.

For removal, make a separately guarded setup addition of a fresh synthetic
label and independently verify it. Reinstall on the same page and stage with
`remove: label`, then recheck the same exact recipients and control; this also
retains Kupua's preceding addition receipt as a negative control. Select the
visible metadata-panel removal control, not a read-only Kahuna thumbnail pill.
An order mismatch or unavailable control is refused staging, not a timing or
unsupported-product result. After a panel transition, recheck readiness without
restarting a write; `prepare()` can recheck an exact, already staged selection.

Call `window.__labelPilot.run(label)` to submit the staged action. The recorder
binds Kupua to a new exact action/value/recipient receipt, never one present
before the click, and follows only that receipt through settlement. Do not
remove guards, reload or close a tab just because the recorder's stop window
elapsed. A queued successor, pending transport or uncertain outcome can still
require the guard; never replay. The recorder returns timings, route classes and
aggregate outcomes. Commit-relative verifier offsets are 300, 650, 1,100 and
2,000 ms; multi-target Location adds 3,500, 5,500 and 8,000 ms. For more than
101 targets the offsets are 1,000, 4,000, 10,000, 20,000 and 40,000 ms, with
overlapping rounds skipped. The recorder stops after settlement and a matching
sample or at its deadline, so later samples can be unobserved. Use the same
schedule when comparing clients. A separate `window.__labelPilot.check(label)` performs the same
independent target/control verification after settlement; it is not a timed
visibility result. Stop on a guard trip, failed verification, or uncertain write; inspect
`window.__labelPilot.result` before acting on a tool timeout. A fresh install is
for a new arm, not a retry. It replaces the in-page result, so retain the
sanitized outcomes first. The recorder does not read host logs. Use its
`commitEpochMs` to filter local logs separately when a backend timing or error
question warrants it; timing overlap alone does not attribute an operation.

For other edit types, reuse the measurement boundaries and output contract, not
the label write guard or correctness rules. Each operation needs explicit
controls, allowed request semantics, settlement witnesses and preserved fields.
Extract common code when a second operation is ready to exercise it.

The same recorder also supports a single Description replacement. In Kupua
stage an ordinary Search result with `field: 'description', size: 1`. For
Kahuna, bind `window.__descriptionCohort = {target, control}` in page memory
from the mounted Search previews, then open the target's ordinary Detail view
in the same document. Install the recorder there and stage with
`{field: 'description', size: 1}`. Match effective and raw before-state types
and confirm both fields are ready. `run(value)` drives the real commit, accepts
only a PUT with the exact Description and unchanged other metadata overrides,
and independently verifies the effective and raw field and untouched control.
Do not force a hidden or disabled edit control. Result URLs can expose image IDs;
retain positions and counts in notes, not the URLs.

This is a supervised recorder, not an unattended workload runner. An operator
checks the staged cohort and exact control, runs one arm at a time, and verifies
the matched write count, terminal outcome, independent postconditions and
cleanup before reusing a tab. The recorder's time limit is not cancellation of
the application's work. A timeout or unfinished receipt is not permission to
start the next arm or reinstall the recorder over its retained result.

For a ten-image Description comparison, stage with `field: 'description'` and
`action: 'append'` or `'overwrite'`. Use mixed, nonempty captions: Kahuna exposes
the mode selector only for mixed values. The pilot verifies each fresh edit grant
and owning override map, then guards each replacement against that image's exact
expected value and unchanged overrides. It observes the new Kupua receipt or the
full matching Kahuna `images-updated` cohort. Recheck `prepare()` after another
arm. In Kahuna, `next: 'hover-description'` identifies the unique visible row
containing a hidden pencil, not a ready editor. Hover the returned `hoverSelector`
with the normal browser interaction, then rerun `prepare()`.
An append and a later overwrite on the same images have different starting data
and order; record that limitation. This path is not Upload's automatic if-empty
operation and does not establish source-to-peer arrow behavior.

## Stage Keywords and Location Separately

For an ordinary Keywords add, stage a source, disjoint peers and an excluded
control. Use peers with at least one peer-only keyword and missing at least one
source keyword. Verify the source save's own matched receipt and published list
before the real arrow becomes ready; then check the current list and batch
membership again. Arm separately for the source and peers, never allowing a
source write in the peer phase. Expect the union on each peer, not identical
lists. An unchanged peer is not evidence of dispatch. Do not use the busy
popover's `Apply newer value` for this arm or substitute Kahuna Search keyword add.

For a Form-only comparison without new uploads, an owned tab may place already
indexed local images in an explicitly synthetic, in-memory `uploadBatchMembership`
scope. Use the exact loaded module instance, navigate to its Upload Form, and
verify that the mounted source card consumed the exact batch. Do not fabricate
upload jobs or persist descriptors; this setup is not upload-performance evidence.
If a new batch scope is not visible, follow the batch and seek to its beginning,
then verify the actual source card and scope before proceeding.

With the startup relay installed, load [the mixed guard](../../experiments/mixed-edit-guard.js)
and [the Keywords recorder](../../experiments/keywords-form-local.js). Create a
recorder with `{key, sourceId, peerIds, controlId, membership}` using only
in-memory identities; supported peer counts are 1, 10 and 100. `run({phase:
'setup', token})` may add a peer-only token through the mounted editor as a
separately measured setup. `run({phase: 'source', token})` uses the real source
control; `run({phase: 'peers', token, peerOnly})` uses the ordinary arrow.
Advance only after `valid: true`, exact verified counts and restored guard. A
trip, failed or unknown write, unresolved receipt or incorrect readback retains
the guard and ends the arm; never replay. Delete the owned synthetic membership
only after clean settlement, and close the owned tab. Capture request peaks when
available and keep independent reads separate from app traffic.

For Location, stage `field: 'location'` with `component: 'city'` for one, two, ten,
100, 101, 500 or 501 targets, or `'country'` for one target. Use shared effective component
values for untouched components within a batch; the edited City may be mixed.
Mixed City with inherited Country has been qualified at two targets; do not
extrapolate that fixture to larger mixed cohorts without an appropriate control.
Load the complete ordered range and the excluded control
in both apps, compare its digest, and verify exact selected membership. Kahuna's
mounted result controller owns selection even when previews are virtualized;
load its missing ranges at the observed supported page size before staging.
Kupua can seek and extend its existing buffer; pass its verified `offset` and
use buffer-relative `start` and `control` positions in both apps. Confirm the
offset and actual contents remain stable through commit. If order differs,
compare exact cohort membership independently and do not infer it from positions.
These are scripted setup actions, not physical-selection measurements. If a
different client edited the cohort, rehydrate its loaded resources and verify the
starting values before staging. If the form is not yet ready, open the ordinary
Location control (hover the Kahuna row if needed), then call `prepare()` again.
Never force a hidden or disabled control. Verify any Country setup independently
outside the timed City commit.

Require a fresh grant and owning override map before committing. Kahuna's nested
`location` is accepted only when it equals the specific form values and every
submitted component agrees with the exact flat replacement. The recorder does not
rewrite the request. A present inherited component promoted to an override is
not equivalent. Do not extrapolate this admission rule to mixed starts or other
fields without checking the real serializer and server codec.

For a lean Location timing arm, call `run(value, {lean: true})` after staging.
It skips periodic verifier reads, waits for the exact successful writes and app
settlement, then runs the existing independent `check(value)` before returning.
Require `verifierComplete: true`, `cleanup: true`, and the exact counts in
`finalVerification`. The `phasesMs` breakdown separates command preparation,
commit through detected settlement, independent verification and total command
time. Use the write and settlement timestamps for app performance, not total
command time. A tool timeout is not permission to repeat the command.

For campaign overhead, time app switches/navigation and `stage()` separately
on the controller. Record call count, total tool waiting time, and wall time
from the first setup action to the last verified result. Subtract measured
in-page command durations only from their corresponding tool calls; the
remainder includes transport and controller overhead, not app latency.
Keep mounted tabs open where possible: `/kupua/on` and `/kupua/off` affect later navigations. Verify the mounted client and run one arm at a time. For larger hosted City cohorts use `stageEditRange({offset, size, field: 'location', component: 'city', expectedOrder})` with a supported size. In Kahuna, resolve `next: 'hover-location'` by hovering the visible row, then call `prepare()`; never force a hidden or disabled control.

In a Chrome DevTools MCP tab, use Chrome MCP's hover, not the integrated
browser's selector tool: their page IDs are not interchangeable. When a full
snapshot would expose image details, scope the accessibility view to the
unique row found by `hoverSelector`. Save the original attributes, make the
row a temporarily named focusable group, and hide unrelated branches and row
children from the accessibility snapshot. Find the group in the verbose
snapshot, hover it, and restore all temporary attributes before calling
`prepare()`, even if the hover fails. This scopes discovery only; do not
change CSS, focus the row, or bypass the hidden Edit button.

For a separate singleton Kupua Location diagnostic, add `traceLocation: true`
to the lean run. The recorder times JSON parsing on existing post-ACK reads
that request exactly the target. It reports whether effective and raw values
match (`bodyMatch`) and whether the complete raw replacement map matches
(`replacementMatch`). It issues no additional timed reads. A match is when
the app sampled that state, not when the index first held it. An absent match
flag means no parsed body was witnessed, not a stale response.

For diagnostic mode use `check(value)` after terminal observation. In both
modes, require exact membership, every
target matched, the excluded control untouched, and the entire cohort counted
under `preserved`, `originals` and `owning`. Full image reads preserve the original
projection that lean `mget` may omit; owning reads independently verify the entire
persisted map. A first matching lean sample is a sampled timing boundary, not this
final correctness check. The verifier splits reads at 200 IDs, limits singleton
read concurrency to eight and skips overlapping large-batch sampling rounds.
Account for this verifier work separately. The guard remains installed after
overflow or uncertain settlement. Batches larger than 501 are not qualified.

Reuse the pilot's staging and timing boundaries, not its Description or label
payload rules. Before field-specific live use, qualify exact per-target maps,
wrong-recipient refusal, fresh grant at dispatch, rejection of old receipts,
all-target/control verification and guard ownership through held or uncertain
writes. Exercise accepted and refused paths over each write transport used.

## Small Library Add and Remove

On verified disposable local Grid, load the startup relay before the hosted
client captures fetch, then install the [Library recorder](../../experiments/library-comparison-local.js)
in each owned Search tab. For Kahuna, additionally enforce and positively
check a local-only browser connection policy before allowing XHR writes. Its
final-URL check alone cannot prevent redirects.

`__libraryComparison.stage()` checks ten explicitly unarchived, otherwise
unkept targets and a separate excluded control. Use `stage(order, pinnedIds)`
for the other app, keeping the original IDs in browser memory and requiring
the same ordered digest. Kahuna's ordinary Search must already have loaded
the exact targets. Do not use `archived=false` to rediscover or verify the
cohort after writes; the Search filter tests field absence, not flag value.

Foreground each arm and call `run(true)` for Add. Only after ten ACKs,
`verified: 11`, zero trips and `cleanup: true`, call `run(false)` for Remove.
The UI clock ends at the next enabled opposite action; indexed and owning
verification are separate. Singleton GET counts exclude setup and readback.
If the result is incomplete, retain the guard while any work may still be
outstanding and check exact IDs read-only. Never repeat an uncertain action.
Once settled, replace the owned document to remove any remaining guard and
connection policy.

## Reuse the Lifecycle Recorder

On a disposable local Grid authorized for Delete and Undelete, foreground the
local Vite Search tab and evaluate the [lifecycle recorder](../../experiments/lifecycle-overlap-local.js)
as a script.

1. `window.__lifecycleOverlapLocal.stage(500)` verifies 500 eligible archived
   targets and a crop/usage-protected control; 101 and 201 are also supported.
2. Run `run('delete', true)` only after staging passes. Require explicit
   deletion markers; a missing result or 404 is not proof of deletion or
   restoration. `is:deleted` requires the principal to be authorized to see
   deleted images.
3. Run `run('undelete', true)` only after Delete verification and cleanup
   succeed. Undelete also archives; it is not an exact restoration.
4. Read `results`; refresh after the pair to clear the recorder. This uses
   the mounted lifecycle store, not a trusted click. State any unverified
   cohort identity or different completion signal in a historical comparison.

## Attribute a Rights Completion Tail

For a standalone Rights-only trace, use the
[Rights phase recorder](../../experiments/rights-phase-local.js) on local Vite
with the approved `stage(options)` and `run()` calls. Its default stage
requires 24 unset Rights targets and an idle mounted editor; same-category
and sequence options require exact synthetic prior values.

For the 100-target publisher-Rights path, use the startup relay, [mixed guard](../../experiments/mixed-edit-guard.js),
[mixed recorder](../../experiments/mixed-edit-recorder.js) and [tail trace](../../experiments/rights-tail-trace.js)
in an owned, verified-local Search tab. Stage a uniform current Rights cohort,
two distinct excluded images and two creator values in page memory using the
mixed recorder's `stage(...)`; the Description image only binds the mounted
editor and must not be written. `createTailTrace()` binds the exact recipients;
`runRightsTail({creator})` submits one Rights-only action through that editor.
Require 100 Rights PUTs and 100 derived POSTs, 102 full/owning checks, no trips
or unknown writes, restored guard, and complete target/poll trace coverage. On
uncertainty, retain the guard and close the owned tab without replay. Keep IDs,
grants and payloads in memory; export only ordinal-based, sanitized summaries.

The recorder admits live cohorts of 1, 10, 24, 48, 49, 100, 101, 250 and 500
for this uniform publisher-Creator path; the 250 case can submit five distinct
50-target actions with `runRightsTail({creator, actions: 5})`. Each action must
have its own finished receipt and exact recipients. Independent mgets split at 200 IDs; this
verifier split is not evidence that the application's Rights observer made a
200-ID read. The isolated fixture exercises 1, 10 and 500 targets, held derived
work and a committed derived write with a lost response. `appReadWork` reports
app route counts, requested IDs and outcomes separately from verification.
Initial publisher set, pay-to-use and clear have separate fixture controls;
the latter two have one-target live Vite witnesses. Nonempty original-Rights
inheritance and other categories need their own qualification; admission alone
does not prove them. The owning-read events and first receipt-observed event
are separate boundaries, and the latter is not the actual publication call.

For a hosted Rights-only comparison, the mounted-editor adapter stages 12
uniform publisher-Creator targets with `leanCampaign: true`. The Description
image binds the editor but cannot be written in a Rights-only arm. Use a fresh
owned tab per arm, `createTailTrace()` to bind the staged cohort, then
`runRightsTail({creator})` without the source logpoints below. Compare
`lastRightsAck`, `lastDerivedAck`, `settlement` and `appReadWork` (including
one requested ID per by-ID read). Require `valid: true`, exact receipts and
full/owning counts, no guard trips or unknown writes, and clean teardown.
Without logpoints, `traceComplete` is not expected; this measures batch
completion and work, not when a specific target's Rights became readable.
The isolated fixture qualifies the recorder's timing and verification, not
speed or a hosted cohort. Keep the matched workflow and readback policy
identical across builds apart from the named candidate.

For a separately qualified legacy XHR driver, the mixed guard has an explicit
`xhrWrites` mode and separate metadata/API origins. It records final-URL changes
after the response; XHR cannot disable redirects. First enforce and positively
control a browser connection policy containing only verified local origins, and
use the fixture's redirected-XHR control. The policy remains until document
replacement. A redirect chain returning to its starting URL is not detected by
final-URL comparison. These controls do not themselves provide a Kahuna Rights
driver or authorize additional write routes.

For an authorized deep trace, bind hooks to the actual loaded modules and qualify them on held scheduler/read slots and stale/matching response controls before a live run. Do not reuse old source-line logpoints across builds. Remove hooks after the run.

## Reuse the Isolated Browser Checks

From the repository root, run `npm --prefix kupua run test:measurement`.
The [opt-in suite](../../../e2e/measurement/mixed-edit-recorder.spec.ts) starts
its own loopback fixture on an ephemeral port. It does not use the interactive
app or write to a real Grid. Append `-- -g '<title substring>'` to select a case:

| Title substring | What the check establishes |
| --- | --- |
| `bulk rollover uses free permits` | Later groups can send while a prior group's last write and indexed readback are held. |
| `verified edit peers can save again` | Compare production with the old publication order. A peer without a write witness can save while Detail's full read is held; a normal witness already allows it. Stale Detail remains unconfirmed. |
| `counted batch rows make` | Compare old/new/new/old on the mounted Upload Form. Confirm editability and the count-to-row request substitution with an injected count delay. |
| `mixed-edit guard` | Check renewal resend interception and exact Rights/Description outcomes using the mounted editor. |
| `upload comparison` | Exercise hosted and Kahuna upload journeys, refused staging and discovery, and a held Kahuna metadata response. |

These holds isolate dependencies; the timings are not live latency estimates.
For the upload retry trade-off alone, run
`node --test kupua/exploration/experiments/upload-tail-phase.test.mjs`. That
[model](../../experiments/upload-tail-phase.test.mjs) shows how shifting a
poll can improve one readiness phase while making another worse. It does not
measure the browser, indexing, or loader capacity. The historical evidence
ledger retains results from retired prototypes; do not rerun those as current
checks.

## Description During Rights Run Card

**Status: qualified in the browser fixture and disposable-local Grid.** See the
[100-target comparison](../zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#description-during-100-rights-edits-disposable-local-grid)
before commissioning another run. This is a supervised recorder. Do not stack
the standalone recorders, disable session renewal, or substitute a second tab
for same-tab scheduling.

Run the [synthetic fixture](../../../e2e/measurement/mixed-edit-recorder.spec.ts)
with `npm --prefix kupua run test:measurement` from the repository root, without
the interactive app. It installs
the [fetch relay](../../experiments/mixed-fetch-bootstrap.js) before navigation,
then loads [the guard](../../experiments/mixed-edit-guard.js) and
[recorder](../../experiments/mixed-edit-recorder.js) with `page.addScriptTag`.
In that fixture, each arm stages with
`window.__mixedEditRecorder.stage({rightsStart: 0, rightsCount: 100, descriptionIndex: 100, controlIndex: 101, creators: ['Synthetic creator A', 'Synthetic creator B']})`.
After `ready: true`, its four `window.__mixedEditRecorder.run(...)` arguments are:

```js
{ mode: 'idle', descriptionValue: 'Synthetic description 01' }
{ mode: 'overlap', descriptionValue: 'Synthetic description 02', creator: 'Synthetic creator A' }
{ mode: 'overlap', descriptionValue: 'Synthetic description 03', creator: 'Synthetic creator B' }
{ mode: 'idle', descriptionValue: 'Synthetic description 04' }
```

**MCP installation:** on the approved disposable local Kupua Search tab, use
Chrome DevTools MCP `navigate_page` with the literal contents of the fetch relay
file in `initScript`. It must run before the app captures its underlying
transport. Do not evaluate the relay on an already-loaded app. Then evaluate
the guard and recorder files as scripts, in that order. Require
`{ installed: true, fixture: false }` from the combined recorder.

Call `window.__mixedEditRecorder.stage()` with the approved `rightsStart`,
`rightsCount` (24 for the smoke or 100 for the main run), disjoint
`descriptionIndex` and `controlIndex`, and `creators: [current, alternate]`.
Keep prior values in page memory. After each `ready: true`, call
`window.__mixedEditRecorder.run({mode, descriptionValue, creator})`, omitting
`creator` in idle arms and alternating to the creator not currently stored in
overlap arms. Use distinct synthetic Description values of the staged length.
Before staging again, require a valid result and restored guard with no pending
writes. The relay returns to pass-through between arms. At closeout, reload the
tab without the initialization script and verify cleanup. On timeout inspect
the retained result; do not reload or rearm over unsettled writes.

For a lean overlap arm, pass `lean: true` and an experiment-only `armId`
(lowercase letters, digits, and hyphens, starting with a letter, at most 32
characters). This skips periodic verification; the recorder checks full images
and owning maps before dispatch and again after both receipts finish. Require
`valid`, zero `verifier` samples, and `fullVerification.matched === 102` for
100 targets. Count those full and owning reads separately from timed traffic.
`clock` uses browser `timeOrigin` plus monotonic submit/commit values;
`descriptionPut.start` is fetch invocation. `descriptionNetwork` adds Resource
Timing only for a uniquely matched Description entry; do not substitute fetch
invocation if timing is ambiguous or unavailable. Confirm live network/CDP and
server clock correlation before attributing a gap to transport or handler time.
The mounted fixture qualifies the lean overlap path, not the live candidate
hook or timing correlation. Idle and legacy diagnostic arms retain sampling.

For an explicitly bounded four-overlap comparison, pass `leanCampaign: true`
to every `stage` and `lean: true` to every `run`. Vite staging requires 100 Rights targets; hosted staging allows other sizes, and the selected run mode applies its own admission checks. The recorder caps the four-arm bracket at eight times the Rights cohort size plus four mutation attempts (804 at 100),
checks each newly staged baseline against the preceding verified indexed state,
and requires unique observed Description network timing. Match transitions
across reversed variant orders. Positive-control any action-scoped hook
separately and remove it after the run; the fixture does not qualify the hook.

For Description confirmation, the existing tail-trace utility also provides a
target-scoped collector for due, read-budget, effective/raw match and acceptance
events. The fixture instruments both extensionless and `.ts` module URLs and
qualifies a held slot separately from a stale response followed by a match and
finished receipt. Before live use, independently positive-control the hooks on
the exact loaded modules. Join only attributable existing reads; mark mixed
reads as mixed, and do not equate fetch invocation with network request-start
or a text-node observation with confirmed paint.

The early relay routes renewal's attempted resend through the same allowlist.
The `mixed-edit guard blocks a session renewal resend` case confirms that
after a synthetic 419 and renewal, the guard blocks the resend before native fetch. The
reported peak covers intercepted app fetches, not all browser requests or
backend concurrency. Verification reads are counted separately.

For a new overlap bracket, declare the approved recipient count and mutation limit before staging. Use disjoint Rights, Description and untouched-control recipients. Trigger the Description commit at the agreed Rights ACK count and record actual outstanding work. Report first PUT, ACK, settlement and independent verification separately. Stop on a missed trigger, changed baseline, guard trip, unknown write or incorrect verification; do not replay.
