# Editing Gap Closure: Workplan

Preserve correctness, not a particular queue or read strategy. A replacement
must keep exact recipients, current authority, safe merges and unrelated data,
honest partial outcomes, and no replay of uncertain writes. A faster incorrect
save is not a win.

Close avoidable gaps in Kupua's editing startup and bulk completion without
changing who gets edited, what survives, or when the user can safely take the
next action. Use Search label add as a diagnostic, not as a constraint on the
solution. Preserve Upload Form behavior, overlapping edits, session and
permission checks, and uncertainty handling. Measure first write, last ACK,
settlement and independent correctness separately.

Current scope (22 December): client only. Existing local services and logs may
be used for diagnosis; do not change server code or settings. Any future backend
proposal requires separate approval and exceptional evidence. Distinguish
branch-only Kupua code from shared Grid code used by Kahuna. No commit or
deployment authorized.

## Upload: What We Learned

**Goal: after selecting 2-20 files, how soon can someone edit the first photo
and work with the whole submitted batch?** Include photos with embedded captions.
The chart measures the last automatic filename Description acknowledgement
(ACK). We optimised that narrower milestone without first showing that it
determined when users could get to work.

Loader completion, direct readability, Search visibility and an editable Form
are different events. In the [same-file traces][gates], Search followed the
direct read by 47/49 ms unthrottled but 2.518 s after a miss on Fast 4G. That
includes the retry wait, not a measured saving. The editor matched on its first
Search read in all three cases. [Faster status checks][ramp] sometimes found
completion earlier but could hit a direct-read 404 or a Search zero, cost more
requests and leave the last caption no earlier. A [slow extra check][peer]
can delay another file even with unchanged deadlines.

The [early-caption experiment][candidate] moved one affected file's ACK about
2.46 s earlier. Another file still finished last. Search still governed entry
into the submitted batch; no matched gain in editability was shown. The
[12 enabled reruns][repeats] verified all 1,154 indexed captions but split six
earlier and six later against historical Kupua on a different corpus. Even
40 files improved outside the 20-file cap. Neither those runs nor the historical
Kahuna dots isolate the change. **Retire the experiment, keep the evidence.**

## Must: Clean Up and Protect Existing Images

**22 December checkpoint:** The experiment is retired. Only the old receipt
reader and its regression tests remain. The mixed Form/Activity and restore
journeys passed against synthetic fixtures, not a seeded hosted Grid. The full
routine browser run had 610 passes, one skip and the same three label failures
previously reproduced on stock. All three passed in a targeted rerun after
correcting stale membership-read expectations and checking the hosted journey's
two explicit label submissions separately. Full units, E2E typecheck and
hosted build passed. The checklist below records the acceptance criteria.

1. Coordinate with the executing agent first. Inventory staged, unstaged and
   untracked work against HEAD. Separate experimental changes from correctness
   fixes and unrelated work, including the label/collection changes. Remove
   only owned experiment hunks, never reset files wholesale. Keep the ledger,
   original comparisons and reusable measurement tooling.
2. Remove the experimental build flag and its second caption path,
   including candidate-only admission, filename checks, editor preflight routing,
   receipt/persistence plumbing, tests and obsolete flags/docs. Trace from
   [wiring](../../src/main.tsx) through the [upload store](../../src/stores/upload-jobs-store.ts)
   and [editor](../../src/stores/metadata-editor-store.ts). Restore one normal
   follow-up path. Check previously saved experimental descriptors fail safely:
   no duplicate submission, erased uncertainty or false success on reload.
3. Review the **unconditional** changes separately. Prove each retained fix
   against stock with a focused failing-first witness. Keep useful coverage in
   the existing suites. Check the [command](../../src/lib/grid-commands.ts)
   preserves original, effective and stored override captions, refuses fresh
   deletion and merges unrelated fields safely. Do not silently change other
   `if-empty` callers or suppress intended preset labels. Record any unresolved
   baseline defect separately rather than keeping the experiment to mask it.
4. Verify a mixed batch: new captionless (one filename write), embedded caption
   (no write), existing image from another uploader with **empty embedded
   metadata and a saved caption override** (no write, exact override intact),
   recognised existing image with no caption (no automatic rename), soft-deleted
   and restored duplicates, and identical copies in one submission. Preserve
   `Already in Grid`, original uploader/date, deletion and restore controls,
   Activity and first-copy handling. Check actual Form and Activity treatment,
   not just final values. Cover slow/failed lookup separately from a real miss.
5. Preserve manual edits, current grants, Stop, session loss, rejected or lost
   responses, late processing, recheck, reload and copied-tab behaviour. No
   replay. Keep the [known cross-tab race][race] explicit: a read followed by
   whole-map replacement is not an atomic conditional write.
