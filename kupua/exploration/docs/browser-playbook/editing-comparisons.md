# Local Editing Comparisons

[Entry point and mandatory rules](../embedded-browser-playbook.md). Use this
with [network and performance](network-and-performance.md) and, for the legacy
app, [Kahuna operations](kahuna.md). This is an operating recipe, not standing
permission to mutate any data or change an application's runtime policy.

The [comparison overview](../editing-performance-evidence.md) owns current
findings/coverage and the [work plan](../editing-performance-plan.md) owns the
next engineering decisions. Historical setup narratives are not instructions
to restart a recorder, reuse a cohort or resume an old experiment.

## Setup and Scope

1. Obtain session-specific permission for the exact workflows and a confirmed
   disposable local Grid. The operator owns service startup, restart and reset.
   Never infer permission or locality from a browser tab or hostname alone.
2. Open Vite Kupua and Kahuna on the operator's local origins. Hosted Kupua is
   a separate build/topology; identify its actual artifact before comparing it.
   Record the frontend, source/build, backend, viewport, input method, foreground
   and whether a dev build, synthetic driver or native input is used.
3. Verify the actual app datasource and routes, then the backend connections.
   The Vite `/__kupua/perf-environment` response and `ApiDataSource` identify
   client mode, not independently the backend. Local Grid Elasticsearch and
   the separate synthetic E2E Elasticsearch are different services. Never
   send direct Elasticsearch writes or weaken transport safeguards.
4. Start with a named question and the existing evidence. Select equivalent
   starting states and target counts; verify capabilities freshly. For Delete,
   keep a crop/usage-protected control and require explicit deletion markers;
   a missing result or 404 proves neither deletion nor restoration. `is:deleted`
   finds deleted images when the principal is authorized to see them. Undelete
   also archives; it is not a byte-for-byte reversal of prior state.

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

Use the overview's Study Records for a short dated result with a link to any
existing sanitized artifact. This is a minimum shape, not an invitation to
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

### Reuse the Label Add Recorder

On an authorized, verified disposable local stack, use the existing Search tabs.
With Chrome DevTools MCP, foreground each tab and evaluate the absolute path to
the [recorder](../../experiments/label-pilot-local.js) as a script. Use ordinary
Search and choose a disjoint target range and untouched control for each arm.
Call `window.__labelPilot.stage({start, size, control, expectedOrder})` with
zero-based positions in the first 32 results and size 1 or 10. Stage checks
membership, starting labels, local edit links and independent readback without
saving. Pass the first tab's returned `order` to the other as `expectedOrder`.
Do not run an arm unless staging reports `ready: true` and both starting cohorts
are equivalent. The control must be shared and distinct from both cohorts.

Call `window.__labelPilot.run(label)` with one new synthetic label per arm. The
recorder captures the real save and returns only timings, route classes and
aggregate outcomes. Commit-relative verifier offsets are 300, 650, 1,100 and
2,000 ms. Stop on a guard trip, failed verification, or uncertain write; inspect
`window.__labelPilot.result` before acting on a tool timeout. A fresh install is
for a new arm, not a retry. It replaces the in-page result, so retain the
sanitized outcomes first. The recorder does not read host logs. Use its
`commitEpochMs` to filter local logs separately when a backend timing or error
question warrants it; timing overlap alone does not attribute an operation.

For other edit types, reuse the measurement boundaries and output contract, not
the Label Add write guard or correctness rules. Each operation needs explicit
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

### Reuse the Upload Comparator

The [upload comparator](../../experiments/upload-comparison-local.js) is a
supervised, **upload-only** comparison for 1–60 fresh, captionless JPEGs with
no preset labels. It supports local Vite, local hosted Kupua and Kahuna. It
does not cover mixed formats, already-indexed files, manual edits during upload,
or failure/recovery experiments. The hosted and Kahuna drivers have synthetic
browser controls; Vite's proxy path has a transport-level control, not a live
qualification of this reusable tool.

Before each session, obtain permission for the exact uploads and verify the
disposable backend independently, including Grid's Elasticsearch and storage
connections. Confirm the current app/build, session, upload and editing access,
no active work and no preset labels. Prepare matched files with distinct fresh
hashes for every arm; verify the intended source content and captionlessness
outside the timed window. Names must be unique JPEG names containing only
letters, digits and hyphens before `.jpg` or `.jpeg`. Use copies and keep
credentials, signed URLs and personal data out of the checkout.

An already-indexed, untouched JPEG control is required. Its effective and raw
Description must agree, with no other raw metadata overrides; its source size
and JPEG MIME type must be present. Keep its ID only in page memory. This tool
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