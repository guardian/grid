# Editing Gap Closure: Evidence

Current direction is in the [workplan](editing-gap-closure-workplan.md). Matched app timings and the dashboard are in [Comparisons](editing-kupua-kahuna-comparisons.md). These diagnostics are not additional parity pairs.

## Hosted first manual save pilot

22 December 2026, one foreground Chrome DevTools MCP arm on disposable local
Grid, hosted Kupua `index-C3RUE1_C.js` (working tree based on `6de93a5e2`).
The [first-save recorder](browser-playbook/editing-comparisons-upload.md#hosted-first-manual-save)
selected two fresh captionless JPEGs and edited one submitted Description by
input and blur. No arrows. Milliseconds from synthetic selection:

| Submitted Search headers | Lower page headers | First correct writable field | Manual PUT ACK | Matching editor receipt |
| ---: | ---: | ---: | ---: | ---: |
| 2315 | 2967 | 3001 | 3113 | 3642 |

The lower page arrived 652 ms after submitted Search and 34 ms before the
field. This is a timing lead, not a saving: the trace does not isolate other
work or show what would happen without that wait. The peer had already ACKed
by commit. Both fields were not observed writable together; whole-batch
readiness is unknown. The isolated fixture, not this run, demonstrated that
the driver can save before the peer ACK.

Indexed and owning checks matched both images and the untouched control.
No guard trips; relay, guard and staging cleanup verified. No Kahuna comparison,
embedded captions or production incidence inference.

### Controlled lower-page delay

Same hosted two-file setup, fresh identities per arm. In the held arm only,
delay delivery of each batch-scoped `My other uploads` page after headers by
750 ms (751.5 ms observed). Counts, submitted reads, writes and verification
were not held. Times in ms from selection, rounded.

| Milestone | Natural | Held |
| --- | ---: | ---: |
| First submitted headers | 2292 | 2285 |
| Lower page excluding one file, headers / release | 2806 / 2806 | 2862 / 3614 |
| Lower page excluding two files, headers / release | 3347 / 3347 | 4095 / 4846 |
| First correct writable Description / commit | 3383 | 3646 |
| Manual PUT ACK / confirmed receipt | 3492 / 4024 | 3723 / 4251 |

The lower page can gate editing. Naturally the first field followed the
two-file release by 36 ms. Under hold it followed the one-file release by
32 ms and the save was confirmed before the two-file release. The 263 ms
readiness shift is not a savings estimate: different page revisions preceded
readiness. Neither held page aborted. Some overlapping reads reported status
zero; cause unknown. The peer ACK preceded both commits. Both arms passed
indexed and owning checks for both files and the unchanged control. No guard
trips or replay; hooks restored and owned tabs closed.

### Which submitted revision reaches the Form?

Repeated the two-file diagnostic with only the lower page excluding both files
held. Times in ms from selection. Page times are start / headers / release.

| Event | Natural | Selective hold |
| --- | ---: | ---: |
| One-file submitted headers | 2275 | 2299 |
| One-file lower count | 2259 / 2272 / 2272 | 2279 / 2292 / 2292 |
| One-file lower page | 2275 / 2700 / 2700 | 2304 / 2794 / 2794 |
| One-file group signal aborted | 2714 | 2810 |
| Two-file submitted headers | 2729 | 2834 |
| Two-file lower count | 2715 / 2728 / 2728 | 2811 / 2826 / 2826 |
| Two-file lower page | 2731 / 3142 / 3142 | 2834 / 3341 / 4094 |
| First submitted row / writable field | 3176 / 3177 | 4134 / 4136 |
| Manual PUT ACK / confirmed receipt | 3240 / 3771 | 4240 / 4770 |

In both arms the route already knew about both files while the first lower
page was pending. The first sampled buffer and submitted rows contained both
files. A one-file count appeared without a row; frame samples cannot exclude
a brief intervening store commit. This fits the [membership deferral](../../src/hooks/useUrlSearchSync.ts)
while loading. The field followed the two-file release by 35 / 42 ms. The
753 ms hold delayed publication, but the 959 ms difference includes natural
variation. Lower counts took 13-15 ms and overlapped submitted Search: merging
counts alone would not remove the 411-507 ms lower page waits. Both peers
had ACKed by commit. Both arms passed indexed and owning verification and
control checks. No replay or guard trips; hooks restored and owned tabs closed.

### Lower page size diagnostic

Four sequential local hosted reads kept the same lower scope and exclusions,
changing only length. Both pairs returned the requested counts and identical
ordered eight-hit prefixes. Times in ms; decode measured separately.

| Order | Headers, 8 / 198 | JSON decode, 8 / 198 |
| --- | ---: | ---: |
| 8 then 198 | 56.3 / 441.6 | 0.3 / 2.2 |
| 198 then 8 | 30.8 / 508.2 | 0.2 / 1.9 |

Approximate payloads were 73 KB versus 1.79 MB. This isolates a cheaper read,
not a faster manual save. Check automatic extension, counts, re-fetches and
scrolling before adopting a smaller first page. Probe removed, Form restored.

The forward extension threshold starts at 50 rows, so eight risks an immediate
refill. For a 64-row combined page with two submitted images, the same probe
returned identical ordered 62-hit prefixes across all four reads. Headers for
62 / 198 hits took 184.0 / 372.4 ms in that order and 160.0 / 470.6 ms with
order reversed. Decode took 0.6 / 2.1 and 0.6 / 2.0 ms respectively. Bodies
were 561,064 / 1,791,320 bytes. The probe was removed and the Form restored.

### 64-row initial window trial

Hosted Kupua, two fresh captionless JPEGs per arm, foreground 1355 x 915,
synthetic selection through a single manual Description save. Acceptance:
repeatable gains of at least 200 ms to both first correct editable field and
confirmed save, no additional automatic requests or IDs through settlement,
no regressions to peers, scrolling, correctness or recovery.

Excluded one attempted baseline: the app uploaded two files but the guard
saw no writes. The relay self-check did not prove mounted interception. No
manual edit or replay. Independent reads found both filename captions; the
control's pre-arm snapshot was unavailable. Subsequent baselines checked a
mounted fetch and real app read before selection and both Prepare requests.

| Build / arm | Lower lengths requested | First field (ms) | Manual ACK (ms) | Confirmed (ms) | App fetches |
| --- | --- | ---: | ---: | ---: | ---: |
| `index-C3RUE1_C.js` 1 | 199, 198 | 3422 | 3534 | 4068 | 54 |
| `index-C3RUE1_C.js` 2 | 199, 198 | 3797 | 3914 | 4443 | 53 |
| `index-C5b3l4U-.js` 1 | 63, 62 | 2954 | 3064 | 3597 | 54 |
| `index-C5b3l4U-.js` 2 | 63, 62 | 2833 | 2912 | 3463 | 54 |

For both baselines the first visible revision contained both files. The peer
had ACKed and mounted writable but was offscreen. No lower row was visible.
The one-file lower body was not observed; request lengths are not hit counts.
The extra fetch in arm 1 was an image GET. Each arm also loaded nine image
resources. Both uploads and the unchanged control passed indexed and owning
verification outside the timed window.

The two candidate runs followed the baselines, not interleaved. In run order
the first field improved by 468 / 964 ms and confirmed save by 471 / 980 ms.
Even the slower candidate beat the faster baseline by more than 200 ms at
both milestones. No refill before settlement. Both candidates matched the
54-fetch baseline, one repeat first-image GET above the 53-fetch baseline.
No new distinct IDs. Both candidate peers had ACKed and mounted writable but
were offscreen, as were the lower rows. Both files and controls verified.

After measurement, scrolling through the first refill requested and returned
136 lower hits excluding both submitted IDs. Count stayed at 7,887. Two
visible anchors moved 0 px; top and visible order restored without another
request. No duplicates, focus changes or writes observed on that traversal.

Retained traces placed the single variable request **after manual commit**,
before the owning read. Both candidates and baseline 1 made two successful
first-image GETs there; baseline 2 made one. No extra automatic upload work
was observed before commit. The initiator was recorded only as fetch, so
causation and strict request parity through settlement remain unproven.
Passive range tests also show that a viewport ending at index 15 can trigger
refill without scrolling; ending at 4 did not. The first refill limits the
window to 200 rows but still incurs section counts. These two-file results
do not establish performance for larger batches or embedded captions.

### Current versus stock: 100-file crossover

Four sequential 100-file hosted arms on the same disposable Grid, growing from
9,043 to 9,443 images. A = retained `index-C5b3l4U-.js`; B = clean `6de93a5e2`
`index-BZJqzuZR.js`, not a reconstruction of the historical chart environment.
Mounted bytes verified per arm; original bundle restored. Seconds from selection.

| Arm | Storage / queued ACK | Observed COMPLETED | Filename ACK / finish | Status / by-ID GETs | Indexed exact | One-minute load before / after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A1 | 8.293 / 8.311 | 26.285 | 26.466 / 26.995 | 282 / 606 | 27.771 | 6.59 / 9.89 |
| B1 | 8.050 / 8.072 | 34.132 | 34.304 / 34.824 | 354 / 626 | 35.657 | 11.38 / 16.72 |
| B2 | 10.928 / 10.961 | 31.931 | 32.107 / 32.625 | 331 / 612 | 34.396 | 12.75 / 18.50 |
| A2 | 9.220 / 9.250 | 30.708 | 32.814 / 33.334 | 303 / 618 | 34.186 | 13.63 / 16.39 |

All 400 indexed results verified, control unchanged, no pending writes. B2's
first sample had 99 exact. Current was 7.838 s earlier in the first pair and
0.707 s later in reverse order. No repeatable stock advantage. A2's last
caption target was readable by ID at 30.599 s, 2.215 s before ACK. Do not
attribute host variation to a particular process from load averages alone.

Browser selection / observed Activity finish (epoch ms) for log correlation:

| Arm | Selection | Finish |
| --- | ---: | ---: |
| A1 | 1797914940410 | 1797914967405 |
| B1 | 1797915023873 | 1797915058697 |
| B2 | 1797915104917 | 1797915137542 |
| A2 | 1797915196233 | 1797915229567 |
| Prior retained 300 | 1797913370306 | 1797913465393 |
| Prior retained 500 | 1797913513986 | 1797913670596 |

Selection is the guard wall clock just before dispatch. Finish adds the
rounded monotonic interval to the first Activity receipt. Setup and frame
sampling delays and browser-to-service clock offset were not independently measured.

### Loader log correlation

Local CET logs contained exactly the expected number of serial synthetic jobs
in each window. [Method](browser-playbook/editing-comparisons-setup.md#backend-logs-and-clock-correlation).
All values are ms. Span is first processing attempt to last logged success;
gaps are elapsed intervals between jobs, not necessarily idle CPU.

| Arm | Span | Processing sum | Between jobs | Per-job p50 / p95 |
| --- | ---: | ---: | ---: | ---: |
| A1 | 24899 | 22129 | 2770 | 202 / 318 |
| B1 | 32419 | 29173 | 3246 | 225 / 493 |
| B2 | 30091 | 26614 | 3477 | 227 / 452 |
| A2 | 30317 | 27496 | 2821 | 217 / 408 |
| Retained 300 | 91628 | 81925 | 9703 | 235 / 444 |
| Retained 500 | 154523 | 139032 | 15491 | 236 / 401 |

On the same current build, 5,367 of the 5,418 ms loader-span difference
between A1 and A2 occurred inside processing intervals. Earlier contiguous
300/500 groups at 02:31/02:32 CET spanned 77,067/129,362 ms; an earlier 500
group at 01:27 spanned 189,560 ms. Those groups lack browser mappings and
are provisional. The later 500 span alone exceeds the old 130.380 s chart
ACK. This supports substantial throughput variation, not attribution to any
specific host process or proof that client traffic cannot affect the loader.

Each job had one ordered set of [header and image processing markers](../../../image-loader/app/model/Uploader.scala)
and an [import end](../../../image-loader/app/controllers/ImageLoaderController.scala).
Summed changes in elapsed ms, not exclusive operation times:

| Interval | A2 minus A1 | Later minus provisional earlier 500 |
| --- | ---: | ---: |
| Headers read to image operations end | +1702 | +14771 |
| Image operations end to import end | +3505 | +6878 |
| Remaining processing intervals | +160 | +2474 |
| Total | +5367 | +24123 |

One A2 job spent 3,365 ms between image operations end and import end (A1
maximum 54 ms). That single stall dominates the 100-file difference in this
interval. The 500-file comparison instead places most additional time before
image operations end. These intervals include asynchronous work and scheduling;
they do not isolate one service, image operation or host process.

### First manual save crossover: loader context

Same order as the [first-edit comparison](editing-kupua-kahuna-comparisons.md#upload-first-edit-and-save).
All twelve selection-to-Activity windows contained exactly the expected number
of processing pairs. Times in ms; first success is the earliest loader marker
in the cohort, not proof of the edited image's readiness. Activity may precede
manual confirmation. No time was subtracted from the visible results.

| Window / files | Selection epoch | Activity finish epoch | First success | Span | p50 / p95 | One-minute load |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A / 2 | 1797916538556 | 1797916541882 | 700 | 604 | 229 / 354 | 10.82 |
| A / 10 | 1797916601092 | 1797916607472 | 443 | 2672 | 236 / 321 | 11.27 |
| A / 20 | 1797916630229 | 1797916638125 | 348 | 5281 | 243 / 317 | 12.81 |
| B / 2 | 1797916695749 | 1797916698721 | 337 | 482 | 220 / 241 | 11.61 |
| B / 10 | 1797916733760 | 1797916738029 | 388 | 2459 | 207 / 293 | 9.26 |
| B / 20 | 1797916760957 | 1797916768817 | 381 | 4999 | 216 / 282 | 13.72 |
| B / 20 | 1797916798660 | 1797916806561 | 375 | 5250 | 225 / 377 | 12.37 |
| B / 10 | 1797916836792 | 1797916841109 | 387 | 2341 | 201 / 276 | 12.88 |
| B / 2 | 1797916864136 | 1797916867131 | 322 | 452 | 211 / 220 | 18.26 |
| A / 20 | 1797916911782 | 1797916919770 | 457 | 5393 | 217 / 334 | 17.81 |
| A / 10 | 1797916942789 | 1797916947180 | 428 | 2200 | 185 / 292 | 17.21 |
| A / 2 | 1797916968938 | 1797916974452 | 351 | 442 | 178 / 243 | 14.73 |

The final manual PUT's 2,434 ms fetch coincides with a 2,427 ms metadata
handler ending at +5,443 ms, 2 ms before the browser ACK. The two earlier
matching handlers took 34 and 22 ms. Strong timing association, not independent
clock calibration or attribution to a particular step inside the handler.

### Which ten-photo refreshes actually publish?

One guarded natural hosted arm at 1355 × 915 on the current 64-row build
with a temporary publication probe. Times in ms from selection. The probe
joined decoded pages to exact membership and store generation; the Form was
sampled separately. This was an attribution run, not a benchmark pair.

| Generation / revision | Submitted ordinals | Lower slots / decoded hits | Lower start / decoded | Store commit | Observed Form effect |
| --- | --- | ---: | ---: | ---: | --- |
| 3 / 1 | None | 200 / 200 | 44 / 1315 | 1315 | No submitted row |
| 4 / 2 | 1 | 63 / 63 | 2724 / 3075 | 3076 | Row 1 visible at about 3110, writable at 3576 |
| 5 / 3 | 1–2 | 198 / 198 | 4939 / 5829 | 5830 | Row 2 mounted offscreen |
| 6 / 8 | 1–7 | 193 / 193 | 5891 / 6710 | 6711 | Rows 3–6 mounted offscreen |
| 7 / 11 | 1–10 | 190 / 190 | 6791 / 7560 | 7561 | All ten positioned; no additional visible field sampled |

No decoded page was discarded or deferred. Intermediate membership changes
were coalesced before requesting their own page. Two subsequent attempts
canceled an upper/lower count pair each, not pages. The three lower pages
after manual confirmation decoded 581 hits. They accompanied real submitted
membership updates, so dropping entire refreshes would drop useful work.

File 1 filename ACK / manual commit / manual PUT ACK / confirmed receipt:
3031 / 3579 / 3767 / 4307. No peer filename ACK before commit. Last filename
ACK, Activity finish and recorder settlement were 6267 / 6794 / 8261.
App requests before commit / through settlement: 94 / 197, excluding
verification. All ten images, the manual save and control independently
verified in indexed and owning reads. No holds or added timed requests;
frame sampling overhead was not measured and one callback gap exceeded
100 ms. Original hosted bundle restored byte-for-byte.

**After-focus cap: not retained.** The existing cap can stop applying when
editing begins and the Form retains its anchor. The trial preserved the cap
for a safely above-boundary viewport, but crossing the boundary during a read
could repeat both counts and fetch up to 264 combined rows. A failed scrubber
seek could also publish a shortened fallback without revalidating its anchor.
A same-generation lower-only continuation could reuse the bounds and fetch
just the 136-row remainder, but would still add a page request and require
ownership checks at several fallback publication points. This did not meet
the request budget or justify changes to scroll recovery. Keep the original
initial cap and ordinary post-focus paging. No timing claim for this trial.

### Ten-photo app traffic: Kahuna and Kupua

One matched automatic-caption pair on verified disposable local Grid, Kahuna
then hosted Kupua `index-C5b3l4U-.js`, foreground 1355 × 915. Each used 10 fresh
captionless JPEGs with identical pixels and 146,560 total bytes. No manual save.
Mounted guards and app-read checks passed; both sets verified exact indexed
captions and unchanged control. Through each app's observed settlement:

| Captured app traffic | Kahuna | Kupua |
| --- | ---: | ---: |
| Total | 178 (168 XHR, 10 fetch) | 205 (all fetch) |
| Prepare (10 file IDs) | 1 | 10 |
| Storage / queue / automatic Description | 10 / 10 / 10 | 10 / 10 / 10 |
| Status | 35 | 20 |
| Staged image by ID | 60 | 61 |
| Older image by ID | 50 | 0 |
| Owning metadata / mget | 0 / 0 | 10 / 11 |
| Submitted count / page | 0 / 0 | 20 / 8 |
| Lower count / page | 0 / 1 (legacy) | 18 / 9 |
| Keys / other local GET | 0 / 1 | 7 / 1 |

Kahuna requested 50 lower slots; Kupua requested 665, including one unscoped
200-slot page. These are requested slots, not decoded hits or bytes. Kupua
canceled 10 counts, one mget and one keys read; no page canceled. Distinct
explicit image IDs: 60 versus 10. Counts exclude startup, qualification,
independent verification (one mget each) and media resources. The resource
buffers overflowed and cannot support a media traffic comparison. Kahuna jobs
and Kupua Activity settle differently. This pair describes request mix, not
speed, total bandwidth or a representative production workload.

The retained timeline puts five canceled count pairs immediately after
successful submitted/lower pages, scoped to the same memberships: `1`,
`1–2`, `1–4`, `1–6,9` and `1–7,9–10`. Both counts in each pair aborted
before a keys request as the next revision started. No rank or window read
was seen. Timing, scope and the [background map path](../../src/stores/search-store.ts)
strongly suggest superseded map starts, but caller identity was not captured
and abort does not prove backend work stopped. Seven keys calls fit four
attempts: empty batch, six members (one half canceled), eight members and
all ten. The first likely completed map containing submitted rows followed
the eight-member keys body at 4298 ms; the full-ten map was not observed
directly. This makes background scheduling a better lead than reducing
foreground reads; preserve immediate user-driven seek and scrub behavior.

**Bounds reuse not taken forward.** The map recounts to detect failures and
skip empty sections; it neither gets a joint snapshot with keys nor validates
the map against those counts. Same-generation successful bounds could remove
those counts but would start full keys scans sooner, including on revisions
now superseded before keys start. A request-count reduction is not enough to
justify that trade. Delaying speculative starts is a separate option with
scrubber label and fallback-request implications; neither change was tested.

### Exact lower count from a page

Two read-only order-reversed pairs used the same local scope, two explicit
exclusions and 62 slots. Separate count plus page and a single page with
`countAll: true` returned the same exact total (9,649) and ordered IDs and
sort tuples. All responses succeeded. The fused page retained its envelope
and no-PIT behavior, and coupled count availability to page success.

| Pair order | Separate count headers (ms) | Separate page headers (ms) | Fused page headers (ms) | Separate / fused serial wall time (ms) |
| --- | ---: | ---: | ---: | ---: |
| Separate, then fused | 39.5 | 220.6 | 204.9 | 261.8 / 211.5 |
| Fused, then separate | 25.5 | 277.2 | 175.4 | 304.1 / 179.4 |

Fusion removes a request, not a demonstrated Form wait. In the retained
matching revision the lower count (2569–2585 ms) fully overlapped the upper
Search (2568–2595 ms). The ordinary count also determines whether to cap the
page or eagerly fill a small result set and survives a lower page failure.
No product change: the serial probe doesn't justify changing those paths.

## Edit optimization experiments

These diagnostics investigate the gaps in the matched comparison tables.
They are not additional Kupua/Kahuna timing pairs.

### Label startup trace

Hosted Kupua, local Search, same deployed bundle as the paired runs. Each arm
added a fresh synthetic label; every expected write ACKed, indexed labels and
control verified, and guards restored. The 200 ms hold is an intervention,
not a comparison timing. Times are milliseconds from Save; `mget` end is the
fetch response observation, not decoded body or server handler time.

| Arm / offset | Admission | First grouped read start–response (IDs) | First POST target's owning GET start / headers / decode | First POST / final ACK | Commit epoch |
| --- | --- | --- | --- | --- | --- |
| Natural 10 / 50 | 4 | 11–111 (10) | 116 / 158 / 159 | 160 / 348 | `1797813129913` |
| Hold owning GET response 200 ms, 10 / 70 | 1 | 4–71 (10) | 74 / 99 / 302 | 302 / 436 | `1797813150185` |
| Natural 10 / 90 | 1 | 4–32 (10) | 36 / 63 / 64 | 65 / 247 | `1797813174338` |
| Passive 500 / 1850 | 5 | 16–353 (100) | 365 / 415 / 417 | 417 / 9,376 | `1797813253185` |

The hold released the response at 301 ms; almost all that extra wait was
before body decode, not after it. The natural arms vary in read latency but
send the first POST within the same or next recorded millisecond of that
target's owning decode. The 500 arm already had the next 100-ID read pending
at first dispatch, so it did not wait for all 500. Ten-image POST handler
maxima were 107 / 82 / 118 ms; the 500 arm matched 500 POST handlers, median
66 ms, max 437 ms. These server write durations do not explain startup.

Read-only log follow-up: the first 100-ID browser read (16–353 ms) has one
matching local `mget` request completion at +346 ms, with 320 ms handler
duration. A unique request-ID join (in memory) identifies a 45 ms Elasticsearch
client operation ending at +77 ms, 269 ms before handler completion. That
remaining interval includes hit processing, entity/JSON construction and any
continuation or logging delays; the logs do not separate them or time browser
decode. It does not establish the savings of a narrower response.

Fresh read-only follow-up on the same hosted tab and one captured cohort
(21 December; three sequential requests per size, interleaved 10/100): all
returned the exact requested IDs. Request-ID joins reproduced the post-query
tail. At 100 IDs, browser headers took 286.4–312.1 ms, the handler 276–300 ms,
and the Elasticsearch client operation 11–17 ms. Query completion preceded
handler completion by 258–287 ms. At 10 IDs those server durations were
38–47 ms, 5–6 ms and 31–39 ms respectively. Browser body consumption and
JSON parse after headers took 2.8–4.6 ms at 100 (929,710 decoded bytes).
The Elasticsearch request already selects a lean source, but returned hits
still go through the image entity builder. Existing logs cannot allocate the
server remainder to individual stages; no backend probe was installed.

Separate ten-target read-only comparison, alternating grouped/by-ID in
G/B/B/G/G/B order: grouped completed in 65/24/29 ms, and by-ID (six
concurrent) in 35/28/25 ms, with first by-ID body at 14/15/13 ms. Each
returned exact IDs. By-ID used ten requests instead of one, with no consistent
complete-group win. This tests read latency, not freshness or permission
equivalence, and sends no label writes. Do not use the first-image improvement
as evidence of faster dispatch under the existing whole-group gate.

**Temporary backend phase probe, 21 December.** After the operator restarted
local `runAll`, reused one captured cohort and ran six sequential, exact,
read-only requests in 10/100/100/10/100/10 order. No response fields, authorization,
queries or write behavior changed. Times below are elapsed milliseconds:

| IDs | Lookup through resolved visible hits | Image entity construction | Outer JSON assembly | Response creation | Browser response arrival |
| --- | --- | --- | --- | --- | --- |
| 10, first post-restart sample | 122.8 | 125.1 | 0.9 | 2.7 | 285 |
| 100 | 64.6 | 481.9 | 3.2 | 10.0 | 582 |
| 100 | 30.9 | 402.1 | 1.5 | 4.7 | 459 |
| 10 | 7.6 | 45.5 | 0.1 | 0.5 | 72 |
| 100 | 35.7 | 464.2 | 1.3 | 4.8 | 522 |
| 10 | 6.5 | 38.5 | 0.2 | 0.4 | 56 |

Entity construction dominates at 100. It includes permission decisions and
`ImageResponse.create` (image JSON, URLs, validity and links), not just the
outer JSON wrapper. The probe does not attribute individual costs within
that stage or establish a speedup for a narrower response. The measured
server phases exclude request admission before the timed lookup and delivery
after constructing the response. Keep all samples; do not compare absolute
timing across the restart as a performance change. Removed the temporary
controller code; the compiled controller has no probe marker and the local
media-api health check returned HTTP 200.

The [editor store](../../src/stores/metadata-editor-store.ts#L1084) awaits
grouped freshness before constructing the operation. The
[label command](../../src/lib/grid-commands.ts#L539) reads the owning resource
and [uses current membership](../../src/lib/grid-commands.ts#L691) before
sending. Removing those reads is not established safe. The first candidate
to qualify is reducing the critical path for the first eligible group while
preserving failure, session, and exact-recipient behavior; do not change
post-ACK polling to address this startup gap.

Terra's history review found the same order in an earlier ten-label trace
(107 ms preflight decode, 168 ms owning decode, 169 ms first POST). Other
experiments point elsewhere: Upload ACK-release was rolled back locally after
exposing stale owning-map risk; extra Rights retry and early City read were
not retained; 3,910-label progress batching reduced receipt publications by
about 20% without improving completion or scrolling. By-ID confirmation
(`284bf4b8f`, `8b4cfe77c`) and the wider Rights window (`e7f111cd4`) landed,
but neither addresses this pre-write path. Keep `byIdMax` at 50.

**In-flight reuse check, 21 December.** Two guarded hosted ten-image label
adds at offsets 110 and 145. A bounded startup-relay observer was installed
before staging. It compared grouped request IDs against the selected cohort
in memory; the pilot's own baseline and verification reads bypassed it.
The exact app selection reads ran −265 to −35 ms and −218 to −107 ms from
Save; both had returned headers before Save. The new guarded preflight reads
ran +7 to +86 ms and +4 to +74 ms. Commit epochs: `1797818891946` and
`1797818927033`. Both adds verified 10/10 and their untouched controls,
with no guard trips or observer overflow; both transport hooks restored.
No pending matching fetch was observed in these staged-selection journeys.
Headers are not body decode; this does not establish when selection rendered
or rule out overlapping reads in a different interaction. Park in-flight
reuse for this path; a completed read is a different candidate with its own
freshness and concurrency requirements.

### Reduced preflight fixture

The [offline research fixtures](../experiments/editing-gap-closure.test.ts) run
from the repository root with `npm --prefix kupua run test:editing-gap-closure`.
They use mocked responses and are separate from app regression tests and live
measurement recorders.

The isolated editor-store fixture
compared today's image bodies with test-only preflight bodies retaining
metadata, versions, availability-related fields and capability evidence, but
omitting presentation fields. Confirmation still returned full images.

| Scenario | Full and reduced preflight outcome |
| --- | --- |
| 10 targets, one already labeled | Nine writes; same no-op and receipt |
| 101 targets, target 100 missing | Zero writes; same aborted group outcome |
| 101 targets, target 101 missing | 99 first-group writes, one no-op; same unsent outcome for the second group |

Exact write recipients and receipt outcomes matched; only full images were
published. This models label commands with fake transport. It neither defines
a minimal schema for other commands nor demonstrates a faster API response.

The scalar follow-up ran Search
Description through the real editor store and command with mocked transport.
Both full and reduced preflight bodies excluded the target and sent zero PUTs
when its current grant was withdrawn, despite the selected image having it.
With the grant retained, each sent one exact replacement preserving Credit
changed since selection and published a full confirmation image. This is a
single-target contract check, not a benchmark or evidence about changes
arriving after the last check.

### Candidate: grouped edit evidence read

No existing route supplies equivalent evidence without display construction:
`keys` and `count` lack per-image freshness evidence; by-ID still builds image
entities and did not consistently beat the complete grouped read at ten;
`mget`'s current `include` options do not bypass the builder.

The smallest candidate is an explicit, opt-in evidence response on the
branch-only [`mget` route](../../../media-api/app/controllers/ImageQueryController.scala#L215).
Keep the default response unchanged. Reuse the same ID validation, bounded
[lookup and tier visibility](../../../media-api/app/lib/elasticsearch/ElasticSearch.scala#L1262),
and incomplete-read failure contract. A successful response may omit an
unavailable ID exactly as today; a failed response must never look like a
successful omission. Keep the client's 100-target group fence and read order.

| Keep for admission | Leave to full image reads |
| --- | --- |
| Captured ID, availability evidence, versions and equivalent metadata/user metadata/Rights projection; lease and collection evidence when those fences apply | Media URLs, thumbnails, file metadata presentation, download/crop/view links and drag data |
| Server-derived edit authority for the same tier; relevant actions for any additional command admitted later | Display hydration and post-write confirmation; keep both on existing readers |

This is a shared evidence shape, not a new label fast path. Qualify labels and
Description first; leave other commands on today's path until their required
capabilities are covered. Retain each command's owning read and write checks.
Do not treat an evidence record as a full image or publish it to the UI cache.

**Main risk:** the existing builder wraps user metadata and normalizes
[metadata and Rights](../../../media-api/app/lib/ImageResponse.scala#L350).
The client compares a [serialized metadata projection](../../src/lib/image-read-freshness.ts#L531),
so raw fields, omission/default changes, or even property ordering can change
freshness decisions. The candidate must reproduce the effective projection
and authority, not copy the whole builder or replace the existing fence.
First compare both responses for the same fixture IDs, including normalized
Rights, missing fields, hidden targets, and withdrawn edit links. Feed those
responses through the existing 10, 100/101, and Description controls. Reject
on any changed recipient, no-op, receipt or publication.

**Measurement gate:** only after equivalence, pair local full and evidence
reads on the same 10 and 100 IDs in both orders. Measure server construction,
bytes, browser decode and Save-to-first-write; keep last ACK and exact
confirmation as regression checks before considering adoption. This could
avoid part of the measured 402–482 ms entity stage at 100 IDs, not all of it:
permissions and metadata normalization still cost time, and the owning GET
still precedes the write. Reject if it only shrinks bytes after building the
same entities, or if the gain is too small to justify a second contract.
No API or product change selected. Shared builder work stays under
[GRID-041](bug-backlog.md#grid-041).

### Shadow evidence qualification

Astra's review narrowed the first gate: use a distinct evidence type, since
freshness can retain image and collection evidence even without a UI publish.
Mixed groups must stay on the existing reader if any command is unqualified.
Compare the actual mapped projection and advertised authority, not just JSON
structural equality. Keep stale rereads and confirmation unchanged.

The adapter fixture in the same offline suite compared
mocked full and trimmed normalized responses through the real grouped mapper.
The projection string and edit link matched after trimming presentation fields;
raw legacy Rights and reordering Rights keys changed the string. The same
absence in both bodies mapped equally; withdrawing the edit link left the
projection unchanged. This is a wire-to-client control, not a same-hit server
comparison or proof that partial evidence is safe to retain.

The server's user-metadata wrapping can be reused, but custom metadata and
Rights normalization currently run as individual transformations inside the
display builder, not through a standalone evidence projector. Do not clone
them or call the full builder and trim afterward as a performance candidate.
Before a route or benchmark, resolve whether one normalization path can serve
both outputs without expanding into shared-builder work. A same-hit server
fixture and later full-read crop/collection and mixed-queue checks remain open.

## Research Results

### Bulk label dispatch: diagnostic qualification

The retained hosted recorder result contained ten writes, not the 500-target
timeline. The matched 500-target summaries report dispatch percentiles and
request overlap, not scheduler occupancy. At 90% dispatch the reverse pair was
3.085 s apart; its first-dispatch gap was 0.589 s. That identifies a mid-run
gap, not the share caused by each kind of wait.

The [scheduler](../../src/lib/edit-scheduler.ts#L157) takes a permit before the
command starts. An owning read can therefore occupy a slot while no write is
in flight. The [offline control](../experiments/editing-gap-closure.test.ts)
held a pre-write read and then the write on the real scheduler: a second item
remained queued in both phases, and ran when the slot was released. Browser
write count alone cannot distinguish the two. The lean label recorder now
verifies exact indexed membership, preservation and the control after
settlement, with no timed verifier reads. Its focused browser guard cases
passed; this is not full owning-map verification.

Chrome bound a passive breakpoint at the hosted scheduler pump; no invocation
was positively witnessed on that build. The breakpoint was removed. No live
label writes were submitted. Before running the 500-image arm, qualify the
mounted hook with controlled synthetic work and independently observe admitted
groups, commands queued for permits, and permits occupied by reads versus writes.

### Hosted 500-label dispatch diagnostic

The original paired-run log window was absent from the retained local logs.
On Vite, a synthetic two-command control reproduced one queued item while a
permit was held first by a read and then by a write. On the byte-matched hosted
build, a separately guarded singleton qualified the scheduler pump and command
start markers. No backend or application policy changed.

One hosted-only arm added a fresh label to 500 exact recipients with mixed
starting labels and one excluded control. The opt-in retained each image's
own baseline and checked exact indexed labels and preservation after settlement;
it issued zero timed verifier reads. All 500 writes returned 200, all 501
images verified, and guards and logpoints were removed. This is a diagnostic,
not a matched Kahuna result or a full owning-map verification.

| Boundary | Result |
| --- | --- |
| First write / last dispatch / last ACK / settlement | 437 / 10,106 / 10,237 / 11,049 ms from Save |
| Dispatch at 10 / 50 / 90% | 1,417 / 5,437 / 9,352 ms |
| Browser writes awaiting headers, first to last dispatch | 0–9 for 3,450 ms; 10–17 for 5,993 ms; 18–20 for 226 ms |
| Local metadata-editor log window | 500 successful owning GETs, median/p95/max 23/44/399 ms; 500 successful label POSTs, 72/118/469 ms |
| Local media-api log window | 13 successful grouped reads, median/p95/max 391/578/578 ms; includes readback |

We captured 500 scheduler starts and 510 pump samples with no overflow.
The scheduler samples are event-bound and precede the pump's own admission
work; carrying those counts forward does not measure continuous occupancy.
The browser write counts are measured intervals, not available scheduler slots.
This rules out a sustained 20-write transport plateau in this arm. It does not
apportion the original cross-app gap, rule out a saturated command scheduler,
or establish that more permits or fewer reads would improve completion.
For finer attribution, join each admitted command's permit acquire/release,
owning-read decode and write ACK, and mark actual preflight completion before
counting time by blocker. Do not infer it from pump snapshots alone.

### Hosted 500-label permit lifetime

One more lean hosted arm on the same verified cohort added a distinct label,
preserving the earlier label and the untouched control. A guarded singleton
qualified all markers in order; its first indexed check was stale and a later
read verified it without replay. The recorder now allows up to three indexed
samples after settlement. The 500-target arm joined all 500 commands from
group decode through permit acquire, owning-read decode, write headers and
permit release, with no duplicate markers. It sent 500 writes, verified all
501 indexed images and preserved their checked fields. No timed verifier
reads, guard trips or unknown writes. The hosted entry and policies were
unchanged. Marker overhead is unmeasured.

First send / last send / last ACK / settlement: 450 / 9,273 / 9,361 / 10,576 ms.
The five initial group bodies decoded at 349, 940, 1,449, 1,824 and 2,190 ms.
An observed decoded group is a prerequisite, not proof of every downstream
eligibility predicate; the waiting measure uses decoded, not-yet-started targets.

| Dispatch window (first to last send) | Time |
| --- | ---: |
| All 20 slots held, decoded targets not yet started | 8,634 ms of 8,823 ms |
| Of that time, at least one slot held by an owning read | 8,498 ms |
| Of that time, all 20 requests were writes awaiting headers | 127 ms |
| Spare slots, no decoded target waiting to start | 114 ms |

Owning reads occupied **42% of measured held-slot time** over that window
(73,729 of 175,873 slot-ms); writes awaiting headers used 101,177 slot-ms.
These are occupancy totals, not seconds recoverable or a causal share of the
cross-app gap. Per command, median/p95 owning invocation to decode was
139/233 ms and write invocation to headers was 193/306 ms. Slot acquisition
to read, decode to write and headers to release were each about 1 ms at
median and p95. The time-bounded local logs independently counted 500
successful owning GETs (median/p95/max 21/40/127 ms), 500 successful label
POSTs (67/109/261 ms), and 13 successful mgets including readback. These are
route aggregates, not per-request network joins. The larger browser spans
cannot be assigned to browser queues, ingress, network or decode separately.

The grouped reads explain startup but rarely left spare slots without a
decoded target in this arm. The next experiment should isolate separating
bounded prerequisite-read capacity from write capacity, not increase the
write limit or remove freshness checks. Qualify ordering, stale evidence and
Stop before comparing correct completion and unrelated-edit interference.

### Separate read capacity: offline correctness gate

The [offline controls](../experiments/editing-gap-closure.test.ts) ran the
real scheduler with one usable write permit and at most two admitted
commands. Releasing the permit during a modeled prerequisite read overlapped
reads and writes and reduced modeled completion time, without increasing
the write peak or letting a same-image successor overtake. Stop and session
halt vetoed a waiting send. A synthetic revision check also vetoed a stale
send; that revision is not a production signal for other clients' edits.

A separate real-command control held a response containing the intended
label, then removed the label in the simulated owning store before returning
that snapshot. The command reported unchanged and sent no POST, leaving the
label absent. Reading the new membership sent one exact POST. This exposes
an existing read-to-decision race that a queue of decoded owning snapshots
would widen; it is not a new incident on live Grid or evidence that current
reads lock out other clients.

Do not put the final owning snapshot in a permit queue without an equivalent
freshness guarantee. Test separation only for a prerequisite whose result can
safely wait, or qualify a handoff that keeps the final owning read and send
decision adjacent without synchronizing on an invented revision. A reread
after acquiring a write permit is a correctness control, not a demonstrated
speedup. No product change or live timing arm followed these controls.

### Hosted direct label add

21 December: foreground Chrome at 1355 x 915, local hosted Kupua with the
served entry matched to the rebuilt artifact (`index-B0Xmrhio.js`), disposable
Grid, unchanged 20-write ceiling. One fresh staged 500-target range and one
excluded control; scripted selection and commit, not physical-input timing.
Used the historical periodic indexed verifier schedule, not a lean arm.

First dispatch / last ACK / settlement / first exact indexed sample:
335 / 9,350 / 10,509 / 11,198 ms. Dispatch at 10/50/90%: 1,397 / 5,149 /
8,311 ms; ACK at 10/50/90%: 1,927 / 5,512 / 8,680 ms. Peak writes: 20.
The recorder verified 500/500, all 501 preserved-field checks, and the untouched
control, with zero guard trips or unknown writes and clean teardown. App
traffic included 13 mget, 131 image GET and one other API read; periodic
verifier traffic was separate. The local metadata-editor log window matched
500 label POSTs (median 87 ms, max 399 ms) and zero owning GETs. No snapshot
overlap attribution or owning readback was made.

Last ACK was 0.500 s and 2.940 s earlier than the historical [forward and reverse arms](editing-kupua-kahuna-comparisons.md#earlier-500-label-pairs);
settlement was respectively 0.024 s later and 2.545 s earlier. The cohorts and
run order differ. This verifies the request reduction and indexed correctness
for this cohort, not a repeatable speedup or parity. The indexed sample does not
measure when the index caught up. When labels are already present, skipping the
read can replace a GET with a POST and an indexing event, so this arm does not
establish lower backend load on duplicate-heavy saves. An unchanged write
ceiling also does not establish unchanged interference with another edit;
no overlap was timed. Collection filing retains the per-image API action read,
and decodes the filing response for the date. It was checked in fixtures, not
measured in this arm.

### Existing label-only read: read-only screen

On the mounted local hosted build, alternated full edit-record GET and
label-collection GET order across seven settled targets from the verified
500-image cohort. Membership and member links matched 7/7. Decoded bodies
were 1,550 versus 590 bytes; median invocation-to-decode was 16 ms on both
routes. This sequential screen does not estimate cost under bulk load or
prove that either route returns the same snapshot during concurrent edits.
A synthetic missing ID returned HTTP 200 from both routes but did not have
the same response shape: the label collection was explicitly empty. Do not
treat the two responses as interchangeable for missing-data handling.

No client routing change follows. The large dispatch trace showed a wider
browser interval than the handler logs could explain. Retained Resource
Timing entries for that arm exposed no cross-origin network request-start
timestamps. If pursuing that gap, first qualify a bounded Chrome network
capture and correlate individual request starts, headers, owning decode and
existing handler times. Keep the final owning read next to its decision and
do not add another wave of reads or raise write permits on these results.

### Hosted read burst: delay before the handler

On the mounted local hosted build, sent four serial owning GETs, then 20
concurrent owning GETs, using distinct settled targets. All 24 returned 200;
both browser cohort fingerprints matched the existing metadata-editor logs
exactly. Aligned the browser monotonic clock to wall time using the measured
47 ms offset. No writes, service changes or snapshot diagnostics ran.

| Measure | Four serial reads | Burst of 20 |
| --- | --- | --- |
| Browser invocation to decoded body | 18-55 ms | 32-164 ms |
| Handler duration (min / median / max) | 11 / 12.5 / 38 ms | 20 / 32.5 / 60 ms |
| Peak overlapping handler spans | 1 | 6 |

The burst was invoked within about 1 ms, but reconstructed handler starts
ranged from 4 to 141 ms after invocation. Body consumption after headers was
at most 1 ms at the recorded precision. This distinguishes a stagger before
the handler from time spent inside it; it does not identify browser connection
queueing versus ingress or pre-filter scheduling. The tool did not expose
browser network-start timestamps. Six concurrent handler spans are an
observation, not a measured connection limit or a production budget. This
read-only experiment is distinct from [GRID-035](bug-backlog.md#grid-035) and
does not apportion the original 500-label gap.

### Vite read burst: browser send timing

The hosted cross-origin path did not expose the needed send timestamps
through Resource Timing. A same-origin Vite proxy burst on the same local
Grid did: all 20 owning GETs returned 200 over HTTP/1.1, and all 20 joined
uniquely to the metadata-editor handler log. Used Resource Timing and the
browser wall-clock mapping; retained timing aggregates only.

| Matched interval | Min / median / max |
| --- | --- |
| Fetch invocation to Chrome request start | 1 / 63 / 95 ms |
| Chrome request start to handler entry | 3 / 5.5 / 25 ms |
| Inside the handler | 12 / 18 / 28 ms |
| Handler completion to Chrome response start | 1 / 2 / 4 ms |

Most of the delay in this read-only burst was before Chrome's send boundary.
The trace does not isolate connection limits from other pre-send work, does
not quantify the hosted path, and is not a reason to tune Kupua around local
HTTP/1.1. No writes, backend changes or GRID-035 investigation.

| Check | Result | Limit / decision |
| --- | --- | --- |
| **Recipient check: target hidden after selection** | Fresh grouped and per-ID fixture reads omit the tenth image and send nothing. Replaying selected bodies targets the hidden image even though its simulated owning read succeeds. | Keep the Save-time recipient check. Isolated fixture, not a claim that the check locks images against later changes. |
| **Merge check: Description after Credit changed** | The real command, with mocked transport, preserves newer Credit from the owning map, not stale selected Credit, while clearing Description. | Keep operation-specific merge rules separate from recipient admission. Does not cover changes after the owning read. |
| **Reduced preflight: 10 and 100/101 boundary** | Full and reduced reads matched recipients and receipts: nine writes and one no-op at 10; zero writes with target 100 missing; 99 first-group writes with target 101 missing. Confirmation publishes full image bodies only. | Isolated label fixture with fake transport. Not a minimal schema, cross-command equivalence, or a measured speedup. |
| **Reduced preflight: Description and grant** | Both shapes sent zero PUTs and excluded the recipient when the current Save-time read withdrew its grant. With a valid grant, both sent one exact Description replacement preserving newer owning Credit and published a full confirmation image. | Real store and command, mocked transport. Single Search image; not a claim about a grant or metadata change after the last check, all edit types, or speed. |
| **Grouped evidence contract assessment** | No existing cheaper read preserves the same evidence. The branch-only `mget` lookup can be reused, but its evidence response would need to preserve effective metadata normalization and server-derived capabilities without building display fields. | Candidate only. Validate response equivalence before benchmarking; do not deduce savings from payload size. Shared builder work was closed without a change under GRID-041. |
| **Shadow wire-to-client control** | Actual grouped mapper preserved exact projection and edit authority when normalized display fields were trimmed. Raw legacy Rights and reordered keys mismatched; missing edits and withdrawn authority were checked separately. | Mocked wire responses only. No same-hit backend projector yet: normalization is embedded in the display builder. No route, timings or partial-image retention claim. |
| **Admission evidence vs display** | Current preflight needs exact visible IDs, local read order and availability, metadata version **and** metadata/userMetadata/Rights projection; tracked lease, collection and confirmed-state checks also apply. Commands retain relevant links/actions or read owning state. Matching-version wrong labels fail the tracked-edit fixture; changing dimensions passes. | Not an exhaustive minimal schema. Thumbnail/media and drag decoration are not inputs to that freshness decision; do not feed a reduced body into the full image cache or replace later UI readback. See [store](../../src/stores/metadata-editor-store.ts#L1092), [freshness](../../src/lib/image-read-freshness.ts#L548) and [fixture](../../src/lib/metadata-edit-execution.test.ts#L129). |
| Astra follow-up: Kahuna label behavior | Kahuna writes from the loaded selection and checks afterward. Server set-add preserves other labels, but a duplicate updates the timestamp and publishes an event. No matched label run showed Kahuna losing edits. | Kupua's no-op check is observable; selecting recently is not proof of visibility at Save. Labels are the first witness, not a label-only design or a freshness TTL. |
| Original passive 500 arm, first grouped request | 337 ms browser span; 320 ms handler; uniquely joined Elasticsearch client call 45 ms, query completion to handler completion 269 ms | Single historical sample. Neither the 269 ms nor the remainder is exclusive JSON/render time. No backend probe installed. |
| Ten-target fixture, one existing label | All three arms skipped the no-op and sent the same nine writes | Fake transports/timers; no hosted speed claim. |
| Last unavailable or read failed | No writes; overlap launched nine unused owning reads | Speculation has a measurable request cost even in a rejected group. |
| Stop while preflight pending | No writes; overlap had already started six owning reads; observer suppressed later launches | Does not prove cancellation of the six in flight. |
| Membership changed during preflight | Unchecked overlap falsely skipped one write (9/10 final); simulated revision discarded stale values and matched baseline (10/10) | Reject unchecked reuse. The simulated revision is not a client-visible guarantee for external changes. |
| Fresh grouped reads, three per size | At 100: browser headers 286–312 ms; handler 276–300 ms; Elasticsearch client operation 11–17 ms; 258–287 ms from query completion to handler completion. At 10: handler 38–47 ms; query 5–6 ms; post-query 31–39 ms | All returned exact IDs. Sequential, same local cohort, no saves. At 100 the decoded body was 929,710 bytes; body consumption plus JSON parse after headers took 2.8–4.6 ms. No server phase probe or restart. |
| Read-only grouped vs by-ID, 10 targets | Grouped complete 65/24/29 ms in order encountered; by-ID first image 14/15/13 ms, complete 35/28/25 ms, six concurrent. 1 versus 10 requests | Exact IDs only, not freshness/permission equivalence. All samples retained; no consistent full-group win. Earlier first image alone cannot advance the current group write gate. |
| Existing lighter read as edit preflight | `count` lacks per-image state; `keys` returns IDs and sort values, not the metadata projection/version used by the edit freshness fence. Isolated tracked-edit counterexample rejects a stale cache body even when stamped with a new read sequence; current grouped body is accepted | Not equivalent under the current freshness contract. No live runs or changes to request policy. See [fixture](../../src/lib/metadata-edit-execution.test.ts) and [freshness fence](../../src/lib/image-read-freshness.ts#L548). |
| Bounded pre-Save grouped-read capture, two hosted 10-label adds | Exact app reads ran −265 to −35 ms and −218 to −107 ms relative to Save. Fresh guarded preflight ran +7 to +86 ms and +4 to +74 ms. Both verified 10/10 with the control unchanged; hooks restored, no guard trips or observer overflow. | Staged selection, not a trusted Shift gesture. App relay fetches observed before the guard; post-Save reads from the guarded trace. No in-flight candidate in either journey. Do not reuse a completed pre-Save body as if issued at Save. |
| Temporary backend phase probe, three 100-ID requests | Lookup through resolved visible hits 30.9–64.6 ms; entity construction 402.1–481.9 ms; outer JSON assembly 1.3–3.2 ms; response creation 4.7–10.0 ms | Six exact read-only responses including 10-ID controls. Operator restarted local `runAll`; this is phase attribution within the restarted process, not a speed comparison with earlier runs. Source and compiled probe removed; health HTTP 200. |

## Appendix: Upload Investigation

**Question:** why does hosted Kupua take longer to acknowledge all storage
writes while completing the full captionless workflow sooner at larger sizes?
At 500 files, last storage ACK was 40.467 s for Kupua versus 10.755 s for
Kahuna; last Description ACK was 130.380 s versus 590.190 s. Batch maxima
may belong to different files: do not subtract them to infer a per-file cause.

1. Reuse the matched 20- and 100-file synthetic cohorts with fresh run numbers,
	fixed foreground viewport, recorded corpus and build, and both app orders.
	Keep the 500-file run as pressure evidence; do not rerun it for attribution
	unless the smaller traces leave a size-dependent question unanswered.
2. In a separate diagnostic arm, correlate the same files in memory across
	picker commit, hash completion, prepare invocation/headers, storage PUT
	invocation/network start/headers, queued ACK, first observed loader
	completion, first readable/indexed image and Description dispatch/ACK.
	Capture outstanding counts and wait between slots. Export only phase
	durations, counts and anonymous tail ordinals, never URLs or file IDs.
3. Separate browser wait from backend work. Compare prepare requests and IDs
	per request, transfer starts per second, outstanding PUTs, and PUT duration
	on matched bytes. Kahuna's batched prepare and Kupua's per-file prepare
	are hypotheses to check, not causal conclusions. Inspect timestamp-bounded
	service aggregates for local stalls; do not attribute them to client policy.
4. Positive-control recorder boundaries and check overhead before using traces
	as timing evidence. Keep app settlement, frame gaps, exact indexed results,
	and the untouched control in the same matched comparison. An earlier last
	storage ACK is not a win if verification, early readiness, responsiveness,
	or correctness regresses. Only investigate a specific policy change after
	identifying which measured wait dominates. No concurrency changes in this
	attribution study.

## Astra (Verbatim)

**Keep the first group intact. Test whether Kupua can do less work to validate those same images, not whether it can start editing before it knows they qualify.** That targets the largest observed startup wait at 500 without changing who gets edited. Keep `byIdMax=50`; it governs confirmation rounds, not the initial grouped read. I would not change production behavior on the present evidence.

**What the evidence establishes**
- On hosted `59d8ced3b`, two natural 10-image adds reached first POST at **160 and 65 ms**, within 1 ms of decoding that image’s owning metadata. Holding the owning response for 200 ms moved decode and POST together to **302 ms**. At 500, admission took 5 ms; the first 100-ID read ran from 16 to 353 ms, owning read/decode from 365 to 417 ms, and POST went at 417 ms **while the next 100-ID read was pending**. The 353 ms marker is response arrival, not decode or handler time. All four arms verified indexed targets and control. This corroborates the historical 107/168/169 ms trace; it does not identify what made the grouped response expensive. [Hosted trace](editing-gap-closure-evidence.md#label-startup-trace) · [Historical trace](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#L3682)
- **Starting sooner is not finishing sooner.** At 300, Kahuna/Kupua label add started at 8/446 ms but last ACK was 7.638/5.705 s; removal was 6/368 ms and 5.241/5.434 s. At 500, Kahuna won last ACK in both add orders and on removal, with no matched handler reaching 1 s. Both apps verified the labels and controls. Description at 500 reversed the finish: Kupua started at 603 ms versus 26 ms but finished ACKs at 11.881 versus 17.063 s; six Kahuna handlers exceeded 1 s. The 60 s snapshot mitigation does not establish their cause. [300 labels](editing-kupua-kahuna-comparisons.md#search-labels-at-300) · [500 labels](editing-kupua-kahuna-comparisons.md#search-labels-at-500) · [Reverse add](editing-kupua-kahuna-comparisons.md#search-labels-at-500) · [Description](editing-kupua-kahuna-comparisons.md#description-overwrite-anchors)
- **Upload is a separate result.** With 498 Description peers outstanding at the Byline trigger, only 16 were in flight in Kupua versus 498 in Kahuna. Both verified 500/500. The 50 ms versus 14.852 s maximum frame gap is neither click delay nor proof of when the next control was usable. It does not explain Search. Kahuna’s separate Credit-during-ingest filename loss is not a fault in these matched label runs. [Upload comparison](editing-kupua-kahuna-comparisons.md#upload-comparisons-and-corpus-build) · [Readiness measurement](browser-playbook/editing-comparisons-setup.md#measuring-control-readiness)

**Ranked directions**
1. **Make the same grouped label check cheaper.** Trace which parts of the current image response are needed to accept a fresh, visible image, recognize deletion or unavailability, and reject a read overtaken by a newer one. Test a narrower response only if it can return the *same decision*, including “cannot tell,” for every captured ID. Keep the owning read for current membership, no-op suppression and validated write links. The opportunity is larger for 100 bodies than ten; no saving is established at either size. Reject if the expensive work is shared by both response shapes, an incomplete response looks like absence, or the narrower body can replace a richer current image. [Grouped reader](../../src/dal/grid-api-search-adapter.ts#L206) · [Freshness decision](../../src/stores/metadata-editor-store.ts#L1084) · [Owning membership](../../src/lib/grid-commands.ts#L691)
2. **Consider overlapping one owning label read with validation, not bypassing either check.** This could hide part of the owning wait even at ten; at 500 it cannot remove the initial group barrier. Only consider a target already safe to **read**, after any conflicting same-image predecessor, with the same session and bounded read capacity. Discard on intervening membership, availability, session or ordering change. Reject if current visibility is knowable only from the outstanding group, stale membership can suppress a needed write, or speculative traffic delays other work. A signed-in server set-add/remove is not a server requirement to pre-read; Kupua deliberately verifies the recipient and avoids unnecessary writes. [Server routes](../../../metadata-editor/app/controllers/EditsController.scala#L123) · [Label ordering tests](../../src/lib/metadata-edit-execution.test.ts#L1725) · [Earlier decision](zz%20Archive/editing/2026-12-consolidation/editing-performance-plan.md#L32)
3. **For Description, investigate only bounded overlap of the original-image and owning-map reads inside the existing ordered command.** This already advanced first PUT in small fixtures, but did not consistently improve verified completion; unrestricted bulk overlap roughly doubled peak reads. The server authorizes a **whole-map replacement**, not a field patch. Keep the current grant, original values, owning-map witness and last-send checks. Reject on extra contention, a lost unrelated field, or a peer arrow copying an unobserved source. Do not release successors merely on ACK: the earlier Upload probe passed its mock yet exposed a stale-map overwrite risk and was withdrawn. [Server contract](../../../metadata-editor/app/controllers/EditsController.scala#L155) · [Command checks](../../src/lib/grid-commands.ts#L539) · [Overlap results](zz%20Archive/editing/2026-12-consolidation/editing-performance-plan.md#L101) · [Rollback](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#L9476)

**Reject a smaller first group as a tuning change.** For a multi-image list add, an unavailable member of today’s first 100 can prevent *any* member of that group being sent. Moving that member into group two could leave the first few images edited instead. Earlier completed groups already stand; this is a group fence, not a promise of all-500 atomicity. A smaller group also does nothing for ten if all ten still fit, and changing group boundaries can change confirmation-round traffic. That is different product behavior, not a faster equivalent. Extra Rights retries, early City reads and fewer progress updates address other phases; the 125-target cutoff sweep supplies no reason to reopen 20/50/100. [List-add gate](../../src/stores/metadata-editor-store.ts#L1166) · [Unavailable-target witness](../../src/lib/metadata-edit-execution.test.ts#L2397) · [Round rules](00%20Architecture%20and%20philosophy/mutation-architecture.md#L111) · [Historical decisions](editing-gap-closure-evidence.md#label-startup-trace)

**Highest-information next experiment:** an isolated, paired **same-group equivalence fixture** for direction 1, not another Kahuna campaign. Use the current editor and transport guard; vary only the proposed freshness response. Use ten targets and 101 targets, so one case crosses the real boundary. Match captured IDs, initial owning/indexed values, permissions, read budget and injected delays. Put an unavailable image at position 100, then 101: the candidate must match baseline writes *and* unsent receipts in both cases. Separately mark group request/headers/decode/eligibility, first owning decode, first dispatch, last ACK, settlement and independent readback. A fixture can disprove equivalence; it cannot prove hosted speed. [Store rollover](../../src/stores/metadata-editor-store.ts#L1070) · [Comparison protocol](browser-playbook/editing-comparisons-setup.md#measurement-and-evidence-contract)

Acceptance means the exact intended requests, **zero extra recipients**, matching no-ops, and unchanged unrelated raw/effective fields and excluded controls on independent owning and indexed reads. Exercise stale/deleted bodies and withdrawn grants; same-image same-field reversals and different-field merges across partially overlapping and disjoint sets; Upload source, ready peers and late arrivals; Stop or 401/419 between read and send; and rejection, partial steps or a lost response after send. Preserve acknowledged work, leave unsent work unsent, never replay ambiguity, and keep the guard until outstanding writes settle. Count usable controls by an actual enabled action, not frame gaps. **One changed recipient, receipt, permission decision or lost field rejects the candidate.** Seek separate approval for a production/API candidate, live timing or any performance-policy change. Nothing was edited or run. [Grant-withdrawal fixture](../../src/lib/grid-commands.test.ts#L738) · [Mixed outcomes](../../src/lib/metadata-edit-execution.test.ts#L2429) · [Upload late arrivals](editing-kupua-kahuna-comparisons.md#upload-comparisons-and-corpus-build) · [Cutoff and verification](browser-playbook/editing-comparisons-setup.md#cutoff-and-verification)

## Claude Opus (Verbatim)

**Bottom line:** I agree with Astra's main points: keep the first group intact, keep `byIdMax=50`, and don't ship anything on the current evidence. Where I differ: the confirm-by-ID work already partly applies here, and the first group read and the owning label read answer different questions. Neither can replace the other. The useful next step is a local test comparing the current grouped first read with per-image reads, measuring when the first label write goes out. Astra instead proposed testing a narrower grouped response.

**Context received:** I read Astra's full response and your notes on commits 284bf4b8f, 8b4cfe77c and 59d8ced3b. I didn't run git, so I haven't checked those commits' diffs. I read the current code below. Nothing was edited or run.

**What transfers from confirm-by-ID**
- The shared helper `readConfirmations` reads by ID only when there are 1–50 IDs and a by-ID reader is supplied; otherwise it does one grouped read ([confirmation-read.ts](../../src/lib/confirmation-read.ts#L18-L25)).
- Save already uses it, but only to reread images that looked out of date, and only on the first retry ([metadata-editor-store.ts](../../src/stores/metadata-editor-store.ts#L1137-L1143)). By-ID results are marked as full image bodies; grouped results are marked as reduced ones ([L1146](../../src/stores/metadata-editor-store.ts#L1146)).
- The first read for each group of up to 100 images is still always the grouped `/images/mget` read ([L1084-L1085](../../src/stores/metadata-editor-store.ts#L1084-L1085)). That read is chunked, and any failed chunk fails the whole lookup ([grid-api-search-adapter.ts](../../src/dal/grid-api-search-adapter.ts#L206-L240)).
- So the "check by ID rather than mget" path exists for small numbers of IDs but doesn't remove the initial group read. That read is the 11–111 ms wait in the ten-label trace and the 16–353 ms wait at 500.

**Two different reads**
- **The image read** (grouped or by ID, from media-api) says whether the image is available and visible, whether the read is current, and gives the `edits` link and permissions.
- **The owning label read** (from the metadata service, via that `edits` link) gives the current label list. It is checked against the image's link ([grid-commands.ts](../../src/lib/grid-commands.ts#L364)) and used to skip unchanged labels and choose the write address ([L525-L547](../../src/lib/grid-commands.ts#L525-L547)).
- Without evidence, neither can stand in for the other. The label read doesn't show whether the image is available or still allowed. A by-ID image body isn't shown to include current label membership in the form the write needs.

**Where I differ from Astra**
1. **Direction 1, a narrower grouped response:** this is weaker than Astra suggests. The grouped read is already treated as a reduced body, and Astra had no evidence about what makes it slow. Before building anything, read how media-api serves `/images/mget` to see whether the cost is fixed per request or grows per image.
2. **Direction 2, overlapping the label read with validation:** I'd rank this first. For ten images, the label read took 48 and 28 ms after the group read finished. The group read itself took 100 and 28 ms.
3. **No smaller first group:** I agree, and the code shows why. If any image in a multi-image label add isn't eligible, nothing in that group is sent ([L1165-L1166](../../src/stores/metadata-editor-store.ts#L1165-L1166)). Changing group sizes changes which images get edited; it isn't just a faster version of the same thing.
4. **Server rules versus Kupua's own checks:** the server requires a valid signed-in session and the label write address. Reading labels first, sending nothing to a group with an unavailable image, and the up-to-date-read checks are Kupua's own deliberate safeguards.

**Recommended next experiment (local test only)**
- For saves of 50 images or fewer, read each image by ID using the existing helper. Start that image's label read as soon as its own image read comes back. Keep the rule that nothing is sent until the whole group qualifies.
- Run 10 and 50 targets, with these cases:
  - an unavailable image at the last position;
  - deleted or out-of-date image bodies;
  - permission withdrawn between the read and the write;
  - the same image being edited by competing saves, same field and different fields;
  - Stop, or a 401/419 response, between read and send;
  - a lost response after a write is sent.
- **Pass:** exactly the same recipients and receipts as today, no extra writes, independent readback matches, and no early label read is used after a newer read has replaced it.
- **Reject:** any difference in recipients, or label reads running after a cancel.
- Hosted timing needs your approval, as does any change to the 50-image threshold or to production. Per-image reads mean 50 requests instead of one, so measure the extra load. If per-image reads aren't faster than one grouped read at 10 images, stop.
