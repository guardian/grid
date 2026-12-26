# Editing Comparisons: Shared Setup and Evidence

[Comparison playbook](editing-comparisons.md) · [Upload](editing-comparisons-upload.md) · [Search and other workflows](editing-comparisons-workflows.md)

## Setup and Scope

1. Confirm the operator's local scope and independently verify disposable Grid
   before acting. That scope covers normal authorized setup, instrumentation
   and browser interaction, not new writes, resets or policy changes.
   Temporary backend instrumentation or local index changes under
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
   starting states and target counts; verify capabilities freshly. In a handoff,
   provide the approved environment and budget, exact stage/run calls, action
   and clock boundary, expected requests, acceptance checks and stop rule.
   Run the approved card and return sanitized results; do not improvise a failed arm.

### Measurement Environment

Run measured arms alone. Do not overlap them with Playwright, unit suites,
builds, other campaigns or bulk log processing, even on separate ports. Reserve
the host with other agents before staging. Check again at each arm boundary;
record any overlap and exclude contaminated arms from causal comparisons.
An idle fixture service or your own entry in an agent registry is not evidence
of overlap. Assess actual competing work and sustained contention; a load
average alone is not a stop threshold. Do not stop unrelated services or
disable security software to obtain a cleaner result.

For suspected host drift, reverse build order (A/B then B/A) on the same local
stack. Record build, viewport, starting corpus, wall-clock interval, host load
and any JVM restart per arm. After the runs, compare loader log processing
intervals with browser-observed completion and save timings. Report raw timings
alongside backend throughput; do not subtract load averages, normalize away
real client contention or attribute a slowdown to a particular process from
a single snapshot.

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

### Local Kinesis Snapshot Interval

Check the [disposable Grid setup and Kinesis caveats](network-and-performance.md#local-kinesis-snapshot-interval) before staging. Do not recreate or reset services as part of a comparison.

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

Use the [log correlation procedure](network-and-performance.md#backend-logs-and-clock-correlation) and keep only sanitized aggregates.

After an isolated synthetic Upload arm, stream local loader file logs in
chronological order through the [timing helper](../../experiments/upload-loader-timing.mjs).
Use the loader's local timezone, the guard's selection epoch milliseconds,
observed finish epoch milliseconds and expected file count. For example, from
the repository root with a single active log covering the entire arm:

```sh
TZ="$loader_timezone" node kupua/exploration/experiments/upload-loader-timing.mjs \
  "$selection_epoch_ms" "$finish_epoch_ms" "$expected_count" < image-loader/logs/application.log
```

The helper pairs synthetic ingest attempts and successful processing by request
ID in memory. It rejects unmatched, overlapping or missing jobs. Count alone
cannot identify a cohort: confirm an isolated window and plausible clock mapping.
The span includes gaps between jobs. Neither the processing sum nor those gaps
are exclusive CPU time. Success is a loader log marker, not Search visibility.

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

**Fixture qualification only:** The isolated
[`mixed-edit guard` check](editing-comparisons-workflows.md#reuse-the-isolated-browser-checks)
exercises renewal-resend refusal and exact Rights and Description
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

### Cutoff and Verification

For Search pilot reports, retain `timing`: time to start and ACK 10%, 50%
and 90% of the expected cohort, longest pause through the last observed
dispatch, outstanding writes at its start, and overlapping app reads by
route/transport. Overlapping reads are candidates, not proven prerequisites.
An unstarted tail has no observed dispatch endpoint; retain counts and cutoff
separately. Keep app settlement and indexed sample timing separate from the
combined full/owning check, when used. Record snapshot overlap as yes, no, or
unknown from separate evidence; do not infer it from a slow ACK.

Classify source inspection, synthetic witness, local comparison and deployed
observation separately. Mark source-changed/not-revalidated evidence as such.
Keep an incorrect completed value as a **valid failed outcome**; mark a driver
or guard failure **invalid instrumentation**. Preserve partial/unknown outcomes
and right-censored tails. Neither authorizes replay. Missing measurements use
`null`/`not measured`, never zero.

### Measuring Control Readiness

Measure the next usable action on the actual enabled control; frame gaps do
not show when it became usable, and a frame callback is not confirmed paint.
For selection readiness, stage the exact cohort first, then clear the staged
selection through the normal UI and select the first endpoint. Start
`observeShiftReady()` before Shift-clicking the other endpoint. For an editor
that needs opening, use the normal control; that wait is included. The observer
reports time from trusted click delivery to first observed exact selection and
enabled editor, not physical-input latency. Keep a missed/timeout result and
re-run `prepare()` before a timed save. Do not substitute the pilot's internal
staging selection for the user gesture.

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
