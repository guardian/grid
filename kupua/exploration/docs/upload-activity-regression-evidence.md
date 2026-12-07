# Upload Activity: Regression Evidence

## Repair Handoff

- The lost acknowledgement, misleading stopped-check promise, inflated progress
  and ten-file cap were verified against the pre-overhaul implementation and
  reproduced by focused tests. Available images with an uncertain submission
  keep their notice and do not become recent successes. Checks after reload do
  not start automatic metadata; the read-only store and browser regressions
  still assert no replay. File details distinguish preparation, transfer and
  queue-notification uncertainty; preparation-stage ambiguity predates the overhaul.
- Activity counts confirmed uploads separately from the active stage. File review
  offers a page selector, a maximum of 25 rendered files at a time, a checkable
  subset count and per-file dismissal. Dismissal does not resolve a transfer or
  re-add it to the queue, and dismissed files are not listed by that disclosure.
- The two oversized count shapes predate the Activity overhaul. A body-limited
  API fixture verifies that disjoint positive-ID counts restore the default
  filename-ordered batch, without counting absent images. Read errors are inline,
  and only missing identity gets sign-in advice. Both filename directions
  use bounded positive-ID counts. The cold review confirmed the pre-existing
  gaps: oversized other-upload exclusions, alternate batch sort reads, and
  large position-index reads still use the old request shapes. It also found
  that [combined rank](../../src/dal/upload-page-reader.ts#L94) can use zero as
  the upper-section prefix when the batch count fails. If the lower rank read
  succeeds, the returned number is then a section-local rank, not a verified
  position across both sections. Oversized queries can still be issued again as
  membership changes;
  the inline state removes warning churn, not that network work. Full support
  needs an approved bounded API contract preserving ordered pages, counts and
  ranks. No backend or local-limit change was made.
- Cold review found two edge cases and the Kupua follow-up fixed both. A
  journaled status ID without a receipt now retains uncertainty after a visible
  recheck, without inventing a receipt or replaying a write. A large seek reuses
  its section bounds and the API's counted filename-order reader; a fixture
  with a missing member verifies the exact nonzero offset and one full count
  pass. Prefix reads for exact offsets can still be necessary.
- `origin/main` has the existing `GET /images`, but not `ImageQueryController`
  or its ordered image-read POST routes. Their `parse.json` uses Play 3.0.10's
  default 100 KiB memory buffer, which can return 413 before the branch's
  `SearchParamsBody` or Elasticsearch query runs. That is the leading local
  explanation, not a captured request-by-request parser attribution. Any
  future design belongs on the branch-only ordered read path, not in shared
  CQL, production GET search, global Play settings, or upload proxies.
- A read-only reload of the existing completed 3,000-file disposable-local
  batch moved from both sections unavailable and no buffered images to 3,000
  current-batch matches and 200 buffered images. The other section remained
  unavailable, with the inline error and no false sign-in instruction. This
  checks the first window only; no files were submitted again.
- Chromium reproduced a 15.45 CSS-pixel bar-width change in the synthetic
  stopped-check journey. The same test passes after separating the upload meter
  from the controls. This is a layout check, not a performance campaign.
- Final cold-review validation: 4,387 unit tests, E2E typechecking, and all
  606 synthetic E2E tests passed with retries disabled. An earlier full run
  exposed a synthetic late upload missing the accepted receipt it meant to
  model; the fixture now supplies one without weakening the Activity assertion.
  Earlier mobile swipe and thumbnail-admission failures passed in isolation.
- No new live-system or real 3,000-file submission was run. The reported
  370-file batch and held-transfer timeout risk remain outside these fixes.

Investigation in progress, 7 December 2026. Fixing-agent handoff: findings are
evidence, not authorization to replay uploads or strengthen reload recovery.
Current checkout: `82230d3e2e`; comparison baseline before the six Activity
commits: `28b36eff7f`. The browser used Vite and the disposable local Grid,
not the hosted bundle used in the earlier 2 December comparison. The selected
17-file cohort matched its format and Description mix and almost its byte total,
but was not proven to be the same subset. See the [earlier evidence ledger](editing-performance-evidence.md#matched-large-file-upload-comparison-2-december).

## Confirmed Regressions

### 1. A visible image conceals an uncertain transfer

One fresh captioned JPEG was submitted through Upload. A page-local probe let
the storage PUT return HTTP 200, then deliberately withheld that response from
the app. The app recorded an uncertain transfer; no queued notification or
automatic Description write was sent. Independent local reads then found the
image and its embedded Description. The user-facing Activity showed `1 not
confirmed` and `Check again`.

Clicking `Check again` performed read-only checks, with no new transfer or
metadata write. The attempt became `complete` with its submission still
`uncertain`; Activity disappeared. After navigating to Search, the Activity
control said `1 just uploaded`. This is a controlled lost-response witness,
not a claim that the actual storage PUT failed: the probe saw its 200, but
the app did not. The user is no longer told that transfer acknowledgement
was uncertain.

Before these commits, `UploadProgress` explicitly rendered `Image available;
transfer not confirmed` for a complete image with a non-accepted submission.
The new [Activity projection](../../src/lib/activity-view.ts#L60) derives
attention from phase and follow-up issues; [clean upload detection](../../src/lib/just-uploaded.ts#L22)
does not distinguish an uncertain submission from an accepted one. The
[observation owner](../../src/stores/upload-jobs-store.ts#L358) deliberately
retains the submission outcome. Preserve that distinction without resending.

### 2. Reloaded stopped-check message promises metadata that cannot run

During a local loader interruption, 12 accepted uploads were still processing.
The user-facing `Stop checking` action paused them. After an actual reload,
Activity said: `Grid may still finish. Automatic metadata won’t start until
you check again.` After the backend restarted, `Check again` made all 12 images
available. No metadata PUT was sent. Independent reads found three embedded
Descriptions and nine images without Descriptions; Activity reported nine
`Description not confirmed`.

The wording newly implies that checking again will start automatic metadata.
Before the overhaul, the paused message only said it would not start while
checks were stopped. The current [paused message](../../src/components/ActivityMenu.tsx#L147)
does not account for the [owner check](../../src/stores/upload-jobs-store.ts#L361):
reload destroys live follow-up authority, and [recovery](../../src/stores/upload-jobs-store.ts#L484)
is intentionally read-only. The nine missing filename Descriptions were
observed in this controlled interruption; this does not authorize automatic
metadata replay after reload.

### 3. Upload progress counts uncertainties as completed work

In the first 17-file run, five transfers became uncertain while 12 accepted
uploads were still processing. Activity simultaneously displayed `5 not
confirmed` and `Uploading 5 of 17`; none of those five had been confirmed as
uploaded. In the second run, the selector eventually showed `12 images`,
while Activity separately showed five uncertain files. The counts measure
different things, but the progress label does not explain that distinction.

The new [summary](../../src/lib/activity-view.ts#L143) and [progress row](../../src/lib/activity-view.ts#L263)
calculate completed work as total attempts minus pending attempts, including
failed, blocked and uncertain outcomes. The former Upload control reported
active and attention counts rather than this completed fraction. Treat this
as a user-facing count/label problem, not proof that the transfers succeeded.

### 4. A large interrupted batch cannot be reviewed file by file

During the 3,000-file local run below, a controlled interruption left 2,638
attempts needing attention. Activity grouped them as `2,638 not confirmed`
and offered one `Check again` and one `Dismiss all`. Only 631 attempts had
a status ID usable by that check; 2,007 had neither a status ID nor a
submission receipt. The latter included the waiting tail and possibly the
file being prepared at interruption; the retained records do not distinguish
those states. The group did not explain the checkable subset.

`Show files` displayed ten names and `and 2,628 more`, with no control in the
group to reveal or dismiss those other attempts individually. Before the
overhaul, the Upload panel rendered an individual row and dismiss action for
each active or undismissed attempt. The new [projection caps names at ten](../../src/lib/activity-view.ts#L13),
and the [disclosure](../../src/components/ActivityMenu.tsx#L123) only reports
the remainder. This is a loss of review and selective-dismissal capability,
not a recommendation to synchronously render thousands of rows: the earlier
ledger already measured a substantial cost for that approach.

`Dismiss all` did clear all 2,638 warnings in the observed action, without
issuing a preparation, storage or metadata request; the 2,638 uncertain
records and dismissal flags remained in the descriptor. Dismissal does not
resolve or recheck the underlying files. After dismissal the warning was no
longer visible; this witness does not establish an ordinary way to recover a
complete list of those dismissed filenames.

## Large-Batch Browsing Failure: 413 And Toast Storm

In the fresh post-hosts 3,000-file run described below, the expanded upload
membership grew past roughly 2,600 images. The browser then received repeated
HTTP 413 responses for `/api/images/count`: an instrumented subset contained
210 batch-ID count requests of 113,450-122,437 characters and 210 other-upload
count requests of 129,338-139,579 characters. The sampled bodies contained
approximately 2,638 IDs or exclusions at the beginning of that capture.
There were at least 1,047 other-route HTTP 413 responses by the last guarded
checkpoint; only the instrumented subset is attributed to those two shapes.
Body character counts are not measured wire bytes. The exact layer enforcing
the request limit is not yet established. A sanitized recent local media-api
log scan found count-route HTTP 413 entries; a bounded nginx error-log scan
found no API body-too-large entry. These aggregates support an API-side
response path but do not identify the parser or prove every request's route.

At that checkpoint, 2,847 upload attempts were complete and 153 still
processing; all 3,000 transfers and queued notifications and 600 filename
Description writes had returned 200. The search store nevertheless had zero
results and total zero, with both `Batch images are unavailable` and
`My other uploads are unavailable. Reload after signing in` section errors.
The operator saw repeated toasts with the latter wording. A separate local
session read returned 200: these 413s do not establish authentication loss,
and reloading while uploads remain active forfeits live automatic-follow-up
authority. Do not recommend reload as a generic remedy for this failure.

[UploadPageReader bounds](../../src/dal/upload-page-reader.ts#L25) reports a
failed count as zero and uses sign-in wording for any rejected other-section
count. [Request construction](../../src/dal/grid-api-search-adapter.ts#L138)
embeds batch IDs or individual `-id:` exclusions in the request. The
[warning hook](../../src/components/UploadSections.tsx#L18) and section
selection can emit repeated warnings as state changes; the exact re-emission
sequence was not instrumented. These paths were unchanged in the six-commit
diff, so the observed failure is a serious current bug, not yet proven to
have been introduced by those commits. Preserve current/other membership,
error-versus-empty semantics and load limits when designing a fix.

## Local Failure And Dismissal

The supplied 34-file directory contained a comparable subset of 10 JPEGs,
six TIFFs and one PNG. The first fresh 17-file submission had 17 successful
preparations, 12 successful storage PUTs and five browser-level storage
failures. The 12 remained queued while the loader was unhealthy; the operator
restarted the local backend without resetting the index. After reload and the
read-only recheck described above, the 12 were available.

A second cohort used fresh file identities and names, confirmed absent from
both image API and loader before selection, with an existing-image positive
control. It had 17 preparations, 12 storage PUTs and 12 queued notifications
return 200; five storage fetches failed. All five larger than 20 MiB failed;
all 12 at or below 20 MiB completed. At the time, local nginx mapping configuration
set `client_max_body_size: 20m` for LocalStack. This correlation and configuration
are a strong local-environment lead, not proof of the active proxy's exact
response or a regression from the Activity commits. The five failed attempts
were `PREPARED` at the loader and absent from the image API; those facts do
not prove what storage did. No uncertain file was resent.

The operator subsequently raised the ignored local loader and LocalStack
mapping limits to 666 MiB and restarted nginx and the backend. The generated
nginx server blocks both showed `666m`. A fresh 17-file repeat used the same
source subset, new filenames and distinct contents: 371,487,956 bytes, three
embedded Descriptions, and 17 identities absent from both services before
submission. An existing-image positive control returned 200. The browser
delivered the preloaded files through the real input with a synthetic change.

All 17 preparations, storage PUTs and queued notifications returned 200;
all 17 loader statuses reached COMPLETED, all 17 app attempts became complete
with no follow-up attention, and 14 filename Description PUTs returned 200.
Independent image reads verified all 17 exact images, the 14 filename values
and the three original embedded Descriptions. The last storage acknowledgement,
last first-COMPLETED status and last filename PUT acknowledgement were 9.610s,
100.450s and 100.724s from input change. Completion was observed by 107s but
was not timestamped precisely. Captured `other` fetches included 259 HTTP 404s
and 19 browser failures; they were not individually attributed, and the
404 count includes three independent diagnostic reads. No local-only guard
blocks or collector overflow occurred; instrumentation was removed. One local
Vite run with different backend state is not a matched hosted benchmark or
proof of production capacity. The successful >20 MiB transfers after the
limit change strongly support a local proxy-size explanation for the earlier
five failures, without identifying their exact browser-visible HTTP response.

For the 12 successful retry files, nine filename Description PUTs returned 200;
independent image reads matched all nine filenames and all three original
embedded Descriptions. Instrumentation was removed. This partial Vite run is
not an exact replay or an ABBA performance comparison.

Activity grouped the five uncertain files under `5 not confirmed`, with
`Show files`, `Check again`, `Open` and `Dismiss all`; file details did not
state that the uncertain stage was transfer. Dismiss all removed the warnings,
left the five uncertain records intact, and sent no preparation, storage or
metadata requests during the observed action. The batch selector still counted
only the 12 available images. A dismissed uncertainty was no longer surfaced
in Activity; whether the user can later locate it by another ordinary route
needs separate verification.

## Scroll Control

The second selection was delivered through the real Upload input with a
synthetic change event, while the Form was scrolled 14,268 pixels down. The
first sample after navigation to the new batch was at zero; 964 subsequent
samples remained at zero, and the first image was visible and loaded. This is
one browser-driven witness, not native-picker or every-arrival coverage. The
new-submission [navigation](../../src/components/UploadActivity.tsx#L97) and
[batch-follow path](../../src/hooks/useUrlSearchSync.ts#L196) were unchanged
in the six-commit diff. Do not call scrolling a regression on this evidence.

## Minor: Expanded Progress Bar Twitch

During the active 3,000-file run, the operator observed progress bars in the
expanded Activity UI twitching. This is a reported visual issue; its cause
and exact geometry have not yet been established. The expanded bar and its
count share a [flex row](../../src/components/ActivityMenu.tsx#L135), with
[flexible widths](../../src/index.css#L43). A foreground `ResizeObserver`
recorded 303 samples at 127.91px when both `Stop transfer` and `Stop checking`
were present, and 303 at 168.88px when only `Stop checking` was present.
The buttons changed with transfer state. This correlates a 40.97px width change
with control presence in this run; it is not a paint or physical-input timing
measurement. Keep this below the correctness and recovery issues.

## Interrupted 3,000-File Repeat

Six existing 500-file cohorts were copied to fresh local variants with unique
filenames and cohort-specific XMP labels. ExifTool found 2,400 embedded
Descriptions and 600 without; the files totaled 818,197,668 bytes. Browser
preflight loaded them through an agent-owned read-only loopback bridge, found
3,000 distinct hashes absent in 15 local image-API mgets, and passed an
existing-image positive control. The bridge was stopped before submission.
Files entered the real Upload input using a synthetic change event, not a
native picker. This is a local functional run, not a formal performance or
production-capacity measurement.

At about 162 seconds, the capture had 991 storage PUTs returning 200, 989
queued notifications returning 200, two queued notifications returning 502,
one preparation returning 502, and 100 filename Description PUTs returning
200. The first queued-notification 502 had already reached a completed image;
a notification failure is not itself proof of a lost upload. The actual
preparation 502 appeared in Activity as `1 not confirmed` with `Check again`,
matching the controlled preparation case above. Browser fetches also reported
364 `other` errors and two `other` 404s by interruption; those are not
classified as server failures. The local-only guard blocked no requests.

Because 502s recurred, the agent dispatched a synthetic non-persisted
`pagehide` to stop the batch rather than continue the workload. This is an
artificial interruption, not an observed crash or an end-to-end result.
Afterwards, 362 attempts were complete, 629 accepted attempts and two uncertain
attempts had status IDs, and 2,007 uncertain attempts had neither ID nor
submission. The descriptor retained all 3,000 attempts, occupied 807,600 bytes
by the local accounting method, and reported no persistence issue. Captured
post-interruption status/preparation abort errors are not additional 502s.

Independent mgets returned all 362 completed images. The 100 captionless
images had their expected filename Descriptions; the other 262 had nonempty
Descriptions, but their exact original values were not compared in this
partial run. No file was resent. The probe, geometry observer and loopback
bridge were removed. This interrupted run does not establish how all 3,000
would eventually settle.

The operator supplied Vite log lines from this run: `getaddrinfo ENOTFOUND`
for the local loader while proxying `/prepare` and upload-status requests,
at times corresponding to the test. Those lines establish intermittent loader
DNS failures and support DNS as an explanation for the observed 502s; the
aggregate browser collector did not retain request-level timestamp/ID joins,
so it does not prove that each captured 502 matches a particular log line.
The exact loader hostname was absent from `/etc/hosts` but resolved to
loopback at a later check. The project has an [earlier local API DNS hosts-file mitigation](../experiments/es-transport/earlier-e2e-perf-failures.md#local-api-dns-failure-and-retained-mitigation),
but a loader entry was not added by this agent because `/etc/hosts` is root-owned.

The app did **not** stop the batch on the preparation 502: successful storage
PUTs continued from 292 by about 50 seconds to 991 by about 162 seconds.
The agent initiated the later interruption in response to recurring backend
errors. This is separate from the held-transfer risk below, where an unresolved
request blocks the serial queue. Session loss and other global safety failures
also have different semantics from an isolated per-file error.

After the operator added the loader loopback hosts entry, Node resolution and
local service reads passed. A new distinct 3,000-file cohort, 818,215,668
bytes with the same 2,400/600 Description mix, was preloaded through a
temporary loopback bridge and verified absent in 15 image-API mgets with an
existing-image positive control. The bridge was removed before submission.
By 939 seconds all 3,000 preparation, storage and queued requests and 600
distinct filename Description PUTs had returned 200, with no captured
upload-stage errors or guard blocks. At that point 2,847 attempts were complete
and 153 processing. The collector was removed because count requests were
repeatedly failing 413; the app's upload work was **not** stopped. A later
passive store snapshot showed 3,000 complete with no pending follow-ups or
attention. No precise overall completion time was captured after cleanup.
Independent post-completion mgets returned all 3,000 exact identities: all
600 filename Descriptions and all 2,400 embedded Descriptions matched their
fixture values exactly. The final descriptor occupied 1,183,174 bytes by
the local accounting method; no batch or descriptor persistence issue was
reported. The first 908 `other` fetch errors were not classified; the later
1,262 were browser `AbortError`s (1,260 image-count and two other routes).
Browser aborts do not establish cancellation upstream. The 3,000-file data
result passed in this single local run despite the broken Upload browsing UI;
it is not a general capacity or production guarantee.

## Preparation Failure: Confirmed Messaging Gap

The previous agent reported two preparation 502 responses in a 500-file run.
A separate one-file control returned a synthetic 502 to the app before the
preparation request reached the loader. The fresh file was absent from both
loader and image API before submission, with a positive existing-image control.
No storage request was sent. The app retained `uncertain`, stage `preparation`,
HTTP 502 and a status ID computed from the file, and Activity offered `1 not
confirmed` and `Check again` without saying which stage failed.

`Check again` issued one loader-status read and one image read, both 404, and
returned to the same generic warning. Internally the message became `Upload
status is missing or expired. This does not prove the upload failed.` There
was no repeat preparation, transfer or metadata PUT. The synthetic control
proves no bytes were sent in this instance; a real 502 does not establish
whether the server saw the preparation. The point is to explain the stage and
limits of the check, not to assert a real uncertain operation failed or offer
an automatic retry.

The [preparation command](../../src/lib/upload-commands.ts#L115) hashes before
requesting a signed target; [Activity checkability](../../src/lib/activity-view.ts#L77)
uses the presence of that hash and phase, not the submission stage. The
pre-overhaul UI also offered a check based on ID and phase, so this is a
confirmed existing gap, not established as a new regression.

## Held Transfer: Confirmed Existing Queue Risk

Two fresh captioned images were absent from loader and image API before
submission. A page-local control allowed the first storage PUT to return
HTTP 200, then held that response from the app. At 20.2 seconds held, the
first attempt remained `transferring`, the second remained `waiting`, and
only one preparation and one storage PUT had occurred. Activity said
`Uploading 0 of 2` and offered `Stop transfer`. The control is a held response,
not a naturally stalled network; the actual storage response had already arrived.

At 29.8 seconds, clicking `Stop transfer` aborted the held app-side request.
The first attempt became uncertain; the second was prepared, transferred and
completed. The capture had exactly two preparations, two storage PUTs and
one queued notification, with no replay. Independent reads returned both
images with the original embedded Description, including the stopped first
image. The owned wrapper and timer were removed. This is one controlled local
witness, not evidence of the cause of the earlier interrupted 370-file batch.

[Storage writes](../../src/lib/upload-commands.ts#L81) have no independent
timeout and [transferNext](../../src/stores/upload-jobs-store.ts#L263) awaits
each file serially; both behaviors predate the six commits. A held transfer can
therefore hold later files until it settles or is stopped. Do not add a timeout
or automatic retry without a safety design: an abort or lost response does not
prove that storage did not accept the file. The existing
[store test](../../src/stores/upload-jobs-store.test.ts#L112) covers the stop
and queue-continuation contract at the mocked command boundary.

## Open Checks

- The reported 370-file batch and its 343 missing Descriptions have not been
  tied conclusively to an interruption or to these commits. Historical 3,000-file
  evidence predates later accepted-observation repairs; do not treat it as a
  current reproduction.

## Fixing-Agent Priorities

- Preserve the distinction between image availability and an unconfirmed
  transfer, including the recent-success projection; never resend uncertain
  bytes automatically.
- Make stopped/reloaded follow-up wording match the actual ownership and
  read-only recovery boundary.
- Make progress distinguish successful work from failed or uncertain attempts,
  and explain transfer, processing and metadata where the data supports it.
- Provide a scalable way to inspect and selectively acknowledge all affected
  files after a large interruption, including what can and cannot be checked.
- Address large batch/other-upload count failures and the misleading repeated
  sign-in warning without treating failure as an empty result. Do not naively
  sum counts from split exclusion sets, which overlap, or weaken API/error
  semantics to hide the 413.
- Clarify preparation-stage uncertainty and the scope of `Check again`; retain
  uncertainty when a real preparation response may have been lost.
- Stabilize expanded progress-bar geometry as a lower-priority visual repair.