6. Run focused checks, full Kupua units and full routine E2E per repository
   directives; check build, diff and remaining experiment references. Report
   baseline failures separately. The earlier label failures reproduced on stock;
   the post-review full browser run had no final totals. Neither is a clean pass.
   Update existing owning docs and changelog for retained code changes.

## Should: Find the User-Visible Delay

**Current checkpoint:** The [64-row trial](editing-gap-closure-evidence.md#64-row-initial-window-trial)
cleared both timing targets in two initial two-file runs. The subsequent
[order-reversed comparison](editing-kupua-kahuna-comparisons.md#upload-first-edit-and-save)
found consistent first-edit and confirmation gains for 10 and 20 files, mixed
two-file timings and 15–19 extra requests at 10. Retain the change but do not
claim load parity. A [ten-file publication trace](editing-gap-closure-evidence.md#which-ten-photo-refreshes-actually-publish)
found useful upper updates alongside offscreen lower reads, not discarded
whole pages. Do not retain the after-focus cap trial: it can repeat work and
disturb scroll recovery. Preserve ordinary post-focus paging unless a smaller
change clears those gates. A [matched traffic pair](editing-gap-closure-evidence.md#ten-photo-app-traffic-kahuna-and-kupua)
points to superseded background position maps. Do not reuse page counts just
to start large keys reads sooner: that can exchange canceled counts for more
expensive work. Revisit map scheduling only with a measured net reduction
and unchanged user-driven seek and scrub behavior. The [100-file crossover and loader logs](editing-gap-closure-evidence.md#loader-log-correlation)
showed no consistent benefit from reverting and substantial variation inside
loader processing. Do not bypass Search or retune polling on this evidence.
The [combined lower count and page probe](editing-gap-closure-evidence.md#exact-lower-count-from-a-page)
removed one read in isolation, but the existing count overlapped submitted
Search. Retain current paging; no further client tuning from these traces.

Kahuna prepares the signed
batch together and starts jobs concurrently; each job can open from an image
read independently of recent uploads. Kupua prepares and transfers serially,
then checks visibility while later files transfer. A submitted row needs Search
membership, and saving still needs fresh edit authority and an owning merge.
If investigation resumes, rank these questions in order:

1. Does `My other uploads` delay the first usable submitted field? For small
   batches the first page overlaps the lower count, but the combined result can
   still wait for lower rows. The [two-file pilot](editing-gap-closure-evidence.md#hosted-first-manual-save-pilot)
   followed one field through save. A [controlled hold](editing-gap-closure-evidence.md#controlled-lower-page-delay)
   showed the lower page can gate editing. [Revision tracing and shorter reads](editing-gap-closure-evidence.md#which-submitted-revision-reaches-the-form)
   led to the smaller initial lower page trial rather than separate publication.
   Keep the full count, exclusions and normal continuation; check automatic
   extension does not simply move the same cost onto editing or scrolling.
2. How often does a Search miss delay an otherwise editable image? Neither
   ordinary trace missed. The throttled lead includes a retry, not proven savings.
3. Does serial preparation starve processing? The recorded request durations
   do not establish that. Avoid parallel transfers or more polling on this evidence.

Start with a short **read-only** comparison of hosted Kupua and Kahuna. Map how
each turns a selected file into an editable row and then a successful manual
save. Identify which waits are necessary, which overlap, and which are imposed
by the client. Use existing evidence first. No new implementation or broad
benchmark campaign. Return a ranked recommendation, including 'stop' if the
recoverable delay is too small.

1. **Before processing:** inspect the [serial transfer evidence][transfer].
   Preparation and queue notification took substantial time in one 20-file
   run; warm hashing did not. Check whether they actually starved the loader
   for the files determining readiness. Only then consider preparing one next
   file during transfer. Prior notification overlap did not improve availability.
   Preparation writes status; preserve per-file failures, signing lifetime,
   duplicate and same-name ordering. No bulk preparation or parallel PUTs by default.
2. **After processing:** distinguish loader work from waiting for the next
   check, time queued behind other files, by-ID 404, Search zero, and failed
   reads. Inspect whether serial status, image and count checks repeat work
   the Form already does. Prefer removing proven redundant work to adding polls.
   No ramp, retry sweep or concurrency increase on present evidence.
3. **At the Form:** check whether fetching the two sections, enrichment,
   caption confirmation or editor preflight still blocks useful interaction.
   A row that renders sooner but cannot save sooner is not the goal. Determine
   how often earlier direct data would actually help before considering May.

**Only if existing records cannot answer a decision-changing question:** seek
approval for a bounded comparison using the [guarded upload recorder][recorder],
verified hosted builds and disposable local Grid only. Start with matched 2-
and 10-file cohorts, reverse app order, fresh identities, same bytes apart from
identity markers, comparable foreground and network conditions. Add 20 files,
larger images or throttling only for a named unresolved question.

- From file selection, correlate the **same file** through transfer, observed
  completion, direct read, Search, submitted-row appearance, correct editable
  Description and confirmed save. Distinguish actual backend markers from first
  observations. Do not subtract unrelated batch maxima.
- Measure first usable row and whole-batch readiness separately. Require exact
  identity in the **submitted section**, visible correct value and enabled,
  writable field. Verify a real edit and exact peer-arrow recipients separately.
  An offscreen unmounted field is unobserved, not late or ready. A recent-upload
  row, spinner, ACK or Activity counter is not an editability witness.
- Compare app-only calls and IDs, other files' check delays, responsiveness,
  settlement and independent indexed **and owning** verification, including an
  untouched control. Stop on guard failure, uncertain writes or incorrect results.
  Agree a material user-facing gain and load budget before testing a change.
  Require repeatable improvement without delaying peers or hurting large batches;
  use a targeted large-batch guard only if the proposed path could affect it.

## May: Separate the Current Batch From Search

**Design question, not approval to build.** Could the active submitted batch
use verified images by ID while Search continues to serve `My other uploads`
and normal browsing? The operator knows no reason Search delay alone should
prevent editing a new, authorised upload. But a readable image can also be
deliberately excluded from Search. Establish which exclusions must still apply
and how to enforce them before exposing a row or allowing any edit.

- Decide per image, not per batch. The [signed lookup](../../src/lib/upload-commands.ts)
  races preparation and is cancelled at transfer. Unknown is not new. A prior
  404, hash-keyed loader status and matching filename cannot prove ownership
  against a concurrent identical upload. Keep uncertain cases conservative;
  one duplicate must not delay nine independent new images. Retain all Must rules.
- First assess reusing verified image data and existing bounded readers. Avoid
  a second cache, parallel editor, unbounded by-ID fetches or loading every
  image in a large batch. Trace the first actual save through preflight too:
  a Search-dependent save could merely move the wait from opening to saving.
- **Never show an image twice.** `My other uploads` must exclude every image
  represented in the selected batch, not just mounted rows or the latest batch.
  Apply the same ID exclusions to its count and pages. Test a new image entering
  Search after display, a duplicate already in the lower list, batch switching,
  restore and reload. No transient double row, wrong totals, gaps or lost focus.
  Preserve the [two-section reader](../../src/dal/upload-page-reader.ts) contract.
- Preserve filename order, supported sorts, scrolling, selection, drafts and
  position through late arrivals and reconciliation. Never replace fresher
  edits with stale Search data. Keep arrows tied to confirmed source values
  and exactly the eligible peers captured at click time, not later arrivals.
- No new user signals. Check what existing field spinners and Activity actually
  mean. Specify behaviour if Search is delayed, unavailable or never returns the
  image. Accepted uploads currently keep checking without a five-minute cutoff.
  Do not silently redefine completion, preset timing or recovery. Bring any
  necessary change back as a concrete user scenario for approval.

**Decision gate:** proceed only if Should identifies a material wait this design
can remove, the same access and duplicate protections are achievable, and a
smaller change cannot deliver the benefit. Otherwise leave the two sections alone.

[gates]: zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-caption-gates-2026-12-22
[ramp]: zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-fixed-status-ramp-2026-12-22
[peer]: zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-visibility-peer-delay-2026-12-22
[candidate]: zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-early-caption-candidate-2026-12-22
[repeats]: zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-chart-kupua-only-repeat-2026-12-22
[race]: zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#cross-tab-upload-description-ordering-1-december
[transfer]: zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#upload-transfer-stage-witness-1-december
[recorder]: browser-playbook/editing-comparisons-upload.md#reuse-the-upload-comparator

## Evidence to Start From

- [Campaign, startup trace](editing-gap-closure-evidence.md#label-startup-trace): first POST at 65/160 ms for natural ten-image runs and 417 ms at 500; first 100-ID grouped read took 337 ms in the latter. The owning read was causally on the path in a bounded hold test.
- [Dashboard](editing-kupua-kahuna-chart.html): First write dispatch is distinct from last ACK and exact readback. Kahuna's faster start is real; the evidence does not attribute its unrelated errors to that speed.
- Confirm by ID: `284bf4b8f7c5cdeed013489da1f68eea035c9057`, `8b4cfe77cf2ab9be4397042eb5989dc11f878ef1`, `59d8ced3b58006f35704c4a962c0c90f01cbabfa`. The existing helper is used for confirmation and a stale reread, not the initial grouped check. By-ID image and owning-label reads answer different questions.
- The campaign and its linked evidence ledger own the earlier run history. Use MCP for any further authorized browser work; do not open the VS Code embedded browser.

[Offline fixtures, diagnosis and reviewer notes](editing-gap-closure-evidence.md).
