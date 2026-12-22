# Editing: Hosted Kupua and Kahuna Comparisons

[Dashboard](editing-kupua-kahuna-chart.html) · [Recorder playbook](browser-playbook/editing-comparisons.md) · [Separate gap-closure investigation](editing-gap-closure-workplan.md)

This records matched comparisons and their limits, not a universal ranking. The
[historical coverage map](zz%20Archive/editing/2026-12-consolidation/2026-12-20-editing-performance-overview.md#coverage-still-needed)
indexes earlier work on Date, People, Subjects, list replacement, Photoshoot,
leases and crops. Those are coverage leads, not current hosted results or
requirements to repeat every workload. Older studies, including the 20 December
Rights work, stay in the [historical ledger](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#studies-added-20-december-2026).

**Status: live local comparisons recorded.** View the
[workflow timing and responsiveness chart](editing-kupua-kahuna-chart.html). Compare the
builds named for each study. The Upload first-edit study compares two Kupua
builds, not Kupua against Kahuna.

## Scope

Local hosted Kupua versus Kahuna on disposable Grid. Compare equivalent work and keep readiness, write acknowledgement, settlement and independent correctness separate. A cutoff, blocked request or incorrect result is not a speed win.

## Upload first edit and save

22 December 2026, local hosted Kupua, foreground Chrome at 1355 × 915.
Compare **A**, the retained 64-row initial window (`index-C5b3l4U-.js`), with
**B**, the 200-row window (`index-C3RUE1_C.js`) with the same caption protections.
Both builds use the same Search and editing rules. These are two observations
per build and size, not a production estimate. The paired differences below
compare the first A block with the first B block and the second B block with
the second A block, matching by batch size.

From synthetic selection of fresh captionless JPEGs, file 1 was the first
correct visible writable submitted Description in every arm. After its own
filename ACK, the recorder entered a new value and blurred the field without
waiting for peers. Confirmation means the editor observed the matching write,
not merely a successful PUT. All 128 images and 12 edits passed independent
indexed and owning checks with the untouched control unchanged. No peer field
was observed visible and writable; these are not whole-batch readiness times.
No tests or builds ran during the arms.

In run order, ms from selection. Requests exclude independent verification.

| Window | Files | Editable | Commit | PUT ACK | Confirmed | Last filename ACK | Requests before commit / through settlement |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 2 | 3185 | 3187 | 3259 | 3785 | 2796 | 46 / 53 |
| A | 10 | 2897 | 2898 | 2984 | 3510 | 5859 | 118 / 202 |
| A | 20 | 2930 | 2931 | 3056 | 3631 | 7378 | 175 / 378 |
| B | 2 | 3169 | 3170 | 3287 | 3821 | 2453 | 45 / 54 |
| B | 10 | 3339 | 3340 | 3470 | 4010 | 3749 | 138 / 183 |
| B | 20 | 3200 | 3202 | 3327 | 3863 | 7339 | 189 / 377 |
| B | 20 | 3177 | 3179 | 3422 | 3959 | 7382 | 190 / 370 |
| B | 10 | 3329 | 3331 | 3451 | 3992 | 3801 | 138 / 183 |
| B | 2 | 3323 | 3325 | 3398 | 3961 | 2476 | 45 / 53 |
| A | 20 | 2921 | 2923 | 3040 | 3588 | 7473 | 172 / 370 |
| A | 10 | 2948 | 2950 | 3040 | 3565 | 3866 | 117 / 198 |
| A | 2 | 2896 | 2897 | 5445 | 5994 | 2483 | 46 / 58 |

For 10 and 20 files, A reached the first field **256–442 ms earlier** and
confirmed the save **232–500 ms earlier**. At two files the field was 16 ms
later or 427 ms earlier; the confirmed save was 36 ms earlier or 2,033 ms later.
The last arm spent 2,548 ms between commit and ACK. The 10-file result misses
the no-extra-request target in both orders, despite fewer calls before commit.

The 10-file Form requested more intermediate batch revisions. A requested
seven submitted pages and seven scoped lower pages versus four of each for B.
Through settlement, A requested 822 / 821 lower slots versus 778 for B and
referenced staged IDs 245 / 236 times versus 210, excluding lower exclusions.
All four referenced the same number of distinct staged IDs (10); returned
lower hit counts were not retained. Each made 10 automatic writes and one
manual write. [Request boundaries and procedure](browser-playbook/editing-comparisons-upload.md#hosted-first-manual-save).

In the last two-file arm, 114 ms elapsed before manual PUT dispatch and
2,434 ms in the fetch. [Backend logs](editing-gap-closure-evidence.md#first-manual-save-crossover-loader-context)
show a matching 2,427 ms metadata handler; the chart retains the full delay.
The first A ten-file arm's final automatic caption
was a different delay: file 10 was readable by ID at 3,627 ms, next read at
5,707 ms and written at 5,828–5,859 ms. Its final lower page ended later,
at 6,324 ms. The observed gap alone does not identify the cause.

Keep the [automatic-only repeat](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-chart-kupua-only-retained-build-2026-12-22)
separate: five small cohorts finished earlier and seven larger ones later
than historical Kupua. The [loader comparison](editing-gap-closure-evidence.md#loader-log-correlation)
shows substantial throughput variation. The fresh Upload pairs below supersede
that repeat for the automatic caption chart; they do not compare manual save
with Kahuna. Its upload jobs completion signal is not a confirmed manual edit.

## Upload Comparisons and Corpus Build

### Fresh matched automatic caption pairs

22 December 2026: 12 pairs on the same disposable local Grid, using hosted
Kupua `index-C5b3l4U-.js` and local Kahuna. Fresh equal-length names and JPEG
comments kept ingest keys and hashes distinct; pixels and byte sizes matched.
Both apps verified all 1,154 indexed captions and the untouched control.
These are automatic filename measurements, not manual-save or owning-store
verification. The corpus grew from 9,651 to 11,959. Times below are seconds.

| Files | First app | Last automatic ACK, Kupua / Kahuna | Loader log span, Kupua / Kahuna |
| ---: | --- | ---: | ---: |
| 2 | Kahuna | 2.569 / 1.365 | 0.456 / 0.840 |
| 2 | Kupua | 2.499 / 1.413 | 0.439 / 0.449 |
| 10 | Kahuna | 3.818 / 3.727 | 2.319 / 2.796 |
| 20 | Kupua | 7.330 / 6.285 | 5.229 / 5.015 |
| 20 | Kahuna | 9.397 / 6.263 | 7.343 / 5.353 |
| 40 | Kahuna | 11.252 / 14.575 | 9.757 / 12.339 |
| 40 | Kupua | 17.870 / 12.140 | 14.855 / 10.038 |
| 60 | Kahuna | 17.887 / 17.871 | 15.401 / 14.460 |
| 60 | Kupua | 16.348 / 17.553 | 14.374 / 13.413 |
| 100 | Kahuna | 26.404 / 37.518 | 25.476 / 27.038 |
| 300 | Kahuna | 77.538 / 172.845 | 71.104 / 68.388 |
| 500 | Kupua | 129.982 / 611.075 | 121.490 / 113.074 |

The loader span runs from the first backend processing attempt to the last
logged success. All 24 arms matched their expected counts. At 300 and 500,
Kahuna's loader spans were shorter even though its final ACKs were much later.
At 500, its last loader success was at +115.689 s, its last observed loader
completion at +334.430 s and its last ACK at +611.075 s. These are batch tails,
not a same-file trace or attribution to a particular client operation.

Kahuna led in all five 2–20-file observations, narrowly at ten. The two
40-file orders split, with different loader spans; at 60 one pair was
essentially tied. Kupua led all three 100+ observations. The ten-file pair's
verification and traffic cutoffs differ; the 300-file Kahuna verifier timed
out three times before passing. Both ACKs remain valid, with no readback ratio
for those two rows. The chart's faint Upload dots show the original matched
pairs, not the intervening Kupua-only repeat.

[Full run records, limits and loader correlation](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#22-december-fresh-matched-upload-refresh)
· [Controlled first-edit timings](#upload-first-edit-and-save).

<details>
<summary>Original Upload campaign: setup, historical timings and unpaired cases</summary>

**Clean restart verified:** media-api, Thrall, loader, metadata-editor and
Kahuna health checks returned 200. Elasticsearch and LocalStack were healthy,
the application index had zero documents, and LocalStack reported `60s`.
The untimed hosted bootstrap passed with exact indexed and owning filename
Description. It is the untouched JPEG control. A separate 21 December
guarded label add on a newly uploaded large JPEG verified the intended label,
preserved the indexed metadata and a second large JPEG control, and left both
owning Description and Rights maps unchanged. One ACK, no trips or pending
writes, guard restored. The bootstrap JPEG was not edited.

**Source pools:** `/Volumes/Data/Downloads/Internet Downloads/sample-images-main/docs`
for small files (2,000 JPEGs); `/Volumes/Data/Downloads/Internet Downloads/OUubbxlJ`
for large files (20 JPEGs, 13 TIFFs and one PNG; 14 files over 20 MiB).
Use copies only. Check and strip personal or sensitive metadata before pairing;
verify captionlessness independently before the timed arms. Exercise large
JPEGs as a separate byte-size stratum, and qualify the mixed TIFF/PNG workflow
separately. Confirm the local loader/nginx limit can accept the chosen files
before staging; a size-limit rejection is not a client throughput result.

Use the same captionless JPEG sources for both apps within each pair. Make
fresh copies with ExifTool and change only one small, ignored XMP test marker
using equal-length synthetic values. Before admission, verify all hashes are
distinct and absent from loader and media-api, corresponding bytes match
outside that edited metadata, pixel content and dimensions match, and the
marker does not become an application field. Match filename lengths and use
distinct ingest names; derive each expected automatic Description from its
own submitted filename. No presets. Alternate app order and record actual
corpus size before each arm because successful uploads grow the index.

| Files per app | App order | Bytes per app / starting corpus | Last storage ACK / first-observed COMPLETED tail | Last automatic Description ACK / app finish | Independent indexed and owning Description matches | Status GETs / longest frame gap | Outcome / significant oddities |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 2 | Kahuna, then hosted Kupua | 29,292 bytes each; 1 then 3 indexed | Kahuna 0.091 / 0.783 s; Kupua 0.195 / 2.359 s | Kahuna 1.388 / 1.342 s (jobs); Kupua 2.620 / 3.179 s (Activity) | Final indexed 2/2 exact and control unchanged in both; owning not independently measured for pair | 4 / 26 ms Kahuna; 4 / 33 ms Kupua | Both complete; one exploratory pair |
| 2 repeat | Hosted Kupua, then Kahuna | 29,292 bytes each; 5 then 7 indexed | Kupua 0.303 / 2.486 s; Kahuna 0.113 / 0.813 s | Kupua 2.720 / 3.288 s (Activity); Kahuna 1.413 / 1.380 s (jobs) | Final indexed 2/2 exact and control unchanged in both; owning not independently measured | 4 / 34 ms Kupua; 4 / 67 ms Kahuna | Both complete; Kahuna led on the shared ACK and loader milestones in both orders |
| 10 | Kahuna, then Kupua | 146,560 each; 9 then 19 indexed | Kahuna 0.335 / 3.347 s; Kupua 0.944 / 3.703 s | Kahuna 3.408 / 3.371 s; Kupua 6.077 / 6.618 s | Indexed 10/10 at 4.164 s Kahuna and 7.432 s Kupua; owning not independently read | Kahuna 40 / 117 ms; Kupua 20 / 34 ms | Both complete, controls unchanged. First check: Kahuna 9 present, 5 exact; Kupua 10 present, 8 exact. |
| 20 | Kupua, then Kahuna | 293,120 each; 29 then 49 indexed | Kupua 1.531 / 7.327 s; Kahuna 0.564 / 6.654 s | Kupua 7.508 / 8.062 s; Kahuna 6.788 / 6.765 s | Indexed 20/20 at 8.740 s Kupua and 7.609 s Kahuna; owning not independently read | Kupua 49 / 50 ms; Kahuna 86 / 576 ms | Both complete, controls unchanged. First check: Kupua 20 present, 16 exact; Kahuna 19 present, 16 exact. Gaps over 100 ms: Kupua 0, Kahuna 29; repeat before attributing cause. |
| 60 | Kahuna, then Kupua | 879,360 each; 109 then 169 indexed | Kahuna 1.522 / 17.972 s; Kupua 4.909 / 15.625 s | Kahuna 19.978 / 19.132 s; Kupua 17.905 / 18.435 s | Indexed 60/60 on first check: 20.851 s Kahuna, 18.559 s Kupua; owning not independently read | Kahuna 362 / 575 ms; Kupua 160 / 58 ms | Both complete, control unchanged. Kupua led at loader and Description despite slower storage. Gaps over 100 ms: Kahuna 125, Kupua 0. Reverse this crossover anchor. |
| 40, run 40 | Kahuna, then Kupua | 586,240 each; 3,049 then 3,089 indexed | Kahuna 1.437 / 12.396 s; Kupua 2.924 / 10.851 s | Kahuna 12.938 / 12.650 s; Kupua 12.941 / 13.463 s | Indexed 40/40 at 13.147 s Kahuna and 14.340 s Kupua; both controls unchanged | Kahuna 230 / 508 ms; Kupua 93 / 42 ms | Description ACK effectively tied. Kupua first check 39/40 exact then all exact. Gaps above 100 ms: Kahuna 82, Kupua 0. |
| 40 repeat, run 41 | Kupua, then Kahuna | 586,240 each; 3,129 then 3,169 indexed | Kupua 3.065 / 8.915 s; Kahuna 1.427 / 12.505 s | Kupua 11.105 / 11.627 s; Kahuna 13.159 / 12.823 s | Indexed 40/40 on first check: Kupua 11.851 s, Kahuna 13.692 s; both controls unchanged | Kupua 80 / 50 ms; Kahuna 259 / 567 ms | Kupua led on loader in both orders, narrowing that bracket to 20-40. Description ACK is near crossover at 40, not a repeatable material lead in both orders. Gaps above 100 ms: Kupua 0, Kahuna 81. |
| 60 repeat | Kupua, then Kahuna | 879,360 each; 229 then 289 indexed | Kupua 5.126 / 15.743 s; Kahuna 2.334 / 21.800 s | Kupua 17.392 / 17.913 s; Kahuna 23.460 / 22.725 s | Indexed 60/60 at 18.815 s Kupua, 24.986 s Kahuna; owning not independently read | Kupua 159 / 50 ms; Kahuna 463 / 574 ms | Both complete, control unchanged. First check 59/60 Kupua, 58/60 Kahuna; gaps over 100 ms 0 vs 151. Crossover bracket is 20 to 60 for loader and Description, not storage. |
| 20 repeat | Kahuna, then Kupua | 293,120 each; 69 then 89 indexed | Kahuna 0.389 / 5.686 s; Kupua 1.480 / 7.220 s | Kahuna 6.120 / 5.931 s; Kupua 7.713 / 8.234 s | Indexed 20/20 at 6.933 s Kahuna and 8.905 s Kupua; owning not independently read | Kahuna 83 / 516 ms; Kupua 42 / 41 ms | Both complete, control unchanged. First check: Kahuna 19 present, 16 exact; Kupua 20 present, 19 exact. Gaps over 100 ms again Kahuna 29, Kupua 0. Signal repeated in both orders; onset and cause unknown. |
| 100 | Kahuna, then Kupua | 1,465,600 each; 349 then 449 indexed | Kahuna 2.548 / 31.276 s; Kupua 8.361 / 26.485 s | Kahuna 37.944 / 35.509 s; Kupua 28.273 / 28.799 s | Indexed 100/100 at 39.784 s Kahuna, 29.868 s Kupua; owning not independently read | Kahuna 587 / 833 ms; Kupua 282 / 50 ms | Both complete, control unchanged. Kupua first check 99 exact; Kahuna 100. Gaps over 100 ms: Kahuna 228, Kupua 0. |
| 300 | Kupua, then Kahuna | 4,396,800 each; 549 then 849 indexed | Kupua 25.256 / 78.341 s; Kahuna 7.023 / 87.145 s | Kupua 80.611 / 81.128 s; Kahuna no finish, last admitted ACK 196.845 s | Kupua 300/300 at 82.664 s, control unchanged; Kahuna stopped-arm check 300 present, 289 exact; owning not independently read | Kupua 886 / 42 ms; Kahuna 1,267 / unavailable (no receipt) | **Guard cutoff, not a confirmed integrity bug:** Kahuna crossed 180 s; 289 admitted Description writes eventually ACKed, 11 late attempts blocked, none replayed. Harness readback failed twice; separate 50-ID pages verified the partial result. Related [KAH-001](bug-backlog.md#kah-001) context, not a reproduction. |
| 500 | Kupua, then Kahuna | 7,328,000 each; 2,049 then 2,549 indexed | Kupua 40.467 / 130.170 s; Kahuna 10.755 / 227.645 s | Kupua 130.380 / 130.893 s; Kahuna 590.190 / 566.134 s | Kupua 500/500 at 132.357 s and full control unchanged. Kahuna timed check failed; later 25-ID reads found 500/500 exact and matching control Description only | Kupua 1,478 / 42 ms; Kahuna 2,063 / not retained | Kupua first check passed, zero gaps above 100 ms. Kahuna checkpoint at 187.716 s: 306 loader completions, 278 Description ACKs; all 500 later ACKed with zero trips. First 50-ID page timed out and verification crossed the 600 s emergency deadline; stopped-arm 50-ID check also timed out. No app write was blocked or replayed. |
| 300 repeat, run 301 | Kahuna first; Kupua not run | 4,396,800; 1,149 indexed at start | Kahuna 6.955 / 76.931 s | Kahuna 195.271 / 184.512 s | Timed verifier failed; separate 50-ID reads found 300/300 exact, control Description matched | Kahuna 1,298 / not retained | At the passive checkpoint (183.065 s observed), 278 Description ACKs. All 300 later ACKed with no guard trips or pending writes. Timed verification and full control-preservation proof not established for this arm. |
| 300 repeat, run 302 | Kahuna, then Kupua | 4,396,800 each; 1,449 then 1,749 indexed | Kahuna 6.202 / 145.366 s; Kupua 23.273 / 78.216 s | Kahuna 221.716 / 211.492 s; Kupua 78.389 / 78.911 s | Both 300/300 and control unchanged. Kupua first check 79.717 s; Kahuna first verifier page timed out, manual read-only check 240.581 s not directly comparable | Kahuna 1,359 / 5,725 ms; Kupua 879 / 42 ms | Kahuna passive check at 183.310 s: 256 Description ACKs. All 300 later ACKed, no trips. Gaps above 100 ms: Kahuna 1,010, Kupua 0. Both guards restored. |
| Large JPEGs / 2 | Hosted Kupua, then Kahuna | 59,531,183 bytes each; 5,909 then 5,911 indexed | Kupua 1.691 / 7.828 s; Kahuna no storage ACK or loader completion | Kupua 8.006 / 8.521 s (Activity); Kahuna neither observed | Kupua 2/2 indexed at 9.637 s; control unchanged. Kahuna both identities absent from media-api; loader status `PREPARED` on both. Target owning metadata not measured. | Kupua 7 / 42 ms; Kahuna 0 / not measured | Kupua complete, guard restored. Kahuna prepared both files, then two admitted storage PUTs failed; no queue or Description writes. Not a completed timing pair. |
| Large JPEGs / 10 | Not run | Not measured | Not measured | Not measured | Not measured | Not measured | Parked pending a bounded check of the two-file storage rejection. |
| Large mixed format / 17, then 34 if qualified | Not run | Not measured | Not measured | Not measured | Not measured | Not measured | Historical 34-file work is linked below. Current non-JPEG admission and the two-file storage rejection are unresolved; no escalation. |

</details>

**Two large JPEGs (21 December).** Same disposable Grid and JPEG control,
foreground Chrome at 1291 x 915 CSS pixels, DPR 2, synthetic file-input
change; disk picker excluded. Hosted entry `index-hTeb_0t-.js` was rebuilt
and matched byte-for-byte to the served asset. Copies were captionless,
27,728,078 and 31,803,105 bytes (7,586 x 10,339 and 7,393 x 11,390).
Each pair matched after removing its fixed-width JPEG comment; all four
file identities were distinct and fresh. The operator restarted nginx with
`666m`; the loader and signed-storage vhosts both showed that setting.
The unchanged Kupua control verified on all three indexed samples (1/2,
1/2, then 2/2 exact). Kahuna's two signed-storage failures were observed
by 341 ms. At commit epoch `1797829280716`, nginx access logs matched one
prepare HTTP 200 and two signed PUT HTTP 400s. No oversized-body marker was
observed; the recorder tripped zero times. Its grouped stopped
read failed, but bounded exact-ID reads found two media-api 404s and two
loader `PREPARED` states. No resend or attribution to Kahuna, nginx or
LocalStack internals follows from these observations. The Kahuna tab was
closed with its stopped guard still installed; Kupua's guard was restored
and its temporary connection policy ended on navigation. Snapshot overlap
unknown.

Read-only log follow-up found local S3 activity in the commit window, but no
matching LocalStack PUT error or HTTP 400 in the retained service log. The
bounded nginx error log showed no oversized-body, invalid-request or upstream
timeout marker. This does not identify the rejecting layer. The ten-file and
mixed-format tiers were not escalated on this evidence.

The two-file pair used synthetic 1,200 x 1,200 JPEGs with identical pixel data
and equal-length ignored JPEG comments to distinguish identities. Hosted
entry was `index-BudiwhIy.js` (`59d8ced3b`). Kupua's first independent read
at 3.179-3.209 s found both images but zero expected indexed Descriptions;
its second at 3.711-3.776 s found both exact. Kahuna's controller did not start
independent verification until 5.514 s, so its 5.577 s result is not a
comparable indexing-lag measurement. Both guards were restored without replay.
In the reverse-order pair, the same controller rule began verification once
the app receipt, both loader completions and both Description ACKs were present.
Kupua found 2/2 at 3.289-3.317 s. Kahuna found 1/2 at 1.415-1.438 s and
1.939-1.966 s, then 2/2 at 2.468-2.497 s. These are observed check windows,
not index-transition timestamps. Both guards were restored with no replay.

For the Upload Form arrow, first run a **settled** Description overwrite
source-to-peers pair at 10 and 100 files. Start from independently verified
filename Descriptions; time source Save to arrow readiness, then the arrow
itself. Record whether Kahuna also writes the source; don't report equal work
if recipient sets differ. Require the exact intended peer values, preserved
unrelated metadata and an untouched control. If both drivers qualify, add one
500-file settled arrow pair and one separately staged overlap: start a Byline
arrow on the first successful Description-arrow ACK. A during-ingest variant
is separate: use the same declared ready-peer count and trigger in both apps,
record remaining uploads and automatic Description writes, and check only the
captured peers, not images that arrive later. Verify that no automatic
Description clobbers a manual edit. Keep these clocks separate from upload
completion. The [arrow run card](browser-playbook/editing-comparisons-upload.md#upload-description-arrows)
uses one guard for upload, source save and arrow.

| Files / phase | App / order | Source Save to ACK / arrow ready | Actual peers / source writes | Arrow first PUT / last ACK / app finish | Independent peer values / unrelated preservation | Longest frame gap / outcome |
| --- | --- | --- | --- | --- | --- | --- |
| 10 / settled Description, fixture 221 | Kupua first | Source ACK +90 ms / ready observed +5,295 ms | 9 peers / 0 source rebroadcasts | +79 / +276 ms from click / not measured | 10/10 owning and indexed; unrelated fields and control unchanged | Live qualification passed; guard restored |
| 10 / settled Description, fixture 221 | Kahuna second, before recorder fix | No dispatch | None | Not measured | 10 automatic ACKs, no manual edits | Recorder refused 50 older editable non-subscribers; guard restored after upload settled |
| 10 / settled Description, fixture 222 | Kahuna retry | Source ACK +60 ms / ready observed +878 ms | 9 peers / 1 source rebroadcast | first PUT +1 ms; last peer ACK +221 ms / app finish not measured | 10/10 owning and indexed; unrelated fields and control unchanged | Live qualification passed; guard restored |
| 100 / settled Description, fixture 224 | Kupua first | +71 ms to ACK / +983 ms to observed ready | 99 peers / no source rebroadcast | +372 / +1,891 ms from click / app finish not measured | 100/100 owning and indexed; unrelated fields and control unchanged | 42 ms whole-arm max frame gap; guard restored |
| 100 / settled Description, fixture 224 | Kahuna second | +116 ms to ACK / +1,392 ms to observed ready | 99 peers / 1 source rebroadcast | +3 / +2,933 ms from click / app finish not measured | 100/100 owning and indexed; unrelated fields and control unchanged | 909 ms whole-arm max frame gap; guard restored |
| 100 / settled Description, fixture 226 | Kahuna first | +114 ms to ACK / +1,445 ms to observed ready | 99 peers / 1 source rebroadcast | +5 / +3,679 ms from click / app finish not measured | 100/100 owning and indexed; unrelated fields and control unchanged | 800 ms whole-arm max frame gap; guard restored |
| 100 / settled Description, fixture 226 | Kupua second | +64 ms to ACK / +6,630 ms to observed ready, including a refused pre-dispatch check | 99 peers / no source rebroadcast | +319 / +2,101 ms from click / app finish not measured | 100/100 owning and indexed; unrelated fields and control unchanged | 43 ms whole-arm max frame gap; guard restored |
| 500 / settled Description, fixture 227 | Kupua first | +59 ms to ACK / +1,013 ms to observed ready | 499 peers / no source rebroadcast | +290 / +9,422 ms from click / app finish not measured | 500/500 owning and indexed; unrelated fields and control unchanged | 50 ms whole-arm max gap; guard restored |
| 500 / settled Description, fixture 227 | Kahuna second | +486 ms to ACK / +1,199 ms to observed ready | 499 peer ACKs / 1 source rebroadcast ACK | +22 / +48,249 ms from click / app finish not measured | 10/10 sampled indexed exact; full owning/indexed verification and final control check not established | All writes ACKed; two bounded verifications timed out on page 1; settled guard restored; no replay |
| 100 uploads + auto filename Description, then manual Description and Byline arrows, fixture 230 | Kahuna first | Byline click 268 ms after Description click; 1 peer ACK, 98 outstanding and in flight | 99 peers + source per arrow | Last Description peer ACK +2,860 ms; last Byline ACK +4,434 ms from respective clicks | 100/100 owning and indexed on first check; unrelated fields and control preserved | From upload dispatch: 49.248 s to last write ACK, 71.234 s to verified completion. 892 ms whole-arm max gap; guard restored |
| 100 uploads + auto filename Description, then manual Description and Byline arrows, fixture 230 | Kupua second | Byline click 491 ms after Description click; 1 peer ACK, 98 outstanding, 18 in flight | 99 peers per arrow, no source rewrite | Last Description peer ACK +2,673 ms; last Byline ACK +4,917 ms from respective clicks | 64/100 exact on first indexed check, then 100/100 owning and indexed; unrelated fields and control preserved | From upload dispatch: 41.074 s to last write ACK, 42.973 s to verified completion. 42 ms whole-arm max gap; guard restored |
| 500 uploads + auto filename Description, then manual Description and Byline arrows, fixture 231 | Kupua first | Byline click +474 ms; 0 uploads left, 1 peer ACK, 498 outstanding, 16 in flight | 499 peers per arrow, no source rewrite | Last Description peer ACK +9.660 s; last Byline ACK +20.837 s from respective clicks; Byline transport started 265 ms after last Description ACK | 500/500 owning and indexed on first check; unrelated fields and control preserved | From upload dispatch: 164.095 s to last write ACK, 168.678 s to verified completion. 50 ms arrow-window and whole-arm max gap; guard restored |
| 500 uploads + auto filename Description, then manual Description and Byline arrows, fixture 231 | Kahuna second | Byline click +17.957 s; 0 uploads left, 1 peer ACK, 498 outstanding and in flight | 499 peers plus source per arrow, all ACKed | From upload dispatch: 826.689 s to last write ACK | 1,353.398 s to verified completion; 500/500 owning and indexed on first completed check, unrelated fields and control preserved | 14.852 s arrow-window max gap, 486 gaps over 100 ms; 15.783 s whole-arm max gap; guard restored |

| 10 / during ingest, fixture 223 | Kahuna first | Source trigger 2, arrow trigger 4; source refused before dispatch | None | Not measured | 10/10 indexed filename Descriptions after upload | Miss observed at 3 loader / 3 filename ACKs; no guard trip; guard restored |
| 10 / during ingest, fixture 223 | Kupua second | Same triggers; source refused before dispatch | None | Not measured | 10 automatic filename ACKs after upload; independent readback not taken | Miss observed at 4 loader / 3 filename ACKs; no guard trip; guard restored |
| 10 / controlled during ingest, fixture 225 | Kahuna first | +48 ms to ACK / +790 ms to observed ready | 3 peers / 1 source rebroadcast | +1 / +118 ms from click / app finish not measured | 10/10 owning and indexed; six late filename Descriptions and control preserved | 533 ms whole-arm max frame gap; 6 storage PUTs held at click; guard restored |
| 10 / controlled during ingest, fixture 225 | Kupua second | +69 ms to ACK / +1,051 ms to observed ready | 3 peers / no source rebroadcast | +55 / +110 ms from click / app finish not measured | 10/10 owning and indexed; six late filename Descriptions and control preserved | 58 ms whole-arm max frame gap; 1 storage PUT held at click; guard restored |

Readiness times above are first observations and include operator polling.
Frame gaps cover the entire run, not just the arrow. At 100, Kahuna dispatched
its first peer PUT sooner and Kupua reached the last peer ACK sooner in both
observed orders. Neither natural 10-file
attempt reached the arrow. Fixture 225 held the last six staged storage PUTs
until 15 s from start, with four ready in both apps at click. Kahuna had started
all six held requests, Kupua one; six remained unfinished in both. This
qualifies recipient preservation during overlap, not natural throughput or
equal transport pressure. Kahuna's first indexed check was 5/10 exact (7
visible); the next was 10/10, with no replay.

In fixture 227 Kahuna's upload receipt was at 617.797 s and its last automatic
filename ACK at 640.835 s. Both verification calls spent four attempts on
page 1 (25 IDs). A separate ten-ID read took 12.471 s and returned ten exact
indexed descriptions. This is incomplete verification, not an established
data-integrity defect. LocalStack 4.5.0 had the 60 s snapshot setting; no SDK or
snapshot correlation was collected that attributes this arm to GRID-035.

**Competing-arrow qualification (10 settled uploads).** Both apps fired
Byline with 1 Description peer ACK, 8 Description peer writes in flight, and 0
uploads remaining. Kupua (228) sent 9 Description and 9 Byline peer PUTs;
Kahuna (229) sent the same peer counts plus one source PUT per arrow. Both
verified 10/10 exact in owning and indexed metadata, preserved unrelated
fields and the control, and restored their guards. Kahuna's initial polling
attempt (228) missed the window (3 outstanding when checked); no Byline arrow
was sent and the guard was restored after settlement. The retry used an
ACK-driven trigger. These are correctness qualifications, not timing rankings.

At 100 (fixture 230), both apps finished ingest and automatic filename
Descriptions, then saved the two source values and clicked the manual
Description arrow. The manual Byline arrow followed the first Description
peer ACK, with zero uploads remaining. Total times start at upload dispatch,
exclude staging, and include source edits and operator/recorder waits. Verified
completion also includes owning and indexed readback; it is not an app receipt.
Kahuna began Byline transport 2,590 ms before its final
Description peer ACK; Kupua began Byline transport 558 ms after its final
Description peer ACK. Matching the click trigger does not equalize transport
pressure. Neither arm showed lost output. Kupua's first indexed check was
incomplete but the next converged without replay. The whole-arm frame gaps
flag a responsiveness difference worth following, but do not locate it in
the arrows. A 500-file arm would probe whether the same workflow loses
responsiveness, completion or correctness at scale. Prior Kahuna 500-file
single-arrow verification was incomplete, so distinguish a verification
limit from an edit failure before claiming a boundary.

In fixture 231 Kahuna briefly showed one card queued after the loader resource
already returned `COMPLETED`, and later stayed at 499 uploaded cards and 499
automatic filename ACKs while reads continued. It recovered to 500 before the
manual edits. During the manual arrow window, metadata-editor logged 1,000
PUT entries in about 24 s; the browser's last arrow ACK came 84.305 s after the
first click. Log entries are not handler durations and do not localize the
browser delay. No GRID-035 attribution follows from these observations.

**Historical anchors:** [2–100 JPEGs](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#hosted-upload-comparison-1718-december),
[500-file upload and overlapping arrows](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#post-fix-500-file-upload-and-overlap-1-december),
[34-file mixed format](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#mixed-upload-34-files-12-december),
[3,000-file hosted stress](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#kup-062-3000-file-hosted-repeat-2-december).
These guide size selection; compare only like file mixes and action boundaries.

### Pressure and Failure Boundaries

After qualifying the large-batch guard and the matched 500-file pair, consider
1,000 and then 3,000 files per app as separate pressure arms with fresh, matched
inputs and explicitly approved budgets. Keep uploader state and prior batch
history comparable. Add intermediate sizes only to narrow a boundary. There
is no requirement to run every size or to drive uploads to 5,000 just because
the edit corpus needs that many targets. Stop escalating after a meaningful
failure; use a bounded repeat or smaller bracket to corroborate it. After the
deadline, keep the write guard until safe settlement and do not replay unknown
work. Bound passive follow-up as well as the timed arm.

The recorder supports explicit long write windows without extending per-read
timeouts or expanding the exact write allowlist. A new 3,000-file synthetic
repeat is upload-only, after the 1,000-file bracket; use the
[upload run card](browser-playbook/editing-comparisons-upload.md#reuse-the-upload-comparator)
for matched budgets and separate readback. The historical hosted run mixed
embedded-caption and captionless files and had an unconfirmed tail. It is a
failure-boundary witness, not a clean baseline for this new fixture.

Record *what fails first*: input or arrow readiness, sustained UI freezes,
transfer rejection, loader failure, app polling expiry, or missing/overwritten
metadata. Report time and count at first failure, the app's state at the cutoff,
and independently verified backend progress after the cutoff. An image may be
indexed despite the app giving up, and still lack its filename Description.
Mark the last passing and first failing size per symptom rather than implying a
universal limit. Apply the same reasoning to 5,000-target edit selection versus
save: a selection failure does not establish a write limit.

| Files per app | App / order | First responsiveness or correctness failure (time / progress) | At cutoff: app complete / failed / unconfirmed | At follow-up: indexed / exact filename Descriptions / missing or incorrect manual edits | Verdict / next bracket |
| ---: | --- | --- | --- | --- | --- |
| 500 | Hosted Kupua, then Kahuna (upload-only run above) | Kahuna still at 306 loader completions and 278 Description ACKs at the 187.716 s passive checkpoint; first responsiveness failure not retained | Kupua app finished at 130.893 s; Kahuna app signal at 566.134 s and all 500 Description ACKs by 590.190 s, but verification crossed the 600 s emergency deadline | Kupua 500/500 exact and control unchanged; separate later Kahuna reads found 500/500 exact and verified only the control Description | App write completion established on both; Kahuna timed verification and full control proof incomplete. Not a fully qualified pressure baseline. |
| 1,000 | No matched run | Not measured | Not measured | Not measured | The updated verifier passed isolated 3,000-ID paging and cutoff checks. That does not supply the missing live 500-file Kahuna verification or an approved pressure budget. |
| 3,000 | Historical hosted-only, mixed caption state | At 365 s all transfers ACKed; 1,176 complete. No matched responsiveness measure. | At 684 s: 1,832 complete and 1,168 unconfirmed. | All 3,000 indexed by 845 s. All 400 completed captionless images had filename Descriptions; 200 captionless images in the unconfirmed tail lacked them. | [KUP-062 historical witness](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#kup-062-3000-file-hosted-repeat-2-december), not a current captionless pair. No escalation before 1,000 qualifies. |

## Corpus and Controls

This campaign used a disposable corpus and the local 60-second Kinesis snapshot mitigation. The bootstrap image and preservation check were outside the matched clocks. Recorded cutoff arms are not permission to replay or reset. For a fresh study, follow the [recorder playbook](browser-playbook/editing-comparisons.md).

## Workload Matrix

Core timing families are labels (membership mutations), Description overwrite
(ordinary metadata-map merge and replacement), and publisher Rights (Rights
write, confirmation, then derived-field write). Do not repeat the Description
ladder for Title, Credit or another scalar with the same execution path. Check
label add and removal at shared anchors before treating their curves as alike.
Description append is a mixed-baseline correctness check at 10 and 100; City
is a sparse/inherited-field correctness check at 1, 10 and 100. Escalate either
only if the apps do equivalent work and the result would change a decision.
Library and lifecycle use distinct commands and eligibility: start small and
at 100 rather than inheriting the full scalar ladder. Keep Upload Form arrows
separate from Search saves: compare actual peers and any source rewrite, and
separate settled arrows from contention with automatic ingest Descriptions.

Sizes below are proposed image counts, or file counts for Upload. Start at
the anchors and add an intermediate point only when needed to bracket a change
in relative performance or a responsiveness limit. Do not fill unsupported
cells with a different operation or infer a hard limit from a single run.

| Workflow | Small | Medium | Large / boundary | Equivalence or escalation gate |
| --- | --- | --- | --- | --- |
| Label add / remove | 1, 10, 20 | 50, 100, 300 | 500, 1,000, 1,500, 3,000, 5,000 as qualified | Exact membership and preserved labels; bounded Kahuna selection test first; qualify the hosted bulk recorder beyond 300 |
| Description overwrite | 1, 10 | 50, 100, 300 | 500, then 1,000, 1,500, 3,000, 5,000 where qualified and informative | Same exact raw replacement; hosted bulk driver needs qualification |
| Description append | 10 | 100 if representative | Not first pass | Mixed baselines; verify per-target resulting text rather than a uniform overwrite |
| Location: City only | 1, 10 | 50, 100 | 300 or 500 | Match effective and raw starting location; record non-equivalent Kahuna payload separately |
| Publisher Rights + derived fields | 10 | 50, 125 | 500 after uniform supported cohort qualifies | Match category, publication, Creator transition and derived work |
| Library add / remove | 10 | 50, 100 | 300 if useful | Match archive state and leases; count selection-wide reads |
| Delete / Undelete | 5 or 10 | 50, 100 | 300 or 500 | Archived eligible cohort, protected control, exact delete and restore markers; qualify hosted driver |
| Fresh captionless JPEG upload | 2, 10, 20 | 60, 100, 300 | 500, 1,000, 3,000 progressively | Equal paired bytes and dimensions, fresh identities, exact filename metadata |
| Large files | 2 large JPEGs | 10 large JPEGs; 17 mixed | 34 mixed if qualified | Bracket per-file and total bytes separately; proxy refusal is not a client limit |
| Upload Form arrows | 10 | 50, 100 | 300 or 500 if informative | Separate settled and during-ingest arms; record actual recipients, source rewrites and outstanding upload work |

Corpus size is the total indexed; workload size is the file count submitted
or the number of images actually targeted. Build 5,000 eligible edit targets
plus controls and headroom with timed uploads and separately counted untimed
replenishment. Match edit baselines on a settled corpus; for fresh uploads log
each arm's starting count because the first arm changes the corpus.

Start at the listed anchors, including above the first lead reversal: transfer,
processing, UI responsiveness and confirmation may dominate at different
sizes. At a suspected crossover, repeat both bounding sizes in both app
orders before adding a midpoint. Candidate additions are 50 or 75 near 60,
150 or 200 between 100 and 300, and 750 or 1,500-2,000 around an upload pressure
boundary. For a first failure, record the last successful size and the failing
size, layer, partial outcome and remaining work; only bracket further with a
fresh arm under the campaign stop rules. Never replay an uncertain write.

Recorder admission is not proof that an operation or volume has been measured. Treat distinct service contracts separately and mark unmatched rows as gaps.

For publisher Rights, the [20 December committed-source follow-up](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-hosted-rights-by-id-refresh-2026-12-20)
already covers 10 and 50 targets and a 100-target Kupua arm, with separate
Rights and derived ACKs and full/owning verification. It used Kupua's mounted
executor, not its visible multi-selection Save handler. Treat it as historical
executor evidence, not a missing baseline to rerun or end-to-end UI parity.

## Results Templates

For Upload Form rows, spell out the ordered workflow: upload, automatic
filename Description, manual source saves, and each manual arrow. State
whether ingest had settled at click, the actual trigger and recipient counts
(including any source rewrites), and whether writes overlapped on the wire.

| Fixture / ordered workflow | App / order | Actual click trigger and targets | Upload dispatch to last write ACK | Upload dispatch to verified completion | Arrow-window / whole-run frame gaps | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| Size; automatic step(s); manual step(s) | App and run order | Uploads remaining; prior peer ACKs, outstanding and in flight; peers/source | Elapsed, excluding staging | Elapsed including independent checks, or incomplete | First manual arrow click through last arrow ACK; whole run separately | Exact/expected, untouched control, first failure or cutoff and cleanup |

Totals include recorder/operator waits. Keep app receipts, write ACKs and
independent verification distinct. Do not substitute a sample for full
verification or attribute a whole-run frame gap to an individual arrow.

For hosted/Kahuna label anchors, install the startup relay and label pilot on
ordinary Search with `nonFree=true` in both apps for the unfiltered range.
Call `__labelPilot.stageLabelRange({offset, size})` in the
first app and pass its `order` as `expectedOrder` in the second. The pilot
loads the exact local range and uses the next image as the control; Kahuna
must also load matching rows through its Search controller. If staging has
captured the exact selection but the editor is still opening, call `prepare()`
and require `ready: true`. Call `runLabelAndReport(label)` only on the
foreground tab. Require exact verification, every expected ACK, no trips or
pending writes, and restored cleanup. To reuse the same cohort, reinstall the
pilot, stage with `remove: label` and the same order digest, then verify
removal and recheck the other app's baseline. Record restoration separately
from timed removal comparisons.

The first 20/50 pairs used offsets 32/64; their reverse repeats used 120/160.
The 100 pairs used 224 and 352. Offsets describe staging at the time, not
permanent identities. The last app's label remains on each tested cohort.
The reverse 100 pair initially paused after Kahuna's verified add. A fresh
range had the same 101 members but only 99 matching positions. Use the original
in-memory ordered IDs from the other app, not the current positions. Load those
targets through Kahuna Search, then use
`stageCapturedLabels({cohort, expectedOrder, remove: label})` to validate the
original digest and keep the same control. Kahuna's guarded removal verified
100/100 and Kupua independently rechecked its original baseline before timing.
The reverse anchor label remains on the 100 targets after Kupua's add.

In every result table, start the outcome cell with **⚠️ [bug ID](bug-backlog.md#kah-001)**
when independent readback confirms a real data-integrity error. Use the actual
KAH, GRID, or KUP ID and anchor for the responsible component; open a backlog
entry if none owns it. Name the affected app and state the expected versus
actual outcome and count in that same cell. Keep the campaign stop and no-replay
rules. Do not use the warning for transient readback lag that resolves, slow UI,
recorder failures, or guard-blocked writes alone; label those outcomes separately.

Use one row per attempted arm and alternate app order and equivalent value
transitions. Put staged membership and verification outside the save clock;
record readiness separately. Use explicit values for invalid, non-equivalent,
unsupported or censored outcomes. A shorter app signal is not a win without
correct independent readback. Keep ACK, app event and independent readback as
distinct milestones. Record sanitized aggregates only.

### Search Label Add Repeats at 10, 20, 50 and 100

These are Kupua-only repeats on 21 December, mapped to the earlier paired
arms by workflow and size. Kahuna was not rerun. Equivalent starting labels,
recipient selection, and the excluded control were staged and checked; exact
historical identities were not reconstructed from offsets. Foreground Chrome
1355 x 915 at DPR 2 used a scripted Save on the same disposable Grid, with the
served hosted entry verified against the rebuilt `index-BZJqzuZR.js`. All 13
label arms below verified every indexed target and the control, with all writes
acknowledged, no guard trips or unknown writes, and guards restored. Owning
postconditions and native selection readiness were not timed. The recorded
exact indexed clock is a periodic sample, not the index transition.

Times are milliseconds from Save. Dispatch and ACK columns give the 10/50/90%
milestones. Peak/pause shows browser write concurrency and the longest dispatch
pause, including startup. Read work is app mget calls/IDs, image GETs, owning
metadata GETs and other API calls, in that order; verifier reads are separate.
Handler median/max is from the bounded metadata-editor log window. The final
column gives historical Kahuna last ACK, settlement and exact indexed sample.

| Kupua repeat | First dispatch / last ACK | Dispatch 10/50/90% | ACK 10/50/90% | Settlement / exact indexed | Peak / pause | App read work | Handler median / max | Historical Kahuna |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Add 10 | 68 / 285 | 68 / 69 / 70 | 205 / 252 / 279 | 780 / 693 | 10 / 68 | Route mix not retained; 0 owning GETs in logs | 117 / 159 | 244 / 782 / 1,191 |
| Add 20 | 91 / 429 | 91 / 92 / 93 | 175 / 280 / 410 | 779 / 2,120 | 20 / 91 | 1/20; 21; 0; 0 | 75 / 141 | 322 / 859 / 739 |
| Add 20 reverse reference | 60 / 424 | 61 / 62 / 63 | 143 / 247 / 412 | 752 / 766 | 20 / 60 | 1/20; 21; 0; 0 | 86 / 144 | 393 / 935 / 2,090 |
| Add 50 | 130 / 698 | 132 / 256 / 437 | 255 / 436 / 664 | 950 / 1,774 | 20 / 130 | 1/50; 51; 0; 0 | 54 / 114 | 1,183 / 1,745 / 2,152 |
| Add 50 reverse reference | 114 / 718 | 115 / 238 / 480 | 238 / 480 / 684 | 1,310 / 2,149 | 20 / 114 | 1/50; 72; 0; 0 | 59 / 113 | 814 / 1,424 / 2,203 |
| Add 100 | 263 / 1,588 | 264 / 750 / 1,246 | 448 / 1,035 / 1,495 | 2,218 / 3,383 | 20 / 263 | 2/200; 27; 0; 0 | 67 / 135 | 2,165 / 2,721 / not timed |
| Add 100 reverse reference | 319 / 1,924 | 320 / 729 / 1,244 | 507 / 972 / 1,817 | 2,532 / 3,574 | 20 / 352 | 2/200; 25; 0; 0 | 67 / 425 | 1,819 / 2,559 / 3,091 |

Commit epochs in table order: `1797891274865`, `1797891304115`, `1797891341074`,
`1797891462492`, `1797891467733`, `1797891474166`, `1797891482927`.

<details>
<summary>Earlier paired label-add tables (Kupua and Kahuna)</summary>

| Workflow / size / transition | App / order | Selection ready / longest frame gap | Save to first dispatch / final ACK | App signal / independent check | App reads (calls / IDs) and writes | Handler tail / verdict / significant oddities |
| --- | --- | --- | --- | --- | --- | --- |
| Label add / 10 | Hosted Kupua / first | Staged; not timed | Final ACK 383 ms | Settlement 892 ms; exact 10/10 with control unchanged by the final 2,085 ms sample | 10 successful writes | Complete; exact removal separately restored the baseline before Kahuna |
| Label add / 10 | Kahuna / second | Staged; not timed | Final ACK 244 ms | Settlement 782 ms; exact 10/10 with control unchanged by the final 1,191 ms sample | 10 successful writes | Complete; same targets and control, baseline rechecked before commit |
| Label add / 20 | Hosted Kupua / first | Staged; not timed | Final ACK 536 ms | Settlement 947 ms; first exact check 2,145 ms | 20 successful writes | Exact targets and control; guarded removal verified before Kahuna |
| Label add / 20 | Kahuna / second | Staged; not timed | Final ACK 322 ms | Settlement 859 ms; first exact check 739 ms | 20 successful writes | Exact targets and control; guard restored |
| Label add / 50 | Kahuna / first | Staged; not timed | Final ACK 1,183 ms | Settlement 1,745 ms; first exact check 2,152 ms | 50 successful writes | Exact targets and control; guarded removal verified before Kupua |
| Label add / 50 | Hosted Kupua / second | Staged; not timed | Final ACK 1,228 ms | Settlement 1,758 ms; first exact check 2,290 ms | 50 successful writes | Exact targets and control; guard restored |
| Label add / 20 reverse | Kahuna / first | Staged; not timed | Final ACK 393 ms | Settlement 935 ms; first exact check 2,090 ms | 20 successful writes | Exact targets and control; restoration verified |
| Label add / 20 reverse | Hosted Kupua / second | Staged; not timed | Final ACK 470 ms | Settlement 855 ms; first exact check 2,084 ms | 20 successful writes | Exact targets and control; guard restored |
| Label add / 50 reverse | Hosted Kupua / first | Staged; not timed | Final ACK 1,195 ms | Settlement 1,739 ms; first exact check 2,211 ms | 50 successful writes | Exact targets and control; restoration verified |
| Label add / 50 reverse | Kahuna / second | Staged; not timed | Final ACK 814 ms | Settlement 1,424 ms; first exact check 2,203 ms | 50 successful writes | Exact targets and control; guard restored |
| Label add / 100 | Hosted Kupua / first | Staged; not timed | Final ACK 1,990 ms | Settlement 3,009 ms; later exact check, not timed | 100 successful writes | Scheduled verifier ended too early; separate read-only check verified 100/100 and control. Restoration verified before Kahuna. |
| Label add / 100 | Kahuna / second | Staged; not timed | Final ACK 2,165 ms | Settlement 2,721 ms; later exact check, not timed | 100 successful writes | Same verifier caveat; separate read-only check verified 100/100 and control. |
| Label add / 100 reverse | Kahuna / first | Staged; not timed | Final ACK 1,819 ms | Settlement 2,559 ms; first exact check 3,091 ms | 100 successful writes | Exact targets and control. Positional restore refused after order shifted; ID-based restore verified before Kupua. |
| Label add / 100 reverse | Hosted Kupua / second | Original cohort and baseline rechecked | Final ACK 2,082 ms | Settlement 2,692 ms; first exact check 3,705 ms | 100 successful writes | Exact targets and unchanged control; no pending writes, guard restored. |

</details>

### Search label removal at 10

| Kupua repeat | First dispatch / last ACK | Dispatch 10/50/90% | ACK 10/50/90% | Settlement / exact indexed | Peak / pause | App read work | Handler median / max | Historical Kahuna |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Remove 10 | 130 / 290 | 130 / 131 / 156 | 208 / 244 / 270 | 755 / 693 | 10 / 130 | 1/10; 11; 10; 0 | 59 / 79 | 183 / 733 / 710 |

Commit epoch `1797891299914`. Used the exact cohort and control captured in the
10-image add, and verified absence and preservation without replay.

<details>
<summary>Earlier paired removal at 10</summary>

Same ten targets and excluded control at offset 896, Kahuna first. Before
each timed removal, a guarded setup added the same fresh label and verified
the intended membership. The second app checked the original ordered cohort
digest. Both removals verified exact indexed absence for 10/10, preserved all
other labels, checked the unchanged control and restored their guards. No
pending writes or trips; the original label membership was restored. Owning
post-write state and trusted Shift readiness were not measured.

| App | First dispatch / last ACK (ms) | Settlement / first exact indexed sample (ms) | Commit epoch |
| --- | --- | --- | --- |
| Kahuna first | 1 / 183 | 733 / 710 | `1797844825742` |
| Hosted Kupua second | 145 / 306 | 816 / 1,463 | `1797844870042` |

The first exact check is sampled and can finish before app settlement. One
app order does not establish an order-independent lead.

</details>

### Search Library Add and Remove at 10

Same ten exact recipients and one excluded control, verified by an ordered
cohort digest. All started explicitly unarchived, with no leases, crops, usages,
labels or ordinary metadata overrides. Local Grid had 5,911 results; the
initial `archived=false` search returned 11 candidates, so this corpus did not
qualify a larger equivalent cohort. Foreground Chrome used 1291 x 915 CSS
pixels at DPR 2. Hosted entry `index-hTeb_0t-.js` used the same local artifact
as the Description reverse pair. Selection was staged, and the real toolbar
buttons were activated by the recorder. The next enabled opposite button is a
UI readiness witness, not the app's internal receipt.

| App / action | Last PUT ACK (ms) | Opposite action ready (ms) | First exact indexed / indexed and owning verified (ms) | App singleton image GETs |
| --- | ---: | ---: | ---: | ---: |
| Kahuna / Add | 1,711 | 2,349 | 2,456 / 2,599 | 120 |
| Kahuna / Remove | 157 | 803 | 1,297 / 1,436 | 120 |
| Hosted Kupua / Add | 259 | 727 | 1,884 / 2,057 | 21 |
| Hosted Kupua / Remove | 199 | 755 | 793 / 917 | 21 |

All four arms sent and acknowledged exactly ten archive PUTs, verified all
eleven indexed and owning flags, preserved the checked unrelated fields and
control, and restored their guards. Singleton GETs were counted through first
UI readiness and exclude preflight and readback; they are not the entire app
read workload. The Kahuna read count repeats the earlier 10-image add signal
in the [historical Library study](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#library-add-and-remove-1510-image-corpus).
One order and different fetch/XHR boundaries do not establish a timing ranking.

An earlier hosted qualification add passed; removal acknowledged all ten and
returned the control to ready, but missed the first indexed check. Exact-ID
follow-up found all ten indexed and owning flags false without replay. The
`archived=false` Search filter returned only the excluded control: it checks
indexed field absence rather than the explicit false flag, so the follow-up
cycles pinned the original IDs instead of using that filter as readback.

### Search Lifecycle Coverage

The [5/10-image historical lifecycle pairs](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#soft-delete-five-image-local-pair-12-december)
used distinct cohorts. The [100/500-image historical pairs](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#delete-and-undelete-same-cohort-scale-13-december)
matched archived cohorts and verified explicit markers, restored-and-archived
state and the cropped control, using an earlier Vite lifecycle implementation.
The later Vite overlap repeat was not paired with a new Kahuna arm. These are
not current hosted timings. A current arm still needs a qualified hosted
driver and a verified crop/usage-protected control; the disposable baseline
returned no witness for `has:crops`, and no lifecycle write was sent.

### Search labels at 300

| Kupua repeat | First dispatch / last ACK | Dispatch 10/50/90% | ACK 10/50/90% | Settlement / exact indexed | Peak / pause | App read work | Handler median / max | Historical Kahuna |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Add 300 | 250 / 3,912 | 414 / 1,751 / 3,370 | 623 / 1,960 / 3,588 | 4,642 / 5,477 | 20 / 250 | 8/792; 69; 0; 0 | 65 / 196 | 7,638 / 8,359 / 10,011 |
| Remove 300 | 251 / 4,987 | 634 / 2,549 / 4,247 | 828 / 2,701 / 4,436 | 5,645 / 6,332 | 20 / 251 | 7/660; 68; 300; 0 | 59 / 161 | 5,241 / 5,847 / 7,349 |

Commit epochs `1797891442810` and `1797891452801`. Staged at offset 400;
removal used the captured add cohort and control.

<details>
<summary>Earlier paired add and removal at 300</summary>

Same ordered 300 targets and one untouched control at offset 400. Kahuna ran
add then remove; Kupua independently rechecked the restored baseline and ran
the same cycle. All four arms ACKed 300/300, verified exact indexed labels
and preserved the control; all guards restored. Selection was staged, not
timed with Shift-click. Independent owning verification was not measured.

| Action / app | First dispatch / last ACK (ms from Save) | Dispatch at 10/50/90% (ms) | ACK at 10/50/90% (ms) | App settlement / first exact indexed (ms) | Peak writes; longest dispatch pause | Handler median / max |
| --- | --- | --- | --- | --- | --- | --- |
| Add / Kahuna first | 8 / 7,638 | 12 / 4,263 / 6,607 | 667 / 4,822 / 7,102 | 8,359 / 10,011 | 30; 364 ms mid-run with 30 outstanding and 18 image reads overlapping | 106 / 702 ms |
| Add / Kupua second | 446 / 5,705 | 897 / 3,064 / 4,868 | 1,100 / 3,258 / 5,196 | 6,470 / 7,233 | 20; 446 ms before first write; 2 mget and 20 metadata reads overlapped | 67 / 161 ms |
| Remove / Kahuna first | 6 / 5,241 | 10 / 2,152 / 4,304 | 610 / 3,063 / 4,770 | 5,847 / 7,349 | 30; 146 ms mid-run with 30 outstanding and 25 image reads overlapping | 91 / 254 ms |
| Remove / Kupua second | 368 / 5,434 | 831 / 2,797 / 4,939 | 1,114 / 3,056 / 5,088 | 6,150 / 7,007 | 20; 368 ms before first write; 2 mget and 20 metadata reads overlapped | 65 / 209 ms |

Commit epochs, in table order: `1797809881134`, `1797809952255`,
`1797809918611`, `1797809984755`. The corresponding browser windows each
matched 300 distinct backend handlers, none over one second; snapshot overlap
unknown. Kupua started both actions later but finished sending/ACKing the add
sooner in this order. Removal milestones split. First exact readback durations
were 1,060 / 744 / 1,491 / 834 ms in table order, so the indexed result is not
a pure measure of app speed. Overlapping reads do not prove prerequisites.

</details>

### Search labels at 500

| Kupua repeat | First dispatch / last ACK | Dispatch 10/50/90% | ACK 10/50/90% | Settlement / exact indexed | Peak / pause | App read work | Handler median / max | Historical Kahuna |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Add 500 | 290 / 8,990 | 2,052 / 4,741 / 8,101 | 2,342 / 5,120 / 8,405 | 10,040 / 11,153 | 20 / 1,394 | 13/1,241; 115; 0; 1 | 72 / 1,416 | 8,419 / 9,012 / 12,381 |
| Remove 500 | 302 / 8,766 | 938 / 4,613 / 7,872 | 1,120 / 4,884 / 8,124 | 9,441 / 10,392 | 20 / 302 | 11/1,055; 130; 500; 1 | 65 / 197 | 8,132 / 8,969 / 12,418 |
| Add 500 reverse reference | 217 / 8,350 | 649 / 3,273 / 5,710 | 920 / 3,481 / 6,001 | 9,069 / 10,078 | 20 / 1,680 | 13/1,245; 101; 0; 1 | 68 / 1,744 | 9,683 / 10,084 / 13,245 |

Commit epochs `1797891348639`, `1797891368423`, `1797891404122`. Adds used
disjoint offsets 159 and 5010; removal used the first add's captured IDs and
control. Local metadata-editor windows corroborated the expected writes and
zero owning GETs in every add arm; removals still read current membership.
Both 500 adds had handlers exceeding one second. Snapshot overlap is unknown;
the faster observed acknowledgements are not a clean attribution or proof of
Kahuna parity. Collection filing was not measured in this campaign.

<details id="earlier-500-label-pairs">
<summary>Earlier paired add and removal at 500, including reverse add</summary>

Same 500 targets and untouched control, initially staged at offset 0. Kupua
ran add then remove first; Kahuna rechecked the restored baseline before its
cycle. All four arms ACKed and verified 500/500 indexed, preserved the control,
and restored their guards. The baseline was restored. Owning verification and
trusted Shift readiness were not measured; clocks start at Save.

| Action / app | First dispatch / last ACK (ms) | Dispatch at 10/50/90% (ms) | ACK at 10/50/90% (ms) | Settlement / first exact indexed (ms) | Peak writes; longest dispatch pause | Handler median / max |
| --- | --- | --- | --- | --- | --- | --- |
| Add / Kupua | 402 / 9,850 | 1,259 / 5,018 / 8,878 | 1,456 / 5,278 / 9,088 | 10,485 / 11,333 | 20; 402 ms before first write, 2 mget and 20 metadata reads overlapping | 74 / 440 ms |
| Add / Kahuna | 12 / 8,419 | 549 / 4,487 / 7,252 | 1,176 / 4,877 / 7,691 | 9,012 / 12,381 | 30; 124 ms with 30 writes and 22 image reads overlapping | 86 / 266 ms |
| Remove / Kupua | 408 / 10,081 | 1,249 / 4,974 / 8,949 | 1,472 / 5,399 / 9,118 | 11,205 / 12,784 | 20; 408 ms before first write, 2 mget and 20 metadata reads overlapping | 70 / 311 ms |
| Remove / Kahuna | 9 / 8,132 | 540 / 3,900 / 7,198 | 1,119 / 4,277 / 7,594 | 8,969 / 12,418 | 30; 419 ms with 30 writes and 51 image reads overlapping | 78 / 642 ms |

Positional re-staging refused after order shifted; both removals used the
original captured IDs. Kahuna also refused an unresolved selection after add;
a fresh tab and reloaded original resources restored readiness outside the
timed Save. No uncertain write was replayed. Overlapping Kahuna removal
checks returned exact at 12,418 and 12,435 ms; the earlier completion wins.

Commit epochs in table order: `1797811422038`, `1797811538015`,
`1797811498507`, `1797811715838`. Each backend window matched 500 distinct
label handlers, using up to 250 ms of trailing allowance for Kupua (last
timestamp was at most 29 ms after the recorded ACK). No matched handler
reached 1 s; snapshot overlap unknown. Kahuna led at dispatch, final ACK and
settlement for both actions in this order. The 300 add lead did not carry
over; volume and order both changed, so this is not a proven crossover.

**500-image reverse add, Kahuna first.** Fresh disjoint offsets 800 (Kahuna)
and 1325 (Kupua), each with 500 unlabeled targets plus an unlabeled control.
Both verified 500/500 indexed and preserved the controls; guards restored and
test labels left in place. Selection was staged, not timed.

| App | First dispatch / last ACK (ms) | Dispatch at 10/50/90% (ms) | ACK at 10/50/90% (ms) | Settlement / first exact indexed (ms) | Peak / longest dispatch pause | Handler median / max |
| --- | --- | --- | --- | --- | --- | --- |
| Kahuna first | 13 / 9,683 | 525 / 4,582 / 8,133 | 1,424 / 4,971 / 8,694 | 10,084 / 13,245 | 30 / 276 ms mid-run | 89 / 515 ms |
| Kupua second | 602 / 12,290 | 1,634 / 6,745 / 11,218 | 1,883 / 6,929 / 11,422 | 13,054 / 14,334 | 20 / 602 ms before first write | 82 / 531 ms |

Commit epochs `1797812216398` / `1797812280679` (Kahuna / Kupua). Each
browser commit-through-ACK window plus a 250 ms log allowance matched 500
distinct handlers, none reaching 1 s. Snapshot overlap unknown. Kahuna's
final ACK lead repeated in both 500-image orders; the repeats use different
cohorts and do not pin a crossover between 300 and 500.

</details>

### Description overwrite anchors

**500-image boundary pair, Kupua first.** Fresh for this transition, disjoint
offsets 2825 and 5025. Both had 500 nonempty captions and Description-only
override maps; Kupua's captions were 23 or 28 characters (116 distinct),
Kahuna's 23 characters (101 distinct). Same replacement; no setup rewrite.
Kahuna's pencil needed normal hover before readiness. Both verified 500/500
indexed, preserved unrelated fields and controls, and restored their guards.
Owning state was checked before dispatch, not independently after commit.

| App | First dispatch / last ACK (ms) | Dispatch at 10/50/90% (ms) | ACK at 10/50/90% (ms) | Settlement / first exact indexed (ms) | Peak / longest dispatch pause | Handler median / max |
| --- | --- | --- | --- | --- | --- | --- |
| Kupua first | 603 / 11,881 | 1,829 / 6,518 / 10,916 | 2,086 / 6,812 / 11,083 | 12,555 / 21,504 | 16 / 603 ms before first write | 85 / 308 ms |
| Kahuna second | 26 / 17,063 | 1,380 / 7,722 / 15,570 | 1,547 / 7,850 / 15,689 | 17,789 / 22,205 | 30 / 2,267 ms mid-run with 30 writes outstanding | 44 / 2,346 ms |

Commit epochs `1797812380884` / `1797812490587` (Kupua / Kahuna). Both
log windows matched 500 distinct handlers with the same 250 ms allowance.
Six Kahuna handlers exceeded 1 s; none did in Kupua. Snapshot overlap is
unknown. This is observed workflow performance, not a clean client ranking.
Exact indexed verification started at 20.000 / 20.558 s and took 1.504 /
1.647 s; the total includes waiting for the scheduled checks.

**500-image reverse pair, Kahuna first (21 December).** Foreground Chrome,
1291 x 915 CSS pixels at DPR 2, same disposable Grid, ordinary Search with
`nonFree=true`, staged selection and scripted Save. Hosted entry
`index-hTeb_0t-.js` matched the local artifact byte-for-byte. Both arms used
the same replacement on disjoint cohorts with Description-only overrides
and owning/indexed baseline agreement. Kahuna offset 3300 had 70 distinct
captions, 23-30 characters; Kupua offset 3801 had 312 distinct captions,
23-48 characters. Start shapes are comparable, not identical. Kahuna's
normal hover was needed before `prepare()` passed. Both acknowledged and
verified 500/500 indexed, preserved unrelated fields and their excluded
controls, and restored guards without trips. Independent owning verification
after dispatch and trusted Shift readiness were not measured.

| App | First dispatch / last ACK (ms) | Dispatch at 10/50/90% (ms) | ACK at 10/50/90% (ms) | Settlement / first exact indexed (ms) | Peak / longest dispatch pause | Handler median / max |
| --- | --- | --- | --- | --- | --- | --- |
| Kahuna first | 26 / 15,527 | 2,768 / 8,520 / 14,135 | 2,916 / 8,703 / 14,215 | 16,210 / 21,229 | 30 / 2,243 ms with 30 writes and 38 image XHR reads overlapping | 52 / 1,586 ms |
| Kupua second | 525 / 11,633 | 1,655 / 5,876 / 10,048 | 1,893 / 6,097 / 10,525 | 12,432 / 12,277 | 18 / 525 ms before first write, 2 mget, 20 image and 18 metadata reads overlapping | 81 / 454 ms |

Commit epochs `1797844502186` / `1797844536541` (Kahuna / Kupua).
Commit-to-ACK windows with a 250 ms trailing allowance matched 500 distinct
ordinary metadata PUT handlers per app. Six Kahuna handlers reached 1 s;
none did in Kupua. Snapshot overlap is unknown. Kahuna's earlier dispatch and
Kupua's earlier final ACK and settlement repeated in reversed order, but the
server handler tails differ in both pairs. These are observed workflow times,
not clean client attribution. The exact indexed samples started at 20,003 /
10,009 ms; they are scheduled samples, not index transition times.

**300-image boundary pair, Kupua first.** Disjoint offsets 2825 and 5025;
each had 300 nonempty 23-character effective captions and Description-only
overrides, with 278 and 268 distinct starting captions respectively. An
initial uniform baseline was refused before dispatch. Kahuna needed the
normal hover to reveal the pencil; exact selection and readiness then passed.
Selection was staged, not timed. Both runs verified 300/300 indexed and
preserved unrelated fields and the control, with guards restored. Owning
metadata was checked before dispatch, not independently after commit.

| App / offset | First dispatch / last ACK (ms) | Dispatch at 10/50/90% (ms) | ACK at 10/50/90% (ms) | Settlement / first exact indexed (ms) | Longest dispatch pause | Handler median / max |
| --- | --- | --- | --- | --- | --- | --- |
| Kupua / 2825 | 366 / 6,285 | 866 / 3,477 / 5,728 | 1,100 / 3,681 / 5,883 | 6,987 / 10,882 | 366 ms before first write; 2 mget, 20 image and 10 metadata reads overlapped | 76 / 219 ms |
| Kahuna / 5025 | 15 / 9,441 | 19 / 3,769 / 8,594 | 535 / 5,213 / 8,720 | 10,066 / 11,718 | 1,112 ms mid-run, 25 writes outstanding and 25 image reads overlapping | 70 / 1,525 ms |

Commit epochs: Kupua `1797810347447`, Kahuna `1797810526496`. Both log
windows matched 300 distinct handlers. Six Kahuna handlers exceeded 1 s;
none did in Kupua. Snapshot overlap is unknown. Preserve the observed times,
but do not infer a clean client speed ranking or attribute the tail to
GRID-035. Exact indexed checks started at 10.002 / 10.006 s and ran for
880 / 1,712 ms (Kupua / Kahuna); these are sampled confirmations.

The 21 December reverse-pair screen was read-only. Of five 300-target
ranges, three had blank captions or other overrides. The two remaining
Description-only ranges had materially different caption profiles (8 versus
77 distinct values, mostly 36 versus mostly 23 characters). No reverse Save
was sent. A future repeat should stage equivalent mixed cohorts, not treat
that setup refusal as an application result.

Use `stageEditRange({offset, size, field: 'description'})` on unfiltered Search
(`nonFree=true`). For Kahuna, hover the Description row and call `prepare()`
if the Edit pencil is hidden; do not force the hidden control. Both cohorts
must have mixed nonempty starting descriptions and owning maps that agree
with the index. Time `run(value)` with the same replacement in both arms.
These pairs used disjoint targets and controls to avoid rewriting the mixed
starting values as setup. Each target began with a 23-character Description
and only that field in its ordinary override map. Selection readiness was
checked but not timed. First exact checks are samples, not index transition
times; the pilot verified indexed effective/raw values and preservation after
commit, not independent owning-store readback after commit.

| Images | App order | Offsets (Kupua / Kahuna) | Last ACK (Kupua / Kahuna) | App settlement (Kupua / Kahuna) | First exact indexed check (Kupua / Kahuna) | Outcome / significant oddities |
| ---: | --- | --- | --- | --- | --- | --- |
| 10 | Kupua, then Kahuna | 480 / 512 | 371 / 278 ms | 812 / 842 ms | 1,177 / 2,081 ms | Both 10/10, controls unchanged, no trips. |
| 50 | Kahuna, then Kupua | 608 / 544 | 1,288 / 1,288 ms | 1,816 / 1,845 ms | 3,699 / 3,751 ms | Both 50/50, controls unchanged, no trips. |
| 100 | Kupua, then Kahuna | 672 / 800 | 2,724 / 2,868 ms | 3,770 / 3,455 ms | 5,771 / 3,973 ms | Both 100/100, controls unchanged, no trips. ACK and settlement favored different apps. |

| Images (reverse) | App order | Offsets (Kupua / Kahuna) | Last ACK (Kupua / Kahuna) | App settlement (Kupua / Kahuna) | First exact indexed check (Kupua / Kahuna) | Outcome / significant oddities |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 10 | Kahuna, then Kupua | 1280 / 1264 | 268 / 185 ms | 755 / 742 ms | 2,061 / 725 ms | Both 10/10, controls unchanged, no trips. |
| 50 | Kupua, then Kahuna | 1136 / 1200 | 1,455 / 1,215 ms | 1,991 / 1,770 ms | 2,180 / 2,160 ms | Both 50/50, controls unchanged, no trips. |
| 100 | Kahuna, then Kupua | 1024 / 912 | 3,285 / 2,448 ms | 3,940 / 3,002 ms | 5,745 / 3,799 ms | Both 100/100, controls unchanged, no trips. Kupua's first-pair ACK lead did not repeat. |

The reverse arms used fresh disjoint cohorts with the same before-state
profile. Synthetic replacements remain in all twelve cohorts. These pairs
do not isolate a by-ID effect: the cutoff was fixed, both fields can use the
shared final confirmation path, and independent indexed samples are not
app confirmation timestamps. No confirmed Description crossover.
### Append and City correctness

Times are commit-relative milliseconds. Read work covers captured app traffic,
not independent verification. Image GET and mget ID counts describe request
volume, not confirmation rounds. Indexed checks are sampled, not transition
timestamps. Both append pairs used disjoint cohorts and controls with mixed
23-character starting Descriptions and matching owning/indexed override maps.

| Workflow | App / offset | First write / last ACK / peak | First receipt observation / settlement / first exact index check | App reads: image GET / mget calls (IDs) / metadata GET / other captured POST | Outcome / significant oddities |
| --- | --- | --- | --- | --- | --- |
| Append 10 | Kupua / 1320 | 149 / 380 / 10 | 768 / 868 / 1,151 | 21 / 1 (10) / 10 / 0 | 10/10, control preserved, guard restored. Index matched 0 of 10 at the first two checks. |
| Append 10 | Kahuna / 1340 | 14 / 308 / 10 | Not captured / 876 / 1,145 | 40 / 0 / 0 / 0 | 10/10, control preserved, guard restored. Earlier input with a leading space was rejected before transport; no writes sent on that attempt. |
| Append 100 | Kupua / 1504 | 403 / 2,626 / 15 | 2,873 / 3,329 / 3,849 | 101 / 3 (251) / 100 / 1 | 100/100, control preserved, guard restored. Indexed match counts: 0, 0, 6, 49, 100. |
| Append 100 | Kahuna / 1376 | 5 / 3,180 / 30 | Not captured / 3,798 / 5,823 | 384 / 0 / 0 / 0 | 100/100, control preserved, guard restored. Indexed match counts: 0, 0, 26, 26, 88, 100. |
| City 1, empty Location | Kahuna / 1632 | No write admitted | Not applicable | No timed reads captured | Guard refused the payload: missing flat City; nested Location and an unclassified extra key. Full/owning checks confirmed target and control unchanged. Cause not established; not a confirmed integrity error or a [KAH-004](bug-backlog.md#kah-004) reproduction. |
| City 1, empty Location | Kupua / 1648 | 50 / 99 / 1 | 642 / 646 / 1,129 | 3 / 1 (1) / 1 / 0 | Exact City, other fields and originals preserved, owning/indexed reads agree, control unchanged. |
| City 1, existing override | Kahuna first / 1648 | 4 / 60 / 1 | Not captured / 612 / 664 | 4 / 0 / 0 / 0 | 1/1 exact; full and owning match, originals and control preserved. Indexed samples: 0, 1. |
| City 1, existing override | Kupua second / same target | 111 / 176 / 1 | 742 / 746 / 1,137 | 3 / 1 (1) / 1 / 0 | 1/1 exact; full and owning match, originals and control preserved. Indexed samples: 0, 0, 1. |
| City 10, existing override | Kahuna first / 1664 | 4 / 211 / 10 | Not captured / 762 / 2,054 | 40 / 0 / 0 / 0 | 10/10 exact; full and owning match, originals and control preserved. Indexed samples: 0, 9, 9, 10. |
| City 10, existing override | Kupua second / same targets | 107 / 370 / 10 | 836 / 838 / 1,152 | 21 / 1 (10) / 10 / 0 | 10/10 exact; full and owning match, originals and control preserved. Indexed samples: 0, 0, 10. |
| City 100, existing override | Kahuna first / 1696 | 7 / 2,589 / 30 | Not captured / 3,155 / 3,777 | 400 / 0 / 0 / 0 | 100/100 exact; full and owning match, originals and control preserved. Indexed samples: 0, 0, 38, 38, 100. |
| City 100, existing override | Kupua second / captured IDs | 351 / 2,215 / 15 | 2,960 / 2,966 / 3,777 | 101 / 3 (263) / 100 / 1 | 100/100 exact; full and owning match, originals and control preserved. Indexed samples: 0, 0, 0, 37, 100. Positional staging refused before write; exact captured cohort recovered with its original digest. |
| City 100 reverse, existing override | Kupua first / original IDs | 383 / 2,370 / 14 | 3,421 / 3,424 / 5,804 | 108 / 3 (269) / 100 / 1 | 100/100 exact; full, owning, originals and control verified. Samples: 0, 0, 0, 31, 93, 100. Guarded restoration verified before Kahuna. |
| City 100 reverse, existing override | Kahuna second / original IDs | 6 / 2,246 / 30 | Not captured / 2,806 / 3,793 | 400 / 0 / 0 / 0 | 100/100 exact; full, owning, originals and control verified. Samples: 0, 0, 42, 42, 100. |
| Append 100 reverse | Kahuna first / 1824 | 9 / 2,297 / 30 | Not captured / 2,846 / 3,791 | 400 / 0 / 0 / 0 | 100/100 exact, control preserved, guard restored. Samples: 0, 0, 30, 68, 100. |
| Append 100 reverse | Kupua second / 1952 | 452 / 3,013 / 18 | 3,256 / 3,703 / 5,766 | 146 / 2 (200) / 100 / 1 | 100/100 exact, control preserved, guard restored. Samples: 0, 0, 0, 23, 55, 100. |

The 100-image reverse pairs used the same City transition on the same IDs
after verified restoration, and fresh disjoint append cohorts with the same
starting profile and suffix. Both earlier Kupua ACK and settlement leads
flipped. Reverse commit epochs: City Kupua `1797797526571`, Kahuna
`1797797609221`; append Kahuna `1797797739802`, Kupua `1797797767363`.

Timed order was Kupua then Kahuna at both sizes; the rejected input attempt
was not a timed arm. Do not
infer an order-independent speed advantage. City was a correctness check;
Kahuna needed its metadata panel opened and viewport widened. The matched
City pairs overwrite an explicit `Synthetic City One` with `Synthetic City Two`,
with other Location fields empty. Prepare the baseline through the guarded
Kupua editor and verify it outside timing. For each size, Kahuna ran first,
then restored the baseline under the guard and verified all targets and the
control. Kupua rechecked owning/indexed baseline agreement and exact IDs
before sending. No trips or outstanding writes in the completed arms; all
guards restored. The replacement remains on the 1, 10 and 100 cohorts.
The earlier blank-Location refusal remains unexplained; the passing explicit
override comparison does not refute it or the inherited-Country finding.
No payload rewrite or optional City shadow probe was used. One app order and
fixed sample offsets do not establish a latency crossover or by-ID causality.

City commit epochs (Kahuna / Kupua, ms) for later sanitized log correlation:
1: `1797796764610` / `1797796825235`; 10: `1797796957089` / `1797797017798`;
100: `1797797099777` / `1797797209809`. At 100, the exact samples started at
3,501 ms for both. Kahuna's earlier check starts/ends were 301/883,
652/2,018, 1,111/2,583 and 2,012/2,777 ms; Kupua's were 302/876,
653/1,226, 1,101/1,598 and 2,001/2,304 ms. Do not read these as the
index transition time, and do not count independent reads as app traffic.

For follow-up capture, use `runEditAndReport(value)` after `prepare()`.
Retain its commit epoch, first dispatch, final ACK, peak outstanding writes,
receipt counts, read calls and requested IDs by route/transport, and each
independent sample with its times and counts. Keep bake-off timings separate
from any two-site round instrumentation and correlate slow handlers only
with timestamp-bounded sanitized log aggregates.

**Search timing backfill (20 December runs).** Archived local metadata-editor
request completion logs, filtered to ordinary metadata PUTs within each
recorded commit-to-last-ACK window, contained exactly 100 entries for 100
distinct targets in each arm. The table reports the upper middle duration
and maximum; IDs were counted in memory and not retained.

| 100-image arm | Kupua handler median / max | Kahuna handler median / max | Kupua / Kahuna app settlement after last ACK |
| --- | --- | --- | --- |
| City, Kahuna first | 72 / 144 ms | 95 / 295 ms | 751 / 566 ms |
| City reverse, Kupua first | 78 / 150 ms | 59 / 114 ms | 1,054 / 560 ms |
| Append reverse, Kahuna first | 84 / 595 ms | 66 / 183 ms | 690 / 549 ms |

No handler reached one second in these six windows. Snapshot overlap is
unknown; the logs do not establish SDK timing, browser dispatch pauses,
selection readiness, or input delay. Settlement deltas are from the browser
rows, not subtracted from server durations.

### Large Search Selection Qualification

Neither app has a current matched 5,000-image save. The supervised Search
write pilot admits at most 500; that is not an application limit. Kahuna's
ordinary Shift handler slices its compacted loaded-results list, so visible
endpoints alone do not establish the intended range. A timed readiness arm
needs a read-only exact cohort check, ordinary Shift-click and an enabled
editor witness. A subsequent save arm needs an independently qualified
all-target verifier and write guard; do not infer throughput from readiness.

**Current read-only qualification (21 December).** Both probes used the
disposable index and blocked mutations. No native gesture or Save was timed.

| App / targets | Exact membership | Metadata and control readiness | Outcome |
| --- | --- | --- | --- |
| Kahuna / 1,000 | Preloaded and independently matched ten 100-ID pages; exact membership observed 49 ms after invoking the real Shift handler with a synthetic event | At 8 s, 815 of 1,000 captured image GETs ended, zero observed failures, 185 pending. Label control visible on a later untimed check. | Selected 1,000 exact IDs, but timed editor readiness was not established. No escalation to 5,000. |
| Hosted Kupua / 5,000 | One keys page supplied 5,000 unique IDs; mounted store admitted them in 11 ms | All 5,000 metadata records cached and reconciliation settled at 3,286 ms; 25 mgets requested 4,991 IDs, none failed. | Store admission and hydration pass. Not an ordinary Shift-range or edit-readiness result. |

The cohorts and trigger paths above differ. These results qualify readiness
components, not a matched latency comparison. The [historical 1,000/1,500
label studies](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#label-add-scale-1162-image-corpus)
record actual saves on earlier builds; they do not qualify the current
supervised write driver above 500.

For a save that spans a LocalStack snapshot, report the observed outcome but
mark it contaminated for a clean timing comparison. Do not subtract stall
time. For large selections measure ordinary Shift-range readiness and frame
gaps separately from save throughput. Bound interactive waits; report a
non-completing or unresponsive arm as such rather than assigning a finish time.

The [historical `byIdMax` sweep](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#separate-byidmax-decision) retained 50. These matched comparisons do not vary that setting.
