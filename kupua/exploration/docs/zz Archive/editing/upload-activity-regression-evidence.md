# Upload Activity: Regression Evidence

> **Archived, 8 December 2026.** This is a historical evidence ledger, not an
> active fixing plan. The Activity regressions, preparation messaging, progress
> geometry, bounded large-batch read repair and unsent Description authority
> race were addressed. Signed transfers can also release the queue after verified
> image visibility; this is not a general timeout for every stalled transfer.
> Remaining recorded bugs include [GRID-036](../../bug-backlog.md#grid-036),
> [GRID-037](../../bug-backlog.md#grid-037) and [KUP-060](../../bug-backlog.md#kup-060).
> Older findings and proposed priorities below describe the state at the time,
> not necessarily the current implementation. See the [backlog](../../bug-backlog.md)
> for current dispositions.

## Disposable-Local Follow-Up: 7 December

The browser used the signed path and local Grid. After a cache-bypassing
reload, the served Upload store matched `bcf52e3bc`; the checkout has the same
Kupua source but a sibling commit with additional documentation. The local
Grid process connected to Docker Elasticsearch on port 9200. These are bounded
functional observations, not production-incidence or throughput claims.

### Filename Descriptions Not Sent

A fresh 120-JPEG batch used unique, absent hashes, 24 embedded Descriptions
and one preset label. Its files totaled 3.2 MB, so it exercises file count,
not representative large-file transfer. All 120 preparations, storage PUTs,
queued notifications and label writes returned 200 exactly once. Of the 96
filename Description writes expected, 92 were sent and returned 200; four were
never sent. All 120 exact images and labels were independently readable.

The four missing Descriptions belonged to synthetic files 004, 044, 077 and
107. Both the metadata service and image API lacked their Descriptions;
Activity accurately showed `4 Description not saved`. The actual contextual
metadata editor recorded each as `not-started`, blocked because data was
unavailable. No captured write returned an error. The collector did not record
individual reads in this run, so baseline 404s in local logs cannot establish
which follow-up read failed. A fresh 40-file control with read telemetry did
not reproduce the issue: 40 preparations, PUTs, queued notifications and
labels, and all 32 expected filename Description writes, returned 200 once;
all 40 images and metadata matched independent reads. The smallest observed
natural witness remains the 120-file batch. No uncertain upload was retried.

#### Authority Follow-Up

A fresh 200-file local repeat with preset labels reproduced seven unsent
Descriptions. All preparations, PUTs, queued notifications and labels
returned 200; only 153 of 160 expected Description PUTs were sent. Source
logpoints identified the final edit-grant check as the blocker for all seven,
after successful image and metadata reads. The earlier 120-file run did not
capture that gate, so this identifies the reproduced failure, not every
historical missing Description.

An initial fix retaining an identical known grant reduced the next 200-file
repeat to two blocked Descriptions. Both had valid preflight grants that had
not yet been recorded as current authority. The final change records an
already-admitted edit overlay before concurrent readback, retains only an
identical grant across a stale projection, and distinguishes an internally
withheld overlay from a server denial. Failing-first regressions cover that
admission path and unchanged, withdrawn, changed and later-withdrawn grants.

After reloading the served build, a fresh 200-file repeat sent all 160 expected
Description PUTs and all 200 label writes once, alongside 200 preparations,
PUTs and queued notifications; all returned 200. There were no failed grant
checks or attention notices. Independent reads found all 200 exact images and
all expected Descriptions and labels in the metadata source. Four indexed
Descriptions were initially missing despite correct source values; this is the
separate projection limitation below, not an unsent write. The files totaled
about 5.3 MB, so this is a count/coordination stress check, not a large-byte
transfer comparison. No uncertain upload was retried.

The full E2E run then exposed a separate regression in the existing Upload/Form
journey: an archive action lost its paid-image notice in Details. The same
assertion failed in isolation and passed unchanged after excluding archive and
collection actions from the new edit-grant registration. On that final build,
another fresh 200-file repeat again sent 200 preparations, PUTs, queued
notifications and labels, plus all 160 expected Description PUTs, exactly once
and all 200. All source Descriptions and labels matched; four indexed
Descriptions remained absent on an independent read 583-599 seconds after the
source modification timestamps. No grant checks failed and the batch showed
no attention notices. The seven earlier
unsent Descriptions remained missing and flagged after reload; they were not
automatically replayed. The causes of these four index omissions were not
isolated; the equal-timestamp cases below are related observations, not proof
that these four share the same cause.

The final build and all 4,400 unit tests passed. The uninterrupted full E2E
run with retries disabled finished with 602 passed and four failures: a mobile
detail zoom-reset assertion, two Justified density test timeouts, and a
Justified seek test whose `page.evaluate` promise was garbage-collected. The
Upload/Form case that had failed before the archive/collection narrowing passed
in the full run. All four later failures passed unchanged in isolated runs
without retries. A subsequent full run with three workers and retries disabled
passed all 606 cases in 11.0 minutes. The causes of the earlier failures and
their relationship to this fix remain unproven.

#### Cold Review Repairs

A cold review found two additional authority cases. A newer accepted preflight
with no edits link could be excluded without recording the denial, allowing an
older in-flight Description command to attempt its PUT. A collection-filtered
copy of an internally withheld overlay could also lose its marker and falsely
revoke an identical grant. Both were reproduced with failing-first tests and
repaired; the same-link controls continue to send, while current denials block.

A follow-up review found that an accepted current read can be copied solely to
preserve confirmed collection membership. Treating that copy as a rejected read
could again miss a current denial. The store now accepts only non-unavailable
copies with the same read sequence. Controls cover matching and denied links,
stale collection membership, older or omitted reads, deletion and temporary
unavailability. Archive, collection and label action ownership remains separate.

The final narrow GPT-6.2 Sol review found no further actionable issue. After
the repairs, all 4,410 unit tests and the build passed. The full E2E run with
three workers and retries disabled finished 605/606 in 11.8 minutes: a
Justified-indexed case failed because a `page.evaluate` promise was
garbage-collected. The same unchanged case passed alone without retries; the
full run was not a pass.

On the review-repaired build, a fresh 200-file local batch sent 200
preparations, storage PUTs, queued notifications and label writes, and all 160
expected filename Description PUTs, each exactly once and all with HTTP 200.
All 200 attempts completed without attention. Independent source reads found
all 160 filename Descriptions and 200 labels, with all 40 embedded descriptions
left unchanged. The image API returned all 200 images and all 40 embedded
Descriptions, but two filename Descriptions were not reflected on the
immediate index read. A later check still found them missing from the image API
while both were present in the metadata source. This is separate from the
unsent-write defect. No uncertain writes were replayed.

#### Equal-Timestamp Indexing Experiment

For those two synthetic images, the retained local Kinesis stream contained
two user-metadata snapshots each: first a label-only snapshot, then a snapshot
with both the label and the correct Description. Each pair had exactly the
same edits `lastModified`. The stream arrival timestamps matched Thrall's local
logs; for each image, the first update completed before the second began. Both
updates logged successful Elasticsearch requests, and the indexed user-metadata
timestamps matched the colliding timestamps while the Descriptions were absent.
The LocalStack arrival clock differed from the application clock, so the two
clock values were not subtracted.

A deterministic control used the production Painless script fragments against
synthetic documents in a temporary index on verified local Docker Elasticsearch.
With label-only then complete snapshots at equal timestamps, the Description
was absent. Giving the complete snapshot a timestamp one millisecond newer
preserved it; delivering an older label-only snapshot after a newer complete
one also preserved it. With equal timestamps and the complete snapshot first,
the Description likewise remained. The temporary index was removed. Together,
the event contents, processing order and control establish the equal-timestamp
rejection as the cause for these two local failures. They do not establish the
cause or incidence of unrelated historical failures. No existing image or
metadata was changed by this experiment.

### Acknowledged Descriptions Missing From The Index

In that same 120-file batch, two other images each received one successful
label POST and one successful Description PUT. The metadata service retained
the expected Descriptions, but the image API and raw local Elasticsearch did
not, including roughly 12 minutes later. Upload Form rendered one as an
editable blank Description, while its follow-up showed no attention. These two
are separate from the four never-sent Descriptions above.

For each image, local Thrall logs show two user-metadata events with exactly
the same `lastModified` timestamp. DynamoDB writes stamp the current time, and
[Thrall's update](../../../../../thrall/app/lib/elasticsearch/ElasticSearch.scala)
accepts only a strictly later timestamp. This fits the observed divergence,
but the event payloads were not captured, so equal-version rejection is a
strong hypothesis rather than a proven ordering. The same-millisecond risk was
already inferred in [the editing plan](editing-supersede-plan.md); this run is
a concrete local witness, not a new claim about production incidence.

### Recovery And Browser Ownership Controls

- Healthy four-file signed batch, with a preparation reply held while
  navigating away and back: four preparations, PUTs, queued notifications and
  labels, plus two filename Description writes, all 200. Independent reads
  matched both embedded and both filename Descriptions and all labels.
- A controlled lost PUT reply advanced the waiting file after exact-image
  visibility. Each file had one prepare and PUT; the recovered file sent zero
  queued notifications, the other sent one. Both sent one Description and one
  label write. While the recovered Description reply was held, the batch was
  not a `Just uploaded` row; after release it completed without attention.
- With recovered metadata explicitly journaled as `unsent` and its preflight
  read held, same-tab reload dispatched no metadata. Activity nevertheless said
  `Description not confirmed`, without distinguishing the known-unsent write.
  Its image remained available and the Description absent. The other file's
  exact pre-reload write counts were not retained.
- A separate fresh control held a real Description PUT 200 after dispatch.
  Browser-side metadata command timeouts were deliberately extended to keep
  the race bounded. An opener-created tab copied the descriptor and journal,
  shared authentication and localStorage, then discarded the copied journal
  without writes while the original gate remained held. SessionStorage was a
  copy, not shared thereafter. At original-tab reload, `pagehide` confirmed
  the reply was still held and its signal un-aborted; the reload sent no
  writes. Per file: one prepare and PUT, queued zero/one, Description one/one,
  labels zero. Both source Descriptions matched; Activity reported the held
  acknowledgement as not confirmed.
- A pre-existing exact-byte duplicate did not trigger visibility recovery;
  its successor remained waiting until the real reply was released. Synthetic
  404 and 503 visibility reads likewise did not advance the queue. Releasing a
  normal PUT acknowledgement while a real visibility read was held aborted the
  read and did not mark the upload recovered. Each control used one PUT per
  file. Delayed queued notifications produced the separately known GRID-024 400.
- A three-file batch with synthetic pre-dispatch 422 and 502 prepare responses
  produced one complete, one failed and one uncertain attempt. Only the
  completed file reached the backend: one prepare, PUT, queued notification and
  Description write. Per-file dismissal removed the failed notice while the
  uncertain notice remained; dismissal sent no writes.
- The retained 3,000-image batch loaded under Uploaded, Taken on and descending
  Filename sorts. Synthetic section jumps produced a 200-image boundary window
  with zero membership mismatches and returned to the batch start. A native
  click on the offscreen other-section jump did not become interactive, so the
  jump evidence is programmatic. The direct upload path was not configured and
  was not tested.

### Local Interruption And Invalid Controls

Two fresh files had one prepare, PUT and queued notification each, all 200,
but stayed queued and unavailable during the bounded observation. Their
checks were stopped and neither file was resent. After the operator restarted
local Grid, both were independently readable and completed. Local emulator
logs show a 3,036-second gap in successful SQS ReceiveMessage calls ending at
the restart; other local operations continued. No explicit credential error
was found. The pre-restart loader log was replaced, so neither the root cause
nor whether this workload exposed it is established.

One earlier held-metadata control exceeded the client's timeout and produced
an injected `Description not confirmed` warning; it is not evidence that a
lost PUT reply alone produces a warning. Another sent-reply attempt reloaded
after the metadata timeout and does not establish the intended race. The
120-file collector's failsafe fired only after all attempts and follow-ups had
already settled; it did not interrupt the captured run. All owned holds,
collectors and temporary bridges were removed. Existing GRID-036 is not a new
finding from these runs.

## Repair Handoff

- Scala follow-up: the disposable-local proxy returned 200 at 102,399 bytes
  and 413 at 102,401 for the same query with different JSON whitespace. The
  API-origin browser control was inconclusive (403 for both). A raw Play action
  test independently reproduced 413 for 3,000 exclusions before the fix, then
  verified exact counts, ordered results, windows, ranks, keys and profiles
  against disposable Elasticsearch. Only the six ordered-read actions now
  accept up to 192 KiB; aggregations retain the old cutoff. Existing query
  construction needed no change. A later read-only pass through the running
  local app received 200 for the retained batch's 147,076-byte exclusion count.
  Reload showed 3,000 current and 1,929 other matches without section errors;
  the lower-section jump loaded 100 results on each side of the boundary,
  with no membership mismatch. This did not test arbitrary batch sizes.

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
  that [combined rank](../../../../src/dal/upload-page-reader.ts#L94) used zero as
  the upper-section prefix when the batch count failed. Rank and absolute seek
  now reject that unknown boundary; independently readable pages remain admitted.
  Requests above the revised byte budget can still be issued as membership changes;
  the inline state removes warning churn, not that network work. Full support
  beyond that budget would need a different API contract preserving ordered
  pages, counts and ranks.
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
but was not proven to be the same subset. See the [earlier evidence ledger](2026-12-consolidation/editing-performance-evidence.md#matched-large-file-upload-comparison-2-december).

## Confirmed Regressions

**Status: DONE.** The four Activity regressions below were repaired; the
observations and references describe the pre-repair behavior.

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
The new [Activity projection](../../../../src/lib/activity-view.ts#L60) derives
attention from phase and follow-up issues; [clean upload detection](../../../../src/lib/just-uploaded.ts#L22)
does not distinguish an uncertain submission from an accepted one. The
[observation owner](../../../../src/stores/upload-jobs-store.ts#L358) deliberately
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
checks were stopped. The current [paused message](../../../../src/components/ActivityMenu.tsx#L147)
does not account for the [owner check](../../../../src/stores/upload-jobs-store.ts#L361):
reload destroys live follow-up authority, and [recovery](../../../../src/stores/upload-jobs-store.ts#L484)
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

The new [summary](../../../../src/lib/activity-view.ts#L143) and [progress row](../../../../src/lib/activity-view.ts#L263)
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
each active or undismissed attempt. The new [projection caps names at ten](../../../../src/lib/activity-view.ts#L13),
and the [disclosure](../../../../src/components/ActivityMenu.tsx#L123) only reports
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

**Status: DONE within the revised request budget.** The repair handoff above
records the remaining limits for larger request shapes.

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

[UploadPageReader bounds](../../../../src/dal/upload-page-reader.ts#L25) reports a
failed count as zero and uses sign-in wording for any rejected other-section
count. [Request construction](../../../../src/dal/grid-api-search-adapter.ts#L138)
embeds batch IDs or individual `-id:` exclusions in the request. The
[warning hook](../../../../src/components/UploadSections.tsx#L18) and section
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
new-submission [navigation](../../../../src/components/UploadActivity.tsx#L97) and
[batch-follow path](../../../../src/hooks/useUrlSearchSync.ts#L196) were unchanged
in the six-commit diff. Do not call scrolling a regression on this evidence.

## Minor: Expanded Progress Bar Twitch

**Status: DONE.** The repair handoff above records the geometry check.

During the active 3,000-file run, the operator observed progress bars in the
expanded Activity UI twitching. This is a reported visual issue; its cause
and exact geometry have not yet been established. The expanded bar and its
count share a [flex row](../../../../src/components/ActivityMenu.tsx#L135), with
[flexible widths](../../../../src/index.css#L43). A foreground `ResizeObserver`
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
loopback at a later check. The project has an [earlier local API DNS hosts-file mitigation](../../../experiments/es-transport/earlier-e2e-perf-failures.md#local-api-dns-failure-and-retained-mitigation),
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

**Status: DONE.** Activity now distinguishes preparation-stage uncertainty;
the original observation below remains historical evidence.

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

The [preparation command](../../../../src/lib/upload-commands.ts#L115) hashes before
requesting a signed target; [Activity checkability](../../../../src/lib/activity-view.ts#L77)
uses the presence of that hash and phase, not the submission stage. The
pre-overhaul UI also offered a check based on ID and phase, so this is a
confirmed existing gap, not established as a new regression.

## Held Transfer: Confirmed Existing Queue Risk

**Status: DONE for the verified-image lost-reply case.** Signed transfers can
release the queue after a previously missing image becomes verifiably available;
normal live metadata follow-ups are retained. This does not release every stalled
transfer, including direct uploads or cases without qualifying visibility.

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

[Storage writes](../../../../src/lib/upload-commands.ts#L81) have no independent
timeout and [transferNext](../../../../src/stores/upload-jobs-store.ts#L263) awaits
each file serially; both behaviors predate the six commits. A held transfer can
therefore hold later files until it settles or is stopped. Do not add a timeout
or automatic retry without a safety design: an abort or lost response does not
prove that storage did not accept the file. The existing
[store test](../../../../src/stores/upload-jobs-store.test.ts#L112) covers the stop
and queue-continuation contract at the mocked command boundary.

## Open Checks

**Historical.** The lost-reply recovery described above has since been
implemented; the broader deadline policy below was not selected.

- No automatic stall policy selected. The [loopback probe](#stall-policy-probe)
  distinguished body progress from acknowledgement wait, but ruled out a
  drop-in switch to XHR because it follows redirects with the file body.
  Manual stop is an escape hatch, not a requirement for batch progress.
  See the [Kahuna comparison and candidate](#kahuna-and-automatic-queue-release).
- The reported 370-file batch and its 343 missing Descriptions have not been
  tied conclusively to an interruption or to these commits. Historical 3,000-file
  evidence predates later accepted-observation repairs; do not treat it as a
  current reproduction.

### Stall Policy Probe

An isolated Chromium probe used synthetic 32 MiB bodies and loopback HTTP
sinks modelling the same-origin loader POST and cross-origin storage PUT.
It did not use Grid services, credentials or signed targets. For each method,
one slow transfer completed in 3.5-3.7 seconds despite a 1.25-second experimental
idle timer, because its byte-progress events kept updating. Pausing the sink
near 1 MiB triggered the body-idle path without completing the body. Browser
progress had already reported 4.4-5.1 MiB: it is not proof of server receipt.
With all 32 MiB read and the response withheld, the browser instead reached
the acknowledgement-wait path. These single runs establish neither a useful
production timeout nor behavior on real proxies, storage or slow connections.

In a separate 307 control, the current `fetch` redirect policy refused both
requests without sending bytes to the redirect target. XHR followed both and
sent the full synthetic body again. Detecting a different response URL would
come too late. Do not replace the existing transport with XHR to get progress.
The existing store test owns the manual queue-continuation and no-replay
contract; the loopback probe did not exercise the Kupua queue itself.

### Fetch Stream Progress Control

A separate Chromium loopback test kept `redirect: "error"` and counted how
many bytes Fetch pulled from a streamed request body. With a paced HTTP/2
receiver, a same-origin POST and a cross-origin PUT both sent 16 MiB and
received 200. Pulls continued for roughly 3.2-3.3 seconds. But for both methods,
Fetch pulled and closed the full 64 KiB stream in two distinct controls:
the receiver application read zero bytes, or it read all 64 KiB and withheld
the response. Both ended at the probe deadline. Stream completion cannot tell
Kupua which occurred. The counters describe different layers; zero application
reads does not mean zero bytes reached the receiver's network buffers.

Both streamed methods refused a 307 without reaching the redirect destination.
A regular File-body control worked over HTTP/1.1; Chromium rejected the streamed
POST before sending any bytes over that connection. The cross-origin HTTP/2 PUT
used preflight, and the streamed requests did not send `Content-Length`. These
are synthetic unsigned requests; no real signed-storage compatibility claim
follows. The [loader status](../../../../../image-loader/app/model/UploadStatus.scala#L20)
reports milestones, not received byte counts. No product policy was selected
and no GRID issue is warranted by the progress probe alone. The separately
reproduced pending-object collision belongs to [GRID-036](../../bug-backlog.md#grid-036).

### Kahuna and Automatic Queue Release

[Kahuna creates jobs eagerly](../../../../../kahuna/public/js/upload/manager.js#L16):
the signed path hashes and prepares the selection, then starts individual PUTs;
the direct path starts individual loader POSTs. Neither sets a per-transfer
deadline in the upload code. Its bounded queue is for
[status polls after submission](../../../../../kahuna/public/js/upload/jobs/upload-jobs.js#L63),
not byte requests. A hung request need not gate the next Kahuna job, but eager
dispatch does not guarantee progress if the transport's available slots all
hang. Increasing Kupua's concurrency alone has the same limitation and changes
load on healthy uploads.

Prefer testing a queue deadline on the existing Fetch transfer rather than
copying eager dispatch. While another file is waiting, a dispatched byte request
would get a generous allowance based on file size, with room for the response.
This is a maximum time the request can hold the queue, not a detected stall.
After expiry, abort and wait for local settlement, retain any known status ID and
record an uncertain outcome unless already acknowledged. Continue with the next
file without resending the first or sending a queued notification for an
unacknowledged PUT. Keep redirect refusal and the existing credential policy.

Before selecting a deadline, establish the minimum healthy transfer speed to
support and allow for server response time; a genuinely slower transfer could
otherwise be interrupted. Prove the policy using the existing stop-and-continue
store case extended with a fake clock, plus slow-success, held-body and held-receipt
controls for each Fetch transport. No cutoff or transport change was adopted.

### Disposable-Local Two-Lane Experiment

Two bounded browser trials used the running signed transport, synthetic JPEGs
with fresh distinct hashes and an allowlist limited to the local app and storage
origins. The trials invoked the existing upload commands independently, not a
changed scheduler. No guard blocks occurred, and the browser wrapper was
removed. There was no automatic follow-up metadata or replay.

- **Distinct filenames, held acknowledgement:** the first storage PUT returned
  200 to the probe, which withheld the response from its upload command. The
  second file reached indexed visibility while the first command was still
  waiting. The probe then released the first response, and both submissions
  were accepted. Each file used one prepare, one PUT and one queued notification.
  This proves an independent file can progress, not a general speed gain or an
  automatic policy for a real network stall.
- **Same filename, different bytes:** both fresh IDs were absent before dispatch.
  Both signed requests targeted the same pending object path. The probe admitted
  both PUTs together; both returned 200 and both submissions were accepted, but
  only one of the two IDs reached indexed visibility within the 21-second
  observation window. The visible image also passed an independent image read.
  The other outcome is unconfirmed, not proof it can never arrive. This is
  enough to reject unqualified same-name overlap in a two-lane design. The
  [loader](../../../../../image-loader/app/lib/ImageLoaderStore.scala#L35) uses
  uploader/filename for both pending-key paths; the direct path was not run
  in this browser, and cross-tab or backend isolation was not established.

Identical-byte duplicates were not intentionally sent twice. Signed uploads
already hash before preparation, but canonical deduplication is not evidence
that the client skips duplicate writes; direct POST does not hash upfront in
the client. No scheduler change was made.

### Shared Upload Budget Control

An isolated Chromium control sent ordinary Fetch bodies through one loopback
receiver with a shared read budget (one 64 KiB read per 15 ms tick, rotated
among available requests). This models contention; it is not a Grid throughput
measurement. With two healthy 4 MiB files, serial / concurrent / concurrent /
serial runs put the first acknowledgement at 1.04 s serial versus 2.06-2.07 s
concurrent, while both acknowledgements arrived at about 2.08 s either way.
With a 4 MiB first file and a 256 KiB second file, one run per policy put the
small acknowledgement at 1.10 s serial versus 0.13 s concurrent, and the first
at 1.04 s versus 1.10 s. The small file moved ahead by sharing the same budget;
its success did not indicate the healthy first file had stalled.

When the receiver read all of the first 1 MiB but withheld its response, the
serial control issued no second request before the 2.4 s fixture cutoff; the
concurrent control acknowledged the second file at 0.11 s. Both controls sent
the first file once, and the concurrent control sent the second once. This
isolates the benefit without establishing a useful production trigger, cutoff
or rate. Combined with GRID-036, it does not justify enabling an unconditional
second lane or aborting an earlier request based on the smaller one's success.

### Positive Read While Transfer Acknowledgement Is Held

One disposable-local signed batch used the real Kupua jobs store with two
fresh, distinct filenames and hashes. Both IDs were absent from loader and
media-api before submission. A page-local wrapper held the first request at
two different points, without changing the app's serial scheduling:

- Before dispatch: loader `PREPARED`, exact image missing, zero storage PUTs,
  next file waiting.
- After the actual storage PUT returned 200 to the wrapper but before its
  response reached Kupua: loader `COMPLETED`, exact image readable and searchable,
  first attempt still `transferring`, next file still waiting with zero PUTs,
  and no queued notification for the first.

The probe then invoked the existing Stop transfer action as a surrogate for
releasing the queue. The first attempt remained uncertain and the second
completed. Each file had exactly one prepare and storage PUT; only the second
sent a queued notification. No Description or other metadata writes were
observed during the capture. The wrapper and its deadline were removed; no
request escaped the local guard.

This is a positive witness for an exact-image read on the signed path, not
proof of a natural stall, a transfer receipt, or which concurrent attempt
produced an image with the same hash. A missing read still cannot distinguish
a slow transfer, no delivery and indexing lag. Direct uploads do not expose
the ID upfront in Kupua. Before selecting automatic release, verify that an
already-existing image cannot trigger it and that a release preserves uncertainty,
read-only recovery, and existing follow-up ownership. No policy was added.

#### Same-Hash Attribution Controls

Two later signed-path controls used fresh synthetic bytes and different
filenames for attempts sharing the same hash. Each fresh hash started absent
from the loader and library; no second storage PUT was dispatched.

- **Image already existed:** the first attempt completed and became searchable.
  The second attempt prepared the same hash, then waited at an injected
  before-PUT gate. The library still found the image, while the shared loader
  status now read `PREPARED`. Visibility alone does not prove the new attempt
  sent any bytes.
- **Earlier attempt completed after the second prepared:** both attempts
  prepared and were held before their PUTs, with shared status `PREPARED` and
  no searchable image. Releasing only the first PUT made the shared status
  `COMPLETED` and the exact image searchable while the second was still held.
  Storage PUT counts were one and zero respectively. So even a fresh absence
  check followed by `COMPLETED` plus visibility cannot identify the attempt
  responsible when identical content is submitted concurrently.

The first control was repeated with a fresh fixture after the original probe
guard blocked the exact-ID count; the invalid run is not evidence. Both valid
controls restored the page's Fetch wrapper and sent no request outside the
local guard. No product behavior changed. A positive read can establish that
the image is usable; treating it as a receipt for this file, its filename or
its follow-up metadata would require evidence tied to the individual attempt.

#### Acknowledged Same-Hash Duplicate

In a separate disposable-local signed command trial, a fresh exact hash had
zero library matches. The seed upload produced one searchable image with the
seed filename. A second upload of identical bytes under a different filename
was accepted and reached `COMPLETED`; both attempts returned the same canonical
ID and each issued one prepare, PUT and queued notification. The library still
returned one image and its original filename. Neither command ran automatic
metadata follow-ups; the image had no Description before or after the duplicate.
No request escaped the local guard. This shows canonical deduplication does not
prevent duplicate transfer and an accepted duplicate did not rename the image
in this trial. The jobs store records the signed hash before transfer but owns
follow-up permissions and presets per attempt. Reusing a known image could meet
the availability goal without proving receipt, but deciding what to do with
the new attempt's requested metadata is a separate product choice. No runtime
change or direct-upload parity claim was made.

## Fixing-Agent Priorities

**Historical.** These priorities are addressed within the limits in the repair
handoff and archive note; they are not an active task list.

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