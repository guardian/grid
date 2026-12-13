# Local Editing Comparisons

[Entry point and mandatory rules](../embedded-browser-playbook.md). Use this
with [network and performance](network-and-performance.md) and, for the legacy
app, [Kahuna operations](kahuna.md). This is an operating recipe, not standing
permission to mutate any data or change an application's runtime policy.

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

## Interpretation and Handoff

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