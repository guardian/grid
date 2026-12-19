# Local Editing Comparisons

[Entry point and mandatory rules](../embedded-browser-playbook.md). Use this
with [network and performance](network-and-performance.md) and, for the legacy
app, [Kahuna operations](kahuna.md). This is an operating recipe, not standing
permission to mutate any data or change an application's runtime policy.

The [comparison overview](../editing-performance-evidence.md) owns current
findings/coverage and the [work plan](../editing-performance-plan.md) owns the
next engineering decisions. Historical setup narratives are not instructions
to restart a recorder, reuse a cohort or resume an old experiment.
Apply the plan's [standing decision rules](../editing-performance-plan.md#standing-decision-rules)
before selecting an experiment or interpreting a result.

## Setup and Scope

1. Confirm the operator's local scope and independently verify disposable Grid
  before acting. When scope already permits a local workflow, perform setup,
  instrumentation and normal browser interaction without asking again for
  each action. Temporary backend instrumentation or local index changes under
  that authority must have a cleanup or rollback check. Never infer permission
  or locality from a browser tab or hostname alone.
2. Declare the [measurement environment](#measurement-environment) before
  staging. Record the frontend, source/build, backend, viewport, input method,
  foreground and whether a synthetic driver or native input is used.
3. Verify the actual app datasource and routes, then the backend connections.
   The Vite `/__kupua/perf-environment` response and `ApiDataSource` identify
   client mode, not independently the backend. Local Grid Elasticsearch and
  the separate synthetic E2E Elasticsearch are different services. Prefer
  app-mediated writes for workflow evidence. Direct local index setup or
  counterfactuals require verified disposal and operator scope; no shared ES
  writes or weakened transport safeguards. Use scoped MCP output or sanitized
  aggregates rather than whole-page captures that can include signed URLs.
4. Start with a named question and the existing evidence. Select equivalent
   starting states and target counts; verify capabilities freshly. For Delete,
   keep a crop/usage-protected control and require explicit deletion markers;
   a missing result or 404 proves neither deletion nor restoration. `is:deleted`
   finds deleted images when the principal is authorized to see them. Undelete
   also archives; it is not a byte-for-byte reversal of prior state.

### Measurement Environment

| Decision | Environment |
| --- | --- |
| Is Kupua at parity or better? Did a change improve the experience we intend to ship? | **Local hosted Kupua versus local Kahuna**, using the same disposable Grid backend and a verified fresh hosted artifact. This exercises the bundled application and intended hosting path, not production load or network conditions. |
| What in the current code causes the delay? Does a candidate or recorder work before rebuilding? | **Vite Kupua**, labelled as diagnostic. Pair with Kahuna only for a stated diagnostic question; do not use that pair to accept or reject hosted parity. |
| Does the recorder preserve its guards and verification? | **Isolated browser fixtures**; not product latency evidence. |

Before a hosted campaign, agree the source revision and any working-tree changes
to measure. Rebuild via the normal authorized hosted workflow when the artifact
does not represent that source. Verify the bundle **actually served and mounted**
against the built artifact, and record its fingerprint and runtime policy.
Do not infer freshness from `HEAD`, a local build, or a browser tab title. Reload
the owned tab after a rebuild. Do not rebuild between measured arms unless the
build itself is the declared variable.
To verify an already-served local build without replacing it, build into an
unused directory under Kupua's cache with
`npm --prefix kupua run build:hosted -- --outDir node_modules/.cache/hosted-provenance`,
compare the complete output to the hosted artifact directory, and check the
mounted entry asset's bytes against that output. A mismatch is not permission
to replace the served bundle or restart services.

Keep the same backend, search filter, workload, and timing boundaries across
arms. The `/kupua/on` and `/kupua/off` cookie affects future navigations, so
verify the mounted app after switching; use one loaded tab per client where
possible and run only one measured arm at a time. If a recorder cannot support
the chosen environment or the hosted artifact cannot be verified, mark that
comparison blocked. Qualify hosted support or explicitly schedule a diagnostic;
never silently substitute Vite or pool the two environments in one result.

Keep IDs and before-state values in page memory. For two tabs, compare an
aggregate fingerprint of their ordered result identities before translating
positions; equal counts do not establish equal members. Recheck exact selected
membership in each app. Kahuna virtualizes its results and selection-mode DOM
can differ from its initial image links. A store-based selection or scripted
click is setup automation, not evidence of a physical gesture.

Distinguish total indexed images from the actual search corpus and selected
targets. Legacy GET with omitted `q` differs from an explicitly empty `q`;
use the app's executed query, including its default exclusions, when comparing
search counts. Reload or explicitly hydrate target resources after another
client writes, then verify the intended starting values before the next arm.
For controlled text fields, select the existing contents and check the actual
DOM value before committing. If keyboard select-all is ineffective, focus the
input, use `setSelectionRange`, type, and recheck; an appended driver value
invalidates the intended arm even if the app saves it correctly.

## Corpus and Reset Epochs

For fresh-upload comparisons prefer paired copies of the same source images
with distinct synthetic markers and fresh content hashes. Keep originals
unchanged. Verify per-file content/dimensions, byte totals, formats and embedded
Description expectations; equal-length markers alone prove none of those.
Freeze the manifests before timing. Keep filename-description workloads
captionless, and no-auto-edit workloads captioned with no presets; independently
check the expected zero or nonzero metadata writes. A duplicate is not fresh
ingestion, and a matched-source pair is not an exact-byte/reset-controlled pair.

Every arm needs a fresh-identity check against indexed images and loader status,
with a known positive control. For settled edits, verify equivalent logical
before-state and authority outside timing. Necessary setup is not gratuitous
value restoration; disposable experiments do not require restoring values as
housekeeping. Keep identifiers and baseline payloads in page memory; persist
only sanitized counts, timings and aggregate fingerprints.

An exact-byte fresh-ingestion comparison requires the same independently
verified starting state before **each** arm, under an operator-selected reset
epoch. Record the approved stack/compose scope, preserved configuration,
image/search records, originals/derivatives, authoritative metadata, upload
statuses and relevant memberships. Check queue/stream quiescence so old work
cannot repopulate the reset. Rebind app stores/history to the new epoch. Empty
Search alone is insufficient; soft deletion, renaming, clearing descriptions
or deleting only Elasticsearch is not a full reset.

[Grid setup](../../../../dev/script/setup.sh) with `--clean` has broader effects
including LocalStack data and compose volumes; never run it as an automatic
benchmark step. The operator owns startup/restart/reset. Warm is the default;
browser reload or bypassed cache does not establish cold backend/decoded media.

## Instrumentation

- Choose and declare the action origin before collection. For two-step
  confirmation, capture the confirming click, not initial selection or the
  first activation. React and Angular may render confirmation asynchronously;
  wait for the actual control and respect its expiry. If no action is sent,
  record an invalid setup, not a zero-time result.
- Wrap the page's existing `fetch` with its original receiver and return values;
  for Kahuna also instrument `XMLHttpRequest.open` and `send`, using a WeakMap
  for per-request method/route class and a one-shot `loadend` listener. Capture
  start, response/end, status and outstanding count, including failed and pending
  work. Bound records and elapsed time; expose overflow rather than dropping it.
  Do not record request bodies, headers, identities, URLs or error text to disk.
- Positive-control each collector on the intended route and verify that the
  expected operation actually reaches it. A successful control request alone
  does not prove the wrapper recorded it. Fetch resolves at response headers;
  XHR `loadend` is a different boundary. Classify reads such as mget separately
  from writes and exclude setup and later verification requests.
- Subscribe before confirmation to the mounted selection or operation owner,
  or use a scoped DOM observer for visible settlement. For Kahuna, an Angular
  `$rootScope` listener may expose the relevant batch event. Those signals are
  not interchangeable and an event or HTTP acknowledgement is not proof of
  canonical state. Capture first observation and unsubscribe in cleanup.
- Read all captured targets and controls independently after each action.
  Check intended values and the unaffected fields relevant to the hypothesis;
  distinguish an absent result, failed read, explicit state and acknowledgement.
  Report the independent-read time only when its clock boundary was captured.
  For a common timed boundary, start the same bounded read-only check in each
  app immediately after its own completion signal; record attempts and retry
  cadence separately. This does not establish the exact backend transition time.
  Exercise the verifier's full success-recording path on a known value before
  dispatch; a collector that sees requests but cannot store its result is not
  a valid timed readback.
- Inspect timestamp-bounded local service logs for request and error context.
  Emit only allowlisted aggregate categories, counts and safe timings; check the
  timestamp and log format before parsing status or duration. Logs alone need
  not attribute a browser request or establish the cause of a slowdown.

Always restore exact saved fetch/XHR methods, remove listeners and observers,
release holds and timers, and verify cleanup, including on failure. Avoid
wrapping a method twice or restoring another owner's wrapper. Do not replay an
unknown write. Check that a timed guard is still installed immediately before
each write; an expired guard cannot support claims about the later action.
Browser frame callbacks and long tasks are not physical input or
paint evidence; foreground and align the captured window if they matter.

### Backend Logs and Clock Correlation

The [request filter](../../../../rest-lib/src/main/scala/com/gu/mediaservice/lib/play/RequestLoggingFilter.scala#L42)
logs completion and handler duration; the [logback layout](../../../../common-lib/src/main/resources/logback.xml#L25)
puts the timestamped header and request message on separate lines. Stream active
and relevant rotated gzip logs locally. Parse the `request` logger's header with
its message, classify paths in memory and export only allowlisted timestamps,
route classes, statuses and durations. Markers can contain sensitive values;
never copy raw lines or identifiers into evidence or helper files.

Record a sanitized arm ID, build/policy/cohort fingerprints and both monotonic
action time and its wall-clock mapping (`performance.timeOrigin` plus the action
timestamp). Verify the log timezone/clock relationship. A duration/order pattern
without an arm mapping is a provisional association, not request attribution.
Fetch invocation is not network dispatch: Resource Timing/CDP can separate
`requestStart`, response and connection phases. Handler duration excludes
pre-filter queues and transport and is not exclusive CPU time.

Use lean capture for matched timing and deep traces for separate attribution.
Default independent full/owning verification to after the timed operation; if
periodic visibility sampling is itself required, label that workload and count
its traffic separately. Bypassing app counters does not bypass backend or browser
resource use. Preserve the actual reusable verifier and hook installer, not only
an assertion that they ran; qualify changes in the existing fixture first.

### Lean Capture for Matched Editing Arms

1. Stage the exact recipients and an excluded control outside timing. Verify
  the starting values and edit grants, then positive-control the transport
  collector, the app settlement witness and the independent verifier.
2. At the actual commit, capture the action timestamp and its wall-clock
  mapping. Through settlement, retain only the relevant request counts and
  outcomes, first write dispatch, last relevant acknowledgement and the app's
  completion signal. Use the same boundaries in both arms. Leave deep traces
  and periodic verifier reads out of the lean arm; if a recorder cannot
  omit its built-in sampling, report that traffic as part of the workload
  rather than calling the arm lean.
3. After terminal app observation, independently read every target and the
  excluded control. Check the intended effective and persisted values and
  the relevant fields that should not change. Report this work separately
  from app traffic; a matching read proves sampled state, not when the
  backend changed. On a guard trip or uncertain write, stop without replay
  and retain the guard while writes may still run. Verify cleanup once safe.

**Fixture qualification only:** The isolated `mixed-edit guard` check listed
below exercises renewal-resend refusal and exact Rights and Description
outcomes through the mounted editor. That qualifies those guard and outcome
checks in the loopback fixture, not a matched lean run, live Grid behavior or
latency. Recheck the collector and verifier on their actual routes before
using this procedure for a live comparison.

## Measurement and Evidence Contract

Name the decision and a falsifying result before a run. Choose one changed
control or declare a bundle without attributing gains to one constituent.
Use an adequate existing comparison; reverse order/corroborate when variation
changes the decision, not to meet a fixed run quota. Do not pool different
workloads, app signals or source shapes into one curve or calculate a batch
percentile from two runs. Per-target percentiles describe a different measure.

| Boundary | What to retain |
| --- | --- |
| Action and next action | Actual Commit/Save/input-change origin, control readiness and the user's next usable action. Selection/setup time is separate. |
| Execution | Admission, prerequisite reads, first dispatch and last relevant ACK; distinguish Rights PUT from derived POST and storage from notification. |
| Observation | App receipt/event, matching body/predicate when known, visible value and independent postconditions. A later check proves sampled state, not the exact index transition. |
| Work | Requests by service and role, outcomes/retries, requested IDs/bytes, peak and sustained outstanding work, pending/aborted traffic and cutoff. Separate verifier/shadow work. |
| Correctness | Every actual recipient's intended values, relevant unrelated raw/effective fields, exclusions/partial steps and untouched control. Receipt flags are not independent verification. |
| Variant | Actual frontend/build artifact, dirty source fingerprint where available, mounted store/runtime policy, data mode, backend locality, corpus/epoch, foreground/viewport/input and retained history. HEAD or served source alone can miss a stale instance. |

Do not infer one target's critical path by subtracting batch maxima from
different targets. Bracket the actual completion-tail targets. Compare a common
independent-check schedule when timing that check; record attempts and sampling
delay rather than silently calling it visibility time. Optimistic text, HTTP
acknowledgement and independently correct completion are separate results;
acknowledged metadata does not need a new user-facing Search-lag state.

For Upload arrows/overlap, record actual readiness and work remaining at each
action. Kahuna can include its source and older jobs; Kupua peers can exclude
the source. Verify exact recipients, not only equal counts. A controlled hold
proves the exercised ordering, not natural latency or incidence.

Browser-outstanding requests are not server concurrency. A browser abort does
not prove upstream work stopped; count completed server work where attributable.
Local HTTP/1.1 queueing, service stalls and aggregate utilization are not shared
capacity or a reason to increase permits. Count read IDs as well as calls;
grouping more targets into a request is not free. A new shared policy needs an
explicit service budget and independent-interaction/browsing evidence.

Classify source inspection, synthetic witness, local comparison and deployed
observation separately. Mark source-changed/not-revalidated evidence as such.
Keep an incorrect completed value as a **valid failed outcome**; mark a driver
or guard failure **invalid instrumentation**. Preserve partial/unknown outcomes
and right-censored tails. Neither authorizes replay. Missing measurements use
`null`/`not measured`, never zero.

### Compact Run Record

Write detailed dated results in
[Full Studies](../zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md)
and link the overview's affected summary/coverage rows directly to them. Group
related arms by question; do not grow another detailed ledger in the overview.
This is a minimum shape, not an invitation to
fill every optional field with another probe or build a benchmark platform:

```yaml
date_and_question: null
workload_and_volume: null
authorization_and_locality: null
source_build_runtime: null
corpus_bytes_before_state: null
variants_arm_order_and_control: null
changed_control_and_falsifier: null
action_origin_and_transport_boundary: null
timings_dispatch_ack_observed_next_action: null
independent_postconditions_and_preservation: null
work_by_service_requests_ids_bytes: null
interaction_and_browsing: null
invalid_unknown_pending_and_limits: null
cleanup: null
verdict_and_next_decision: null
```

Record an explicit invalid/not-run result rather than losing a failed arm.
Adopted policy additionally needs family/service scope, exact selected values,
supporting and contrary evidence, service budget/deployment limits, validation
and rollback condition. Update findings in the overview, defects in the backlog,
mechanics in architecture and implementation history in the changelog, not here.

## Interpretation and Handoff

### Reuse the Label Add and Removal Recorder

Use only an authorized, verified disposable local stack and owned Search tabs.
Navigate each tab with the
[startup relay](../../experiments/mixed-fetch-bootstrap.js) as its initialization
script before the app captures fetch. With Chrome DevTools MCP, foreground each
tab and evaluate the [recorder](../../experiments/label-pilot-local.js) as a
script; require its successful installation. Use ordinary
Search and choose a disjoint target range and untouched control for each arm.
Call `window.__labelPilot.stage({start, size, control, expectedOrder})` with
zero-based positions in the first 32 results and size 1 or 10. Stage checks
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
arm; in Kahuna, hovering Description may be necessary to expose its Edit control.
An append and a later overwrite on the same images have different starting data
and order; record that limitation. This path is not Upload's automatic if-empty
operation and does not establish source-to-peer arrow behavior.

### Stage Keywords and Location Separately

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
Keep mounted tabs open where possible: `/kupua/on` and `/kupua/off` change a
same-origin cookie that affects later navigations. Recheck the mounted client
after navigation and run just one timing arm at a time. Hosted Kupua staging
supports one Location target and one control from the rendered Search results;
it does not use a development-only Search store. Larger cohorts and other
operations on hosted Kupua are not supported by this recorder. In Kahuna, a
`next: 'hover-location'` staging result is an agent action, not an operator
handoff. Use the browser hover tool on the visible row identified by
`hoverSelector`, then call `prepare()` for the already captured selection.
With a selector-capable Playwright bridge, use `page.locator(hoverSelector).hover()`;
with a reference-based MCP tool, resolve the visible Location row to its
current element reference before hovering. Require `ready: true`, with the
same selection and baseline, before running the arm. Do not force a hidden
button or include this readiness wait in save latency.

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

For one authorized hosted singleton City by-ID discriminator, combine
`lean: true`, `traceLocation: true` and `shadowCity: true`. The recorder
launches at most one independent full by-ID read alongside the third
exact-target post-ACK mget; it never supplies that body to the app. If the
third mget does not occur, the shadow remains unlaunched. Compare decoded
identity, field, full override, originals, unrelated fields and edit authority
with the paired body and accepted receipt. A version no older than the staged
baseline is not itself proof of admissible freshness: without the live
operation's actual read-order and freshness floor, report freshness unproven.
Qualify the trigger in the fixture and separately on the actual mounted bundle
using a write-blocked synthetic control before live use.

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

### Reuse the Upload Comparator

The [upload comparator](../../experiments/upload-comparison-local.js) is a
supervised, **upload-only** comparison for 1–60 fresh, captionless JPEGs with
no preset labels. It supports local Vite, local hosted Kupua and Kahuna. It
does not cover mixed formats, already-indexed files, manual edits during upload,
or failure/recovery experiments. The hosted and Kahuna drivers have synthetic
browser controls; Vite's proxy path has a transport-level control, not a live
qualification of this reusable tool.

When extending CSP controls, match `SecurityPolicyViolationEvent.blockedURI`
against the exact URL or parsed origin the browser reports for that probe.
Cross-origin reports can omit the path, and Chromium reports the original
request URL for a blocked redirect. For redirects, also verify that the target
received no request. A URL prefix or unrelated violation is not evidence of
containment.

Before each session, obtain permission for the exact uploads and verify the
disposable backend independently, including Grid's Elasticsearch and storage
connections. Confirm the current app/build, session, upload and editing access,
no active work and no preset labels. Prepare matched files with distinct fresh
hashes for every arm; verify the intended source content and captionlessness
outside the timed window. Names must be unique JPEG names containing only
letters, digits and hyphens before `.jpg` or `.jpeg`. Use copies and keep
credentials, signed URLs and personal data out of the checkout.

An already-indexed, untouched JPEG control is required. Its effective and raw
Description must agree; its complete existing override map is retained and
checked unchanged, as are its source size and JPEG MIME type. Keep its ID only
in page memory. This tool
cannot measure the first upload into an empty index without separately preparing
that control, which changes the starting corpus. Use equivalent controls and
record that limitation when comparing apps.

1. Navigate the approved Upload tab with the literal contents of the existing
  [startup relay](../../experiments/mixed-fetch-bootstrap.js) in the MCP
  navigation `initScript`. It must run before the app captures `fetch`.
  For hosted Kupua, `/kupua/on` also changes Kahuna's same-origin opt-in cookie;
  keep each loaded app identified and account for later navigations.
2. Evaluate the comparator script as a script. Bind the selected control's ID
  in page memory as `window.__uploadControlId`, then create one arm. The mode
  is `hosted`, `vite` or `kahuna`:

  ```js
  window.__uploadCompare = window.__createUploadComparison({
    mode: 'hosted',
    count: 10,
    controlId: window.__uploadControlId,
    confirmedDisposableLocal: true,
    confirmedCaptionless: true,
    confirmedNoPresets: true,
    confirmedIdle: true,
    maxMs: 120000,
  });
  ```

3. Supply the exact files to the **Stage upload comparison files** input, not
  the app input. Call `await window.__uploadCompare.prepare()`. Proceed only
  on `ready: true`: this verifies local advertised loader and metadata origins,
  unique hashes, absent indexed images and loader statuses, the control's full
  verifier success, the browser connection-policy control, and both fetch/XHR
  guard controls. It cannot independently
  prove the backend connections or that input files are captionless; those
  remain operator-verified prerequisites.
4. Foreground the tab and call `window.__uploadCompare.run()`. This assigns the
  staged `File` objects to the real input and dispatches a synthetic change;
  picker and cold-file time are excluded. Use `snapshot()` to inspect the
  retained result. Once the correct app receipt is seen and all storage,
  queue, status and Description work has succeeded, call
  `await window.__uploadCompare.finish()`. Hosted and Vite use the Activity
  receipt; Kahuna uses its matching jobs controller with zero remaining. The
  Activity label aggregates retained batches and can be suppressed by other
  problems; it is not a batch-specific receipt. Require an idle tab and no
  unrelated work, and compare the shared last Description acknowledgement and
  independent readback separately. A successful result includes per-route
  request counts, starts, last completions and browser-outstanding peaks,
  app receipt, frame gaps and timed independent readbacks. The verifier checks
  every target's effective and raw filename Description, absence of other raw
  overrides, source byte size and MIME type, plus unchanged control metadata,
  labels and rights. It does not compare target dimensions or all original
  metadata. Up to four independent reads are spaced 500 ms apart after app
  settlement; they are not an exact index-transition timestamp. Fetch headers
  are reported separately; Fetch Prepare completion waits for a cloned response
  body to be parsed before returning it to the app, adding instrumentation delay.
  Other Fetch completions mark headers, while XHR ends at completion. Frame callbacks
  are not paint or native-input measurements, and monitoring adds overhead.
  The identity-free `state.tail` follows the actual last successful Description
  ACK target through its captured status, image, owning-metadata and mget traffic;
  it does not capture the visibility count check, decoded read bodies, editor
  admission or grants. Correlation by target alone does not identify the caller
  or prove a read is a prerequisite. A status-zero read needs independent
  cancellation/failure attribution; it is not a successful response.
5. Record sanitized results before the next arm, including failures and missing
  measurements. Start another arm only after `complete: true` and
  `result.cleanup.restored: true`. Before submission, a refused setup can be removed
  with `cleanup()`. After submission, `cleanup({settled: true})` is only for an
  operator-confirmed settled app with no pending writes. On a guard trip,
  failed read, failed/unknown write or timeout, stop: keep the guard installed
  while writes may still run, inspect the retained state, and do not replay. If the app
  cannot settle, close the owned tab with its guard still installed rather
  than exposing later unguarded sends. Reload or close the owned tab after
  cleanup to remove the startup relay.

The guard admits only the staged identities and the exact local signed storage
capabilities returned by preparation, once each; unexpected writes and renewal
resends are refused. It sets `redirect: 'error'` for guarded fetch writes. A
separately controlled browser `connect-src` policy restricts fetch and XHR
connections, including redirected destinations, to the named local origins.
It remains in force until the document is replaced, even after guard cleanup.
XHR's final URL is checked only after the response; a redirect chain that returns
to its original URL can escape that check. The guard and policy do not cover
every transport or worker. Do not use them as proof that an unverified service
is local. Its budget of up to 300 seconds invalidates late completion, but does
not cancel work already dispatched.

### Reuse the Lifecycle Recorder

On a disposable local Grid authorized for Delete and Undelete, foreground the
ordinary Search tab and evaluate the [lifecycle recorder](../../experiments/lifecycle-overlap-local.js)
as a script. `window.__lifecycleOverlapLocal.stage(500)` verifies 500 eligible
archived targets and a protected control before any write; 101 and 201 are
also supported. On implemented builds run `run('delete', true)` only after
staging passes, then `run('undelete', true)` only after Delete verification
and cleanup succeed. It uses the mounted lifecycle store, not a trusted click.
Check `results` before acting on a tool timeout. Do not replay. Refresh the tab
after the pair to clear the recorder. A historical comparison must state any
unverified cohort identity or difference in completion signals.

### Handoff a Measurement

The engineer supplies the decision, approved environment and budget, exact
staging/run calls, timing origin and trigger, expected requests, validity
checks, and stop rule. The operator runs one approved card and returns the
sanitized results; it does not change policy or improvise a failed arm. For
a known standalone Rights trace, use the [Rights phase recorder](../../experiments/rights-phase-local.js)
with the engineer's explicitly approved `stage(options)` and `run()` calls.
Its default stage requires 24 unset Rights targets and an idle mounted editor;
its same-category and sequence options require the exact synthetic prior
values. These are Rights-only runs, not mixed workloads.

### Attribute a Rights Completion Tail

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

Install source-mapped DevTools logpoints before the action. Each expression
calls the method below on `window.__rightsTailTrace` and returns `null`; never
log raw arguments. Verify the served source and the exact mounted module.
The `175:80` column matters: the line start binds at wrapper construction, not
at each read. Requalify every binding after source changes.

| Source location | Trace call |
| --- | --- |
| `edit-scheduler.ts:113`, `:185`, `:187` | `scheduler(actions,lanes,inUse,permits,reserved,nextStart,laneOf)` |
| `edit-scheduler.ts:157`, `:98`, `:103` | `point('start'/'take'/'give',entry.item.imageId,{...})` |
| `metadata-operation.ts:72`, `:98`, `:101` | `point('wait'/'release'/'reacquire',command.imageId)` |
| `metadata-operation.ts:34` | `poll(entries,waiting.size)` |
| `metadata-operation.ts:38` | `evidence(id, present, currentGrantMatches, rightsFingerprintMatches, withinDeadline)` using that command's captured grant |
| `metadata-editor-store.ts:175:80` | `bind(signal,ids)` |
| `metadata-editor-store.ts:166`, `:167` | `budget('before'/'after',signal,active,waiting.length,limit)` |
| `metadata-editor-store.ts:1029`, `:1030` | `group('gate-wait'/'gate-ready',group.flatMap(member => member.intent.targetIds))` |
| `metadata-editor-store.ts:1065`, `:1070` | `group('preflight-start'/'preflight-end',ids)` |
| `metadata-editor-store.ts:1202` | `group('operation-confirm',[...targets.keys()])` |
| `metadata-edit-execution.ts:233`, `:234` | `group('publish-call'/'publish-return',accepted.map(image => image.id))` |

Before live use, positive-control the actual logpoint bindings on synthetic
in-memory scheduler/editor instances: separately hold permits, the unfinished
bound, a lane and all six read slots; exercise grant-only and fingerprint-only
responses before a joint match. Qualify publication hooks against the actual
synthetic callback if used. Require the intended trace classifications and
the held-write/renewal guard fixtures. Select the actual final derived ACK
targets retrospectively; do not infer one target's path by subtracting batch
maxima. Scheduler flags can overlap, missed samples do not timestamp first
availability, and logpoint overhead is unmeasured. Remove logpoints and owned
hooks after a clean result. Do not use this trace as a matched speed benchmark.

### Reuse the Isolated Browser Checks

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

### Description During Rights Run Card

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
`mcp_chrome_devtoo_navigate_page` with the literal contents of the fetch relay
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
to every `stage` and `lean: true` to every `run`. The recorder permits only
100 Rights targets in this mode, caps four arms at 804 mutation attempts,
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

**Question:** does a current Kupua Rights batch materially delay the first
ordinary Description PUT on an unrelated image? Use authorized disposable
local Grid, one foreground Search tab with the actual mounted editor, and a
fresh session. No product changes, Kahuna arm, old baseline reruns, restores,
resets, or external requests. Confirm the exact mutation budget with the
operator as part of session authorization.

- **Stage:** capture the same 100 eligible Rights targets for both overlap
  arms, one editable Description target outside that set, and one untouched
  control outside both. Verify fresh edit links, baseline raw and effective
  values, and no queued or running edits. Stage the actual Description editor
  first; capture Rights targets for the mounted editor without changing that
  Description target. Replace only the Rights creator within one category and
  publication, alternating approved synthetic values known to produce the
  intended derived fields. Use distinct equal-length Description replacements
  with equivalent starting state; independently verify each before the next
  arm. On an explicitly approved disposable index, cohort preparation can use
  separately budgeted and guarded writes. Verify the resulting baseline and
  keep those writes and any settling time outside the timed bracket.
- **Bracket:** idle / overlap / overlap / idle. In each overlap arm submit the
  captured Rights intent through the mounted editor, then commit Description
  at the **10th successful Rights PUT acknowledgement**, while Rights still
  has pending work. Record outstanding writes and remaining targets at actual
  commit. In idle arms commit with no other work. Scope the combined guard to
  exactly one Description PUT per arm, and in overlap at most 100 approved
  Rights PUTs and one authorized derived POST per target. Across all arms:
  at most 404 mutation attempts, no replay. For the 24-target smoke, each
  overlap arm is limited to 24 of each Rights route and the whole bracket
  to 100 attempts. Reaching an authorized budget is a stop, not permission to
  expand or to infer a 100-target performance result from the smoke bracket.
- **Measure:** start the small-edit clock at actual Commit. The primary
  endpoint is first Description PUT minus Commit; record individual
  prerequisite reads and dispatch/queue observations where independently
  available. Also capture Description ACK, app observation, visible result,
  independent correct-state check, Rights last PUT and derived POST ACK,
  Rights settlement and independent verification. Count app reads, requested
  IDs and writes by route and track peak intercepted app fetches awaiting
  response headers. Keep
  independent verifier requests separate. Use the same bounded verification
  schedule in both modes, declared and positive-controlled before dispatch.
- **Validity:** verify exact membership, expected Rights and derived fields,
  exact raw/effective Description, preserved unrelated fields and untouched
  control. Stop on a guard trip, unverified locality, changed baseline,
  premature batch completion, missed trigger, unknown write, or incorrect
  result. Preserve partial outcomes and verify cleanup; no automatic retries.
- **Decision:** investigate admission only if both overlap arms materially
  delay first PUT beyond idle variation and the trace separates a queue wait
  from prerequisite reads. A post-send gap routes to that phase instead. On
  small, inconsistent or unattributed effects, keep current behavior and
  state the limitation. Do not tune policy as part of running the card.

Report one row per arm: mode; trigger and active Rights work at Commit;
Description first PUT / ACK / observed / visible / independently verified;
Rights last PUT ACK / derived ACK / settled / verified; app request and ID
counts; peak outstanding app fetches; exact verified / expected; guard and cleanup.
Use `not measured` for absent evidence, not zero. Attach malformed or partial
arms separately without dumping private request data.

Compare like operations with the same semantics and separately report action
admission, final acknowledgement, application settlement and independent
postconditions. Record actual cohort, request counts, peak browser-outstanding
requests, failed/unknown work, topology, instrumentation and limits. Browser
outstanding counts do not measure server concurrency, and browser cancellation
does not establish upstream cancellation. A single sequential pair is a lead,
not proof of causation, production capacity or general parity.

Record sanitized results in the existing evidence ledger and actionable defects
in their owning backlog or visual ledger. Retain unexpected and invalid outcomes
with their limits. Promote reusable techniques here only after positive controls;
do not add session results or private payloads to the playbook.