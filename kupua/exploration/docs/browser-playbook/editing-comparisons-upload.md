# Editing Comparisons: Upload Run Cards

[Comparison playbook](editing-comparisons.md) · [Shared measurement guide](editing-comparisons-setup.md)

[Automatic Upload](#reuse-the-upload-comparator) · [Custom files](#custom-files-and-supervised-runs)
· [First manual save](#hosted-first-manual-save) · [Description arrows](#upload-description-arrows)
· [Competing arrows](#competing-upload-arrows) · [Stop and cleanup](#stop-and-cleanup)

## Reuse the Upload Comparator

**Automatic Upload: one arm at a time.** Complete the shared
[preflight](editing-comparisons-setup.md#setup-and-scope) first, including verified
disposable Grid Elasticsearch and storage, current upload and edit grants,
no presets and no unrelated host or app work. This arm does not include
bootstrap, manual saves or arrows.

### 1. Mount and qualify the actual app

1. In Chrome DevTools MCP, open an owned `about:blank` tab in the signed-in
   context (not isolated, no opener carrying app session storage). Set the
   matched viewport. Leave existing evidence tabs intact. Use a fresh document,
   counters, grants and files for every arm.
2. Navigate to the verified local Upload URL with the **literal** contents of
   the [startup fetch bridge](../../experiments/mixed-fetch-bootstrap.js) in
   `navigate_page`'s `initScript`. If using the campaign's passive observer,
   append its literal source in the same `initScript` so its XHR hooks also run
   before mount. The observer is optional if other approved, scoped evidence
   proves the actual app reads and guarded Prepare.
   `/kupua/on` and `/kupua/off` affect later navigations; change that preference
   only within scope. Do not change auth.
3. Verify the app that actually mounted, its [served artifact](editing-comparisons-setup.md#measurement-environment),
   grants and idle Upload Form. In the mounted tab, require a successful real
   app read on the expected transport (hosted normally fetch count or
   search-after via the bridge; Kahuna a successful XHR search). Separately
   qualify a harmless mounted `window.fetch` to the verified local API root;
   this is not an app read. With the campaign observer, read only
   `__autoNetwork.summary('mount')` and use `await __autoNetwork.qualifyFetch()`
   before staging. Do not infer either witness from a bridge self-check.

### 2. Load the recorder directly

Use Chrome DevTools MCP `evaluate_script` in script mode with `sourcePath`
pointing to the checkout's [upload comparator](../../experiments/upload-comparison-local.js)
if the browser server sees the workspace. Otherwise evaluate its literal source
as a script. Verify `__stageSyntheticUploadComparison` is installed, no
comparison input is staged and `__mixedFetchBridge.dispatch` is still unset.
Only if direct loading is unavailable, see [bounded loopback source transfer](#bounded-loopback-source-transfer).

### 3. Stage and prove live guard coverage

Set the approved mode, count, matched budgets and a fresh campaign-wide integer
`freshRunNumber` (1–9999). In the foreground app tab, return this result from
an async MCP evaluation:

```js
await window.__stageSyntheticUploadComparison({
  mode: 'hosted', // or 'kahuna'
  count: 10,
  uniqueFilenames: true,
  confirmedDisposableLocal: true,
  confirmedCaptionless: true,
  confirmedNoPresets: true,
  confirmedIdle: true,
  reportAfterMs: 120000,
  emergencyMaxMs: 300000,
}, freshRunNumber);
```

Require `ready`, `missing === count`, exact returned `count`, `bytes === 14656 * count`,
`controlVerified`, `connectionControlled` and `guardControlled`. The guard
controls refuse fake fetch and XHR writes locally without sending them. The
untagged base JPEG must already be an independently verified positive control;
if absent, stop rather than bootstrapping it. Verify the staged names are
distinct, the installed dispatch is present, and no work or prior receipt is
pending. Do not change transport wrappers after qualification.

Before selection, trigger and independently observe a harmless mounted fetch
and a normal app read with dispatch present. Use an ordinary Form read (for
example scroll to an unloaded range and back), or Kahuna's mounted Search
client for its XHR read. Choose a range that actually loads on the current
corpus; no hard-coded offset. Return to the intended idle state. If using
`__autoNetwork`, mark this separately as `stage`; require observed successful
route deltas, with `dispatchPresent` and, for hosted fetch, `viaRelay`.

### 4. Start once; let the recorder finish

Check foreground, host load and the live guard again. Set the observer phase
to `arm` if using it. Start `runAndReport()` once and return from the launch
call promptly. Poll the retained result without driving the Form or switching
tabs; a tool timeout does not set the cutoff or authorize another launch.

```js
if (window.uploadArm) throw Error('This document already started an arm');
window.uploadArm = { state: 'running' };
void window.__uploadCompare.runAndReport().then(
  result => { window.uploadArm = { state: 'finished', result }; },
  () => { window.uploadArm = { state: 'error' }; },
);
```

Check `__uploadCompare.snapshot().guard.byKind.prepare` against the real first
Prepare observed on this arm: hosted fetch via the bridge, Kahuna XHR, with the
dispatch installed and a successful guarded ACK. With the campaign observer,
read `__autoNetwork.summary('arm').firstPrepare`; compare against the expected
starts (Kahuna batches Prepare, hosted prepares per file) and check for trips
or failed writes. For progress use `snapshot().guard.byKind` rather than
`uploaded`/`errors`, which do not describe hosted progress. For a fast arm
use retained in-memory evidence, not a pause or replay. A self-probe is not
live proof.

### 5. Verify, record, and close out

- Read `window.uploadArm.result`. Require `complete: true`, `exact`, `raw`
  and `source` each equal to `count` in the final verification attempt,
  `controlUnchanged`, and `cleanup.restored: true`. Hosted
  settlement is the Activity receipt, Kahuna the matched jobs controller;
  the recorder also requires per-file status and filename ACKs.
- Save a sanitized row before moving on: build/app order, corpus/count/bytes,
  selection epoch, storage/loader/filename ACKs, app receipt, independent
  verification, app-only traffic boundaries, frame gaps and exceptions. Use the
  recorder's timed result. The campaign's stage/launch/status harness captured
  app-only traffic by freezing the observer at `finish()` entry, before
  verifier reads, around a single `runAndReport()`. Use that existing bracket
  or mark totals unavailable: a late MCP poll adds idle or verifier traffic,
  and Resource Timing buffers can fill. Indexed verification is not owning verification.
- An optional missing traffic count, clock correlation or frame sample is
  `not measured`, not a reason to repeat a valid write. Missing authority,
  backend or live guard proof, wrong routing, unexpected writes, uncertainty,
  or incorrect readback blocks progression. Record what passed and follow
  [stop and cleanup](#stop-and-cleanup). Any tiny harness repair requires
  operator authorization; qualify and record it between pairs, without
  changing timing boundaries mid-pair or weakening guards.

### Bounded loopback source transfer

Use the existing operator-approved kit only when direct evaluation cannot
load the script. In one campaign MCP denied `sourcePath` and CSP blocked the
app's relay fetch; neither is universal. The observer and transport helper
were local artifacts, not checkout dependencies. Confirm their availability
and current behavior; do not assume a fresh clone has them or invent a driver.

1. Start the fixed-script server attached, on loopback only, with an explicit
   short expiry and owner. Confirm the served comparator matches the current
   checkout (`curl -q --noproxy '*' -fsS <loopback-script-url> | cmp - <checkout-file>`
   with `pipefail`) and compute SHA-256 from the trusted checkout file
   (`shasum -a 256 <checkout-file>`). Check
   the relay's actual routes, expiry and scope; a previous handoff is not proof.
   One bounded server can cover a series; no relay requests belong in a timed arm.
2. If app-to-loopback fetch is unavailable, use an owned loopback popup. In the
   app document, register a short-lived listener before sending; accept only the
   exact loopback origin, the owned popup window and the agreed typed message
   with a string payload. The popup fetches the fixed script on its **own**
   origin with credentials omitted, no cache and redirects refused. Send only
   the source string to the exact verified app origin via `postMessage`.
3. In the app document compare SHA-256 with the current checkout digest,
   retain only verified source, and remove the listener on receipt or timeout.
   Evaluate that verified source in a **separate** MCP call, not inside the
   handler; delete the retained source and verify the installation as above.
   Close the popup, refocus the app, and stop the attached helper when it is
   no longer needed. No change to CSP, browser flags or authentication; no
   signed URLs, credentials or arbitrary workspace files through the relay.

**Repeatable fixture:** `canvas-jpeg-v1` was generated in Chrome 158 from the
recorder's 1,200 x 1,200 canvas and JPEG quality 0.9. The base is 14,641 bytes;
the recorder pins its SHA-256 and refuses a different encoding. Timed files
are 14,656 bytes each. Only a fixed-width JPEG comment changes the bytes
across run, app and ordinal; dimensions, pixels and compressed image data stay
the same. Use `uniqueFilenames: true` so captions cannot match an older arm's
names. Keep the fixture version, browser, file count and corpus baseline
in a build-to-build repeat. On a retained corpus use fresh run numbers to
avoid duplicates. Reuse a run number only for an explicitly authorized,
independently verified reset intended to reproduce the original bytes.

The [upload comparator](../../experiments/upload-comparison-local.js) is a
supervised comparison for 1–3,000 fresh, captionless JPEG,
PNG or TIFF files with no preset labels. It supports local Vite, local hosted
Kupua and Kahuna. The bound is recorder admission, not evidence that either
app can complete that size. Qualify pressure tiers progressively. This tool
does not cover already-indexed targets, other manual fields, or recovery writes.
The hosted and Kahuna drivers have small synthetic browser controls;
Vite's proxy path has a transport-level control, not live qualification.

### Budgets and post-stop observation

For `runAndReport()`, `reportAfterMs` records a passive progress checkpoint;
it does not stop the app or block writes. `emergencyMaxMs` is a separate hard
guard bound (default five minutes, maximum two hours). Set it explicitly for
long arms and keep both settings matched, leaving room for the slower app.
A recorder cutoff is not an app failure or cancellation of a dispatched write.

After the write guard trips or the arm exceeds its emergency deadline,
`observeAfterStop()` independently reads indexed target and control state in
sequential pages, as does normal final verification. Below 500 files use
25-ID indexed pages with a five-second timeout. From 500 files use 10-ID
pages with a 20-second timeout. Preflight and owning-read timeouts do not
change. Verification has a separate budget of 60 seconds to 30 minutes,
scaled by indexed pages and, for arrows, groups of up to eight concurrent
owning reads. This ceiling is not a prescribed wait. Failures report
only category, HTTP status where available, page number and counts, not
request IDs or response text. Stopped observation neither sends or replays writes
nor releases the guard or marks the arm successful. Treat this readback as a
separate observation, not a timed settlement or owning-store verification.

### Custom files and supervised runs

Follow the same preflight, mount qualification and guard checks. Use matched
copies with fresh hashes; check content and captionlessness outside the timed
window. Names must be unique and contain only letters, digits and hyphens before
`.jpg`, `.jpeg`, `.png`, `.tif` or `.tiff`, with matching browser MIME types.

An already-indexed, untouched JPEG control is required for timed arms. Its effective and raw
Description must agree; its complete existing override map is retained and
checked unchanged, as are its source size and JPEG MIME type. Keep its ID only
in page memory. Only for a separately authorized and verified empty disposable corpus, use
`bootstrap: true`, `count: 1` and no `controlId` to prepare that control, with
the other upload confirmations unchanged. Use one fresh captionless JPEG and
require successful indexed and owning readback before using the resulting
`window.__uploadControlId`. Count it in the starting corpus, not in timings.

1. Mount and load as above. Use `__createUploadComparison(options)` instead of
   the synthetic helper and assign it to `window.__uploadCompare`. Pass the same
   count, confirmations and budgets, with `mode: 'hosted'`, `'vite'` or
   `'kahuna'` and `controlId` from page memory.

2. Supply the exact files to the **Stage upload comparison files** input, not
   the app input. Call `await window.__uploadCompare.prepare()`. Require
   `ready`, exact count/freshness and expected bytes for these files,
   `controlVerified`, `connectionControlled`, `guardControlled`, and live
   guarded reads before selection.
   `prepare()` checks advertised loader and metadata origins, not actual backend
   connections or captionlessness; those remain operator-verified prerequisites.
3. Foreground the tab and call `run()` once. It assigns staged files to the
   real input and dispatches a synthetic change, excluding picker and cold-file
   time. Confirm the first Prepare was guarded; inspect `snapshot()`. After the
   app receipt and successful storage, queue, status and Description work,
   call `await window.__uploadCompare.finish()` once. Vite and hosted use Activity;
   this label can aggregate retained work or be suppressed, so verify idle
   before start. Kahuna requires its matched jobs controller with zero remaining.
4. Require the exact indexed fields and unchanged control, and owning reads
   where the variant calls for them. The ordinary verifier checks effective/raw
   filename Description, no other raw overrides, source bytes and MIME type,
   and unchanged control metadata/labels/rights, not all original metadata or
   dimensions. Up to four independent samples, 500 ms apart, do not establish
   the exact index transition.

The result separates app receipt, per-route starts/ends/counts and
browser-outstanding peaks, frame gaps and independent readback. Fetch Prepare
parses a cloned body before returning to the app, adding delay; other fetch
completions mark headers, XHR marks completion. Frame callbacks are neither
paint nor native input. `state.tail` follows the actual last successful
Description ACK target through status, image, owning and mget traffic, not
visibility counts, decoded read bodies, editor admission or grants. Target
correlation does not prove prerequisites or identify callers. A status-zero
read needs separate cancellation/failure attribution.

### Stop and cleanup

Record sanitized results, failures and gaps. After a successful arm require
`complete: true` and restored guard before progressing. Before submission,
remove refused setup with `cleanup()`. After submission,
`cleanup({settled: true})` requires operator-confirmed settlement and no pending
writes. On a guard trip, required read failure, failed/unknown write or timeout,
inspect retained state, keep the guard while work can still send, and do not
replay. If the app cannot settle, close the owned tab with its guard intact.
After successful cleanup the wrappers return to their prior state; retain an
idle evidence tab or replace the document to remove startup instrumentation
and its connection policy. Do not rearm the same document.

The guard admits only the staged identities and the exact local signed storage
capabilities returned by preparation, once each; unexpected writes and renewal
resends are refused. It sets `redirect: 'error'` for guarded fetch writes. A
separately controlled browser `connect-src` policy restricts fetch and XHR
connections, including redirected destinations, to the named local origins.
It remains in force until the document is replaced, even after guard cleanup.
XHR's final URL is checked only after the response; a redirect chain that returns
to its original URL can escape that check. The guard and policy do not cover
every transport or worker. Do not use them as proof that an unverified service
is local. The emergency bound does not cancel work already dispatched.

<a id="hosted-two-file-first-manual-save"></a>
## Hosted first manual save

Use the comparator setup above, with `mode: 'hosted', count: 2,
firstManualSave: true, reportAfterMs: 30000, emergencyMaxMs: 90000`. Use 2, 10 or 20
fresh captionless copies and an existing JPEG control; do not bootstrap, enable
arrows, or use embedded captions. Confirm the idle hosted Upload Form, current
grants and no presets. `prepare()` also requires the control's indexed override
map to match an independent owning read. Stage in memory with the pinned
synthetic helper if its control is present, or use the approved staging input.

For synthetic inputs, use `__stageSyntheticUploadComparison` with these options,
the normal confirmations, `uniqueFilenames: true` and a fresh run number. Use
a matched viewport. Prove the mounted transport on a real ordered Form read
before timing, then return to the idle Form.

Call `run()` once, then inspect `snapshot()` without touching the Form. From
synthetic selection, the recorder frame-samples the staged rows with the
mounted submitted-batch context. It selects the first correct, writable,
hit-testable Description (mounted DOM order breaks frame ties). After that same
file's filename ACK, it performs one ordinary input-and-blur save, without
waiting for the peer's ACK. It captures commit, the guarded PUT, and a new
matching terminal editor receipt separately. `confirmedSaveMs` requires a
matching observed value. Count only visible writable fields, not merely mounted
peer rows. For two files only, `bothEditableMs` requires both
fields visible and correct in the same sampled frame; `null` is unobserved.

`guard.firstSaveTrace` reports same-file requests and lower count/page reads
in the arm clock. `batchScoped` marks a lower read with staged exclusions;
an unscoped lower read might belong to the initial page. Fetch completion is
headers; loader completion is parsed observation. A submitted Search request
is not proof of membership until the exact row is observed. This diagnostic
adds no timed reads and does not hold responses. Overlap with a lower read
bounds a potential wait; it does not prove causal savings.

`beforeCommit` counts request starts before input and blur. `throughSettlement`
counts starts until the first frame with complete Activity, matching terminal
receipt, all required work complete, no pending requests and 500 ms of quiet
since the latest captured request end, Activity finish or receipt. Use
`snapshot().firstManualSave.settlementMs` rather than Activity alone. Then call
`finish()` once. Require matching indexed and owning reads for every file, unchanged
indexed metadata/labels/rights and source plus unchanged owning overrides for
the control, zero unexpected writes and restored guard. Keep verifier time
separate. Stop without replay on a missed/uncertain receipt, guard failure,
deadline or mismatch. Keep the guard while any work could still send, and
replace the owned document only according to the guarded cleanup procedure.

## Upload Description Arrows

Use a fresh captionless cohort and untouched control as above, with
`descriptionArrows: true` in the staging options. Open the actual Upload Form
in an idle tab; for Kupua select the new batch in Form density. Call `run()`
instead of `runAndReport()`. Keep the tab foreground and the guard installed.

Use a fixed 1-based staged source `ordinal` and the same `Synthetic arrow ...`
value in both apps. `readyCount` includes the source. For a settled arm use
the full cohort and `duringUpload: false` for both actions. For overlap, declare
a smaller ready count before each action and use `duringUpload: true` for the
arrow. The source may use an earlier, separately declared ready count. A call
that misses its ready count or loader window refuses before dispatch; record a
missed window rather than relabeling the arm. Do not repeat an action marked
`dispatched` or `armed`.

For a controlled 10-file overlap, stage with `overlapPrefix: 4` and use
`readyCount: 4` for both actions. The guard holds admitted fetch storage PUTs
for files 5 through 10 until 15 s from start, then releases them without a
replay. For the controlled arm require nonzero `heldStorage` at the actual
arrow dispatch. Report the held count and the completed count separately:
the apps may have started different numbers of tail requests. Do not mix
these arms into natural upload throughput rankings.

```js
await window.__uploadCompare.descriptionAction({
  kind: 'source', ordinal: 1, value: 'Synthetic arrow overlap check', duringUpload: true, readyCount: 4,
});
await window.__uploadCompare.descriptionAction({
  kind: 'arrow', ordinal: 1, value: 'Synthetic arrow overlap check', duringUpload: true, readyCount: 4,
});
```

Run these separately. Between them, wait for `snapshot().guard.byKind.source.ok`
to reach one and for the real source arrow to be enabled. The second call
rechecks the verified membership immediately before clicking. It will not
force-enable hidden controls or add late arrivals. Once all upload and arrow
writes settle, call `finish()`. Report `descriptionActions` alongside separate
`description`, `source`, `arrow` and `arrowSource` route clocks; the last is
Kahuna's optional source rebroadcast. The observed readiness clock includes
operator polling, and an ACK is not an app-specific arrow receipt. Final
verification checks owning and indexed descriptions, unrelated metadata on
captured targets and an unchanged control. Later uploads must keep their
filename descriptions. Treat unsupported recipient sets, incomplete results
and uncertain writes as such, and do not replay them.

## Competing Upload Arrows

Stage with `descriptionArrows: true` and `competingByline: true`. This arm
starts after ingest. Save the source Description, then call
`bylineAction({ kind: 'bylineSource', value })` with a synthetic Byline value
and wait for its ACK. Before the Description arrow, call
`scheduleByline({ value, pendingRange: [6, 8] })` for a 10-file arm.
The range counts Description peers not yet acknowledged, excluding any
Kahuna source rewrite. The recorder clicks Byline from the acknowledgement
event, not from an external poll. Record both outstanding and actually
in-flight writes, uploads still unfinished, and the recipient counts.
Choose the same range before both arms; a small difference within it is
acceptable, but record a missed range as a separate outcome. Verify both
fields, unrelated metadata, and the control without replaying writes.

Use the [Upload Form results template](../editing-kupua-kahuna-comparisons.md#results-templates).
Report `arrowFrames` separately from whole-run frame gaps. Its sampling
window is the first manual arrow click through the last arrow ACK; an
incomplete interval is not evidence of a clean completion.
