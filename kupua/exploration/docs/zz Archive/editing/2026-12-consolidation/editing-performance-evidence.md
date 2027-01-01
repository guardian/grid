> Archived on 18 December 2026. Historical evidence and decisions, not current instructions.
> Start with the [comparison overview](2026-12-20-editing-performance-overview.md),
> [work plan](2026-12-19-editing-performance-work-plan.md),
> [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md)
> and [comparison playbook](../../../browser-playbook/editing-comparisons.md).

---

# Editing Performance: Evidence Ledger

## Studies Added 22 December 2026

### 22 December fresh matched upload refresh

**Loader correlation, all 24 arms:** Selection-to-cutoff windows matched
the expected job counts. Span is first processing attempt to last success;
rates are files per span second, not total app throughput. Raw browser
observations are unchanged. Times below are seconds.

| Files / first app | Kahuna span / rate | Kupua span / rate |
| --- | ---: | ---: |
| 2 / Kahuna | 0.840 / 2.38 | 0.456 / 4.39 |
| 2 / Kupua | 0.449 / 4.45 | 0.439 / 4.56 |
| 10 / Kahuna | 2.796 / 3.58 | 2.319 / 4.31 |
| 20 / Kupua | 5.015 / 3.99 | 5.229 / 3.82 |
| 20 / Kahuna | 5.353 / 3.74 | 7.343 / 2.72 |
| 40 / Kahuna | 12.339 / 3.24 | 9.757 / 4.10 |
| 40 / Kupua | 10.038 / 3.98 | 14.855 / 2.69 |
| 60 / Kahuna | 14.460 / 4.15 | 15.401 / 3.90 |
| 60 / Kupua | 13.413 / 4.47 | 14.374 / 4.17 |
| 100 / Kahuna | 27.038 / 3.70 | 25.476 / 3.93 |
| 300 / Kahuna | 68.388 / 4.39 | 71.104 / 4.22 |
| 500 / Kupua | 113.074 / 4.42 | 121.490 / 4.12 |

Last loader success from selection at 300 was Kahuna 70.180 / Kupua 71.210;
at 500, Kahuna 115.689 / Kupua 121.608. The large Kahuna ACK gaps are not
explained by slower loader spans in these pairs. These are batch boundaries,
not delays of the same photo. No arms were excluded. The ten-file pair's
traffic and readback cutoffs are unequal; do not compare them as if matched.

**Five-hundred-file chart row, hosted first.** Same pinned fixture, driver,
control, fresh-name and automatic-cutoff procedure as below; 7,328,000 bytes
per arm. Matched 300 s passive checkpoint and 1,800 s emergency write bound;
verification has its separate count-scaled budget.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Hosted Kupua | 10,959 | 1797951148578 / 1797951279148 | 39.696 / 129.817 / 129.982 / 130.493 s (Activity) | First sample 500/500 exact at 132.158 s; control unchanged. | 42 ms maximum; none over 100 ms. |
| Kahuna | 11,459 | 1797951424388 / 1797952039247 | 10.577 / 334.430 / 611.075 / 591.041 s (jobs) | First sample 500/500 exact at 654.943 s; control unchanged. | 15,169 ms maximum; 2,048 over 100 ms. |

Verifier intervals were 130.575–132.158 s hosted and 614.865–654.943 s
Kahuna. Both passed current grants, mounted guarded fetch/app-read and first
Prepare checks; guards restored with zero trips, failures or pending writes.
Indexed exactness is not owning verification. Kahuna's passive checkpoint
occurred at 307.447 s: 500 storage ACKs, 406 observed COMPLETED and 381
Description ACKs; it did not stop the arm.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
hosted fetch other loader 1, count 1,404, image 3,005, Prepare 500,
search-after 398, storage 500, queue 500, status 1,480, keys 59, mget 500,
owning 500 and Description PUT 500. There were 464 aborted counts, 26 aborted
keys, 999 image non-successes and one search-after pending at cutoff. Kahuna
XHR other loader 1, Prepare 1, search 1, queue 500, status 1,939, image 2,344
and Description PUT 500; fetch storage 500. Thirty image reads were pending
at cutoff and additional app image reads continued during verification.
Queue is separated from the observer's combined status route using guard
counts. Resource buffers were full in both arms; media-resource traffic is
incomplete and excluded. Frame gaps are callbacks through receipt.

Load before/after was 19.03/12.10/10.67 and 11.29/13.37/11.75 hosted, then
11.29/13.37/11.75 and 9.24/9.74/10.71 Kahuna. CPU snapshots were 52.53% and
65.39% idle before the pair, and 55.84% and 66.83% idle at midpoint; no
test-port listeners or obvious competing build/test. Same Grid JVM; corpus
11,959 after the pair. Loader-log correlation remains outstanding.

**Three-hundred-file chart row, Kahuna first.** Same pinned fixture, driver,
control, fresh-name and automatic-cutoff procedure as below; 4,396,800 bytes
per arm. Matched 300 s passive checkpoint and 1,800 s emergency write bound;
verification has its separate count-scaled budget.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Kahuna | 10,359 | 1797950654158 / 1797950828050 | 5.265 / 75.124 / 172.845 / 164.277 s (jobs) | Three timed-out readbacks; first complete sample 300/300 exact at 212.616 s; control unchanged. | 5,017 ms maximum; 750 over 100 ms. |
| Hosted Kupua | 10,659 | 1797950952783 / 1797951030932 | 22.750 / 77.371 / 77.538 / 78.050 s (Activity) | First sample 300/300 exact at 78.963 s; control unchanged. | 33 ms maximum; none over 100 ms. |

Kahuna verifier attempts were 173.924–181.520, 184.707–192.402 and
195.583–203.668 s (each timed out on its first page), followed by successful
207.006–212.616 s. Hosted verification was 78.153–78.963 s. Both passed
current grants, mounted guarded fetch/app-read and first Prepare checks;
guards restored with zero trips, failures or pending writes. Indexed exactness
is not owning verification.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
Kahuna XHR other loader 1, Prepare 1, search 1, queue 300, status 1,512,
image 1,164 and Description PUT 300; fetch storage 300. Thirty image reads
were pending at cutoff; additional app image reads continued during
verification. Hosted fetch other loader 1, count 799, image 1,805, Prepare 300,
search-after 273, storage 300, queue 300, status 876, keys 25, mget 301,
owning 300 and Description PUT 300. There were 286 aborted counts, three
aborted keys, one aborted mget and 601 image non-successes. Queue is
separated from the observer's combined status route using guard counts.
Resource buffers were full in both arms; media-resource traffic is incomplete
and excluded. Frame gaps are callbacks through receipt.

Load before/after was 9.20/9.77/10.02 and 5.73/8.44/9.46 Kahuna, then
5.73/8.44/9.46 and 17.16/11.15/10.31 hosted. CPU snapshots were 63.23% and
71.79% idle before the pair, and 65.53% and 63.3% idle at midpoint; no
test-port listeners or obvious competing build/test. Same Grid JVM; corpus
10,959 after the pair. Loader-log correlation remains outstanding.

**Hundred-file chart row, Kahuna first.** Same pinned fixture, driver,
control, fresh-name and automatic-cutoff procedure as below; 1,465,600 bytes
per arm.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Kahuna | 10,159 | 1797950336420 / 1797950374673 | 2.072 / 31.970 / 37.518 / 35.417 s (jobs) | First sample 100/100 exact at 38.920 s; control unchanged. | 742 ms maximum; 226 over 100 ms. |
| Hosted Kupua | 10,259 | 1797950475304 / 1797950502289 | 7.703 / 26.216 / 26.404 / 26.918 s (Activity) | First sample 100/100 exact at 27.261 s; control unchanged. | 50 ms maximum; none over 100 ms. |

Verifier intervals were 38.254–38.920 s Kahuna, then 26.987–27.261 s hosted.
Both passed current grants, mounted guarded fetch/app-read and first Prepare
checks; guards restored with zero trips, failures or pending writes. Indexed
exactness is not owning verification.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
Kahuna XHR other loader 1, Prepare 1, search 1, queue 100, status 594, image
550 and Description PUT 100; fetch storage 100. Twelve image reads were pending
at cutoff. Hosted fetch other loader 1, count 250, image 606, Prepare 100,
search-after 95, storage 100, queue 100, status 280, keys 12, mget 101,
owning 100 and Description PUT 100. There were 86 aborted counts, one aborted
keys, one aborted mget, 199 image non-successes and one keys pending at cutoff.
Queue is separated from the observer's combined status route using guard
counts. Resource buffers were full in both arms; media-resource traffic is
incomplete and excluded. Frame gaps are callbacks through receipt.

Load before/after was 10.79/9.76/10.13 and 10.97/10.07/10.18 Kahuna, then
10.97/10.07/10.18 and 10.69/10.08/10.14 hosted. Before the pair CPU snapshots
were 65.16% and 69.15% idle; no test-port listeners or obvious competing
build/test. Same Grid JVM; corpus 10,359 after the pair. Loader-log correlation
remains outstanding.

**Sixty-file repeat, hosted first.** Same pinned fixture, driver, control,
fresh-name and automatic-cutoff procedure as below; 879,360 bytes per arm.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Hosted Kupua | 10,039 | 1797950052747 / 1797950069633 | 4.898 / 16.166 / 16.348 / 16.868 s (Activity) | First sample 58/60 exact at 17.091 s; 60/60 at 17.797 s; control unchanged. | 42 ms maximum; none over 100 ms. |
| Kahuna | 10,099 | 1797950185130 / 1797950202765 | 1.205 / 16.037 / 17.553 / 16.675 s (jobs) | First sample 60/60 exact at 17.965 s; control unchanged. | 467 ms maximum; 112 over 100 ms. |

Verifier intervals were 16.887–17.091 and 17.594–17.797 s hosted, then
17.637–17.965 s Kahuna. Both passed current grants, mounted guarded
fetch/app-read and first Prepare checks; guards restored with zero trips,
failures or pending writes. Indexed exactness is not owning verification.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
hosted fetch other loader 1, count 146, image 379, Prepare 60, search-after
49, storage 60, queue 60, status 143, keys 11, mget 61, owning 60 and
Description PUT 60. There were 40 aborted counts, one aborted mget, 124 image
non-successes and one search-after pending at cutoff. Kahuna XHR other loader
1, Prepare 1, search 1, queue 60, status 353, image 346 and Description PUT
60; fetch storage 60. Three image reads were pending at cutoff. Queue is
separated from the observer's combined status route using guard counts.
Resource buffers were full in both arms; media-resource traffic is incomplete
and excluded. Frame gaps are callbacks through receipt.

Load before/after was 12.17/11.21/10.75 and 8.32/10.10/10.37 hosted, then
8.32/10.10/10.37 and 8.23/9.21/9.96 Kahuna. Before the pair CPU snapshots
were 65.46% and 71.63% idle; no test-port listeners or obvious competing
build/test. Mode-toggle search tabs opened during earlier arms received new
item notifications; they were closed between the two arms. Same Grid JVM;
corpus 10,159 after the pair. Loader-log correlation remains outstanding.

**Sixty-file chart row, Kahuna first.** Same pinned fixture, driver, control,
fresh-name and automatic-cutoff procedure as below; 879,360 bytes per arm.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Kahuna | 9,919 | 1797949769226 / 1797949787709 | 1.283 / 16.984 / 17.871 / 17.655 s (jobs) | First sample 60/60 exact at 19.015 s; control unchanged. | 509 ms maximum; 119 over 100 ms. |
| Hosted Kupua | 9,979 | 1797949891711 / 1797949910141 | 5.345 / 15.599 / 17.887 / 18.406 s (Activity) | First sample 57/60 exact at 18.573 s; 60/60 at 19.301 s; control unchanged. | 43 ms maximum; none over 100 ms. |

Verifier intervals were 18.483–19.015 s Kahuna, then 18.431–18.573 and
19.075–19.301 s hosted. Both passed current grants, mounted guarded
fetch/app-read and first Prepare checks; guards restored with zero trips,
failures or pending writes. Indexed exactness is not owning verification.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
Kahuna XHR other loader 1, Prepare 1, search 1, queue 60, status 369, image
348 and Description PUT 60; fetch storage 60. Fifteen image reads were pending
at cutoff. Hosted fetch other loader 1, count 143, image 369, Prepare 60,
search-after 50, storage 60, queue 60, status 164, keys 5, mget 61, owning 60
and Description PUT 60. There were 44 aborted counts, one aborted mget, 121
image non-successes and one search-after pending at cutoff. Queue is
separated from the observer's combined status route using guard counts.
Resource buffers were full in both arms; media-resource traffic is incomplete
and excluded. Frame gaps are callbacks through receipt.

Load before/after was 6.50/10.31/10.46 and 7.44/9.61/10.17 Kahuna, then
7.44/9.61/10.17 and 14.38/11.52/10.84 hosted. Before the pair CPU snapshots
were 65.23% and 73.54% idle; no test-port listeners or obvious competing
build/test. Same Grid JVM; corpus 10,039 after the pair. Loader-log correlation
remains outstanding.

**Forty-file repeat, hosted first.** Same pinned fixture, driver, control,
fresh-name and automatic-cutoff procedure as below; 586,240 bytes per arm.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Hosted Kupua | 9,839 | 1797949352731 / 1797949371142 | 3.612 / 15.601 / 17.870 / 18.388 s (Activity) | First sample 39/40 exact at 18.535 s; 40/40 at 19.205 s; control unchanged. | 58 ms maximum; none over 100 ms. |
| Kahuna | 9,879 | 1797949460675 / 1797949472838 | 1.398 / 11.372 / 12.140 / 11.839 s (jobs) | First sample 36/40 exact at 12.444 s; 40/40 at 13.076 s; control unchanged. | 567 ms maximum; 72 over 100 ms. |

Verifier intervals were 18.412–18.535 and 19.036–19.205 s hosted, then
12.164–12.444 and 12.947–13.076 s Kahuna. Both passed current grants,
mounted guarded fetch/app-read and first Prepare checks; guards restored with
zero trips, failures or pending writes. Indexed exactness is not owning verification.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
hosted fetch other loader 1, count 104, image 256, Prepare 40, search-after
37, storage 40, queue 40, status 114, keys 13, mget 41, owning 40 and
Description PUT 40. There were 24 aborted counts, one aborted keys, one
aborted mget, 82 image non-successes and one keys pending at cutoff. Kahuna
XHR other loader 1, Prepare 1, search 1, queue 40, status 229, image 247 and
Description PUT 40; fetch storage 40. Three image reads were pending at
cutoff. Queue is separated from the observer's combined status route using
guard counts. Resource buffers were full in both arms; media-resource traffic
is incomplete and excluded. Frame gaps are callbacks through receipt.

Load before/after was 10.49/9.42/9.11 and 27.23/16.47/12.00 hosted, then
27.23/16.47/12.00 and 11.04/13.66/11.42 Kahuna. Midpoint bounded CPU
samples were 51.59% and 69.39% idle with no test-port listeners or obvious
competing build/test. Same Grid JVM; corpus 9,919 after the pair.
Loader-log correlation remains outstanding.

**Forty-file chart row, Kahuna first.** Same pinned fixture, driver, control,
fresh-name and automatic-cutoff procedure as below; 586,240 bytes per arm.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Kahuna | 9,759 | 1797949104867 / 1797949119454 | 1.369 / 14.402 / 14.575 / 14.503 s (jobs) | First sample 39/40 exact at 14.904 s; 40/40 at 15.542 s; control unchanged. | 533 ms maximum; 74 over 100 ms. |
| Hosted Kupua | 9,799 | 1797949199323 / 1797949211183 | 3.605 / 11.070 / 11.252 / 11.771 s (Activity) | First sample 40/40 exact at 11.920 s; control unchanged. | 67 ms maximum; none over 100 ms. |

Kahuna verifier return times were 14.904 and 15.542 s; precise starts were
not retained in the handoff. The hosted verifier ran at 11.845–11.920 s.
Both passed current grants, mounted guarded
fetch/app-read and first Prepare checks; guards restored with zero trips,
failures or pending writes. Indexed exactness is not owning verification.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
Kahuna XHR other loader 1, Prepare 1, search 1, queue 40, status 246, image
275 and Description PUT 40; fetch storage 40. The retained handoff noted five
non-successes without a route breakdown and one image pending at cutoff.
Hosted fetch other loader 1, count
103, image 247, Prepare 40, search-after 39, storage 40, queue 40, status 94,
keys 3, mget 41, owning 40 and Description PUT 40. Hosted had 32 aborted
counts, one aborted mget, 81 image non-successes and one search-after pending
at cutoff. Queue is separated from the observer's combined status route using
guard counts. Resource buffers were full in both arms; media-resource traffic
is incomplete and excluded. Frame gaps are callbacks through receipt.

Load before/after was 5.25/7.07/8.36 and 12.34/8.74/8.84 Kahuna, then
12.34/8.74/8.84 and 10.85/9.36/9.08 hosted. Same Grid JVM; corpus 9,839
after the pair. Loader-log correlation remains outstanding.

**Twenty-file repeat, Kahuna first.** Same driver, fixture, fresh-name and
automatic-cutoff procedure as the preceding twenty-file row below; 293,120
bytes per arm.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Kahuna | 9,719 | 1797948892010 / 1797948898417 | 1.025 / 6.084 / 6.263 / 6.173 s (jobs) | First two samples 18/20 exact at 6.508 and 7.086 s; 20/20 at 7.655 s; control unchanged. | 547 ms maximum; 18 over 100 ms. |
| Hosted Kupua | 9,739 | 1797948988062 / 1797948998060 | 1.505 / 9.195 / 9.397 / 9.916 s (Activity) | First sample 19/20 exact at 10.056 s; 20/20 at 10.653 s; control unchanged. | 42 ms maximum; none over 100 ms. |

Verifier intervals were 6.407–6.508, 7.013–7.086 and 7.587–7.655 s
Kahuna, then 9.999–10.056 and 10.557–10.653 s hosted. Both passed current
grants, mounted guarded fetch/app-read and first Prepare checks; guards restored
with zero trips, failures or pending writes. Indexed exactness is not owning
verification.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
Kahuna XHR other loader 1, Prepare 1, search 1, queue 20, status 89, image
152 and Description PUT 20; fetch storage 20. One image read was a
non-success. Hosted fetch other loader 1, count 78, image 125, Prepare 20,
search-after 35, storage 20, queue 20, status 61, keys 11, mget 21, owning 20
and Description PUT 20. Hosted had 24 aborted counts, one aborted keys, one
aborted mget and 40 image non-successes. Queue is separated from the observer's
combined status route using guard counts. Resource buffers were full in both
arms; media-resource traffic is incomplete and excluded. Frame gaps are
callbacks through receipt. Load before/after was 7.07/7.96/8.93 and
5.78/7.31/8.59 Kahuna, then 5.78/7.31/8.59 and 6.67/7.47/8.54 hosted.
Same Grid JVM; corpus 9,759 after the pair. Loader-log correlation remains
outstanding.

**Twenty-file chart row, hosted first.** Same pinned fixture, distinct fresh
filenames/comments, 293,120 bytes per arm and automatic cutoff procedure as
the two-file rows below. A digest-pinned ignored-cache driver consolidated the
same mount, fresh grants, guarded fetch/app-read, staging and passive
`runAndReport()` supervision; it did not alter the comparator, application or
timing boundary. Its syntax, exports and foreground refusal were checked before
this pair.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Hosted Kupua | 9,679 | 1797948687246 / 1797948695111 | 1.504 / 7.143 / 7.330 / 7.852 s (Activity) | First sample 19/20 exact at 7.922 s; 20/20 at 8.498 s; control unchanged. | 34 ms maximum; none over 100 ms. |
| Kahuna | 9,699 | 1797948782945 / 1797948789252 | 1.091 / 5.875 / 6.285 / 6.039 s (jobs) | First sample 18/20 exact at 6.458 s; 20/20 at 7.050 s; control unchanged. | 544 ms maximum; 23 over 100 ms. |

Verifier intervals were 7.866–7.922 and 8.424–8.498 s hosted, then
6.308–6.458 and 6.959–7.050 s Kahuna. Both first Prepare requests were
observed under the guard, which restored with zero trips, failures or pending
writes. Exactness is indexed effective/raw Description and source size/MIME;
target owning reads were not independently verified.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
hosted fetch other loader 1, count 70, image 124, Prepare 20, search-after 31,
storage 20, queue 20, status 44, keys 7, mget 21, owning 20 and Description
PUT 20. It had 24 aborted counts, one aborted keys, one aborted mget and 41
image non-successes. Kahuna XHR other loader 1, Prepare 1, search 1, queue 20,
status 84, image 154 and Description PUT 20; fetch storage 20. Two Kahuna
image reads were non-successes and one was still pending at cutoff. Queue is
separated from the observer's combined status route using guard counts.
Resource timing buffers were full in both arms; media resources are incomplete
and excluded. Frame gaps are callbacks through receipt.

Load before/after was 8.65/9.81/9.74 and 6.35/8.84/9.38 hosted, then
6.35/8.84/9.38 and 6.02/7.90/8.95 Kahuna. Same Grid JVM; corpus 9,719
after the pair. Loader-log correlation remains outstanding.

**Two-file repeat, hosted first.** Same procedure and recorder boundary as the
preceding two-file row below; fresh identities and equal 29,312-byte arms.

| Arm | Starting corpus | Selection / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | ---: | --- | --- | --- | --- |
| Hosted Kupua | 9,675 | 1797948412387 / 1797948415483 | 0.152 / 2.305 / 2.499 / 3.024 s (Activity) | First sample 1/2 exact at 3.124 s; 2/2 at 3.655 s; control unchanged. | 33 ms maximum; none over 100 ms. |
| Kahuna | 9,677 | 1797948501998 / 1797948503487 | 0.115 / 1.236 / 1.413 / 1.324 s (jobs) | First two samples 0/2 exact at 1.522 and 2.229 s; 2/2 at 2.773 s; control unchanged. | 516 ms maximum; four over 100 ms. |

Verifier intervals were 3.096–3.124 and 3.625–3.655 s hosted, then
1.489–1.522, 2.067–2.229 and 2.731–2.773 s Kahuna. Both arms had current
grants, mounted guarded fetch and real app-read checks, observed the first
Prepare through guard and observer, and restored the guard without trips,
failures or pending writes. Indexed exactness is not owning verification.
Hosted app counts to automatic cutoff: other loader 1, count 10, image 11,
Prepare 2, search-after 5, storage 2, queue 2, status 4, keys 3, mget 3,
owning 2 and Description PUT 2; two counts and one mget aborted, three image
reads were non-successes. Kahuna: other loader 1, Prepare 1, search 1,
storage 2, queue 2, status 4, image 56 and Description PUT 2. Queue counts
are separated from the observer's combined status route using guard counts.
Resource timing buffers held 100 and 249 entries respectively at cutoff;
media-resource traffic is excluded. Frame gaps are callbacks through receipt.
Load before/after was 7.57/7.68/9.04 and 13.64/9.71/9.67 hosted, then
13.64/9.71/9.67 and 8.64/9.22/9.49 Kahuna. Same Grid JVM; corpus 9,679
after the pair. Loader-log correlation remains outstanding.

**Two-file chart row, Kahuna first.** Both arms used the pinned fixture,
fresh distinct fixed-width filenames and comments, the same control and
qualification procedure described below. Automatic `runAndReport()` was
started once per arm; a passive wrapper captured its `finish()` boundary and
switched the observer to verifier phase, without changing app transport or
write timing. The ignored local relay helper was extended to two hours and
given an automatic digest-checked popup delivery page; it only delivers the
same recorder code and does not change the timed boundary.

| Arm | Corpus / bytes | Selection epoch / cutoff epoch (ms UTC) | Storage ACK / observed COMPLETED / automatic Description ACK / app receipt | Indexed verifier / control | Frame gaps |
| --- | --- | --- | --- | --- | --- |
| Kahuna | 9,671 / 29,312 | 1797948109391 / 1797948110858 | 0.104 / 1.198 / 1.365 / 1.280 s (jobs) | First sample 1/2 returned, 0 exact at 1.482 s; 2/2 exact at 2.202 s; control unchanged. | 500 ms maximum; four over 100 ms. |
| Hosted Kupua | 9,673 / 29,312 | 1797948252516 / 1797948255660 | 0.147 / 2.301 / 2.569 / 3.101 s (Activity) | First sample 2/2 exact at 3.163 s; control unchanged. | 50 ms maximum; none over 100 ms. |

Both arms had current upload and edit grants, passed mounted guarded fetch and
real app-read checks, showed first Prepare through guard and observer, and
finished with zero trips, failures or pending writes and restored guard.
Verifier intervals were 1.467–1.482 and 2.032–2.202 s for Kahuna and
3.145–3.163 s for hosted. Exact means indexed effective/raw Description and
source size/MIME, not an independent owning read.

Selection-to-automatic-cutoff app counts, excluding preflight and verifier:
Kahuna XHR other loader 1, Prepare 1, search 1, status 4, queue 2, image 56,
Description PUT 2; fetch storage 2. Hosted fetch other loader 1, count 10,
search-after 5, image 11, Prepare 2, storage 2, queue 2, status 4, keys 3,
mget 3, owning 2 and Description PUT 2. Queue POSTs were separated from the
observer's combined status count using guard counts. Hosted had two aborted
counts, one aborted mget and three image non-successes. Kahuna's media resource
buffer was full and is incomplete; hosted's was not full. Media resources are
not included in these counts. Frame gaps are callbacks through app receipt.
Load before/after was 5.71/8.10/9.77 and 5.31/7.35/9.32 for Kahuna, then
6.91/7.31/9.16 and 10.49/8.08/9.26 for hosted. Same Grid JVM; corpus 9,675
after the pair. Loader-log correlation remains outstanding.

**Qualification pair; observation-cutoff drift.** Fresh Kahuna
then hosted Kupua, ten files each, on the retained disposable local Grid.
Foreground, unthrottled Chrome 159, 1355 × 915; synthetic input change, not
picker time. The same pinned `canvas-jpeg-v1` pixels and 14,656 bytes per file
were used in both arms. Distinct fixed-width synthetic filenames and JPEG
comments identified each arm and ordinal. Neither arm used presets, manual
edits or arrows. Each staged identity was absent from the indexed API and
loader, and both arms checked the same verifier-positive, untouched control.
Current upload and control-edit grants were present. Mounted Kahuna and hosted
Kupua were checked separately; the hosted `index-C5b3l4U-.js` bytes matched the
local generated artifact. Mounted app reads and harmless fetches crossed the
installed guard and observer before selection. Both first Prepare requests were
observed under the guard, with no trips, failures or pending writes at cleanup.

| Arm | Starting corpus | Selection epoch (ms UTC) | Storage ACK / observed loader COMPLETED / automatic Description ACK / app receipt | Indexed verifier and control | Frame gaps |
| --- | ---: | ---: | --- | --- | --- |
| Kahuna, first | 9,651 | 1797947621944 | 0.252 / 3.439 / 3.727 / 3.680 s (matching jobs) | First sample 10/10 exact raw/effective Description and source at 22.398 s; control unchanged. | 534 ms maximum; six over 100 ms. |
| Hosted Kupua, second | 9,661 | 1797947839033 | 0.781 / 3.637 / 3.818 / 4.336 s (Activity) | First sample 8/10 exact at 4.387 s; second 10/10 at 4.942 s; control unchanged. | 34 ms maximum; none over 100 ms. |

The Kahuna observer cutoff was epoch 1797947644261, **22.317 s after
selection**; the first verifier ran 22.318–22.398 s. Tool-call delay extended
the observation window well beyond the jobs receipt and last Description ACK.
The hosted cutoff was epoch 1797947843384, **4.351 s after selection**;
verifier attempts ran 4.351–4.387 and 4.889–4.942 s. The ACK, loader and
receipt timestamps are retained; the unequal observer windows and delayed
Kahuna readback preclude comparing route counts or index-convergence timing as
matched windows. The hosted first sample's temporary 8/10 is not a failed
final verification. Target owning-store verification was not independently
performed; the indexed check is not an owning read.

App observer counts, excluding preflight and verifier, over those explicitly
unequal selection-to-cutoff windows: Kahuna XHR other loader 1, Prepare 1,
search 1, status 35, queue 10, image 107 and Description PUT 10, plus 10
fetch storage PUTs. Of Kahuna image reads, the guard classified 57 as staged;
the remaining 50 were other images. Hosted fetch other loader 1, count 36,
image 59, Prepare 10, search-after 17, storage 10, queue 10, status 20,
keys 3, mget 11, owning reads 10 and Description PUT 10. The observer groups
queue POSTs with status; queue is separated here using the guard's counts.
Kahuna's one image non-success and hosted's 19 image non-successes include
expected not-yet-indexed reads. Hosted had 14 aborted counts and one aborted
mget. Resource timing buffers were full in both arms: media-resource traffic
is incomplete and excluded. Frame gaps are callbacks through the app receipt,
not paint measurements.

Load averages before/after were 8.47/8.79/10.85 and 9.72/8.95/10.58 for
Kahuna, then 9.40/9.05/10.47 and 10.94/9.80/10.63 for hosted. The Grid JVM
remained the same process, local ES and LocalStack were healthy, and the corpus
rose to 9,671 after the pair. No test/build listener or concurrent campaign
was observed. Loader-log correlation remains outstanding. Neither arm was
replayed; subsequent arms use the automatic cutoff described above.

<a id="study-upload-chart-kupua-only-retained-build-2026-12-22"></a>
### Upload Chart Cohorts: Retained Hosted Build, Automatic Filename ACK

Hosted Kupua only, on `index-C5b3l4U-.js`; no manual Description edits or arrows. Unthrottled foreground Chrome 158 at 1355 × 915 on the retained disposable local Grid. The 12 cohorts follow the preceding Kupua-only repeat order. The Elasticsearch corpus count is sampled before each arm and grows as successful uploads accumulate; Kahuna results are historical, not matched reruns.

The pinned 1,200 × 1,200 `canvas-jpeg-v1` JPEG base was verified byte-for-byte. Fresh fixed-width JPEG comments preserve the historical 14,646/14,656-byte file sizes without changing compressed pixels. Filenames use the recorder's `campaign-synthetic-NNNN.jpg` pattern; exact historical names were not independently checked. Each fresh tab proved the mounted guard with a harmless fetch and a real app read, then confirmed the first Prepare in both guard and observer. The recorder verifies staged identity absence in media-api and loader, exact indexed raw and effective filename Description and source size/MIME, and the same unchanged bootstrap control. Independent target owning reads are not part of this repeat. Timing excludes staging and the picker; indexed verification is sampled separately after application completion. Frame gaps are callback gaps, not paint measurements.

| Files per app | App order | Bytes per app / starting corpus | Last storage ACK / first-observed COMPLETED tail | Last automatic Description ACK / app finish | Independent indexed and owning Description matches | Status GETs / longest frame gap | Outcome / significant oddities |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 2 (old Kahuna first) | Kupua only | 29,292; 7,889 indexed | 0.166 / 2.429 s | 2.597 / 3.136 s | Indexed 2/2 exact at 3.271 s; control unchanged | 4 / 43 ms | First check passed; guard restored. |
| 2 repeat (old Kupua first) | Kupua only | 29,292; 7,891 indexed | 0.218 / 2.363 s | 2.541 / 3.062 s | Indexed 2/2 exact at 3.697 s; control unchanged | 4 / 41 ms | First sample 0/2 exact; converged; guard restored. |
| 10 (old Kahuna first) | Kupua only | 146,560; 7,893 indexed | 1.077 / 3.572 s | 5.827 / 6.349 s | Indexed 10/10 exact at 6.457 s; control unchanged | 20 / 39 ms | First check passed; guard restored. |
| 20 (old Kupua first) | Kupua only | 293,120; 7,903 indexed | 1.459 / 7.210 s | 7.405 / 7.924 s | Indexed 20/20 exact at 8.127 s; control unchanged | 42 / 47 ms | First check passed; guard restored. |
| 20 repeat (old Kahuna first) | Kupua only | 293,120; 7,923 indexed | 1.930 / 7.247 s | 7.431 / 7.952 s | Indexed 20/20 exact at 8.624 s; control unchanged | 46 / 44 ms | First sample 18/20 exact; converged; guard restored. |
| 40 (old Kahuna first) | Kupua only | 586,240; 7,943 indexed | 2.938 / 10.775 s | 13.008 / 13.527 s | Indexed 40/40 exact at 14.155 s; control unchanged | 99 / 36 ms | First check passed; guard restored. |
| 40 repeat (old Kupua first) | Kupua only | 586,240; 7,983 indexed | 3.168 / 14.824 s | 15.022 / 15.542 s | Indexed 40/40 exact at 16.261 s; control unchanged | 114 / 41 ms | First check passed; guard restored. |
| 60 (old Kahuna first) | Kupua only | 879,360; 8,023 indexed | 5.103 / 19.616 s | 19.806 / 20.345 s | Indexed 60/60 exact at 21.157 s; control unchanged | 188 / 36 ms | First check passed; guard restored. |
| 60 repeat (old Kupua first) | Kupua only | 879,360; 8,083 indexed | 5.254 / 17.837 s | 18.005 / 18.541 s | Indexed 60/60 exact at 19.545 s; control unchanged | 171 / 45 ms | First check passed; guard restored. |
| 100 (old Kahuna first) | Kupua only | 1,465,600; 8,143 indexed | 7.783 / 30.506 s | 30.676 / 31.193 s | Indexed 100/100 exact at 31.771 s; control unchanged | 324 / 40 ms | First check passed; guard restored. |
| 300 (old Kahuna first) | Kupua only | 4,396,800; 8,243 indexed | 27.404 / 92.344 s | 94.574 / 95.087 s | Indexed 300/300 exact at 96.121 s; control unchanged | 1,116 / 53 ms | First check passed; guard restored. |
| 500 (old Kupua first) | Kupua only | 7,328,000; 8,543 indexed | 47.188 / 155.850 s | 156.085 / 156.610 s | Indexed 500/500 exact at 159.089 s; control unchanged | 1,857 / 37 ms | First check passed; 352 Description ACKs at the 120.113 s passive checkpoint; guard restored. |

App fetch counts from selection through observed settlement, in row order (preflight, verifier, and image resources excluded): `other / count / image-by-ID / prepare / search-after / storage / queue / status / keys / mget / owning / filename PUT`.

1. `1 / 10 / 11 / 2 / 5 / 2 / 2 / 4 / 3 / 3 / 2 / 2`
2. `1 / 10 / 11 / 2 / 5 / 2 / 2 / 4 / 3 / 3 / 2 / 2`
3. `1 / 39 / 62 / 10 / 17 / 10 / 10 / 20 / 7 / 11 / 10 / 10`
4. `1 / 75 / 125 / 20 / 33 / 20 / 20 / 42 / 7 / 21 / 20 / 20`
5. `1 / 73 / 123 / 20 / 33 / 20 / 20 / 46 / 9 / 21 / 20 / 20`
6. `1 / 99 / 247 / 40 / 35 / 40 / 40 / 99 / 7 / 40 / 40 / 40`
7. `1 / 110 / 263 / 40 / 37 / 40 / 40 / 114 / 9 / 40 / 40 / 40`
8. `1 / 145 / 364 / 60 / 53 / 60 / 60 / 188 / 9 / 60 / 60 / 60`
9. `1 / 144 / 367 / 60 / 51 / 60 / 60 / 171 / 9 / 60 / 60 / 60`
10. `1 / 240 / 618 / 100 / 83 / 100 / 100 / 324 / 11 / 101 / 100 / 100`
11. `1 / 693 / 1822 / 300 / 198 / 300 / 300 / 1116 / 31 / 300 / 300 / 300`
12. `1 / 1205 / 3053 / 500 / 288 / 500 / 500 / 1857 / 21 / 500 / 500 / 500`

All 1,154 uploads passed exact indexed verification; the control was unchanged and the guard restored with no pending writes in every arm. No frame callback gap exceeded 100 ms.

<a id="study-upload-chart-kupua-only-repeat-2026-12-22"></a>
### Upload Chart Cohorts: Kupua-Only Repeats

The 12 chart rows of the [hosted comparison](../../../editing-kupua-kahuna-comparisons.md#upload-comparisons-and-corpus-build), in chart order. Only hosted Kupua was rerun. Labels such as "old Kahuna first" locate the historical row, not a current app order. All new runs used the enabled early-caption candidate (`index-BoGy6W6j.js`), unthrottled foreground Chrome and the retained disposable Grid. Counts are the observed local corpus immediately before each arm; do not compare them as though the old and new runs shared the same starting corpus.

Original 1,200 x 1,200 `canvas-jpeg-v1` base: 14,641 bytes, SHA-256 `03167e8a57d79c3128e59920e3e0fbdd12a3b82c6a3caeb2c19f7572188b2e3b`. The original two-file inputs used a one-byte JPEG comment; the other cohorts used eleven-byte comments. New files preserve original cohort filename patterns and exact historical per-file lengths. ExifTool wrote only a fresh fixed-width JPEG comment. For every new file, removing that one comment reproduced the pinned base byte-for-byte, including all compressed pixel data. The recorder checked each staged identity absent in media-api and loader and verified the same untouched bootstrap control. Owning-store target readback was not independently measured; "exact" reports indexed effective and raw Description and source size/MIME. The chart compares these new Kupua ACKs against unchanged *historical* Kahuna ACKs; it is not a fresh matched bake-off.

| Files per app | App order | Bytes per app / starting corpus | Last storage ACK / first-observed COMPLETED tail | Last automatic Description ACK / app finish | Independent indexed and owning Description matches | Status GETs / longest frame gap | Outcome / significant oddities |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 2 (old Kahuna first) | Kupua only | 29,292; 6,715 indexed | 0.243 / 2.400 s | 4.649 / 5.194 s | Indexed 2/2 exact at 5.816 s; control unchanged | 4 / 33 ms | First sample 0/2 exact; converged; guard restored. |
| 2 repeat (old Kupua first) | Kupua only | 29,292; 6,717 indexed | 0.253 / 2.386 s | 2.552 / 3.073 s | Indexed 2/2 exact at 3.163 s; control unchanged | 4 / 41 ms | First check passed; guard restored. |
| 10 (old Kahuna first) | Kupua only | 146,560; 6,719 indexed | 0.902 / 3.510 s | 3.731 / 5.547 s | Indexed 10/10 exact at 5.621 s; control unchanged | 20 / 50 ms | First check passed; guard restored. |
| 20 (old Kupua first) | Kupua only | 293,120; 6,729 indexed | 1.450 / 5.115 s | 7.296 / 7.815 s | Indexed 20/20 exact at 7.884 s; control unchanged | 40 / 41 ms | First check passed; guard restored. |
| 20 repeat (old Kahuna first) | Kupua only | 293,120; 6,749 indexed | 1.299 / 7.041 s | 9.299 / 9.814 s | Indexed 20/20 exact at 9.954 s; control unchanged | 50 / 42 ms | First check passed; guard restored. |
| 40 (old Kahuna first) | Kupua only | 586,240; 6,769 indexed | 3.018 / 10.780 s | 10.949 / 11.480 s | Indexed 40/40 exact at 12.263 s; control unchanged | 94 / 33 ms | First sample 38/40 exact; converged; guard restored. |
| 40 repeat (old Kupua first) | Kupua only | 586,240; 6,809 indexed | 2.723 / 10.742 s | 10.908 / 11.432 s | Indexed 40/40 exact at 11.541 s; control unchanged | 86 / 42 ms | First check passed; guard restored. |
| 60 (old Kahuna first) | Kupua only | 879,360; 6,849 indexed | 4.134 / 15.773 s | 17.998 / 18.523 s | Indexed 60/60 exact at 19.428 s; control unchanged | 176 / 34 ms | First sample 59/60 exact; converged; guard restored. |
| 60 repeat (old Kupua first) | Kupua only | 879,360; 6,909 indexed | 5.626 / 16.296 s | 18.518 / 19.037 s | Indexed 60/60 exact at 19.193 s; control unchanged | 169 / 41 ms | First check passed; guard restored. |
| 100 (old Kahuna first) | Kupua only | 1,465,600; 6,969 indexed | 7.537 / 25.782 s | 27.960 / 28.481 s | Indexed 100/100 exact at 28.884 s; control unchanged | 285 / 33 ms | First check passed; guard restored. |
| 300 (old Kahuna first) | Kupua only | 4,396,800; 7,069 indexed | 23.634 / 77.895 s | 80.147 / 80.663 s | Indexed 300/300 exact at 81.384 s; control unchanged | 875 / 59 ms | First check passed; guard restored. |
| 500 (old Kupua first) | Kupua only | 7,328,000; 7,369 indexed | 42.709 / 130.075 s | 132.312 / 132.829 s | Indexed 500/500 exact at 134.590 s; control unchanged | 1,475 / 59 ms | First check passed; 434 Description ACKs at the 120.055 s passive checkpoint; guard restored. |

All 1,154 new uploads had exact final indexed captions and the original control was unchanged. Last ACK was earlier than historical Kupua in six rows and later in six. The largest observed improvements were the 10-file row (6.077 to 3.731 s) and the first 40-file row (12.941 to 10.949 s). The two-file and 20-file repeats split direction. The 500-file row, outside the early-caption batch cap, was 1.932 s later than its historical Kupua row. These are build/run comparisons over a different corpus, not isolated effects of the candidate.

<a id="study-upload-early-caption-candidate-2026-12-22"></a>
### Early Filename Caption Candidate

Hosted Chrome DevTools MCP, disposable local Grid, fresh synthetic JPEGs and no
presets. All completed arms below verified exact indexed effective/raw captions,
source size/MIME, untouched control and guard cleanup. Times are ms from probe
launch; Activity receipt is not first editable input. Unobserved fields are
censored. Probe counts include matched verifier/UI reads, not just the upload
observer, and are not a precise peer-lateness attribution.

| Arm | Files / network | Loader tail | Filename ACK tail | Activity | Status / by-ID / count / mget / owning / PUT |
| --- | --- | ---: | ---: | ---: | --- |
| 6895 stock | 2 small, unthrottled | 2,300 | 2,480 | 3,033 | 4 / 11 / 3 / 4 / 2 / 2 |
| 6896 stock | 2 x 1.67 MB, Fast 4G | 23,766 | 24,857 | 25,535 | 3 / 12 / 5 / 5 / 2 / 2 |
| 6897 candidate | 2 x 1.67 MB, Fast 4G | 23,727 | 24,811 | 25,490 | 3 / 10 / 4 / 4 / 2 / 2 |
| 6898 candidate | 2 x 1.67 MB, Fast 4G | 23,688 | 24,782 | 24,961 | 3 / 12 / 5 / 3 / 2 / 2 |
| 6899 candidate | 10 small, unthrottled | 3,577 | 3,759 | 4,283 | 20 / 59 / 14 / 13 / 10 / 10 |
| 6900 candidate | 20 small, unthrottled | 7,281 | 9,494 | 10,010 | 52 / 130 / 34 / 17 / 20 / 20 |
| 6901 candidate guard | 500 small, unthrottled | 190,812 | 190,971 | 191,491 | 2,487 / 3,046 / 779 / 551 / 500 / 500 |
| 6902 stock | 20 small, unthrottled | 5,142 | 8,071 | 8,623 | 40 / 124 / 35 / 22 / 20 / 20 |
| 6903 stock | 10 small, unthrottled | 3,541 | 3,733 | 4,247 | 20 / 59 / 14 / 12 / 10 / 10 |
| 6904 stock | 2 x 1.67 MB, Fast 4G | 23,720 | 24,799 | 25,481 | 4 / 11 / 4 / 4 / 2 / 2 |
| 6905 candidate | 2 small, unthrottled | 2,288 | 2,459 | 2,972 | 4 / 11 / 4 / 6 / 2 / 2 |

In 6896 file 1 was readable by ID at 11,207, counted zero at 11,392 and
positive at 13,766, and ACKed at 14,529. In 6898 file 1 was readable by ID at
11,157, naturally counted zero at 11,347, ACKed at 12,067 and counted positive
at 13,719. The exact mounted Description was editable at 14,678 in 6898;
there is no matched stock field timestamp. The candidate accelerated this
file's ACK by about 2.46 s without accelerating the batch tail: file 2 did not
miss in either arm and set the last ACK. The other candidate Fast 4G arm,
6897, never hit the early gate. The scoped one-zero injection armed for 6898
did not fire because the first count already returned zero.

The reverse Fast 4G control, 6904, also had no Search miss. File 1 reached an
editable field at 15,109, but its first `COMPLETED` arrived at 13,181, roughly
2.19 s later than in 6898; it is not a matched field-readiness comparison.
Neither member of the unthrottled 2- or 10-file stock/candidate pairs missed.
In the candidate 2-file run, both fields were observed editable at 3,207;
independent exact readback completed at 4,055.

Both 20-file arms had five natural misses. All five candidate captions ACKed
1.86-1.99 s before their next observed positive counts. On stock all five
waited for Search; for the two ordinals that missed in both arms (18 and 19),
zero-to-ACK was 72/71 ms candidate and 3,127/2,979 ms stock. This is a bounded
per-file comparison, not a randomized estimate. Candidate file 20 set the
tail on the ordinary path; it first had a qualifying by-ID response 2.07 s
after loader completion. The candidate tail was slower than stock, with
12 more status and six more by-ID reads, but five fewer mget requests; those
arms did not match loader timing or the tail's gate. One mounted field was
editable before the observer's next positive count; mounted Form fields can
also come from the lower recent-uploads section and are not batch-membership
witnesses. The 500-file guard saw no early ACK, exactly 500 caption PUTs, and
all 500 exact caption/source readbacks with unchanged control. It had no
paired stock arm and its elapsed time is not an adoption criterion.

The observed gain is earlier caption ACK on Search misses, not proven faster
batch completion, earlier editability in a matched pair, or controlled peer
neutrality. Stock and candidate order varied across cohorts; there was no
full replicated crossover at each size. Existing-caption preservation was
checked in command and upload-store tests, not with a seeded hosted duplicate
in these arms. A competing cross-tab whole-map save after the owning read
remains an existing race.

Candidate unit suite: 4,497 passed with two workers. Full E2E: 609 passed,
three failed, one flaky and one skipped. The three failing label-command
assertions (two paths expecting an owning GET, one hosted recovery POST
count) reproduced at the same assertions with the touched modules loaded
from stock HEAD. The existing Upload Form, restored duplicate and reload
journeys passed. No shared Grid code or service settings were changed.

#### Cold Review Disposition

Two independent GPT-6.2 Sol reviews challenged ownership and adoption. Loader
status is shared by content hash: a pre-transfer 404 and later `COMPLETED`
cannot prove which concurrent attempt produced the image. The experiment now
requires the submitted filename to match `uploadInfo.filename` both when it
admits the caption and at the command's fresh read. This rejects a different
stored filename, not concurrent same-name ownership. The command also refuses
a fresh deletion marker, all bounded early preflight rereads stay by ID, and
the receipt regression now covers Search completing before uncertainty arrives.

The local candidate is now default-off. The earlier browser results above were
from the enabled candidate before the review fixes. Off by default also keeps
the extra filename/link checks and separate receipt writes out of the ordinary
path. When enabled, the shared editor budget and synchronous descriptor writes
remain potential peer costs. Do not infer their absence from unchanged polling
or from the unpaired 500-file guard. The next useful comparison, if commissioned,
is two reversed stock/candidate pairs with one qualified tail miss and one
ordinary peer. Measure the exact editable submitted-batch Description, the
peer's due-to-start lateness, app-only reads and descriptor write time. An
earlier ACK alone is not an editing speedup.

After review: hosted build passed, all 4,502 unit tests passed with two workers,
and all 23 isolated Upload browser tests passed. The full post-review browser
run stopped without final totals; the earlier complete run is reported above.

<a id="study-upload-caption-gates-2026-12-22"></a>
### Last Caption: Search Visibility Versus Editor Preflight

Three passive controls on the same disposable local hosted build, with fresh
pinned captionless JPEG identities and no presets. No schedule, response or
write was changed. The temporary trace joined decoded app responses and the
actual last successful filename PUT in memory, with verifier reads excluded.
Times are ms from probe launch. Loader completion is the decoded `COMPLETED`
status, not the backend transition. By-ID success means exact ID, edit link
present and no deletion marker. The editor's first singleton `mget` returned
the exact image and edit link in each arm; the separate image and owning reads
then preceded the PUT. Guarded recorder verification and cleanup passed in
all three arms, including exact indexed effective/raw captions and controls.

| Arm / last file ordinal | Loader `COMPLETED` | First qualifying by-ID | Search zero / positive | Editor mget start / decoded | Command image / owning decoded | Description PUT / ACK |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 6892 / 2, unthrottled | 2,365 | 2,417 | none / 2,464 | 2,472 / 2,482 | 2,492 / 2,503 | 2,504 / 2,532 |
| 6893 / 10, unthrottled | 3,518 | 3,567 | none / 3,616 | 3,625 / 3,635 | 3,647 / 3,657 | 3,657 / 3,685 |
| 6894 / 2, Fast 4G | 1,775 | 1,951 | 2,126 / 4,469 | 4,478 / 4,661 | 4,834 / 5,007 | 5,007 / 5,184 |

No upload observer missed in the unthrottled controls. The ten-file tail
status retry started 706 ms beyond its nominal 2 s wait after `QUEUED`, but
the trace does not establish when the loader actually became ready. In Fast
4G both initial counts were zero. For the last file, exact by-ID was already
usable 2,518 ms before the matching Search count and 2,710 ms before the
matching editor preflight. The preflight made no second attempt in any arm:
two Search-dependent gates, not two observed index-refresh waits. No early
preflight was sampled. The lead is an opportunity in the miss case, not a
measured saving or representative incidence.

**Candidate boundary:** the count currently gates batch membership and
automatic follow-up admission as well as completion. It is not the server
write permission check, but Search filters can exclude an image a singleton
can read. A controlled early-caption candidate would deliberately change the
start condition; keep normal Search publication and completion, current edit
authority and the owning-map merge, and do not advance preset labels by
default. First prove that a late or absent Search hit cannot cause an early
publication or a second caption write, and preserve duplicate, session,
Stop, and manual-edit precedence. No product candidate or concurrency change
was run. The temporary probe and owned tab were removed.

<a id="study-upload-fixed-status-ramp-2026-12-22"></a>
### Fixed Loader-Status Ramp: Batch, File Size and Network Crossovers

This tests the full fixed ramp, not the earlier single 900 ms probe or the
separate Search-miss retry. After the unchanged initial loader check, the
first three nonterminal status replies schedule the next check after 250,
500, and 1,000 ms respectively. The normal 2 s schedule then applies. The
temporary hosted-browser hook changed only those live status deadlines; it
did not change recovery deadlines, the serial slot, start pacing, visibility
reads, authority, or any write. The 16-unchanged-check backoff was not reached.

Foreground Chrome DevTools MCP, local hosted entry `index-BZJqzuZR.js`, local
disposable index and the existing guarded recorder. Fresh document and file
identities each arm, no presets. The small fixture is the pinned 14,656-byte
JPEG; the 1,668,756-byte and 15,018,435-byte groups use deterministic 1,200 and
3,600 px noise JPEGs with fixed-length unique comments. These are equal-size
within a pair, not representative production file distributions. Each of the
18 completed arms independently verified all 104 target captions in indexed
effective and raw projections, expected source size/MIME, unchanged control,
and clean recorder teardown. No independent owning-map read in the timed arms.

Times are seconds from the recorder launch, control / ramp within each row.
The run order was reversed in the repeated small 2-, small 10- and mid-size
Fast 4G pairs. The pairs use fresh separate uploads, not identical backend
processing or index refresh phases.

| JPEG / network / files | Runs control / ramp | Storage ACK | Loader tail | Last Description ACK | Status GETs |
| --- | --- | ---: | ---: | ---: | ---: |
| 15 kB / unthrottled / 2 | 6873 / 6872 | 0.139 / 0.157 | 2.294 / 1.037 | 2.464 / 2.597 | 4 / 5 |
| 15 kB / unthrottled / 2 | 6884 / 6885 | 0.133 / 0.124 | 2.283 / 0.528 | 2.463 / 2.687 | 4 / 4 |
| 15 kB / unthrottled / 10 | 6874 / 6875 | 0.773 / 0.895 | 3.565 / 3.677 | 5.865 / 4.799 | 20 / 31 |
| 15 kB / unthrottled / 10 | 6891 / 6890 | 0.765 / 0.821 | 3.551 / 3.505 | 3.722 / 4.579 | 20 / 30 |
| 15 kB / unthrottled / 20 | 6883 / 6882 | 1.490 / 1.564 | 7.134 / 5.433 | 7.300 / 7.351 | 48 / 59 |
| 15 MB / unthrottled / 2 | 6877 / 6876 | 0.716 / 0.957 | 2.836 / 2.903 | 5.117 / 5.163 | 4 / 8 |
| 15 kB / Fast 4G / 2 | 6878 / 6879 | 1.409 / 1.417 | 1.762 / 1.771 | 4.572 / 4.579 | 2 / 2 |
| 1.67 MB / Fast 4G / 2 | 6887 / 6886 | 21.191 / 21.168 | 23.723 / 21.959 | 24.802 / 23.035 | 3 / 4 |
| 1.67 MB / Fast 4G / 2 | 6888 / 6889 | 21.201 / 21.209 | 23.732 / 21.566 | 24.810 / 24.829 | 4 / 2 |

- **Two tiny files:** initial loader knowledge advanced 1.257/1.755 s but
  last ACK was 0.133/0.224 s later. In both ramp arms the last-ACK target
  had an early `COMPLETED` without a decoded Search count at that check;
  only the later check supplied a positive count. Exact by-ID status wasn't
  yet tracked in these arms, so don't call those confirmed Search misses.
- **Ten and twenty:** the first ten-file control's last target waited on a
  real Search zero; the reverse-order ramp's last target instead got a by-ID
  404 and started its normal recheck 2.001 s after that reply. At 20 files
  the ramp moved the loader tail up 1.701 s but not the caption tail. Six files
  in each arm had a decoded Search zero. One nominal +250 ms ramp check
  actually started 1.192 s after its due time. The serial slot limits
  concurrency, not aggregate reads or wait. This is observed queueing,
  not a like-for-like estimate of peer delay.
- **Large JPEGs:** both ramp files remained queued through all three fast
  intervals; the arm doubled status GETs and both files then missed Search.
  The last-ACK difference was small, not proof that slow or large uploads
  are unaffected. 30 MB TIFFs and web-scale loads were not exercised.
- **Fast 4G:** tiny files needed no ramp. At 1.67 MB, the first matched pair
  advanced the last file's loader and last caption by about 1.77 s: its +250 ms
  poll found `COMPLETED` and both visibility predicates passed. In reverse
  order neither ramp file needed a second status poll; the last target's
  early by-ID 404 recovered on the ordinary visibility check and eliminated
  the gain. This establishes a reachable good case, not a repeatable gain.
- **Fast 3G excluded (6880):** stock control stopped after one storage ACK
  and an HTTP 400, consistent with the earlier queue-update exclusion. No
  fast reschedule, replay or candidate run. One staging refusal (6881) in
  that interrupted tab sent nothing. Background tabs, deployed traffic,
  large cohorts beyond 20 and other size/network combinations remain untested.

The exact caption input was sampled by fresh mounted image identity and required
visible layout and an enabled, non-read-only field with the expected caption.
In the first unthrottled two-file pair, the actual last-ACK target became
editable at 3.330 / 3.125 s; the reverse ramp tail was not observed mounted.
The positive mid-size pair's last target wasn't observed mounted either, so
its ACK gain is not a measured whole-batch editability gain. Ten- and twenty-
file runs did not mount all fields; do not infer all-file UI readiness.

**Recommendation:** do not ship the fixed ramp as a default. It can remove
most of the poll wait when processing and visibility line up, but the common
tiny two-file arms did not gain at the caption tail, the ten-file result
reversed, and the large-file path amplified reads. Don't tune more timings
on the same fixture. Reopen only with representative evidence that the last
file commonly waits on the loader poll *and* passes visibility early, plus a
bounded test of impact on ordinary checks. No elapsed-time policy, storage
overlap, or post-loader read changes were tested or selected here.

<a id="study-upload-visibility-peer-delay-2026-12-22"></a>
### Visibility Retry: Natural Miss Frequency and Peer Delay

Same local hosted build and guarded captionless JPEG fixture as below. Four
fresh unthrottled control batches ran without injected counts, delays or
schedule changes. The probe matched observer-decoded singleton counts and PUT
acknowledgements by image in memory, then selected the actual last ACK. Times
are milliseconds from recorder launch, rounded independently.

| Arm | Files | Observer counts / zeros | Last ACK file ordinal | Its positive count | Its caption ACK |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6868 | 2 | 2 / 0 | 2 | 2396 | 2465 |
| 6869 | 10 | 10 / 0 | 10 | 3705 | 3775 |
| 6870 | 2 | 2 / 0 | 2 | 2404 | 2490 |
| 6871 | 10 | 10 / 0 | 10 | 3665 | 3758 |

No image missed in this sample (0/24), and no batch's last caption waited on
a Search miss (0/4). This is not an estimate for ordinary production networks:
one local backend and one small fixture, with results potentially correlated
within batches. Keep separate from the earlier unthrottled candidate with two
natural misses and the two Fast 4G controls that did have a tail miss.

**Controlled collision, separate from the frequency sample.** In two fresh
two-file arms, substitute zero for each file's first positive count. Set the
peer's ordinary check 700 ms after file one's miss in both arms to control the
collision. Only the candidate starts file one's full retry at +650 ms and
holds delivery of its decoded positive count for 400 ms. No fabricated
positive results or altered acceptance rules.

| Arm | Peer due | Peer request start | Peer lateness | Peer caption ACK | Last caption ACK |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6866, no early retry | 2979 | 2980 | 1 | 3165 | 4451 (file 1) |
| 6867, slow early retry | 2959 | 3391 | 432 | 3534 | 3534 (file 2) |

The early read started at 2911, before the peer was due, and its count was
delivered at 3371. The unchanged peer deadline did not protect its request or
caption. The batch still finished sooner in this controlled pair because file
one avoided the ordinary wait; that does not cancel the peer regression or
quantify its incidence. Earliest-due ordering can put already-due normal work
first if it is selected before speculation starts; it cannot protect work
that becomes due while the sole observer is occupied. This pair tested the
latter case, not a priority tie or a naturally occurring collision.

All six arms independently verified exact indexed effective/raw captions and
the untouched control; recorder cleanup completed with no pending requests.
The temporary probe and owned tab were removed. No app or backend changes.

**Decision:** keep the ordinary schedule. A confirmed Search miss can benefit
from an early retry, but the unthrottled sample does not justify enabling it
by default, and preserving deadlines is not enough to protect other files.
Any further candidate should show that ordinary checks keep starting on time
when a speculative response is slow, without changing the visibility predicate.

<a id="study-upload-visibility-retry-fallback-2026-12-22"></a>
### Visibility Retry: Second Miss and Unthrottled Ten-File Runs

Same hosted bundle, guarded browser recorder, pinned captionless JPEG fixture,
local backend and 650 ms full-read candidate as the [two-file study below](#study-upload-early-visibility-retry-2026-12-21).
Each arm had fresh identities and a fresh Upload document. No production code
or service configuration changed. The temporary browser probe was removed.

**Forced second miss, two files, unthrottled.** The observer received zero in
place of the actual positive scoped counts at 2.247 s and 2.971 s for file 1
only. The original retry was due at 4.247 s and started at 4.249 s. The real
positive count decoded at 4.312 s; file 1's Description PUT started at 4.365 s
and acknowledged at 4.397 s. The peer completed independently. Both final raw
and effective indexed captions, source properties and the untouched control
verified. The fault neither altered server state nor fabricated a positive
result. This checks fallback under one controlled miss, not the worst-case
delay when a slow early read or other due files occupy the serial observer.

**Unthrottled ten-file comparison.** Normal responses, no forced miss.
Seconds from input change; `verified` is the first exact independent sample,
not the instant of indexing. All four arms acknowledged all ten captions and
verified raw/effective indexed values, source properties and the control. The
virtualized Form did not mount all ten target fields, so there is no all-file
editability timestamp. Target owning maps were not independently read.

| Order | Arm | Last storage ACK | Loader tail | Last filename ACK | Activity | Verified | Observer by-ID / count / status GET | Initial zero / early hit |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Control | 0.807 | 3.526 | 3.697 | 4.215 | 4.884 | 10 / 10 / 20 | 0 / n/a |
| 2 | Early | 0.818 | 3.557 | 4.451 | 4.970 | 5.067 | 12 / 12 / 20 | 2 / 2 |
| 3 | Early | 0.861 | 3.612 | 3.798 | 4.316 | 4.394 | 10 / 10 / 20 | 0 / 0 |
| 4 | Control | 0.890 | 3.551 | 3.721 | 4.244 | 4.382 | 10 / 10 / 20 | 0 / n/a |

In arm 2, files 9 and 10 counted zero at 3.500 and 3.654 s. Both early
checks passed; the last-caption file's early by-ID read started at 4.305 s
versus its original due time of about 5.655 s. The other three arms had no
visibility miss. Hence the candidate demonstrably advanced checking a real tail
file, but the across-arm results do not establish a repeatable end-to-end gain
at ten. The slower candidate arm alone likewise does not show a regression
caused by the extra checks. Status request count was unchanged.

**Six files, Fast 4G: excluded control.** Three storage PUTs succeeded; the
third `QUEUED` POST returned HTTP 400 before a caption write. Two earlier
targets had already counted zero. The loader log had a processing success
marker 16 ms before the rejected handler finished, but the marker was not
joined to that exact file or its preceding status. The recorder stopped,
checked the control, and the owned tab was closed with no resend. No candidate
was run and no valid six-file timing is inferred.

**Decision:** retain the visibility retry as an option for actual Search
misses, not a general unthrottled speedup or a product default. No cadence
sweep: the key follow-up is whether missing Search visibility commonly limits
the last caption under ordinary network conditions. If that warrants further
testing, compare the existing fallback with one early attempt when another
file's ordinary poll is already due, and measure actual delay to that peer,
not just unchanged due time. Treat `QUEUED` rejection under throttling as a
separate transport/recovery question. All completed arm guards were restored.

## Studies Added 21 December 2026

<a id="study-upload-early-visibility-retry-2026-12-21"></a>
### Hosted Upload: Retry the Full Visibility Check After a Search Miss

Follow-up to the [loader retry study](#study-upload-early-status-retry-2026-12-21).
Three guarded two-file arms, control / candidate / control, used fresh pinned
captionless JPEGs (29,312 bytes per arm), the same verified hosted entry and
disposable local Grid, no presets and Chrome Fast 4G. The trace distinguished
the actual upload observer from ordinary page reads by its compiled call
site, joined the singleton request body to the staged file in browser memory,
and recorded the count decoded by the observer. The candidate scheduled one
full by-ID plus scoped count retry per file at 650 ms, only after loader
`COMPLETED`, a readable exact image and a decoded zero count. It retained the
normal two-second due time on a miss and did not alter loader polling or any
acceptance predicate. The miss fallback was not exercised in this live bracket.

Seconds from file-input change (browser trace aligned at submission):

| Arm | Last storage ACK | Loader tail | Last filename ACK | Last correct editable Description | Activity | Independent verification | Observer by-ID / count / status GET |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 1.417 | 1.784 | 4.588 | Not qualified | 5.279 | 6.210 | 3 / 3 / 2 |
| Early visibility | 1.422 | 1.779 | 3.904 | 4.199 | 4.095 | 4.956 | 4 / 4 / 2 |
| Control | 1.429 | 1.786 | 4.637 | 5.328 | 5.328 | 5.577 | 3 / 3 / 2 |

In both controls, file 1 was readable by ID but counted zero at 1.508/1.529 s;
its next full check began at 3.509/3.531 s and counted one at 3.863/3.885 s.
In the candidate, both first counts were zero (1.506/2.139 s), then both
early full retries counted one (2.510/3.142 s). The last positive visibility
sample moved 0.721/0.743 s earlier and the last filename ACK moved 0.684/0.733 s
earlier than controls. Identical storage and loader-tail timing to within 12 ms
helps isolate the wait, but this is one candidate batch, not a distribution.
The candidate had one more by-ID and one more count than either control;
it also had two initial misses to the controls' one. Every early opportunity
substituted for a later check on these files; an early miss can add both reads.

The first control's UI sample matched older rows with the same caption and was
discarded. The other arms waited for mounted, non-disabled, non-read-only
Description fields with matching staged image IDs and exact captions. This
is DOM-observed editability, not paint or a timed user edit. All six target
uploads independently verified indexed raw/effective captions, source properties
and the unchanged control. Target owning maps were not independently read.
The guard and temporary timing hook were restored and the owned tab closed.

**Decision:** this isolates a real improvement in this two-file scenario;
it does not overturn the no-go for earlier loader polling. No product change
selected. Before adopting the visibility retry, verify a second miss preserves
the normal due time and correctness under the shared serial observer, then
check a representative unthrottled or larger cohort and the cost of misses.
Do not simplify the visibility predicate or infer a production speedup.

<a id="study-upload-early-status-retry-2026-12-21"></a>
### Hosted Upload: One Early Status Retry

**Question:** can Kupua shorten the wait for an editable upload and its
automatic filename Description by checking loader status once more before the
normal two-second retry? The [earlier phase model](#upload-tail-retry-phase-check-14-december)
showed why replacing the normal retry can hurt later arrivals. This test
kept its original due time on a miss, not a guarantee of the same actual
dispatch time when the serial observer is busy.

**Method.** Foreground Chrome MCP and hosted Kupua on disposable local Grid,
with loopback ES and local storage. Served entry `index-BZJqzuZR.js` matched
the local artifact by SHA-256. Use the [guarded upload comparator](../../../browser-playbook/editing-comparisons.md#reuse-the-upload-comparator),
fresh captionless JPEGs, no presets, one untouched control, and a fresh Upload
document for each arm. Small files used the pinned canvas fixture (14,656 bytes
each); large files were deterministic 3,600 x 3,600 canvas JPEGs (12,512,344
bytes each) with only an equal-length comment changed across identities. Native
picker time is excluded. A temporary in-memory hook at the compiled observer's
retry scheduling write allowed one opportunity at 900 ms after each first
nonterminal status response, for at most the files in that arm. A miss retained
the existing due time; the same status, by-ID, Search visibility, and editor
predicates applied. The hook did not change write or read concurrency. This is
one control-first pair per condition, not a randomized comparison or a test of
an elapsed-time ramp. The disposable corpus grew between arms.

Times in seconds from file-input change. `Verified` is the end of the first
independent indexed sample with all exact effective and raw Descriptions,
source sizes/MIME and the unchanged control; it is not the instant the index
became current. Target owning maps were not independently read. No timed
verifier reads. Completed arms each had all expected writes acknowledged and
restored the guard; all candidate hooks were removed and the owned tabs closed.

| Cohort / network | Arm | Storage ACK | First-observed COMPLETED tail | Description ACK | Activity | Verified | Status GETs |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 small / unthrottled | Control | 0.570 | 2.707 | 2.875 | 3.393 | 3.488 | 4 |
| 2 small / unthrottled | Early | 0.235 | 1.277 | 2.446 | 2.968 | 3.599 | 4 |
| 10 small / unthrottled | Control | 0.905 | 3.573 | 3.734 | 4.251 | 4.300 | 20 |
| 10 small / unthrottled | Early | 0.893 | 3.257 | 5.214 | 5.737 | 6.363 | 25 |
| 2 large / unthrottled | Control | 0.609 | 2.714 | 4.983 | 5.496 | 6.048 | 4 |
| 2 large / unthrottled | Early | 0.585 | 2.637 | 4.909 | 5.427 | 5.480 | 6 |
| 2 small / Fast 4G | Control | 1.495 | 1.846 | 5.085 | 5.777 | 6.646 | 2 |
| 2 small / Fast 4G | Early | 1.438 | 1.798 | 4.599 | 4.790 | 5.708 | 2 |

- **Two small, unthrottled:** both early status reads found `COMPLETED`, but
  both visibility checks missed. The last processing marker was at 0.665 s
  in the candidate vs 1.475 s in control, so the full observed status lead
  cannot be attributed to polling. There was no verified completion gain.
- **Ten small:** eight of ten scheduled early opportunities missed: five still
  saw `QUEUED`, three saw `COMPLETED` but missed visibility. The last processing
  markers were close (2.802/2.784 s); a 316 ms earlier observed loader tail did
  not carry through to the last Description ACK. This single pair does not
  identify what caused the later finish. The archived service windows accounted
  for all 32 caption PUTs across the eight completed arms, all HTTP 200, with
  handler durations at most 57 ms; no slow caption handler was observed.
- **Two large:** both early reads still saw `QUEUED`. The extra reads did not
  bypass a normal retry. Usual app milestones moved less than 80 ms while the
  independent verifier needed one fewer sample. This is not a demonstrated gain.
- **Fast 4G:** both arms saw `COMPLETED` on their first status read for both
  files; the candidate never fired. Its last Description-ACK target returned a
  successful by-ID response at 1.335 s and another at 3.692 s, before editor
  preflight and the write. HTTP 200 does not mean searchable; the recorder did
  not isolate the contents or ownership of intervening count responses.
- **Fast 3G excluded:** the first storage PUT succeeded, but the `QUEUED` POST
  returned HTTP 400, tripping the guard before the second file was sent. The
  loader's successful processing marker in that window preceded the browser's
  queue invocation (2.255 vs 2.538 s). This is consistent with the loader's
  conditional transition from `PREPARED`, not proof of the rejected item's
  preceding state. The stopped indexed sample matched neither caption; no
  resend, candidate arm, or Fast 3G timing verdict. Large files were not tested
  under throttling, and no tier larger than ten was rerun.

**Decision: do not ship Step 1.** Earlier status knowledge was real in some
arms but did not establish faster correct completion. Do not extrapolate
request counts to service capacity or the local network presets to production.
The next useful test is a same-target trace of the exact by-ID and scoped
Search visibility predicates on the last-caption target. Separate the wait
for Search membership from editor admission and the write; test a cheaper
equivalent visibility read only if that wait is actionable. Keep searchable
membership, caption preservation, current authority and no replay. No app or
backend change. Both existing analytical retry tests passed.

## Studies Added 20 December 2026

<a id="study-hosted-rights-by-id-refresh-2026-12-20"></a>
### Hosted Rights By-ID Follow-Up on Committed Source

Local hosted Kupua and Kahuna, the same disposable Grid (loopback proxy,
Elasticsearch and LocalStack), visible desktop Search tabs, 1258 x 915 at
DPR 2, warm, scripted setup and Save. Kupua `59d8ced3b5`, `byIdMax=50`, served
entry `index-BudiwhIy.js` verified byte-for-byte against the rebuilt artifact.
Uniform Publisher Rights alternated equal-length Creator values. Kupua used
the mounted editor through the Rights tail recorder; Kahuna used the real
form and the [guarded local recorder](../../../../experiments/kahuna-rights-local.js).
Save-to-ACK is fetch headers for Kupua and XHR completion for Kahuna. App
settlement is a Kupua receipt or Kahuna's exact `images-updated` event; the
later time includes independently reading every full and owning resource,
including two untouched controls. All listed arms verified and restored the
write guard. Setup and verification reads are excluded from the app counts.
Kupua's scripted submission does not exercise its visible Rights Save handler
or the rendering and contention of a mounted multi-selection form. It uses
the app's real save executor but has not been calibrated against a visible
Kupua Save on the same cohort. These timings are not end-to-end UI parity.

| App / targets / direction | Last Rights ACK / derived ACK / app / verified (ms) | App image GETs + mget IDs | Local Rights handlers over 300 ms |
| --- | ---: | ---: | --- |
| Kupua / 10 / reverse | 378 / 953 / 1,268 / 1,363 | 31 + 10 | 0/10, max 217 ms |
| Kahuna / 10 / forward rerun | 185 / 835 / 1,409 / 1,532 | 60 + 0 | 0/10, max 94 ms |
| Kahuna / 10 / reverse rerun | 158 / 830 / 1,389 / 1,510 | 60 + 0 | 0/10, max 86 ms |
| Kupua / 50 / reverse crossover | 1,639 / 2,171 / 2,711 / 3,043 | 158 + 50 | 0/50, max 170 ms |
| Kahuna / 50 / forward | 1,502 / 2,184 / 2,749 / 3,273 | 300 + 0 | 0/50, max 170 ms |
| Kahuna / 50 / reverse | 1,300 / 2,139 / 2,699 / 3,196 | 300 + 0 | 0/50, max 128 ms |
| Kupua / 100 / forward crossover | 2,929 / 3,608 / 6,130 / 6,794 | 257 + 200 | 0/100, max 131 ms |

**Stalled arms, excluded from the clean comparison.** Timestamp-bounded
metadata-editor request-log windows account for every Rights PUT in each row.

| App / targets / direction | Last Rights ACK / derived ACK / app / verified (ms) | App image GETs + mget IDs | Local Rights handlers over 300 ms |
| --- | ---: | ---: | --- |
| Kupua / 10 / forward | 416 / 1,253 / 1,709 / 1,814 | 31 + 10 | 0/10 PUT; six derived POSTs at 349-384 ms |
| Kupua / 50 / reverse | 2,113 / 4,172 / 4,355 / 4,732 | 154 + 50 | 0/50 PUT; two derived POSTs at 1,574-1,576 ms |
| Kupua / 100 / forward | 5,788 / 6,271 / 6,799 / 7,537 | 218 + 200 | 0/100 PUT; six derived POSTs at 1,935-1,993 ms |
| Kahuna / 100 / reverse rerun | 3,136 / 5,468 / 6,040 / 6,983 | 600 + 0 | 0/100 PUT; six derived POSTs at 1,812-1,886 ms |
| Kupua / 50 / forward | 3,037 / 3,779 / 4,312 / 4,733 | 172 + 50 | 12/50; six at 1,044-1,060 ms |
| Kupua / 50 / forward rerun | 3,190 / 3,798 / 4,312 / 4,660 | 154 + 50 | 6/50, 1,154-1,196 ms |
| Kahuna / 10 / forward | 525 / 1,215 / 1,829 / 1,988 | 50 + 0 | 6/10, 413-433 ms |
| Kahuna / 10 / reverse | 1,852 / 2,534 / 3,087 / 3,209 | 60 + 0 | 6/10, 1,762-1,799 ms |
| Kahuna / 100 / forward | 4,846 / 5,609 / 6,173 / 7,110 | 636 + 0 | 3/100, 1,748-1,793 ms |
| Kahuna / 100 / forward rerun | 4,922 / 5,877 / 6,451 / 7,386 | 603 + 0 | 4/100, 1,740-1,986 ms |
| Kahuna / 100 / reverse | 4,899 / 5,664 / 6,238 / 7,193 | 606 + 0 | 2/100, 1,698-1,706 ms |
| Kupua / 100 / reverse | 6,150 / 6,630 / 7,282 / 7,908 | 275 + 200 | 6/100, 414-462 ms |
| Kupua / 100 / reverse rerun | 4,653 / 5,274 / 5,882 / 6,446 | 279 + 200 | 4/100, 1,677-1,695 ms |

The later crossover audited both routes in the originally PUT-clean cross-app
windows; the rows with derived-only stalls above are reclassified. At 10 and
50, the clean Kupua reverse observations are slightly faster than the two
clean Kahuna directions, but there is no clean Kupua forward at those sizes.
At 100 there is no Kahuna sample clean on both routes. The samples do not
establish a consistent cross-app lead.

<a id="study-label-matched-refresh-2026-12-20"></a>
#### Matched Label Add/Removal Refresh, 1/10/100/300

Hosted Kupua and Kahuna, same 301-resource cohort at 300, exact 100-prefix and
unrelated 301st control, same label, equal starting labels, visible or mounted
edit controls, independent indexed verification and the existing exact-write
guard. Kupua and Kahuna sent 100 or 300 successful Label POST/DELETE requests
where listed. The same 100/300 local slot had multiple GRID-035 stalls in both
write routes, so stall-free 100/300 ranking is not established.

| App / targets / operation | App completion (ms) | Successful writes | Independent verification |
| --- | ---: | ---: | --- |
| Kupua / 1 / add | 683 | 1 | 2/2 including control |
| Kahuna / 1 / add | 585 | 1 | 2/2 including control |
| Kupua / 1 / remove | 594 | 1 | 2/2 including control |
| Kahuna / 1 / remove | 598 | 1 | 2/2 including control |
| Kupua / 10 / add | 800 | 10 | 11/11 including control |
| Kahuna / 10 / add | 788 | 10 | 11/11 including control |
| Kupua / 10 / remove | 734 | 10 | 11/11 including control |
| Kahuna / 10 / remove | 732 | 10 | 11/11 including control |
| Kupua / 100 / add rerun | 3,340 | 100 | 101/101 including control |
| Kupua / 100 / removal rerun | 3,762 | 100 | 101/101 including control |
| Kahuna / 100 / add rerun | 5,495 | 100 | 101/101 including control |
| Kahuna / 100 / removal rerun | 3,546 | 100 | 101/101 including control |
| Kupua / 300 / add | 11,716 | 300 | 301/301 including control |
| Kupua / 300 / remove | 9,852 | 300 | 301/301 including control |
| Kahuna / 300 / add | 7,892 | 300 | 301/301 including control |
| Kahuna / 300 / remove | 7,213 | 300 | 301/301 including control |

Complete log windows accounted for all 300 writes per arm. Over 300 ms:
Kupua add 18 (max 2,602 ms), removal seven (max 2,395 ms); Kahuna add six
(max 2,576 ms), removal zero (max 178 ms). Both timings favored Kahuna in
this bracket, but the stall imbalance prevents a clean ranking. The 100
targets were a prefix of the 300, with the common control excluded from
both. All eight 1/10 arms had no handler over 300 ms.

<a id="study-rights-visible-save-crossover-2026-12-20"></a>
#### Kupua Visible Save vs Direct Submission

Same hosted `index-BudiwhIy.js`, local Grid, cohort within each size, two
untouched controls, alternating equal-length Creator values, and same
mounted multi-image Rights form and valid draft in both arms. Preparation
was untimed. The visible arm activated the real submit button via scripted
DOM click; the direct arm called the mounted editor without the form submit
handler. Both used identical exact-write guards, new receipt checks and
full/owning verification; every listed arm verified all targets plus two
controls and restored the guard. The 50-image candidate failed staging
because its Publication was not a valid form option; no write was sent.

| Clean: size / path / direction | First PUT / last derived ACK / verified (ms) | Image GETs + mget IDs |
| --- | ---: | ---: |
| 10 / direct / reverse | 52 / 786 / 1,379 | 31 + 10 |
| 10 / direct / forward | 55 / 838 / 1,421 | 31 + 10 |
| 10 / visible / reverse | 78 / 822 / 1,395 | 31 + 10 |
| 10 / direct / reverse repeat | 74 / 801 / 1,367 | 31 + 10 |
| 10 / visible / forward rerun | 64 / 741 / 1,348 | 31 + 10 |
| 24 / direct / forward | 86 / 1,032 / 1,722 | 73 + 24 |
| 24 / visible / forward | 98 / 1,059 / 1,891 | 88 + 24 |
| 24 / direct / reverse | 81 / 1,052 / 1,852 | 78 + 24 |
| 24 / direct / forward repeat | 99 / 1,132 / 1,896 | 90 + 24 |
| 24 / direct / forward repeat | 115 / 1,125 / 1,888 | 87 + 24 |

| Stalled: size / path / direction | First PUT / last derived ACK / verified (ms) | Handler stalls |
| --- | ---: | --- |
| 10 / visible / forward | 74 / 2,814 / 3,373 | Six POSTs 2,047-2,078 ms |
| 10 / visible / forward rerun | 80 / 2,011 / 2,575 | Six PUTs 1,312-1,328 ms |
| 24 / visible / reverse | 127 / 3,407 / 3,854 | Six PUTs 2,356-2,389 ms |
| 24 / visible / reverse rerun | 140 / 2,835 / 3,571 | Six PUTs 1,696-1,738 ms |
| 24 / visible / reverse rerun | 90 / 3,207 / 3,924 | Six POSTs 2,211-2,243 ms |

At ten, visible Save changed first dispatch by +3 to +26 ms against the
same-direction direct samples; all clean verification times span 73 ms.
At 24, visible forward took 1.891 s, within the 1.722-1.896 s direct forward
range. There is no clean 24-image visible reverse. These are timed Save
activations through verification, not manual selection/form-entry latency or
a matched UI-vs-UI comparison against Kahuna.

**Tuning overlap.** Separate uniform 125-target cohort, above 20/50/100;
exact tenth Rights ACK triggered one ordinary Description Commit, with 115
Rights PUTs still unacknowledged and ten writes outstanding in both arms.
All 127 full and owning checks and both guarded write sets passed. Completion
is from Rights submit; Description times are from its own commit.

| `byIdMax` / targets / direction | Rights verified (ms) | Description ACK / observed (ms) | App image GETs + mget IDs | Local Rights handlers over 300 ms |
| --- | ---: | ---: | ---: | --- |
| 50 / 125 / reverse | 8,331 | 449 / 968 | 345 + 226 | 0/125, max 132 ms |
| 50 / 125 / forward | 8,067 | 567 / 1,083 | 313 + 226 | 3/125, 1,702-1,743 ms (stalled) |

The matched tuning sweep used the same ordered 125-image cohort and its
50/100 prefixes, recovered after each rebuild by a cohort-and-controls
fingerprint. Served entry bytes matched each local build: 20 `index-18Q7qrXe.js`,
50 `index-BudiwhIy.js`, 100 `index-f1is_exo.js`. The [tuning runner](../../../../experiments/hosted-rights-tuning-local.js)
checks that fingerprint before arming and stops on a failed verification.
The rest of the sweep is below, in addition to the two initial 125-image
observations above. All valid arms independently checked the target cohort
plus two other images, with one Description PUT at Rights ACK ten. Times
are rounded milliseconds. The read column separates by-ID GETs and mget IDs.

| Clean: limit / size / direction | Verified | Description ACK / observed | GETs + mget IDs | Rights handlers |
| --- | ---: | ---: | ---: | --- |
| 20 / 50 / forward | 4,941 | 426 / 941 | 117 + 101 | 0/50 slow, max 133 ms |
| 20 / 125 / forward | 6,736 | 395 / 907 | 269 + 333 | 0/125 slow, max 215 ms |
| 20 / 125 / reverse | 7,995 | 400 / 918 | 293 + 251 | 0/125 slow, max 115 ms |
| 50 / 50 / reverse | 4,917 | 441 / 951 | 165 + 51 | 0/50 slow, max 130 ms |
| 100 / 50 / reverse | 4,900 | 379 / 893 | 164 + 51 | 0/50 slow, max 110 ms |
| 100 / 125 / reverse | 6,096 | 370 / 894 | 384 + 126 | 0/125 slow, max 158 ms |

| Stalled: limit / size / direction | Verified | Description ACK / observed | GETs + mget IDs | Rights handlers >300 ms (max) |
| --- | ---: | ---: | ---: | --- |
| 20 / 50 / reverse | 3,573 | 844 / 1,358 | 120 + 101 | 6/50 (460 ms) |
| 20 / 50 / forward rerun | 3,808 | 387 / 908 | 113 + 151 | 6/50 (464 ms) |
| 20 / 50 / reverse rerun | 4,651 | 419 / 933 | 125 + 151 | 4/50 (1,871 ms) |
| 20 / 100 / forward | 5,719 | 380 / 906 | 193 + 307 | 6/100 (322 ms) |
| 20 / 100 / reverse | 5,798 | 389 / 903 | 206 + 255 | 6/100 (475 ms) |
| 20 / 100 / forward rerun | 7,397 | 381 / 896 | 205 + 259 | 4/100 (1,812 ms) |
| 20 / 100 / reverse rerun | 7,670 | 398 / 932 | 222 + 201 | 6/100 (1,881 ms) |
| 50 / 50 / forward | 5,224 | 2,468 / 2,991 | 185 + 51 | 6/50 (2,168 ms) |
| 50 / 50 / forward rerun | 3,810 | 375 / 888 | 170 + 51 | 6/50 (622 ms) |
| 50 / 100 / forward | 7,595 | 615 / 1,126 | 324 + 201 | 2/100 (2,167 ms) |
| 50 / 100 / reverse | 7,499 | 2,036 / 2,549 | 329 + 201 | 6/100 (1,816 ms) |
| 50 / 125 / forward rerun | 7,980 | 448 / excluded | 328 + 226 | 1/125 (1,718 ms) |
| 50 / 125 / reverse crossover | 7,308 | 398 / excluded | 326 + 226 | 6/125 (1,521 ms) |
| 100 / 50 / forward | 5,083 | 573 / 1,103 | 162 + 51 | 6/50 (1,909 ms) |
| 100 / 100 / forward | 6,791 | 384 / 904 | 361 + 101 | 6/100 (2,049 ms) |
| 100 / 100 / reverse | 7,484 | 374 / 885 | 353 + 101 | 4/100 (2,258 ms) |
| 100 / 100 / forward rerun | 7,086 | 369 / 881 | 384 + 101 | 6/100 (2,406 ms) |
| 100 / 125 / forward | 7,577 | 360 / 875 | 395 + 126 | 6/125 (1,207 ms) |
| 100 / 125 / forward rerun | 8,268 | 446 / 961 | 396 + 126 | 6/125 (1,734 ms) |
| 100 / 125 / reverse crossover | 8,212 | 429 / 948 | 383 + 126 | 1/125 (369 ms) |

Two 50-limit 125-image repeats reused historical Description values and the
recorder incorrectly identified an earlier receipt (0.4 ms observation before
398-448 ms ACKs); only their Rights and transport timings are usable. The
fixture reproduces this and passes after binding only a new receipt.
Two other arms stopped on the independent verifier's ambiguous zero count:
100 / 100 reverse rerun (2/100 slow, max 1,792 ms) and 50 / 50 reverse rerun
(0/50 slow, max 123 ms). Both had every acknowledgement, observed item and
clean guard restoration. The verifier overwrites its full/owning count if
the immediate indexed sample disagrees. Later read-only indexed/full/owning
agreement was 102/102 for the first, but cannot qualify its timed result.
Neither rejected arm was replayed, and the runner stopped its remaining
reruns rather than proceeding after a rejected verification.
The recorder now reports full/owning matches and indexed matches separately.
The mounted fixture reproduces one stale indexed row: it now reports 102/102
full/owning and 101/102 indexed, rejects the campaign arm and restores the
guard. This does not reclassify either historical result.

**Two-route audit and decision: retain 50 provisionally.** The earlier clean
classification screened only Rights PUTs. Four such rows had derived POSTs
over 300 ms: 20/50 forward (one, 1,762 ms), 50/50 reverse (four, max
1,735 ms), 50/125 reverse (six, max 2,036 ms), and 100/50 reverse (six,
max 1,971 ms). Only three arms are clean on both write routes: 20/125
forward and reverse (6.736/7.995 s verified) and 100/125 reverse (6.096 s).
No 50 arm qualifies, so the clean 100 reverse can only be compared with
the clean 20 reverse, not with 50. No limit had a clean 100-image overlap
arm. These observations do not establish an improvement plateau or justify
200. A less noisy backend and a matched comparison are needed for a firm
choice. The separate 300-label comparison held the limit fixed and cannot
select it, even though eligible metadata confirmation rounds share the limit.
The hosted baseline was rebuilt and its served bytes reverified at 50.

**Additional singleton Description diagnostic.** The restored hosted build
used the ordinary mounted Search Description commit on one target with one
untouched control. Save to PUT dispatch/ACK was 97/132 ms, receipt observation
656 ms, settlement 660 ms, and total through independent verification 720 ms.
Full, owning and originals checks passed for both resources, and the guard
restored. Kahuna matched the two resource identities but its hover-only edit
control was not qualified by the driver. No Kahuna write or new cross-app
Description verdict. The ten-image hosted Description pilot is not supported.

<a id="study-hosted-rights-by-id-2026-12-20"></a>
### Hosted Rights By-ID Observation and Confirmation vs Kahuna (20 December 2026)

**Cause found.** media-api `POST /images/mget` is an ES search (`idsQuery`) and
only sees a write after the index refresh; `GET /images/{id}` is a realtime ES
get. Kahuna polls by ID (`getSynced` → `image.get()`) at both gates. A passive
ten-image shadow on the prior candidate: Rights ACK 336-436 ms, by-ID GET
matched by 552-737 ms, mget only at 1,309 ms; Kupua dispatched derived POSTs
at ~1.46 s. The grouped tick schedule alone (first candidate) did not change
the save (one arm, 3.68 s verified); the refresh, not the ladder, was binding.

**Change (uncommitted).** Rights observer: one tab-wide schedule at 0, 0.25,
0.5, 1, 1.5, 2, 3, 4.5 and 6.5 s after each ACK on 250 ms ticks; due groups of
≤50 read by ID through the shared read budget, larger groups use one mget.
Final confirmation: the existing singleton by-ID read now covers up to 50
pending images of an original, non-resumed save. Exact Rights/grant matching,
session halt, Stop, and non-replay are unchanged.

**Live, hosted vs Kahuna, same verified local Grid.** Kupua via the mounted
editor (`runRightsTail`), Kahuna via its real Search Rights form (scripted
selection and field fill, exact form recipients and model checked, own XHR
guard). Forward/reverse alternate equal-length Creator values; all arms
verified every Rights PUT and derived POST, plus full and owning results
for every target and both controls. No trips or unknown writes. Times are ms
from Save to the end of the common independent verification.

| Images | Kupua (final build) | Kahuna |
| ---: | ---: | ---: |
| 10 | 1,264 / 1,732\*, 1,408 / 1,267 | 1,510 / 1,475, 1,538 / 1,497 |
| 50 | 2,595 / 2,452 | 2,930 / 3,280\* |
| 100 | 5,540 / 4,323 | 6,311\* / 4,675 |

\* The arm overlapped a GRID-035 stall (metadata-editor log: six concurrent
Rights PUT handlers 0.5-1.4 s). Stalls hit both clients. Earlier ten-image
candidate arms with stalls verified at 2.33-2.70 s. Stall-free ten-image Kupua
spans from last Rights ACK to verification were 0.98-1.16 s, versus 1.33-1.40
s for Kahuna. At 50 a 20-image by-ID bound still took final confirmation
through mget (4,184/3,190 ms); raising it to 50 produced the 50 row. App
reads: Kupua at 10 used 31 by-ID GETs + 10 mget IDs; at 50, 155-167 GETs + 50
IDs; at 100, 236-256 GETs + 200 IDs. Kahuna used 60/300/600 by-ID GETs.
Previous Kupua at 10/50/100 verified in 2.36/1.90, 5.75/5.82 and 8.58/8.42 s.

**Competing edit, one arm.** Description committed at the tenth of 100 Rights
ACKs: PUT ACK 586 ms, observed 1,098 ms; all 201 writes and 102 checks
passed. Earlier same-trigger arms: 387-411 ms ACK / 920-940 ms receipt.
This is possibly a small cost and was not crossed over.

**Decision:** adopt the candidate pending operator commit approval. Kupua now
matches or beats Kahuna at 10, 50 and 100 on stall-free arms. This is not a
capacity claim. Local GRID-035 stalls dominate the remaining variance.

## Studies Added 19 December 2026

<a id="study-keywords-source-to-peer-2026-12-18"></a>
### Keywords Source Save and Peer Arrow

The [held mounted Form fixture](#form-keywords-arrow-with-held-observation-15-december)
already isolates the ordering result: in both cases (with and without a raw
write witness), source ACK left the arrow disabled while the old list was
displayed. Publication enabled an exact one-peer submission. Keep this gate;
enabling on ACK could let a user copy stale source contents. The hold does not
measure ordinary readiness or independently verify persisted peer data.

The current [arrow](../../../../../src/components/MetadataEditing.tsx#L232) excludes the
source, and [intent normalization](../../../../../src/stores/metadata-editor-store.ts#L67)
makes a nonempty Keywords arrow **add** the observed source list, not replace
peer lists. A normal add should preserve existing peer-only members. Kahuna's
[Upload Form](../../../../../../kahuna/public/js/upload/jobs/required-metadata-editor.js#L121)
has no editable Keywords arrow; its Search Keywords add is not the same
workflow. The busy popover's misleading action is tracked separately in
[KUP-072](../../../bug-backlog.md#kup-072).

**19 December, local synthetic Form batches.** Question: how do source save,
arrow readiness and peer application behave as the peer count grows, with
peer-only values preserved? Stop on a guard trip, uncertain write, incomplete
receipt or failed independent read. Already-indexed images were
mounted in an explicitly synthetic in-memory Upload Form batch; no upload jobs
or file transfers were created. A separately guarded setup submitted a peer-only
keyword to 100 peers through the mounted editor, with 100 successful PUTs and
independent preservation of all peers, source and control. The ordinary source
control then added a distinct keyword, followed only after observed publication
by the ordinary peer arrow. The 100-peer source was initially empty; a different
initially empty source was used for ten peers and reused with one prior source
keyword for one peer. The smaller peer cohorts retained keywords from earlier
arms. Thus these are different starting lists, not a controlled scaling curve.

| Peers | Source first PUT / ACK / receipt / arrow ready | Peer first PUT / last ACK / receipt | Independently verified after source / peer |
|---:|---:|---:|---:|
| 100 | 73 / 110 / 1,372 / 1,374 ms | 541 / 3,464 / 4,207 ms | 102 / 102 |
| 10 | 78 / 418 / 2,136 / 2,138 ms | 129 / 359 / 970 ms | 12 / 12 |
| 1 | 98 / 159 / 1,852 / 1,854 ms | 62 / 98 / 789 ms | 3 / 3 |

Each source sent one successful PUT and each arrow sent one per peer, with no
source write in the peer phase. Full-image and owning-map checks verified exact
Keywords, peer-only members, unrelated metadata, originals, labels, Rights and
the excluded control. Source / peer app reads were respectively 4 / 4 mgets at
100, 5 / 3 at ten and 5 / 3 at one, plus one image and one owning read per
written target. Each phase additionally used two independent mgets and two full
and two owning reads per cohort member. Request peaks were not captured in these
arms. Fetch ACK is at headers; receipt, source-arrow readiness and later
independent verification are separate. All guards cleaned up with no trips or
unknown writes. The synthetic batch and scripted setup are not upload or natural
gesture timings. There is no matched Kahuna Upload arrow and no cross-app speed
or crossover conclusion for this workflow.

<a id="study-location-city-only-2026-12-18"></a>
### Location City-Only Overwrite

The [mounted editor fixture](../../../../../src/components/MultiImageMetadata.test.tsx#L1445)
prepares only `{city: "London"}` for two targets despite shared Country and
mixed State. The [command fixture](../../../../../src/lib/grid-commands.test.ts#L874)
writes `city: "Paris"` over original London without materializing the original
Country `UK` as an override. The [earlier exact-map test](#small-edit-counterfactuals-14-december)
preserved Country with the same two GETs and one PUT as the other ordinary
metadata cases. Its 84-89 ms first-PUT shift was across artificially delayed
fixture cases, not a live Location timing or a reason for a field-specific policy.

Kahuna's [Location form](../../../../../../kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html#L533)
submits the group, [drops undefined entries](../../../../../../kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js#L220),
and [copies the submitted components into the flat diff](../../../../../../kahuna/public/js/edits/service.js#L284).
It also sends the group as `location`. The [server's `ImageMetadata` codec](../../../../../../common-lib/src/main/scala/com/gu/mediaservice/model/ImageMetadata.scala#L60)
does not read that nested key; [the PUT reconstructs the stored replacement from the decoded metadata](../../../../../../metadata-editor/app/controllers/EditsController.scala#L155).
The exact flat-map requirement still applies: a submitted, originally inherited Country would become an override and is not equivalent, even if its effective value is unchanged. The live arms below do not establish that inherited case.

On disposable local Grid, ordinary Search/Details City saves started with City,
State and Sublocation absent. The singleton pair had the same verified Country
override; the ten-target pair had Country absent and different unrelated override
shapes across the disjoint cohorts. Each group used its actual selected recipients
with an excluded control. Times are from commit; the app boundaries are a Kahuna
`images-updated` event and a finished Kupua receipt, not identical UI milestones.

| City targets | App | First PUT / last ACK | App completion | First matching independent sample | App reads |
|---|---|---:|---:|---:|---|
| 1 | Kahuna | 3 / 47 ms | 616 ms | 1,134 ms | 4 image |
| 1 | Vite Kupua | 88 / 658 ms | 2,293 ms | 2,024 ms | 5 mgets, 1 image, 1 owning |
| 10 | Kahuna | 4 / 235 ms | 793 ms | 701 ms | 40 image |
| 10 | Vite Kupua | 184 / 400 ms | 1,464 ms | 2,046 ms | 4 mgets, 10 image, 10 owning, 1 other API read |

Each arm sent exactly one HTTP 200 PUT per target. Independent full and owning
reads verified all four effective Location fields, exact persisted replacements,
untouched originals, unrelated metadata, labels, rights and the excluded control.
Kupua's ten-target receipt observed all ten at 1,372 ms. The later first matching
sample reflects the read cadence, not when indexing first succeeded. Kupua started
sending later in both pairs and finished later despite fewer image reads at ten;
the singleton ACK difference was larger and is not a stable estimate of the
client-side gap. No Location correctness defect was observed on these baselines.
The original pilot did not qualify a rollover result; the later study below uses
an extended guard and independently verified selection.

**19 December, 100/101 City comparison.** Question: do the clients' final ACKs
or their own completion signals change relative order at the group boundary,
with exact City-only preservation? Stop on a guard trip, uncertain or missing
write, incomplete receipt/event or failed independent read. Two disjoint local cohorts initially
had empty effective Location, current edit grants and similar, not identical,
unrelated override shapes. The first 100 in each cohort changed City from empty
to the same value. Two separately guarded singleton setup writes then brought
the 101st member of each cohort to that value; the 101-target arms changed it
again. A later reverse-order repeat overwrote the same 100-target cohorts and,
after two more separately verified singleton setup writes, the same 101-target
cohorts. A distinct control was shared within each pair; it changed between the
original and repeat studies as part of the separate 500-target work. Arm order
was Kahuna 100, Vite Kupua 100, Vite Kupua 101, Kahuna 101, then Kupua 100,
Kahuna 100, Kahuna 101, Kupua 101. Selection was scripted through each app's
mounted selection owner, outside timing; the same 241-result order was verified.

| Targets / app | First PUT / last ACK | App event / receipt | First all-correct sample | App reads |
|---|---:|---:|---:|---|
| 100 Kahuna | 10 / 3,947 ms | 4,514 ms | 5,810 ms | 418 image |
| 100 Kupua | 550 / 3,787 ms | 5,115 ms | 5,802 ms | 5 mget, 100 image, 100 owning, 3 other API |
| 101 Kupua | 618 / 4,358 ms | 5,548 ms | 5,926 ms | 9 mget, 101 image, 101 owning, 3 other API |
| 101 Kahuna | 6 / 3,770 ms | 4,325 ms | 5,758 ms | 404 image |
| 100 Kupua repeat | 622 / 3,020 ms | 4,158 ms | 5,839 ms | 5 mget, 100 image, 100 owning, 3 other API |
| 100 Kahuna repeat | 7 / 2,515 ms | 3,090 ms | 3,781 ms | 400 image |
| 101 Kahuna repeat | 8 / 3,040 ms | 3,630 ms | 5,862 ms | 404 image |
| 101 Kupua repeat | 590 / 2,840 ms | 4,455 ms | 5,759 ms | 9 mget, 101 image, 101 owning, 3 other API |

Every arm sent exactly one successful PUT per recipient; full image and owning
reads independently verified all recipients, originals, unaffected metadata,
labels, rights and the control. Seven timed verifier mgets per arm requested
101 or 102 IDs each, separate from app reads; the first matching sample began
at 5,500 ms and is not the actual index-transition time. Fetch acknowledgement
is at response headers, XHR at `loadend`; app event and receipt are different
signals. Foreground local Vite source matched checkout `fde39c377`, Kahuna's
bundle ancestry was not established; both used the same disposable local Grid,
1,272 x 915 CSS pixels at DPR 2. Setup was excluded from timing.

The ACK lead reverses between repeats at both 100 and 101; it is not a stable
cutoff. Kahuna's event preceded Kupua's receipt in both pairs at both sizes,
but those app signals differ. Neither these results nor the larger pairs below
establish a crossover or a monotonic curve.

**19 December, 500 City comparison.** The same question and stop criteria apply
at a larger supported action. On the same local topology, Kahuna then
Kupua changed City from empty on disjoint 500-image cohorts. Kupua then Kahuna
overwrote those same cohorts from the same synthetic City to another value. All four effective
Location components were empty at baseline; each cohort had one uniform raw
override shape, current grants and its own excluded control. Kupua used a
verified offset-800 buffer; Kahuna used its loaded result controller. Ordered
fingerprints diverged within one 50-result block in Kahuna's cohort, but the
500-member set fingerprints matched across apps. The second cohort's ordered
fingerprint matched, and its members were disjoint from the verified first prefix.
These are scripted selection and seek setup, not gesture timings.

| App / arm | First PUT / last ACK | App event / receipt | First all-correct sample | App reads |
|---|---:|---:|---:|---|
| Kahuna / empty | 13 / 16,941 ms | 17,613 ms | 21,871 ms | 2,003 image |
| Kupua / empty | 449 / 15,651 ms | 16,862 ms | 21,988 ms | 22 mget, 500 image, 500 owning, 6 other API |
| Kupua / overwrite | 486 / 14,838 ms | 16,015 ms | 21,454 ms | 23 mget, 500 image, 500 owning, 6 other API |
| Kahuna / overwrite | 20 / 15,888 ms | 16,528 ms | 21,261 ms | 2,013 image |

Each sent 500 successful PUTs, with exact full-image, owning-map, originals,
unrelated-field and control preservation independently verified. Each verifier
round requested 501 IDs in three chunks. The 4-second round was skipped in both
empty arms and the Kupua overwrite because the first was still running; all five
rounds ran for Kahuna's overwrite. The first all-correct round began about 20
seconds after commit. Fetch headers, XHR `loadend`, app signals and sampled
correctness are distinct boundaries. Kupua led both local pairs, but the smaller
observations do not establish where Kahuna loses its lead.

**19 December, mixed and inherited Location.** Question: does changing a mixed
City preserve an untouched inherited Country? Stop the affected arm on a guard
trip or failed verification. Four fresh local JPEG variants
shared identical decoded pixels and an embedded Country; each pair had different
embedded Cities. A separately guarded upload verified four fresh identities and
filename Descriptions before editing. Full-image and owning reads confirmed City
and Country were inherited, not overrides, and all four targets had edit grants.
The two apps staged disjoint two-image mixed-City cohorts with the same excluded
control. Kupua sent two successful City PUTs; full-image and owning verification
confirmed both new Cities, unchanged inherited Country and originals, all other
checked fields and the control. Its final ACK was 208 ms and receipt 818 ms.

Kahuna attempted payloads with an additional flat Country and nested Location;
the exact-map guard blocked both before transport. No payload value was retained,
and independent reads confirmed both targets and control unchanged. This is not
a completed Kahuna timing or an observed persisted loss. The outgoing-field
finding and source-supported override consequence are tracked in
[KAH-004](../../../bug-backlog.md#kah-004).

On disposable local Grid, one Vite Kupua City edit with an existing Country and
unrelated overrides dispatched at 92 ms, acknowledged at 131 ms, and reached
its app receipt at 1,728 ms. The first independently matching sample returned
at 2,046 ms. Exact raw/effective City, Country, other checked fields and an
untouched control matched; one metadata PUT, one image read, one owning read
and five app mgets were captured. This earlier standalone result is not part of
either pair.

<a id="study-rights-completion-tail-2026-12-18"></a>
### Rights Completion-Tail Attribution

The two [hosted Kupua arms on disposable local Grid](#rights-confirmation-path-local-bracket-18-december)
showed **3,377 and 3,386 ms** median from each final-eight target's own Rights
ACK to its exact Rights/current-grant match. Match to derived dispatch was
**1 ms median and maximum** in both arms. That includes permit reacquisition
and the subsequent metadata lock path: neither materially delayed those
targets **after** match. It says nothing about which gate delayed their initial
admission or when matching evidence first became available.

In the [earlier Vite/local arm](#100-image-rights-tail-attribution-14-december),
a matching shadow containing the final eight started 110 ms before the app's
matching request but decoded only **22 ms** before the app decoded its match.
The final eight were absent from the preceding negative sample. App match to
derived dispatch was **1-4 ms**. In the two [later Vite/local shadows](#rights-read-opportunity-controlled-counterfactuals-18-december),
8 and 5 targets matched early, **0** among the final eight in either arm. These
are sampled responses on a different frontend topology, not evidence of the
earliest backend visibility time or a bracket for the hosted arms. Exact Rights,
checked raw/effective derived fields, unrelated fields and the untouched control
passed the retained independent checks; Copyright was not checked.

**19 December, same-target Vite diagnostic.** Question: which admission, permit,
lane, read-budget, scheduling or evidence boundaries constrain the actual last
derived ACK targets? Stop on a guard trip, unknown write, incomplete receipt or
failed independent verification. One guarded 100-target publisher
Rights action changed the creator on a uniform existing cohort, with no shadow
reads or policy change. All 100 Rights PUTs and 100 derived POSTs succeeded;
full-image and owning reads independently verified the intended Rights, Byline,
Credit and Image type, preserved Copyright and other checked fields, originals,
labels and two excluded controls. Receipt finished at 8,351 ms; the independent
check returned at 9,473 ms. App traffic included 32 mgets, 100 metadata reads and
one count; peak intercepted app writes/requests were 20/22. Separate full and
owning verification read each of the 102 images before and after the action.

Source-mapped logpoints, qualified with held synthetic permit, unfinished-cap,
lane and six-slot read-budget controls, joined the actual last eight derived
ACKs to scheduler and readback events. The observed scheduler window before
those targets started was 2,789-3,549 ms: snapshots showed the per-action
unfinished cap and shared permits saturated at different times, including about
173 ms of overlap. No lane, chain, global-permit or backoff block was observed
in those snapshots. This window begins with the first captured scheduler state,
not submission; initial gate and preflight time were not captured. Logpoints add
unmeasured overhead, so these are diagnostic timings, not a new speed bracket.

For six tail targets, Rights ACK to joint Rights/current-grant match was
1,273-1,407 ms; the final two took 3,463-3,464 ms and needed a third poll.
Their first poll began 1-94 ms after their own Rights ACK. Earlier responses
contained the current grant but missed the intended Rights fingerprint: once
for the first six and twice for the last two. Across the tail's 18 correlated
polls, read-budget acquisition was 0-0.1 ms; after a joint match, permit
reacquisition took 0.1-0.3 ms and derived dispatch followed in 1-9 ms. A sampled
miss does not identify when the backend first became current, and due-time waits,
service response and instrument overhead are not interchangeable.

**Admission discriminator.** A second correct action on the same cohort changed
the creator again and added separately qualified gate/preflight hooks. From
submission, gate wait/ready were both at 2 ms, preflight ran from 2 to 261 ms,
and operation confirmation began at 262 ms. The first/last Rights PUT ACKs were
429/5,040 ms, last derived POST ACK 6,430 ms, receipt 7,529 ms and independent
full/owning verification 8,329 ms. All 100 Rights and 100 derived writes succeeded,
with 102/102 target/control checks including Copyright. App work was 37 mgets,
100 metadata reads and one count; peak intercepted writes/requests were 20/21.

All 100 starts and matches and all 32 poll/read-budget handoffs were captured.
The actual final eight waited 4,100-4,561 ms in the observed scheduler window;
their snapshots again showed both unfinished-command and shared-permit bounds,
but no observed lane, chain, global-permit or backoff block. Each first Rights
response had the current grant but a mismatched fingerprint; each matched on
its second sampled poll, 1,174-1,332 ms after its own Rights ACK. The 16
tail-poll read-budget waits were 0-0.1 ms, and match to derived dispatch was
1-6 ms. This action's gate was not the binding delay; its scheduler and later
sampled-evidence waits were. Hook and verification overhead are not quantified.

**Decision:** no safe timing lever established. These two Vite diagnostics locate
observed constraints on their own completion tails, not the cause of the earlier
hosted bracket or proof that changing permits or polling improves correct work.
An earlier successful poll cannot be inferred from a later match; any candidate
needs an explicit service budget and independent correctness/interference checks.
No product policy was changed.

<a id="study-upload-tail-local-2026-12-18"></a>
### Upload Description Tail, 1 and 10

One Vite Kupua diagnostic each at one and ten fresh captionless JPEGs followed
the actual last Description-ACK target. Its first observed COMPLETED response to
Description dispatch took 495 / 253 ms; ACK followed at 3.655 / 6.458 s from
input change. Every raw and effective Description and the control checked out.
One batch mget did not complete successfully; its cause is unknown.

These are not matched Kahuna measurements: source build, files and corpus differ
from the earlier hosted bracket. Correlated request headers do not establish
decoded readiness, current authority or admission. The samples did not reproduce
the earlier two-second gap and do not explain it or select an optimization.

<a id="study-description-batch-2026-12-18"></a>
### Mixed Description Append and Overwrite, 10

Two disjoint ten-image cohorts began with equivalent mixed, nonempty Descriptions
and matching raw, effective and original metadata. Each app appended the same
22-character suffix, then overwrote its own cohort with a 65-character value,
matching the append result length. One setup edit per cohort created the mixed
baseline needed by Kahuna. Order was Vite Kupua append, Kahuna append, Kahuna
overwrite, Vite Kupua overwrite; each timed action used the selected metadata
panel, not a source-to-peer arrow.

| Action | First dispatch / last ACK / app settlement, Kupua / Kahuna (ms) | First all-correct sample, Kupua / Kahuna (ms) |
| --- | --- | --- |
| Append | 172 / 402 / 1,476 vs 9 / 564 / 1,158 | 1,163 / 2,063 |
| Overwrite | 189 / 422 / 1,453 vs 6 / 260 / 829 | 2,064 / 2,043 |

All four actions sent ten successful PUTs; independent checks found every raw
and effective Description correct, with checked unrelated fields and a shared
control preserved. Per action, Kupua made ten image reads, ten metadata reads
and four mgets; Kahuna made 40 image reads. Independent verifier reads are
separate. Both clients used the same bounded sample schedule; the first matching
sample is not the index transition time. Kupua's receipt and Kahuna's batch
event differ, as do fetch-header and XHR completion boundaries.

This was one foreground, scripted local bracket at 1,272 x 915 CSS pixels,
DPR 2. Vite source matched checkout `b23a76450`; Kahuna's served bundle was
identified but its build ancestry was not. The overwrite arms followed the
append arms, so the bracket does not isolate action from order or cache state.
Kupua's extra pre-dispatch reads and Kahuna's additional image reads are visible
work, not proof either can safely be removed. No tuning or redesign is selected.

<a id="study-label-removal-matched-2026-12-18"></a>
### Matched Label Removal at One and Ten Targets

**Question and scope:** For one ordinary selected-label removal on one or ten
images, compare work, first dispatch, last acknowledgement, app settlement and
the first matching sample on the same independent read schedule. Advance only
with exact targets and fresh edit grants, one successful DELETE per target,
settlement after acknowledgement, preserved fields and an untouched control.
Stop on a guard trip, failed postcondition or uncertain write; no replay.

**Runtime and baseline:** Foreground local Vite Kupua (`ApiDataSource`, checkout
`b23a76450`, served editor SHA-256 `7dc95757f5b6` matched the checkout) and local
Kahuna (Angular 1.8.3, served `build.js` SHA-256 `88fe90868778`, checkout parity
not inferred), 1,272 x 915 CSS pixels at DPR 2. Scripted UI selection and clicks,
not physical input. Installed proxies and listeners led to the local Grid JVM;
its loopback ES connections reached the Grid container on 9200, not fixture ES
on 9220. The metadata route resolved to loopback and LocalStack served DynamoDB
reads. Explicit upload-time sort aligned the first 32-result order digest. Four
disjoint, initially label-empty cohorts with equivalent label baselines shared
one distinct untouched control. Each used its own synthetic label and the
selected metadata panel, not a source-to-peer arrow. Setup and removal
membership were identical within each arm.

| Arm order | DELETEs (all 200) / peak | First dispatch / last ACK / app settlement (ms) | First matching sample / final independent check (ms) | App reads, all 200 |
| --- | ---: | ---: | ---: | --- |
| Kupua 1 | 1 / 1 | 79 / 126 / 1,235 | 1,143 / 4,234 | 4 mget, 1 metadata |
| Kahuna 1 | 1 / 1 | 1 / 215 / 755 | 1,126 / 4,259 | 3 image |
| Kahuna 10 | 10 / 10 | 1 / 245 / 782 | 1,160 / 4,301 | 30 image |
| Kupua 10 | 10 / 10 | 144 / 321 / 1,355 | 1,144 / 4,275 | 4 mget, 10 metadata, 1 other API read |

The setup additions and all removals were independently verified, including
unrelated metadata, rights and the control. The 300 and 650 ms samples matched
zero targets; the 1,100 and 2,000 ms samples matched all. Four timed mgets plus
one final mget per arm requested 2 or 11 IDs each, separate from app reads.

**Interpretation:** Kahuna dispatched and reported app completion earlier at
both sizes; Kupua acknowledged the singleton earlier. Kupua receipt completion
and Kahuna's Angular batch event are different signals; fetch headers and XHR
loadend are also different boundaries. All four passed at the same independent
sampling offset, which does not establish equal transition times. These are
single local observations per app and volume, not capacity, paint, or rollout
evidence. No performance tuning was selected.

<a id="study-rights-offline-log-check-2026-12-19"></a>
### Retrospective Rights Overlap Log Check, 19 December

A coordinator read-only check streamed the active metadata-editor log and its
18 December rotated gzip. The [request logger](../../../../../../rest-lib/src/main/scala/com/gu/mediaservice/lib/play/RequestLoggingFilter.scala#L42)
records a completion timestamp and elapsed time around the application Result
future. The [logback layout](../../../../../../common-lib/src/main/resources/logback.xml#L25)
places the header and message on separate lines. Raw markers, identities and
request URLs were neither exported nor copied into the checkout.

At inspection, 31,951 request headers matched 31,951 parsed request records in
the selected files. Grouping ordinary metadata PUTs by private image identity
found exactly one group with eight writes. Each four-save bracket contained
200 Rights PUTs and 200 derived POSTs on the same 100 recipients, each written
twice; the two bracket recipient sets matched, excluded the Description target,
and had no intervening Rights PUTs. All these writes returned 200. This strongly
matches the reported eight-arm interaction structure, but no original browser
epoch or retained browser target identity was used to prove that association.
The arm labels below are therefore provisional, not a new matched benchmark.

All completions below are on 19 December in the log's clock; its timezone was
not independently established. Fetch intervals use the previously reported,
rounded ACK minus PUT-invocation times, not actual network request-start times.

| Provisional arm | Log completion | Handler (ms) | Reported fetch interval (ms) | Interval outside handler (ms) |
| --- | --- | ---: | ---: | ---: |
| Idle 1 | 08:14:51,915 | 535 | 546 | 11 |
| Control overlap 1 | 08:15:20,582 | 44 | 158 | 114 |
| Candidate overlap 1 | 08:15:48,213 | 98 | 1,312 | 1,214 |
| Idle 2 | 08:16:14,687 | 51 | 60 | 9 |
| Idle 3 | 08:17:23,125 | 46 | 54 | 8 |
| Candidate overlap 2 | 08:17:49,929 | 51 | 180 | 129 |
| Control overlap 2 | 08:18:15,804 | 73 | 107 | 34 |
| Idle 4 | 08:18:42,787 | 34 | 40 | 6 |

**Conditional conclusion:** if this association is correct, most of the worse
candidate's long PUT interval lies outside the logger's handler span, not in a
1.3-second metadata handler. Browser connection queues, proxy/ingress waiting,
pre-filter JVM scheduling and response delivery remain possible contributors;
this is not proof of a client-side bug or absence of server involvement.

**Next discriminator:** first recover any retained browser arm/clock evidence.
If needed, qualify a lean overlap capture with Resource Timing/CDP network
boundaries and a reproducible final full/owning verifier outside timed work.
Join the Description request to the existing handler log, explicitly counting
any timed verifier traffic. No new live requests, mutation, policy change or
volume campaign was performed for this check.

<a id="study-hosted-lean-singleton-city-2026-12-19"></a>

### Hosted Lean Singleton City Pair (19 December 2026)

One local Kahuna-first pair on `nonFree=true`, on the same disposable backend.
The served hosted entry matched the local artifact and a fresh cached build
matched the artifact directory byte-for-byte. Both clients matched the first
three ordered identities, with disjoint empty-Location targets and a shared
untouched control. Same synthetic City overwrite and lean recorder; the
operator opened Kahuna's editor outside the timed work. No deep trace.

| Client | First PUT invocation | ACK | App settlement | Prepare in command | Independent verification | Total command |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kahuna | 5 ms | 64 ms | 644 ms | 83 ms | 30 ms | 789 ms |
| Hosted Kupua | 62 ms | 98 ms | 1,132 ms | 81 ms | 49 ms | 1,267 ms |

Kahuna uses the matching app event; Kupua uses the matching finished receipt.
Neither produced a visible-value timestamp in this run. Each arm made one
successful guarded write, zero timed verifier reads, and verified both images
for effective/raw values, unrelated fields, originals and the owning map.
Both guards restored with no trips or unknown writes. The committed command
timings exclude tab setup, operator time and controller/tool overhead. Hosted
initial read-only staging took 165 ms; Kahuna's first attempt timed out after
2,674 ms at the hidden Edit button, then rechecked in 46 ms after it was opened.
Those are setup observations, not a matched setup benchmark. This single pair
qualifies the live lean path, not a repeatable parity margin or causal finding.

#### Reverse Order And Readback Diagnostic

Reused the two targets after the first pair, independently staged from the
same nonempty City. This time hosted ran first; both performed the same
overwrite. Chrome MCP handled Kahuna's hover without an operator: the recorder
returned the row selector at 162 ms and the recheck after hover took 54 ms.
Hosted staged in 66 ms. These are browser-side stages, excluding tool round
trips. The temporary accessibility scope was restored before editing.

| Client | First PUT invocation | ACK | App settlement | Visible text | Prepare in command | Verify | Total command |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hosted Kupua | 70 ms | 116 ms | 2,144 ms | 2,149 ms | 96 ms | 30 ms | 2,280 ms |
| Kahuna | 3 ms | 40 ms | 603 ms | Not witnessed | 55 ms | 31 ms | 702 ms |

Both passed the same independent target/control checks after one acknowledged
write and zero timed verifier reads. The guards restored, with no trips or
unknown writes. This second pair reverses application order, not the value
transition: the first pair started empty, so the pairs are not interchangeable.
Hosted made five post-ACK indexed reads before settling. Their bodies were not
traced in the paired arm.

In a separate hosted-only overwrite, the passive body trace added no timed
requests. PUT invocation/ACK were 40/75 ms. App read bodies parsed at 87, 609,
and 1,098 ms did not match the intended City and map; the next, at 1,597 ms,
matched both effective/raw City and the full raw replacement. The receipt
settled at 1,602 ms; the text observation was at 1,605 ms. Target/control
verification and cleanup passed. This places the delay before the first
matching sampled response in this arm, not in receipt publication. It does
not establish when the index first held the value or whether polling earlier
would materially improve the user-visible wait.

<a id="study-hosted-city-by-id-shadow-2026-12-19"></a>
#### One Hosted City By-ID Shadow

**No lead**, per the execution agent's returned singleton City result. Write
ACK was at 113 ms, the paired `mget` body matched at 1,151 ms, the app accepted
it at 1,154 ms and the receipt finished at 1,160 ms. The by-ID shadow decoded
at 1,167 ms, 13 ms after acceptance and 7 ms after the finished receipt. The
paired body was already current by the operation's match predicate, and shadow
freshness remained unproven.

Verification and cleanup passed. The agent reported 36 fixtures and E2E
type-check passed; the coordinator did not rerun them. This save supplies no
reason to add the shadow to the product or change cadence. It does not rule
out a by-ID lead elsewhere or establish when either read first could have
returned a usable projection.

<a id="study-hosted-city-same-search-2026-12-19"></a>
#### Hosted City Same-Search Availability

One foreground singleton overwrite on verified local hosted Kupua. The
served entry matched the local artifact, the Grid JVM used loopback ES, and
the local service and storage routes were checked. The recorder allowed one
exact write and up to three sequential, read-only, singleton `mget` probes
without feeding their results into the app or changing its observer.

Times from Save: write ACK **95 ms**; first normal post-ACK body **109 ms**,
nonmatching; same-endpoint target-only probe issued **346 ms** and decoded
**365 ms**, matching the effective City and exact override map with unrelated
fields preserved. The next normal mget started at **598 ms** and matched at
**643 ms**. The app observed the result at **646 ms**, finished at **656 ms**,
and the text was witnessed at **663 ms**. Later probe timers sent no requests.

The matching search response led normal acceptance by **281 ms** in this save.
This proves a sampled scheduling opportunity, not earliest search visibility,
live application admission of that independent body, or a measured product
speedup. An earlier observation could miss on a different save. Independent
indexed, full-image and owning checks passed for the target and untouched
control; guard cleanup passed, with zero trips and zero unknown writes. The
owned tab was closed. No repeat, restoration or product change.

<a id="study-hosted-city-early-candidate-2026-12-19"></a>
#### Hosted City Early Confirmation Candidate

One guarded before/after pair with the same City overwrite and disjoint
editable targets, matched on effective and raw starting City with an untouched
control. The currently served baseline entry and the rebuilt flag-enabled
candidate entry were independently verified against local artifacts. The
baseline was the previously served revision, not the separately built
same-source flag-off artifact. No timed shadow/verifier reads ran.

| From Save | Previously served baseline | Rebuilt candidate |
| --- | ---: | ---: |
| Write ACK | 95 ms | 94 ms |
| First stale body | 109 ms | 109 ms |
| Extra early read start / stale body | Not issued | 346 / 360 ms |
| Ordinary retry start / body | 597 / 610 ms, match | 596 / 619 ms, stale |
| First matching body | 610 ms | 1,120 ms |
| Accepted / finished | 611 / 616 ms | 1,121 / 1,125 ms |

The early attempt used one extra read and did not move the normal retry
later. This arm finished 509 ms later while waiting for a matching body;
the pair cannot attribute that difference to the policy, establish exact
search visibility, or distinguish indexing progress from search refresh.
Both arms independently verified the target and control, originals and owning
maps; zero guard trips or unknown writes, guard cleanup passed. No restoration,
restart or repeat. The local server still serves the experimental bundle;
the source default remains off. No adoption or wider rollout is supported.

<a id="study-hosted-city-projection-clock-2026-12-19"></a>
#### Hosted City Projection Clock

Two guarded singleton overwrites on restored local hosted Kupua, with separate
targets and the same untouched control. Temporary Thrall markers emitted only
receipt, successful update completion and an edit version timestamp. Each
browser matching body joined to exactly one pair of markers by edit version.
The browser wall/monotonic mapping differed by 0 to 1 ms. No target identities,
versions, or absolute timestamps are retained here. Times below are from Save.

| Boundary | Normal observer only | With bounded search samples |
| --- | ---: | ---: |
| Write ACK | 96 ms | 99 ms |
| Thrall receives event | 284 ms | 386 ms |
| Thrall's ES update completes | 304 ms | 409 ms |
| Stale normal bodies | 110 ms | 113 / 630 ms |
| Stale exact-target same-search samples | None | 376 / 878 / 1,078 ms |
| Matching app read, start / decoded | 598 / 628 ms | 1,103 / 1,130 ms |
| App accepts / receipt finishes | 629 / 635 ms | 1,131 / 1,135 ms |

ACK to receipt of the event was 188/287 ms; Thrall receipt to successful ES
update return was 20/23 ms. In the second save, a search issued at 1,050 ms
(641 ms after update completion) still returned the old body. An Elasticsearch
update return is not a search visibility guarantee. The only non-system local
index reported a 1 s refresh interval, consistent with the result, but no
exact refresh transition was instrumented. Transport and service time are
included in the browser's read intervals. The first arm does not locate
earliest search availability. Neither arm measures production or Kahuna.

Both arms passed independent indexed/full/owning target and control checks,
with no trips or unknown writes. The app observer was unchanged; the second
arm added three capped exact-target read-only samples. Owned tab closed;
temporary Scala edits were removed, Thrall recompiled and local health verified.
No refresh change, backend product change, or restoration was performed.

<a id="study-hosted-city-local-refresh-2026-12-19"></a>
#### Hosted City Local Refresh Counterfactual

Same restored hosted bundle and application observer for every arm. The
disposable loopback image index inherited a 1 s refresh interval. Temporarily
set 200 ms for the middle arms and removed the setting for the final control.
Four disjoint editable targets matched on effective and raw starting City;
all performed the same overwrite. One crossover pair reused two of those
targets with a common new transition, reversing their assigned settings.
No preparation or restoration writes, timed shadow reads, or observer changes.

| Arm | Refresh | ACK (ms) | Finished (ms) | ACK to finished (ms) | Confirmation reads |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial 1 | 1 s | 101 | 1,636 | 1,535 | 4 |
| Initial 2 | 200 ms | 81 | 615 | 534 | 2 |
| Initial 3 | 200 ms | 93 | 634 | 541 | 2 |
| Initial 4 | 1 s | 1,365 | 1,896 | 531 | 2 |
| Crossover control | 1 s | 90 | 624 | 534 | 2 |
| Crossover candidate | 200 ms | 81 | 602 | 521 | 2 |

Every save independently verified exact values, preserved fields, originals,
owning maps and untouched control. Guards cleaned up without trips or uncertain
writes. The original inherited state (no override, effective 1 s) was verified
after each temporary setting, and the owned tab closed.

The candidate arms all matched on their second read. One control missed two
additional reads, but the other controls also matched on the second. The
1,262 ms total difference in the reversed initial pair was a pre-ACK outlier,
not a faster confirmation. The crossover differed by 13 ms after ACK. This
shows that correct hosted City saves can finish in 602-634 ms, not that refresh
tuning reliably yields that result. Prior independently verified Kahuna City
results of 603-644 ms are context, not paired here; they rule out a claim that
Kahuna was fast only by doing incorrect work. No sustained indexing/search load
or refresh/merge cost was measured. Retain the original setting.

<a id="study-local-refresh-cost-2026-12-19"></a>
#### Local Refresh Cost Screen

Fixed-work ABBA on disposable, single-shard synthetic indices on loopback,
not the Grid image index. Each arm seeded 8,000 documents, then ran 960
updates and 48 unrelated searches at fixed offered rates over about six
seconds. Exact query cardinality, acknowledged writes and eventual searchable
update count passed in all four arms. All owned indices were deleted; the
Grid image index still inherited 1 s.

| Interval | Search p95 (ms) | Bulk p95 (ms) | Refresh count / work (ms) | Merge work (ms) |
| --- | ---: | ---: | ---: | ---: |
| 1 s | 15.1 | 18.9 | 6 / 57 | 0 |
| 200 ms | 16.3 | 12.8 | 24 / 260 | 31 |
| 200 ms | 12.1 | 13.5 | 24 / 200 | 27 |
| 1 s | 13.4 | 15.0 | 6 / 54 | 0 |

Faster refresh increased work in both orders without consistently increasing
latency at this load; the run is too short and synthetic to establish a safe
throughput or merge budget or justify changing a deployed index. No hosted
edit latency was measured in this screen; use the separate guarded study above.
The operator observed PROD at 1 s in Cerebro on 19 December. TEST remains
unverified. The coordinator did not query either remote environment.

<a id="study-hosted-kahuna-city-contract-2026-12-19"></a>
#### City Confirmation Contract Comparison, Kahuna Blocked

Staged equivalent effective/raw starting Cities on disjoint editable targets
with one untouched control on local hosted Kupua and Kahuna. The hosted entry
matched the local artifact. Normal observers were unchanged. The recorder's
opt-in paired probes sampled the same target by ID and by Search, at most five
times per route after ACK, without publishing either result into the app.

Hosted Kupua acknowledged one exact write at **84 ms** and finished at
**1,625 ms**. The last independently sampled by-ID/Search bodies were both
nonmatching at **1,365/1,366 ms**; the normal Search body matched at **1,613 ms**
and was accepted at **1,615 ms**. Neither endpoint supplied an earlier match
in the sampled interval; an unsampled lead is not ruled out. Independent
indexed, full and owning checks passed, with no guard trips or uncertain writes.
The extra probes make this a bounded diagnostic, not an uninstrumented baseline.

Kahuna's freshly loaded form matched the verified City baseline, but the exact
replacement guard blocked its first attempted payload: extra flat `country`
and nested `location`, with no missing or changed expected keys. Country was
inherited, not an existing override. No request was sent and the independent
target/control checks still matched. Reloaded the Kahuna tab to clear the
retained guard. This reproduces KAH-004 for a singleton; it neither measures
Kahuna latency nor observes persistence of the extra fields. Do not weaken the
guard to get a timing number for different work.

<a id="study-description-by-id-confirmation-2026-12-19"></a>
#### Description Confirmation: Correct Parity Pair And Hosted Crossover

Local Kahuna and verified hosted Kupua, same singleton Description overwrite
from identical effective and raw values on disjoint targets. Paired read-only
samples used the same post-ACK offsets on both apps; timestamps are measured
from Save and are sample bounds, not exact visibility times.

| Client | ACK | First sampled by-ID match | First sampled Search match | App finish |
| --- | ---: | ---: | ---: | ---: |
| Kahuna | 64 ms | 329 ms | 590 ms | 634 ms |
| Hosted Kupua | 106 ms | 634 ms | 871 ms | 1,140 ms |

In both arms the Search response issued alongside the first matching by-ID
response was stale. Hosted normal Search bodies missed at 121/634 ms, then
matched at 1,131 ms. Both writes independently verified the exact result,
unrelated data, originals, owning override maps and untouched control.
Kahuna's faster completion was correct on this Description workload.

Then measured the actual flag-enabled one-for-one reader substitution against
the hosted default, reversing their order and target assignments on a second
matched overwrite. No timed shadow reads in these four arms. All verified
independently with zero guard trips or unknown writes.

| Transition / reader | ACK (ms) | Finish (ms) | ACK to finish (ms) | Confirmation reads |
| --- | ---: | ---: | ---: | ---: |
| First, default | 130 | 666 | 536 | 2 Search |
| First, by-ID | 228 | 763 | 535 | 2 by-ID |
| Crossover, by-ID | 74 | 604 | 530 | 2 by-ID |
| Crossover, default | 146 | 1,178 | 1,032 | 3 Search |

The crossover saved **502 ms after ACK** and one request; the other pair was
effectively tied after ACK. This is an intermittent gain, not an estimated
distribution or measured production effect. Full reads replace lean responses,
so request count is not a byte or CPU cost measurement. Hosted was rebuilt
without the experiment and the served default artifact verified. Targeted
editor, Selection and data-source tests, E2E type-check and focused recorder
fixtures passed. Candidate remains off by default pending browser validation
of stale Search results after the newly confirmed copy leaves the buffer.

<a id="study-by-id-adoption-qualification-2026-12-19"></a>
#### By-ID Adoption Qualification: Routing, Search Re-entry And Activity

Three failing-first witnesses and local fixes:

- A 101-image bulk edit routed its one-image tail to by-ID while an independent
  singleton was also running. Eligibility now uses the original live intent
  and group, not the narrowed chunk. The independent singleton still uses
  by-ID; the bulk tail does not. Existing Stop, session-loss and same-image
  ordering cases passed. Upload Form source and one-peer arrow qualify; two-
  and ten-peer arrows stay on the grouped path.
- The same 101-image overlap caused the confirmed Activity count to decrease
  when a different chunk reported. Count the other active chunks with the
  completed chunks, retaining the reporting chunk as the bounded item window.
  The per-save count stays monotonic in the regression and the 5,000-target
  fixture still caps the active receipt window at 100. The header percentage
  is a separate aggregate over changing running membership.
- A stale Search hit re-entering the actual Search store after an unselected
  by-ID-confirmed image left the buffer produced an undefined slot. Reusing
  the existing bounded metadata cache for accepted by-ID results lets the
  version floor retain the confirmed image at the incoming hit's position.
  The store regression passes; it is not a mounted navigation test.

The hardened hosted candidate completed one guarded City overwrite at 620 ms
from Save (94 ms ACK), with two normal post-ACK by-ID requests, zero shadow
reads, and independent full/owning target, original and control verification.
This is a routing/preservation witness, not a matched speed comparison. On six
local images, decoded by-ID bodies were 9,008-9,378 bytes versus 9,029-9,441
bytes for single-target mget, 20-63 bytes smaller on the same image. Wire bytes,
parse CPU and shared-load service cost were not measured.

492 targeted unit tests, E2E type-check, the flag-enabled Upload Form/Details
browser journey, and the optional 5,000-image receipt fixture passed. Both
hosted builds compiled; local default restored with the experiment off. No
commit, adoption, backend change, or refresh setting change.

**Follow-up qualification.** The mounted Search edit used an actual by-ID
confirmation and retained the fresh Description and position when a deliberately
older body re-entered after simulated eviction, before reselection. The
flag-enabled Upload/Details journey and full unit suite passed on the revised
code. Selection saturation before dispatch, during the read, and during a
deferred Detail handoff keeps confirmation on the normal scheduled Search
path without replay. Selected entries take priority in the bounded cache;
this does not establish continuity under subsequent eviction of a retained
confirmation. Review findings were addressed, but the tool did not verify
the requested GPT-6.2 Sol model. Hosted competing-bulk cost remains unmeasured;
the existing lean overlap recorder is Vite-only. No default change or commit.

<a id="study-hosted-by-id-contention-2026-12-19"></a>
#### Hosted By-ID Confirmation Under Competing Bulk Work

Same-source hosted default/candidate/candidate/default. Two disjoint groups of
12 Rights targets and two independent Description targets, with a common
control. Match the first two arms and the last two arms separately; the
crossover reversed target assignment and used a common new transition. Each
Description started on the fourth Rights ACK with eight writes outstanding.
Each arm independently verified all 14 images and owning maps, with 25 exact
successful writes, no guard trips or timed shadows, restored guards, and
nondecreasing per-save confirmed counts. Browser and served entry identities
were checked for each build.

| Arm | Description ACK / finish (ms) | Post-ACK target reads | Last derived ACK / bulk finish (ms) | mgets / requested IDs |
| --- | ---: | ---: | ---: | ---: |
| Default | 135 / 2,164 | 5 mget | 2,081 / 3,532 | 21 / 79 |
| By-ID | 128 / 675 | 2 by-ID | 3,750 / 4,814 | 26 / 71 |
| By-ID crossover | 112 / 648 | 2 by-ID | 1,436 / 1,835 | 23 / 50 |
| Default crossover | 148 / 1,174 | 3 mget | 3,663 / 4,729 | 30 / 77 |

Description saved 1,489 and 526 ms end-to-end (approximately 1,482 and 490 ms
post-ACK). Bulk was slower in the first pair and faster in the crossover;
the first bulk difference was already present at derived ACK, and this
bracket does not identify its cause or establish throughput. Observed peak
requests were 13/12 and 12/12. The by-ID substitution requested fewer total
image IDs across the measured reads in both pairs, even counting by-ID calls.
No refresh, Rights window or backend setting changed.

Decision: default to by-ID for eligible original acknowledged singleton saves;
no field exception or build switch. Cold review requested Claude Opus 5.5;
the delegate reported that configuration and no blocker, but could not verify
runtime model identity independently. The final unflagged suite passed 4,466
units at two workers, six focused browser tests and browser type-check. The
normal-concurrency unit attempt hit the previously seen collection startup
timeout; no timeout or assertion changed. The app, tests and one changelog
entry were subsequently committed locally as `284bf4b8f`; the post-commit
hosted rebuild passed. Measurement tooling and evidence remain separate.

<a id="study-hosted-rights-window-crossover-2026-12-19"></a>

### Hosted 48/100 Rights Window Crossover (19 December 2026)

Verified disposable local hosted Search mounted the baseline `284bf4b8f`
entry (SHA-256 prefix `5c8aaa4f7138`). Staged 100 images with identical stored
Publisher Rights across virtualized Search windows, one independent Description
image and one untouched control. The approved four-arm order was 48 / 100 / 100 /
48, alternating the same two equal-length Creator values. A compiled-source
logpoint matched the exact 100-image action once in each arm and changed only
its unfinished window in the candidate arms. The independent singleton stayed
at 48. No source policy, bundle, permits or polling changed.

Rights timings are from batch submission; Description timings are from its
commit at the tenth Rights ACK with ten writes still outstanding. Times are ms.

| Arm / window | Last Rights ACK | Last derived ACK | Rights receipt | Description ACK / receipt | App mgets / image IDs | Writes / requests peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Control 1 / 48 | 6,656 | 9,425 | 10,472 | 2,302 / 2,830 | 169 / 459 | 21 / 22 |
| Candidate 1 / 100 | 3,916 | 5,171 | 5,758 | 411 / 940 | 137 / 451 | 20 / 22 |
| Candidate 2 / 100 | 4,028 | 7,654 | 9,183 | 387 / 920 | 128 / 447 | 21 / 23 |
| Control 2 / 48 | 5,005 | 9,033 | 10,077 | 422 / 960 | 164 / 437 | 21 / 23 |

Across matching Creator transitions (1 vs 3 and 4 vs 2), candidate derived ACKs
advanced 1,772/3,862 ms and Rights receipts advanced 1,289/4,319 ms. App image
IDs (mget IDs plus by-ID GETs) moved -12/+14, with 101 owning-metadata reads
per arm. Both observed Description receipts were earlier in candidate arms,
but this one bracket used distinct equal-length Description replacements, not
identical Description transitions, and did not directly time next-edit readiness.
It did not measure independent Search visibility latency or production headroom.

All 804 expected writes were acknowledged, all 408 independent full/owning
target/control checks passed, progress was monotonic, and no guard trips,
failed/pending app reads or timed verifier reads were reported. The final arm
returned Creator to its starting value; the disposable Description target kept
the final synthetic edit. Guards restored and the logpoint was cleared.

**Decision:** the larger window is a measured hosted speedup over current Kupua
for this workload. This is not a calibrated service-capacity claim or a matched
Kahuna comparison. No default changed. Do not repeat the 48/100 discriminator
as a substitute for the remaining parity decision.

<a id="study-hosted-rights-window-wired-2026-12-19"></a>

### Hosted Rights Window: App Wiring Witness (19 December 2026)

Removed the failed post-miss retry and wired the measured Rights group bound
through the actual pooled adapter. The existing legacy concurrency parameter
only affects serial pooled dispatch; a distinct per-action unfinished limit
avoids changing the default for other operations. Existing 100-item chunking,
global write permits, and readback/authority rules are unchanged.

One guarded ten-ACK-triggered Description overlap on the same verified 100
Publisher targets used the rebuilt `9977c83dc4094f2a` hosted entry. A passive
compiled scheduler probe observed the exact Rights action capped at 100, peak
88 unfinished, and the unrelated singleton's default cap at 48. There was
no runtime override. All 201 exact acknowledgements and 102 independent
checks passed, progress was monotonic and the guard restored. Bulk derived
ACK/receipt were 5,328/5,944 ms, Description ACK 388 ms. This single arm
establishes wiring and correct work, not a new matched effect estimate.
4,466 units and the four focused large/overlap browser fixtures passed;
the app and hosted bundle are uncommitted. Full E2E was deferred.

Claude Opus 5.5 challenge: preserve the measured window gain independently
of solving ten-image parity. For small saves, a bounded tab-wide schedule of
grouped confirmations is a different design from the failed singleton extra
groups. Challenge its read work and preservation in a controlled fixture
before accepting any retry ladder. No settings for that design were selected,
and its bounds, effect on final receipt, and interaction cost are unproven.

<a id="study-rights-three-way-window-and-capacity-2026-12-19"></a>

### Three-Way Rights Timing at 100 and a Read-Only Selection Capacity Bracket

Same 100 uniform local Publisher Rights images, two unchanged controls, and
two equal-length Creator values across a six-arm bracket: old hosted Kupua,
new hosted Kupua, Kahuna, Kahuna, new hosted Kupua, old hosted Kupua. Matched
directions, no setup or overlapping edit in timed work. Old hosted entry
remained mounted with the 48-window; new hosted entry had the native
100-window, without a debugger override or the rejected retry. Kahuna's
real form and exact selection were checked before Save. No timing logpoints
or response fault; all 1,200 writes and 612 independent full/owning checks
passed. Times from submission in ms, forward / reverse:

| 100 images | Old hosted Kupua | New hosted Kupua | Kahuna |
| --- | ---: | ---: | ---: |
| Last Rights ACK | 5,809 / 4,278 | 2,686 / 2,768 | 3,393 / 4,740 |
| Last derived ACK | 9,221 / 7,443 | 6,934 / 5,772 | 4,121 / 5,618 |
| App signal (different contracts) | 10,298 / 8,995 | 7,967 / 7,862 | 4,694 / 6,215 |
| Independent verification finished | 10,901 / 9,579 | 8,575 / 8,419 | 5,670 / 7,140 |
| App index image IDs requested | 443 / 439 | 420 / 495 | 600 / 542 |

The wired window advanced correct independently verified results over old
Kupua by 2.326/1.160 s in both directions. Kahuna still finished independent
checks 2.905/1.279 s earlier than new Kupua. New Kupua's final derived ACK
trailed Kahuna by 2.813/0.154 s. Verification starts after each app's own
signal and does not sample earliest indexed visibility. These timings show
a real Kupua gain, not parity or a change in the backend's capacity.

**Selection capacity, no saves.** Kahuna used its normal Shift-range handler
after the first endpoint was selected and the result rows loaded. Measure
the next frame and exact selected membership independently. An initial
500/750 bracket measured 1,747/3,720 ms to the next frame. A refinement
held the loaded Search corpus at 750 and measured 1,778/2,706 ms at 500/625.
All selected exact sets eventually. With a declared two-second selection
freeze threshold, the matched preflight brackets the crossing above 500 and
at or below 625 on this local workload; this is a responsiveness failure,
not a crash, hard cap or Rights-save failure. Kupua selected the **same 750
IDs** through the mounted Shift-range click in 51 ms, with a 50 ms maximum
observed frame gap. Neither selection test made a write attempt. Endpoint
mounting, loading and scroll were outside the clocks. Don't extrapolate this
browser sample to 5,000 or every workload.

**Small and boundary volumes.** Repeated the exact six-arm design at 10 and
50 on subsets of the same cohort and the same mounted bundles. Before each
Kahuna Save, the script required all positions between the endpoints to be
loaded, refreshed their actual Search ranges to the current value, selected
exactly the intended resources, and checked the complete form model and
recipient IDs. Each real Save was guarded for the exact two writes per
recipient, followed by full-image and owning checks on every recipient and
both excluded controls. All 720 writes and 384 checks passed. A stale unsaved
control draft initially blocked old Kupua staging at 50; no write was sent
on that refusal, and the draft was discarded before the timed arm.

Milliseconds from Save to completion of independent verification, forward /
reverse. Rows refer to the native wider Rights admission, not a polling change.

| Images | Old hosted Kupua | New hosted Kupua | Kahuna |
| ---: | ---: | ---: | ---: |
| 10 | 4,762 / 2,405 | 2,364 / 1,904 | 1,924 / 1,567 |
| 50 | 8,449 / 6,181 | 5,747 / 5,819 | 3,213 / 4,534 |
| 100 | 10,901 / 9,579 | 8,575 / 8,419 | 5,670 / 7,140 |

Final derived-write ACKs, forward / reverse, were 3,620/1,352 vs
1,402/1,422 vs 1,219/834 ms at ten, and 7,044/4,644 vs 4,392/4,455 vs
2,120/3,175 ms at 50 (old/new/Kahuna). At ten the window cannot bind; timing
differences there are a warning against crediting a larger save's full observed
delta to admission. At 50 the candidate beat old Kupua by 2,702/362 ms at
independent verification, with at most two additional unfinished commands.
Do not assign the wide transition-to-transition timing difference to that
small admission change. Kahuna remained faster at all three tested volumes.

**Unfilled rows:** 20 was not repeated because the same limit is nonbinding
as at ten; no timing is inferred. Earlier verified Rights at 500 used Vite
against Kahuna, while the largest 5,000-image Rights test used synthetic
loopback, not a matched live comparison. A suitable 500-image uniform cohort
is still needed for a hosted timing row. The archived 1,000-image Kahuna label
run did finish after a much longer selection freeze; that is a different
operation and setup. The selection bracket documents where usability can
differ, not a waiver of parity where both apps complete correct work.

<a id="study-hosted-kahuna-rights-parity-2026-12-19"></a>


### Hosted Kupua / Kahuna Rights Parity at 10 and 100 (19 December 2026)

On the same verified disposable local Grid, each volume used the same exact
Publisher Rights recipients and two untouched controls in both clients. Ran
hosted / Kahuna / Kahuna / hosted, alternating two equal-length Creator values;
compare arms 1 with 3 and 4 with 2. Kahuna submitted its actual Search Rights
form after reloading the selected Search resources and checking the model.
Hosted submitted through its mounted editor, verified against the baseline
bundle hash, with an exact-action 100-window override only on the 100-image
arms. The 10-image arms used the default. No overlapping edit or setup writes.

Milliseconds from submission: mounted editor commit in Kupua, form Save in
Kahuna. Verification is the finish of independent full-image and owning checks
started after each app signal; it is not the earliest possible indexed match.
Kahuna's batch event and Kupua's verified receipt are different app contracts.

| Size / transition | Client | Last Rights ACK | Last derived ACK | App signal | Independent verification |
| --- | --- | ---: | ---: | ---: | ---: |
| 100 forward | Hosted 100 | 5,270 | 6,975 | 8,069 | 8,688 |
| 100 forward | Kahuna | 4,596 | 5,409 | 6,011 | 7,244 |
| 100 reverse | Kahuna | 5,352 | 6,111 | 6,693 | 7,620 |
| 100 reverse | Hosted 100 | 3,179 | 6,083 | 7,156 | 8,022 |
| 10 forward | Hosted default | 1,019 | 2,224 | 2,644 | 2,732 |
| 10 forward | Kahuna | 194 | 878 | 1,488 | 1,677 |
| 10 reverse | Kahuna | 534 | 1,188 | 1,752 | 1,866 |
| 10 reverse | Hosted default | 336 | 2,522 | 3,488 | 3,577 |

All 880 expected writes acknowledged and all 456 full/owning target/control
checks passed without guard trips or known unknown writes. Both brackets
restored the original Creator; guards restored and the hosted logpoint was
cleared. At 100, hosted app image IDs were 436/442 versus Kahuna's 600/627
singleton image GETs on the matching transitions. Hosted also made 100 owning
metadata reads per arm. These counts are not a service-capacity comparison.

**Decision:** the candidate improved hosted Kupua over 48 but did not establish
parity. At 100 the derived ACK was 1,567 ms later / 28 ms earlier, while
verification finished 1,445 / 402 ms later. At 10 derived ACK was 1,346 / 1,333
ms later. The unfinished ceiling cannot explain the ten-image gap. The reverse
100-image arm also shows why last Rights ACK alone is insufficient: hosted
reached it 2,173 ms earlier but only tied at the last derived ACK. That is an
aggregate boundary, not a same-target attribution. No default changed.

The bounded 500-image preflight loaded 1,400 local results; the largest exact
Publisher group had 149. No preparation or timed 500-image writes ran, and
historical Vite/Kahuna results are not a hosted candidate comparison. The
existing Rights-only browser fixture gained a 101-image rollover case;
all exact ACKs and 103 checks passed. That is correctness coverage, not a
101-image timing result.

<a id="study-hosted-rights-ten-tail-2026-12-19"></a>

### Hosted Ten-Image Rights Completion Tail (19 December 2026)

Two guarded forward/reverse Creator transitions on the same ten Publisher
Rights images and two controls used the verified baseline hosted entry
(`5c8aaa4f7138`) on disposable local Grid. No admission override, extra poll,
Description overlap or backend change. Three compiled-entry logpoints
recorded actual poll membership, predicate samples and successful matches.
The existing guard joined write invocation and response by image; no
instrumentation overhead was quantified. This is attribution within hosted
Kupua, not a second Kahuna comparison or an estimate of earliest visibility.

Milliseconds, ranges across the three latest derived ACK images per arm:

| Transition | Own Rights ACK from submit | Rights ACK to exact match | Match to derived POST | Derived POST to its ACK | Final derived ACK / receipt |
| --- | ---: | ---: | ---: | ---: | ---: |
| Forward | 1,049–1,056 | 1,093–1,099 | 2 | 134–144 | 2,295 / 3,236 |
| Reverse | 251–267 | 1,041–1,047 | 0–1 | 968–982 | 2,281 / 3,270 |

All six tail images had two samples, an initial stale Rights fingerprint
with the captured grant present, and a subsequent exact match. Both arms
captured samples and accepted matches for 10/10. The forward/reverse arms
made four/twelve observer polls, acknowledged all 40 expected writes, and
passed all 24 independent full/owning checks. The reverse restored the
original Creator. Guards restored with no pending writes, and the logpoints
and owned tab were removed.

**Interpretation:** with ten images the 48-item window cannot bind, and the
post-match dispatch wait was negligible in both arms. Actual sampled
readiness took about a second; an earlier useful match was not observed or
ruled out. The reverse arm's derived request interval was also almost a
second. This browser interval is not backend handler time, and there is no
request-to-service join attributing it to transport, publication or storage.
Do not treat the similar final ACKs as evidence that the two arms spent time
in the same place, or use either latency to choose a new poll cadence.

<a id="study-hosted-rights-backend-join-2026-12-19"></a>

### Hosted Ten-Image Rights: Browser and Backend Join (19 December 2026)

Rehearsed the join on two retained ten-image log clusters matching the previous
diagnostic's shape and order. In the fast cluster, derived handlers took
49–106 ms, with 14–33 ms within the logged Kinesis publication interval. In
the slow cluster, six derived handlers took 926–956 ms, of which 871–891 ms
was between publication start and success; the other four handlers took
67–70 ms. This local server-side attribution is exact within each handler;
the association of those clusters with the earlier browser arms remains
provisional because those browser summaries lack wall-clock/request keys.
The publication stall is consistent with existing GRID-035; it does not
establish its deeper cause or a production defect.

Two new guarded hosted transitions on the same ten Publisher Creator targets
and two untouched controls recorded browser invocation/ACK by salted key and
wall time. The verified baseline bundle and default scheduler ran with no
extra poll or predicate logpoint. All 40 exact writes had unique matching
metadata-editor request rows and paired publication markers. All 24 independent
checks passed and the original Creator was restored. No raw identifiers,
payloads or request lines were retained in the study.

| Derived POST boundary (ms) | Forward | Reverse |
| --- | ---: | ---: |
| Browser invocation to ACK | 56–124 | 50–101 |
| Metadata-editor handler | 52–118 | 46–97 |
| Publication start to success inside handler | 12–49 | 17–37 |
| Final derived ACK / app receipt from submit | 3,761 / 4,805 | 1,334 / 2,309 |

Existing Thrall markers joined for all writes by cohort and within-image
order, including receipt, ES update and processed. For the Rights PUTs,
browser ACK to Thrall processed was 129–144 ms forward and 71–118 ms reverse.
The six late-derived forward targets were processed just 129–139 ms after
their Rights ACK, yet their next write was sent 3,234–3,270 ms after that
processed marker. No image-keyed errors were found for the cohort. The
processed marker does not itself prove a successful refresh or the first
query-visible value, and the arm did not capture individual predicate misses.
The gap fits a later scheduled observation but does not establish an earlier
matching body with the current grant.

**Decision:** no new backend instrumentation was needed. The historical slow
handler cluster is attributable to local publication, not browser queueing
alone. The fresh slow forward arm instead waited before derived dispatch,
despite prompt Thrall processing and fast derived handlers. Do not infer one
cause from total latency or tune dispatch spacing on the publication evidence.
The next product discriminator is a matched passive sample of the actual
Rights/readback predicate (including Kahuna's matching read) on tail images,
separate from server publication tails. No backend/product change or new
GRID issue selected.

<a id="study-hosted-kahuna-ten-rights-predicate-2026-12-19"></a>

### Hosted Kupua / Kahuna Ten-Image Rights Retry Trace (19 December 2026)

Two disjoint ten-image Publisher Creator cohorts with equivalent starting
Rights and mapped Byline/Credit were staged on the same disposable local Grid,
with two shared untouched controls. Hosted then Kahuna applied the same Creator
transition; Kahuna then hosted restored it. Verified served builds, normal
Kahuna Search form, mounted hosted editor, default scheduler, no overlapping
edit, no extra poll. Both clients had passive probes of unmeasured overhead.
All 80 expected write ACKs and all 48 independent full/owning checks passed;
the original Creator was restored in both cohorts. No policy changed.

Times in ms relative to each image's own Rights ACK, except final ACK and app
signal, which are relative to submission.

| Transition / client | Second poll start | Third-poll targets / accepted match | Rights ACK to derived send | Final derived ACK / app signal |
| --- | ---: | ---: | ---: | ---: |
| Forward / hosted | 1,047–1,090 | 3/10; 3,421–3,426 | 1,104–3,427 | 4,369 / 5,905 |
| Forward / Kahuna | 539–662 | No third pre-POST GET observed | 591–696 | 1,158 / 1,718 |
| Reverse / Kahuna | 526–544 | No third pre-POST GET observed | 544–575 | 1,012 / 1,578 |
| Reverse / hosted | 1,016–1,047 | 7/10; 3,363–3,385 | 1,036–3,386 | 3,732 / 4,812 |

The hosted third-poll images all returned the captured grant but stale Rights
at the preceding sample: 1,118–1,142 ms forward and 1,042–1,067 ms reverse.
Actual match-to-derived dispatch was 0–2 ms across both arms. Thus moving only
the first retry earlier would not have helped those observed late targets
unless it changed the usable evidence path, and could spend a useful retry.

Kahuna made two target GETs before derived dispatch on every image. Its
source awaits Rights equality before deriving, with the final refresh later
in the batch chain, so the last pre-POST GET is a strong proxy for the
successful poll, not a directly captured predicate. The forward logpoint
emitted no samples; the reverse branch probes emitted conflicting duplicates
and were discarded. Do not infer that Kahuna observed Kupua's joint grant
predicate on these disjoint targets, or that their exact indexed visibility
times were identical. The trace does not causally attribute derived POST
latency, and the app completion signals have different contracts.

**Decision:** target the long gap *after an actual stale one-second sample*,
not a blanket 500 ms replacement or another admission sweep. The smallest
remaining discriminator is one budgeted, passive grouped read of the actual
later-due, still-unmatched targets after the stale one-second sample and before
their normal fallback. Require the exact command Rights and captured grant,
and test whether those targets really govern completion. Retain existing
retries and do not feed the shadow to the app. Without an early usable tail
match, there is no evidence to implement a different retry policy.

<a id="study-hosted-rights-post-miss-shadow-2026-12-19"></a>

### Hosted Ten-Image Rights: One Read After the One-Second Miss (19 December 2026)

Two guarded Creator edits on the same ten editable Publisher Rights images
and two controls used the verified baseline hosted entry (`5c8aaa4f7138`),
default admission and unchanged poll policy. The second edit used the verified
first edit as its baseline and a new synthetic Creator value, not a restoration.
The probe compared the full raw Rights fingerprint using the live fingerprint
function and the exact captured `edits` link. Before live use, the independent
matcher rejected wrong-Rights and wrong-grant controls.

Only a stale sample with the captured grant present and a normal fallback
already pending was eligible. The first eligible miss scheduled at most one
grouped read after 400 ms, restricted to still-unmatched targets with enough
time before their fallback. The shadow response did not enter app state or
advance a write. It bypassed the app read counter and used one independent
request; no claim is made that this is free service work.

The first edit had no eligible miss and made zero shadow reads. The second
had ten eligible misses, made one extra read for ten IDs and decoded it in
43 ms. All ten returned the exact Rights and captured grant 1,362–1,497 ms
after each target's Rights ACK; the real app matched them at 3,358–3,383 ms.
The shadow led by **1,869–2,007 ms** across all ten, including **1,980–2,007
ms** on the final three derived-ACK targets. App traffic on that arm was
28 mgets / 59 requested IDs, excluding the shadow and independent verifier.
The two arms acknowledged 40 exact writes and passed 24 independent full/owning
checks, with restored guards. The owned browser was left with an inactive
probe; the disposable targets retain the last verified Creator.

**Decision:** this establishes a usable early observation on the completion
tail in one observed arm, not the earliest visibility time, a repeatable
speedup, or a reason to replace the 1 s or fallback reads. Qualify one bounded
client candidate for a post-miss read using the existing shared read budget
and unchanged fallback on a miss or error. Require a fixture witness that it
advances a ready tail without shifting a later-ready or missing-grant target,
then compare verified hosted completion and read work. Do not widen scope to
a cadence sweep or infer additional service capacity from this diagnostic.

<a id="study-hosted-rights-post-miss-app-candidate-2026-12-19"></a>

### Hosted Ten-Image Rights: Direct Post-Miss Candidate (19 December 2026)

Implemented directly in the observer, without a switch: one bounded grouped
read for up to ten stale-with-grant targets, using shared read capacity and
yielding to ordinary due polls. The original fallback and acceptance predicate
remain in force if the extra read misses or fails.

Ran control/candidate/candidate/control on the same ten hosted local targets
and two controls, alternating Creator transitions. The old verified bundle
stayed mounted across the build; the new tab matched the rebuilt entry hash
(`aadf62e899aa800f`). Times in ms from submission:

| Arm | Last Rights ACK | Last derived ACK | Receipt | App mgets / IDs | Extra post-miss reads |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control 1 | 248 | 3,909 | 4,817 | 18 / 61 | Not available |
| Candidate 1 | 325 | 1,505 | 2,455 | 13 / 51 | 0 |
| Candidate 2 | 247 | 1,389 | 2,360 | 16 / 51 | 0 |
| Control 2 | 235 | 3,703 | 4,771 | 16 / 59 | Not available |

All 80 expected writes and 48 full/owning checks passed and guards restored.
The new path passed unit coverage for an early match and preserved fallback
on an ordinary read error or late visibility. All 4,468 units and 20 focused
Rights browser fixtures passed; hosted build passed. Full E2E was deferred.

**No demonstrated hosted speedup from the change.** Both candidate arms
finished before the extra read was needed, so the faster receipts cannot be
credited to it. The earlier shadow remains evidence of an opportunity. A
hosted performance result needs the actual path to advance a critical-tail
target; do not rerun repeatedly just to obtain a favorable result. The app
change and local hosted build are uncommitted.

**Positive controlled hosted witness.** In a separate ten-image arm on the
rebuilt bundle, a guarded browser wrapper supplied stale Rights to the initial
and one-second observer reads for all ten targets, leaving their grants, real
writes, and independent verification unchanged. The app issued one unmodified
extra poll for one image, accepted its actual matching Rights and grant 1,461 ms
after Rights ACK (14 ms after the poll began), and dispatched derivation within
the same millisecond. That image was the first, not last, to acknowledge its
derived write. All 20 writes and 12 independent checks passed; both the fault
and guard were inactive at settlement. This exercises the deployed branch and
proves it can advance one eligible target, not that it advances batch completion
or that the two observational candidate arms were faster because of it.

<a id="study-hosted-rights-post-miss-volumes-2026-12-19"></a>

### Natural Hosted Post-Miss Comparisons at 24 and 100 (19 December 2026)

Ran the verified old and rebuilt hosted entries in separate mounted tabs on
the same disposable Grid. Each size used the same exact uniform Publisher
Creator targets and two untouched controls across old/new/new/old arms with
alternating Creator transitions. The 24 came from the verified 100 cohort;
the admission window stayed at 48 in both builds. No response fault, shadow,
setup write or competing edit; passive traces and independent checks after
settlement only. Compare old forward to new forward and old reverse to new
reverse, not adjacent opposite transitions. All 992 writes and 512 checks
passed across the eight new arms; inactive probes and verified state were left.

Times in ms from submission; `extra IDs` count actual extra post-miss
reads, included in app IDs. Every extra ID matched on the extra response.

| Size | Arm | Final Rights ACK | Final derived ACK | Receipt | App IDs | Extra IDs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | Old forward | 6,136 | 7,210 | 8,258 | 418 | 0 |
| 100 | New forward | 3,733 | 7,221 | 8,268 | 448 | 2 |
| 100 | Old reverse | 4,894 | 7,712 | 8,804 | 453 | 0 |
| 100 | New reverse | 6,010 | 7,138 | 8,676 | 426 | 2 |
| 24 | Old forward | 550 | 4,380 | 4,911 | 105 | 0 |
| 24 | New forward | 504 | 1,660 | 2,429 | 121 | 0 |
| 24 | Old reverse | 482 | 1,656 | 2,520 | 121 | 0 |
| 24 | New reverse | 726 | 4,010 | 7,061 | 159 | 1 |

The five extra reads were singleton groups and none advanced a final-three
derived-ACK target. At 100, receipts were 10 ms later and 128 ms earlier;
there is no material repeated finish gain. At 24 the forward gain was 2,482
ms without using the change. The reverse lost 4,541 ms despite one successful
extra read. This does not attribute that loss to the extra read. In that
arm, 15 targets waited over three seconds to match and the last three still
waited 3,381–3,395 ms before dispatch; the gap after final derived ACK was
3,051 ms. At ten, the previous natural comparison did not use the new read.

Local request logs aligned to the eight browser arm windows yielded the
expected per-route counts and paired publication markers for all 496 derived
handlers. At 100, each arm had four to six derived handlers over 500 ms;
whole-arm max publication intervals were 924–2,070 ms. At 24, the old forward
arm had six derived handlers over 500 ms (max handler 1,417 ms and max
publication 1,362 ms). The other three had no such handlers and maxima up to
120 ms. The slow 24 target-to-receipt candidate result was not a slow POST
handler result. These wall-clock windows and server publication spans are
not a browser-to-handler join for a specific last target or evidence of
production capacity.

**Decision:** no demonstrated batch speedup at ten, 24 or 100. The extra read
can advance individual images, but the current scheduling did not advance
the completion tail in this bracket. Do not adopt or commit it as a speedup
on these results. Reconsider the scheduling only against a specific tail
eligibility hypothesis; do not rerun the same volume matrix to find a win.

<a id="study-hosted-rights-isolated-by-id-retry-2026-12-19"></a>

### Hosted isolated by-ID Rights retry crossover (19 December 2026)

Question: does replacing an already scheduled early Rights poll with a by-ID
read, only when one image is due, consistently advance final derived-write ACK
and observed receipt without more image read work? Keep the ordinary retry on
a miss and the existing read budget, 48-command window and authority checks.
Require improvement on both matched Creator transitions to recommend adoption.

The operator authorized writes on the disposable local index and a temporary
hosted bundle swap. Loopback service resolution, local ES sockets and local AWS
startup records were checked. The same 12-image cohort, two untouched controls
and alternating Creator values were used in a foreground authenticated Chrome
DevTools MCP Search tab. The exact loaded entry was verified against its local
build on every arm: flag-off `index-DE81cmkm.js` (SHA-256 prefix `0d4b39e313ba`),
flag-on `index-Dga0mDBY.js` (`d51321e163c4`). The recorder submitted through
the mounted editor; no physical click or competing unrelated edit was measured.
Independent full and owning checks ran outside the timed action. All 14 checks
and all 24 expected acknowledgements passed per arm, with no unknown writes
or guard trips. Peak observed writes were 12 in each arm; no setup writes.

Milliseconds from submit; image IDs count `mget` IDs plus one per by-ID GET.

| Arm / transition | Last Rights ACK | Last derived ACK | Receipt | Independent check finished | `mget` calls / IDs | By-ID calls | Total image IDs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control 1 / to synthetic | 508 | 1,691 | 2,612 | 2,747 | 18 / 61 | 0 | 61 |
| Candidate 1 / to original | 305 | 2,185 | 3,137 | 3,261 | 16 / 55 | 6 | 61 |
| Candidate 2 / to synthetic | 400 | 1,564 | 1,908 | 2,021 | 13 / 47 | 2 | 49 |
| Control 2 / to original | 372 | 1,499 | 2,418 | 2,531 | 20 / 61 | 0 | 61 |

Comparing the same transitions, the candidate moved derived ACK 127 ms earlier
and 686 ms later; receipt moved 704 ms earlier and 719 ms later. The worse arm
used two more image requests despite equal requested IDs. Each arm also made
12 app owning-metadata reads. The read-only setup sample found equal Rights and
grant for 12/12 settled pairs and median 10/15 ms (GET/mget) to decoded body;
this was not a measure of early post-write visibility. No per-target
read-to-derived attribution, browser/server queue join, or capacity claim.

**No-go:** remove the candidate and build flag. The observed gain did not repeat,
including on the user-visible receipt boundary. The last arm restored the
original Creator values; historical edit timestamps are not reset. Guards and
startup hooks were removed, the original generated bundle manifest was restored
byte-for-byte, and the browser reloaded the original entry (`5c8aaa4f7138`).
Cold review of the product candidate added grouped-retry coverage before the
campaign. Recorder cold review caught a missed guard trip during final
verification; the failing-first fixture now covers that boundary.

<a id="study-hosted-owning-rights-contract-2026-12-19"></a>

### Owning Rights read before derivation: hosted contract gate (19 December 2026)

Claude Opus 5.5 proposed an owning `/usage-rights` read in place of the indexed
read between Rights PUT and derived POST. It is a different mechanism from
substituting a full image read for an isolated late poll. The proposed fallback
would retain the original observer on an owning-read miss. Before any mutation
or timing run, require the replacement to preserve the existing fingerprint
and current edit-grant evidence for sending a derived write.

Read-only preflight on the same 12-image publisher cohort in foreground hosted
Kupua, using the restored entry asset (`5c8aaa4f7138` SHA-256 prefix): the
indexed image API provided the expected edit link for 12/12. The owning endpoint
returned 200 and the same settled Rights for 12/12, but returned the required
image edit link for 0/12. This is a response contract check, not evidence of
earliest source visibility. No writes, candidate bundle, or service changes.

The [owning handler](../../../../../../metadata-editor/app/controllers/EditsController.scala#L207)
authenticates the read but does not perform the per-image edit check. The
[cached grant check](../../../../../src/lib/image-read-freshness.ts#L198) can
rule out a known revocation, not prove an unobserved grant is current. The
derived POST independently authorizes its own request, then reads the edits
store again and replaces the metadata map. The [edits store read](../../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/aws/DynamoDB.scala#L39)
does not request strong consistency. One client-side match cannot bind the
server's later read to the intended Rights. Checking returned derived fields
can classify an outcome as uncertain, not prevent or undo a write based on the
wrong snapshot. The current indexed check is not a transaction either; removing
it would nonetheless remove the current intermediate authority witness.

**No-go before mutation timing:** an owning-read hit alone is not an equivalent
continuation check. A defensible server direction would bind the authorized
derived write to the expected Rights and preserve unrelated metadata in the
same conditional update, rejecting a mismatch before mutation. That would be
separate backend scope, not a Kupua flag or a benchmark workaround.

Opus agreed with the no-go on cold re-review. It suggested retaining a fresh
indexed grant and using an owning read only after a one-second wait and an
indexed Rights miss. That would preserve the grant witness but would still
replace the joint Rights/grant predicate and use elapsed time as a proxy for
the POST's independent read. The current first poll can match immediately;
one second is a retry interval, not a consistency guarantee. Historical late
polls establish no same-target owning-matched sample that would warrant taking
that trade-off. The narrower variant was not adopted or timed.

<a id="study-rights-coverage-manifest-2026-12-19"></a>
## Rights Evidence Manifest, 19 December

This is a finite investigation register, not a claim of completed coverage or a
new application policy. Observations below retain their source versions and
limitations; the unresolved cases are identified explicitly in the register.

### Owners and Existing Evidence

| Owner or question | Inspected source and reusable evidence | Remaining discriminator |
| --- | --- | --- |
| Kupua command and shared execution | [Rights command](../../../../../src/lib/grid-commands.ts), [observation and permits](../../../../../src/lib/metadata-operation.ts), [scheduler](../../../../../src/lib/edit-scheduler.ts), [editor store](../../../../../src/stores/metadata-editor-store.ts), [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md). | Establish mounted build, settings and actual hook bindings; trace each completion-critical target, including predicate misses and real continuation grant. |
| Kahuna Rights and derived metadata | [Rights form](../../../../../../kahuna/public/js/usage-rights/usage-rights-editor.js), [edit service](../../../../../../kahuna/public/js/edits/service.js); [12 December bracket](#rights-parity-local-comparison-12-december), [18 December bracket](#rights-confirmation-path-local-bracket-18-december). | Qualify current served build, exact recipients, form workflows and independent correctness; its batch event is not an equivalent Kupua receipt. |
| Server mapping and storage | [Derived endpoint](../../../../../../metadata-editor/app/controllers/EditsController.scala), [Rights mapper](../../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/metadata/UsageRightsMetadataMapper.scala). Both clients normally call the derived endpoint; an unmapped category can return without a derived storage write. | Verify raw and effective Rights, derived fields including Copyright, and preservation; classify an endpoint call separately from a server-side derived write. |
| Prior tuning and replacement evidence | [Concurrency, grouping and extra polling](#rights-throughput-manual-priority-and-kahuna-28-november), [staged and read-wait-release counterfactuals](#decision-summary-matched-rights-bracket-28-november), [early-read controls](#rights-read-opportunity-controlled-counterfactuals-18-december), [19 December tail](#study-rights-completion-tail-2026-12-18). | Negative results apply only to tested variants. Saturation and a later match do not establish recoverable time or earliest availability. |
| Competing work and failure | [Description during Rights](#description-during-100-rights-edits-disposable-local-grid), [Rights/Upload overlap](#current-scheduler-rights-and-upload-overlap-1-december), existing command, recovery and measurement fixtures. | Qualify current fixtures for Stop, refusal, session loss, lost responses, partial derived outcomes and reload; cover competing Rights, publisher fields and relevant Photoshoot interactions. |

### Finite Measurement Register

| Dimension | Existing evidence | Needed or limitation |
| --- | --- | --- |
| Volume curve | Local creator pairs at 1, 10, 48, 49, 100, 101 and 500; full/owning checks passed. | Ten used disjoint cohorts; submission and transport boundaries differ. Sequential samples establish neither a stable ranking nor a capacity threshold. |
| Rights semantics | Local publisher set, creator change, pay-to-use and clear; mapped and unmapped paths called the derived endpoint. A bounded read of 500 loaded local images found no nonempty original Rights. | Clear only witnessed empty original Rights. Nonempty inheritance and an independent derived-storage trace remain open. |
| Surfaces | Search pairs; actual Vite Detail; Vite Upload Form source and ten peers; actual fresh Kahuna Upload source and peer. | Vite Upload membership was synthetic; no matched Kahuna Detail timing. Kahuna's peer derived-field discrepancy is [KAH-005](../../../bug-backlog.md). |
| Read boundary | A controlled observer fixture exercises 201 simultaneous due IDs and a 200-ID request; five live actions reached 96 waiters and 34 IDs per poll. | The actual live 200-ID observer boundary was not reached; verifier chunks do not establish it. |
| Interaction and conflicts | Both orders of unrelated Description overlap; five competing Rights actions; existing current-lock fixtures. | No fresh live same-image publisher conflict or simultaneous Photoshoot/Rights witness. Existing GRID-029 concerns syndication, not ordinary usage Rights. |
| Diagnostic causality | Actual 100-target control and candidate traces capture owning reads, predicate samples, permits, derived ACKs and receipt observations; candidate also captures publication call and return. | Trace overhead is unmeasured and these are not a matched timing bracket. Earliest index visibility, service attribution and interactive latency budgets remain open. |
| Failure and recovery | Existing controlled Stop, refusal, session, reload and conflict tests; a committed-but-lost derived response fixture. | Live failure incidence and a comprehensive partial-outcome matrix remain unmeasured; no automatic replay is inferred. |

Every live arm requires verified local backend and storage, exact matched cohort
and starting state, positive-controlled guards and independent full/owning
verification, separated app and verifier traffic, and cleanup. A sampled match,
transport acknowledgement, app signal and next-action readiness are separate
boundaries. No production capacity is inferred from local work.

<a id="study-rights-lean-fairness-2026-12-19"></a>
### Lean Rights Fairness Comparison, 19 December

**Question:** does a 100-item unfinished Rights window delay a manual Description
save on a different image relative to the default 48? Four foreground Vite
overlap arms ran control / candidate / candidate / control, alternating two
equal-length Creator values F and G. The matched transitions are the first and
third arms (F to G), and the second and fourth arms (G to F), not adjacent
arms. The declared maximum was 804 mutation attempts; no preparation writes
were used. The actual total was exactly 400 Rights PUTs, 400 derived POSTs and
four Description PUTs. All four arms used the same 100 recipients, disjoint
Description recipient and untouched control. Each committed Description on
the tenth successful Rights acknowledgement, with 90 remaining and ten writes
outstanding. No application setting was adopted.

Grid's 11 established ES connections used loopback port 9200; local storage
was healthy and its configured hostname resolved to loopback. Current service
logs classified AWS clients as local. The fresh Vite tab's served scheduler,
operation, editor and tuning source hashes matched the checkout; its HMR
WebSocket was disconnected. Runtime write permits were 24 with four reserved;
the shared read limit and polling were unchanged. A source-mapped, exact-action
hook was present in every arm and changed only `spec.concurrency` in candidate
arms. In a synthetic held-read control it started 48 default and 100 candidate
items, while an unrelated action stayed at 48. The actual hook matched every
arm, mutated only candidate actions and reported no unexpected matches. The
hook, logpoint and guards were removed; the recorder enforced the budget and
stopped on invalid results or a changed previously verified baseline.

Milliseconds from Description commit; network boundaries are Resource Timing,
not fetch invocation. Receipt is the editor's finished save, not paint.

| Arm / transition | PUT invocation | Network request start | Response start / end | Fetch ACK | Description receipt | Metadata handler |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Control F to G | 428.5 | 462.6 | 533.4 / 533.6 | 534.1 | 1,773.0 | 66 |
| Candidate G to F | 505.7 | 606.5 | 660.5 / 660.9 | 661.3 | 1,386.6 | 49 |
| Candidate F to G | 472.1 | 548.9 | 620.4 / 620.7 | 621.1 | 3,675.6 | 65 |
| Control G to F | 481.4 | 529.4 | 617.6 / 617.9 | 618.3 | 1,867.1 | 80 |

| Arm | Bulk last derived ACK / settlement from bulk submission | App mgets / requested IDs | App metadata / image / count reads | Peak app writes / requests |
| --- | ---: | ---: | ---: | ---: |
| Control F to G | 6,193.3 / 6,893.4 | 35 / 447 | 101 / 1 / 1 | 20 / 22 |
| Candidate G to F | 5,127.0 / 5,869.4 | 20 / 452 | 101 / 1 / 1 | 20 / 22 |
| Candidate F to G | 5,147.6 / 6,347.3 | 27 / 487 | 101 / 1 / 1 | 21 / 23 |
| Control G to F | 6,774.6 / 7,374.5 | 36 / 407 | 101 / 1 / 1 | 20 / 23 |

Every arm had 100 Rights, 100 derived and one Description acknowledgement,
102/102 independently matched full-image and owning checks, zero timed verifier
samples, no guard trips or known unknown writes, and restored guards. Per arm,
outside timed work, staging and verification used four mgets / 308 requested
IDs, 204 full-image reads and 205 owning reads. These verifier counts are
separate from intercepted app work; staging can also cause ordinary app reads.
No intercepted app reads were pending or failed in the summaries.

For F to G, candidate-minus-control was +43.6 ms to invocation, +86.3 ms to
network request start, +87.0 ms to ACK and +1,902.6 ms to receipt; bulk ACK
and settlement advanced 1,045.7 and 546.1 ms, with 40 more app mget IDs. For
G to F the respective Description differences were +24.3, +77.1, +43.0 and
-480.5 ms; bulk ACK and settlement advanced 1,647.6 and 1,505.1 ms, with 45
more IDs. Thus a small pre-ACK penalty repeated in this bracket, but the large
receipt delay did not repeat across both transitions. Its cause is unproven.

The browser's wall-to-monotonic clock difference was approximately 1.3 ms;
browser and local log parsing used the same time zone. Each Description request
matched exactly one local metadata-editor request by an ephemeral salted target
fingerprint and its request/response window, with log completion 1-2 ms before
browser response start. The request filter's duration covers the server Result
future, not exclusive CPU or every ingress/response phase. Its 49-80 ms
durations do not reproduce the earlier provisional 1.2-second post-invocation
gap. Invocation-to-request-start was 34.1 / 100.8 / 76.8 / 48.0 ms in run order;
that interval alone does not distinguish browser queueing, connection setup or
other pre-request work. These are four local observations, not a causal proof,
production capacity measurement, or evidence about natural typing or paint.

**Initial Description trace qualification attempt.** A separate
read-only synthetic control held all six shared read slots, then issued a
target-scoped read. Source-mapped browser logpoints observed its budget entry
with six active slots and no acquisition until the held reads were released;
the subsequent acquisition was observed. This establishes the held-slot
signal only, not an explanation of the prior live outlier.

The first mounted overlap fixture attempt stopped at a generated-code binding
failure, before any live comparison. Same-cohort matching would have required
Creator restoration, which was outside scope. The follow-up below supersedes
that qualification status, not the earlier comparison's attribution limits.

<a id="study-rights-description-confirmation-2026-12-19"></a>
### Description Confirmation Under Rights Overlap

The execution agent reported qualification in the fixture and separately on
the live-loaded modules, then one matched same-transition comparison on
disjoint cohorts. Both saves first received stale indexed bodies. The `mget`
that returned a match took **366 ms** for control and **1,564 ms** for candidate
from fetch invocation to response headers (+1,198 ms). Shared read-slot waits
and match-to-receipt time were short. Staleness explains why both needed a
subsequent read; it does not explain the difference in matching-request time.

Both arms passed 102/102 independent checks with no restoration or setting
change. Reported validation: 13 browser fixtures, 12 guard controls and E2E
type-check passed. The coordinator reviewed the returned summary, not the raw
capture or a fresh test run. No per-request clock/identity and matching service
timing were found in the retained evidence. Earlier matched metadata-editor
handler spans were for the Description PUT, not this `mget`. The measured
interval does not distinguish browser, transport and server work, establish
earliest indexed availability, or show that the 100-item window caused it.

**Decision:** keep 48 as default and 100 diagnostic. Do not repeat the Rights
matrix or change read-slot counts, cadence or publication on this evidence.
The next experiment is the separate [hosted City readback question](2026-12-19-editing-performance-work-plan.md#2-review-the-repeated-small-edit-startup-cost),
supported by City's own run of nonmatching bodies and earlier Description
by-ID evidence, not by assuming a common cause for the slow `mget`.

<a id="study-rights-vite-ten-2026-12-19"></a>
### Publisher Creator Comparison, Ten Targets

One foreground, scripted mounted-editor Search action changed the Creator on
ten images in a uniform publisher-photography cohort; two other images were
excluded controls. This is a single unpaired diagnostic, not a Kahuna comparison,
native-input result or causal trace. Checkout `fde39c377bc4` had pending changes;
Vite's served editor raw source matched the local source SHA-256 prefix
`7dc95757f5b6`. The 1,272 x 915 viewport used DPR 2. The Vite WebSocket was
disconnected; the page was freshly loaded with the transport relay before app
startup. Its mounted editor and fresh edit grants were checked before submission.

The current Grid JVM connected to loopback Elasticsearch on port 9200, distinct
from fixture ES on 9220. Its current service logs and developer configuration
identified local AWS endpoints for media-api, metadata-editor and image-loader;
the configured storage hostname resolved to loopback and the local LocalStack
container was running. A separate VS Code Playwright test controller had no
worker children or Grid connections during preflight. No service was restarted.

The recorder's fetch/XHR refusal controls passed before the action. It observed
ten successful Rights PUTs and ten successful derived POSTs, no guard trips or
unknown writes. From scripted submission, the first/last Rights dispatches were
95/136 ms, final Rights ACK 414 ms, final derived ACK 3,935 ms, all-observed
receipt 4,998 ms, finished receipt 5,083 ms, and post-action independent
full/owning checks returned at 5,216 ms. These boundaries are not additive and
ACK does not establish indexed visibility. App traffic included 13 mgets, ten
owning-metadata reads and one count; requested-ID totals and service handler
durations were not retained. Peak intercepted outstanding writes/requests were
10/10, not server concurrency. Verification traffic was separate.

All ten exact raw and effective Rights values and derived Byline, Credit and
Image Type matched; Copyright and checked unrelated metadata, originals, labels
and both controls were preserved across 12/12 full-image and owning checks.
The guard restored with zero pending writes. No source-mapped causal hooks were
installed, so no scheduler, grant, due-time or earliest-visibility attribution
is claimed.

**Kahuna comparison.** A subsequent real-form save used ten disjoint images
from the same uniform starting-Rights cohort and the same two excluded controls.
The ordered recipient fingerprint matched those positions in Vite, and both
cohorts' original Rights fingerprints matched; identical unrelated starting
metadata across the two cohorts was not established. The real Creator input
was explicitly selected and its final value and complete model checked before
Save. Kahuna's current served bundle hash began `88fe90868778`; build ancestry
was not established. The same foreground viewport and local backend applied.
Its browser connection fence and fetch/XHR guard passed refusal controls; the
fixture separately confirmed a blocked external XHR redirect. The chosen category
had no lease definitions. The guard admitted only ten exact Rights PUTs and ten
bodyless derived POSTs.

| Boundary from submission | Vite mounted store | Kahuna form |
| --- | ---: | ---: |
| First / last Rights dispatch | 95 / 136 ms | 11 / 13 ms |
| Last Rights ACK | 414 ms | 430 ms |
| First / last derived dispatch | 1,532 / 3,806 ms | 808 / 1,023 ms |
| Last derived ACK | 3,935 ms | 1,224 ms |
| App receipt / batch event | 5,083 ms | 2,912 ms |
| Independent full/owning checks returned | 5,216 ms | 3,085 ms |

Each arm recorded 10/10 successful Rights and derived writes, 12/12 exact
full/owning checks including Copyright and originals, zero trips or known
unknowns, and restored guards. Kahuna recorded 62 app image GETs and peak ten
outstanding writes/requests; these include app image reads and are not server
concurrency. Vite's mget ID total was not captured. Kahuna's batch event and
Kupua's receipt have different semantics, as do XHR completion and fetch response
headers; the Vite action was submitted through the mounted store whereas Kahuna
used its form. The pair is a local indication of a derived-tail gap, not a
balanced benchmark, an exact visibility timestamp or a same-target attribution.
No source-mapped predicates or continuation grants were traced in either arm.
The connection policy remains until the owned Kahuna document is replaced.

**Local service context.** The documented request logger's completion timestamps
in each seven-second submit window contained ten HTTP 200 Rights PUTs and ten
HTTP 200 derived POSTs. Metadata-editor handler durations ranged 44-220 ms
for Vite Rights and 109-348 ms for Vite derived; Kahuna's ranges were 102-239
and 105-206 ms. The Vite window also contained 13 HTTP 200 media-api mgets with
16-42 ms handler durations. These are window-level route aggregates, not joined
per target or exclusive CPU, and the range overlap does not establish the cause
of either client's dispatch tail. Do not subtract them from batch maxima.

<a id="study-rights-category-clear-2026-12-19"></a>
### Category Change and Clear, One Target

The current Vite recorder was extended only for `pay-to-use` and empty-category
transitions, with fixture assertions on the independently stored category.
An initial fixture appeared to pass because the recorder ignored the new option
and saved a Creator instead; the stored-value assertion exposed that false
positive. The corrected category and clear fixtures passed. The live guarded
Search-store actions below used the same verified local stack, one image and
two excluded controls; they are not Kahuna timing comparisons.

| Transition | Rights ACK / derived POST ACK | Receipt / independent checks | App mgets / IDs |
| --- | ---: | ---: | ---: |
| Publisher photography to pay-to-use | 89 / 1,212 ms | 1,338 / 1,406 ms | 4 / 4 |
| Pay-to-use to clear | 1,262 / 2,372 ms | 2,493 / 2,556 ms | 4 / 4 |

Each action sent one successful Rights PUT and one successful derived POST,
passed all 3/3 full/owning checks, had no trips or known unknowns and restored
the guard. The first stored the exact pay-to-use Rights and left raw/effective
ordinary metadata, Copyright, originals, labels and both controls unchanged.
The second cleared raw Rights and effective Rights matched the image's original
Rights, which were empty; unchanged metadata and controls also passed. A nonempty
original-Rights inheritance case was not exercised. The server mapper does not
map pay-to-use to derived fields, and the derived endpoint's no-map branch does
not perform the metadata write; the POST itself was still sent. Source inspection
and unchanged maps are not a separately timed DynamoDB trace.

For a same-target Kahuna comparison, a separately guarded Vite set restored the
publisher Rights, with 3/3 checks and a 2,150 ms final derived ACK. Kahuna then
reloaded the same target and independently checked its publisher baseline and
two controls. The real form's target and prior categories had no lease
definitions. Its publisher-to-pay-to-use action sent one successful Rights PUT
and derived POST, with 3/3 exact full/owning checks and no trips or known
unknowns. Rights/derived ACKs were 86/692 ms, batch event 726 ms and independent
checks 844 ms; five app image GETs were recorded. It left ordinary metadata,
Copyright, original Rights, originals and both controls unchanged.

Kahuna then refreshed the same target and cleared its pay-to-use Rights. It sent
one successful Rights PUT and derived POST, passed 3/3 full/owning checks with
empty original-Rights inheritance and unchanged metadata and controls, and
restored the guard without trips or known unknowns. Rights/derived ACKs were
62/1,779 ms, batch event 1,807 ms and independent checks 1,904 ms; seven app
image GETs were recorded. Both Kahuna actions used the real form; Vite used the
mounted editor store. XHR completion and fetch headers differ, as do app
signals, and these sequential single observations do not establish a speed
advantage. The Vite clear action's Rights ACK alone took 1,262 ms. Nonempty
original-Rights inheritance and larger no-derived-storage batches remain open.

**Initial set with a supported publication.** The earlier Vite setup used a
synthetic publication that Kahuna's form did not offer; it was not forced into
the legacy form. Both apps' current category catalogues independently supplied
the same supported publication. On the same target with empty raw Rights, Vite
set publisher photography and the synthetic Creator, then a separately guarded
Vite clear restored empty Rights. Kahuna refreshed that target and submitted the
same publisher value through the real form. The intermediate clear retained the
derived metadata, so the initial metadata maps were not equal across the two
set arms even though raw Rights and intended value matched.

Each set sent one successful Rights PUT and one successful derived POST, passed
3/3 full/owning target/control checks, and restored its guard with no trips or
known unknowns. Vite Rights/derived ACKs were 78/1,336 ms, finished receipt
1,945 ms and independent checks 1,992 ms; it made five app mgets requesting
five IDs and one metadata read. Kahuna Rights/derived ACKs were 79/687 ms,
batch event 717 ms and independent checks 786 ms; it made five app image GETs.
The Vite clear between them also passed 3/3 checks. These single sequential
actions use different submission and transport boundaries and do not establish
a performance ranking.

<a id="study-rights-form-source-peer-2026-12-19"></a>
### Rights Upload Form Source and Peer Arrow

A controlled mounted-Form fixture first verified the real source save and
ten-peer arrow against the exact editor receipt and separately guarded write
sets. On disposable local Grid, an explicitly synthetic in-memory Upload
membership then presented one already-indexed source and ten peers in the real
Vite Form, with a distinct excluded control. This was not a fresh upload or an
upload-throughput measurement. The source card's mounted editor and exact
membership object were verified against the rendered component; no jobs or
descriptors were fabricated. The source used a publication offered by the
actual catalogue, and its Creator was changed through the visible form.

| Phase | First / last Rights ACK | Last derived ACK | App receipt / next arrow | Independent full/owning checks |
| --- | ---: | ---: | ---: | ---: |
| Source save | 164 / 164 ms | 1,840 ms | 3,068 / 3,074 ms | 12/12 at 3,522 ms |
| Ten-peer arrow | 1,258 / 1,339 ms | 2,627 ms | 3,743 / 3,755 ms | 12/12 at 4,173 ms |

The source phase sent exactly one Rights PUT and one derived POST; all peers
and the control stayed unchanged. The arrow sent exactly ten of each to the
peers and none to the source. Both guards passed controls, reported no trips or
unknowns and restored after their exact receipts. Full-image and owning reads
verified raw/effective Rights and derived fields, Copyright, unrelated metadata,
original metadata and Rights, labels, source/peer exclusions and control.
Source app work was six mgets / six IDs and one metadata read; peer work was
ten mgets / 51 IDs and ten metadata reads. Peak intercepted writes/requests
were 1/1 and 10/10; verifier work is separate and browser peaks are not server
concurrency. The synthetic membership and its follow state were removed after
settlement.

**Kahuna fresh-upload witness.** Two distinct metadata-free synthetic JPEGs
(320 x 240, 1,473 bytes total) were verified absent from the local image index
and loader before submission. The existing Upload comparator's positive control,
connection fence and fetch/XHR guards passed. Both files completed transfer,
loader observation and automatic filename Description writes; independent
readback checked both Descriptions and an existing control. There were no preset
labels. The two current-upload editors were distinguished from 50 older editors;
only the two current editors had batch participation. The synthetic file-input
change and this setup are not a matched upload timing.

The source began with empty Rights. A guarded real-form publisher set sent one
Rights PUT and one derived POST, both 200; the source's raw/effective Rights and
derived fields were independently correct, with peer and control unchanged
(3/3 full/owning checks). Its Rights/derived ACKs were 123/798 ms and its
matching `images-updated` event 1,381 ms. A visible arrow was sampled at 742 ms,
before derived ACK, but matching source readiness was not independently
established at that earlier instant; it is not a next-action-ready timestamp.
The actual arrow was clicked only after the matching event and full verification.

The separately guarded arrow sent two successful Rights PUTs, one to the source
and one to the peer, and **zero derived POSTs**. Its last Rights ACK was 108 ms;
both current editors had stopped saving and displayed the intended Rights by
695 ms. Independent full/owning reads returned at 797 ms: source and control
were unchanged and the peer's raw/effective Rights matched, but the peer's raw
and effective Byline, Credit and Image Type did not match the source. Its raw
metadata map was unchanged. A later independent read at 21.056 s found the same
result, and the peer's visible Byline, Credit and Image type inputs were still
empty at 45.990 s. Copyright, Description, originals, labels and the excluded
control were preserved. This is a correct Rights update with incomplete
publisher-derived metadata, not a successful equivalent derived-work timing.

The source/arrow phases respectively made seven/five app image GETs; peak
intercepted outstanding writes/requests was 1/2 and 2/2. Both guards passed
controls, saw no trips or known unknowns and restored with zero pending writes.
The [Kahuna arrow handler](../../../../../../kahuna/public/js/edits/image-editor.js#L274)
calls the Rights update and category-lease handling without the derived action;
[Thrall's refresh](../../../../../../thrall/app/lib/elasticsearch/ElasticSearch.scala#L839)
merges existing ordinary metadata separately. The observed legacy discrepancy
is tracked as [KAH-005](../../../bug-backlog.md#kah-005). It is one local
fresh-upload witness, not a production-incidence estimate. Kupua's ten-peer
synthetic Form case used different images and recipient count; do not compare
the incomplete Kahuna operation's shorter time as a speed win.

<a id="study-rights-group-rollover-2026-12-19"></a>
### Rights Group Rollover, 101 Targets

After the 500-target comparison, both apps identified the same 101-member
publisher-Rights subset by sorted membership fingerprint. Vite changed its
Creator, then a separately guarded Vite action returned all 101 to the same
starting Creator. That conditioning had 101/101 Rights and derived ACKs,
103/103 independent full/owning checks, no trips or unknowns, and restored guard;
its final derived ACK was 6,850 ms. Kahuna sequentially refreshed the same
resources, checked the exact selected members, fresh grants and 103 full/owning
baselines, and applied the same Creator change through its real form. The
input and full form model were checked and the category had no lease definitions.

| Boundary from submission | Vite 101 | Kahuna 101 |
| --- | ---: | ---: |
| First / last Rights dispatch | 339 / 4,873 ms | 10 / 3,056 ms |
| Last Rights ACK | 4,999 ms | 3,366 ms |
| First / last derived dispatch | 3,229 / 6,147 ms | 692 / 4,207 ms |
| Last derived ACK | 6,214 ms | 4,293 ms |
| App receipt / batch event | 7,105 ms | 4,907 ms |
| Independent full/owning checks returned | 8,191 ms | 5,893 ms |

Each app sent 101 Rights PUTs and 101 derived POSTs, all acknowledged, with
103/103 exact raw/effective Rights, derived fields, Copyright, checked unrelated
metadata, originals, labels and control checks. Neither had a guard trip or
known unknown write; both guards restored. Vite recorded 34 successful app
mgets requesting 457 IDs, 101 metadata reads and one count, with peak 20/22
intercepted outstanding writes/requests. Kahuna recorded 606 successful app
image GETs and one other read, with peak 37/101. Verifier work is separate;
browser counts are not server concurrency. The Vite conditioning run made
35 mgets requesting 418 IDs.

These sequential arms used the same recipient and starting Rights but different
submission and response boundaries, with a reconditioning action between them.
They do not establish a 100/101 rollover penalty, a stable cross-app ranking,
the source of the observed gap or a 200-ID Rights-poll boundary. No causal
logpoints were installed in either arm.

**Neighboring 100-target pair.** The first 100 members of the 101 cohort were
then measured with a new Creator transition. Vite submitted the change, a
separately guarded Vite action restored the initial Creator, and Kahuna freshly
loaded the same 100-member set and submitted the identical change through its
form. The reconditioning action completed 100 Rights and 100 derived ACKs with
102/102 full/owning checks and a 6,279 ms final derived ACK; its app made
27 mgets requesting 428 IDs. All checks, guard controls and form qualifications
were as above.

| Boundary from submission | Vite 100 | Kahuna 100 |
| --- | ---: | ---: |
| First / last Rights dispatch | 376 / 5,405 ms | 7 / 3,098 ms |
| Last Rights ACK | 5,525 ms | 3,342 ms |
| First / last derived dispatch | 1,709 / 6,779 ms | 707 / 4,044 ms |
| Last derived ACK | 6,936 ms | 5,191 ms |
| App receipt / batch event | 7,575 ms | 5,774 ms |
| Independent full/owning checks returned | 8,627 ms | 6,741 ms |

Each comparison arm acknowledged all 100 Rights and 100 derived writes and
passed 102/102 full/owning checks including Copyright, originals and both
controls, with no guard trips or known unknowns and restored guards. Vite app
traffic included 24 mgets / 397 requested IDs, 100 metadata reads and one count;
Kahuna captured 602 successful app image GETs. Peak intercepted outstanding
writes/requests was 20/22 versus 33/100; verifier reads are separate and these
are not server concurrency. The two volume pairs used different Creator
transitions and sequential setup, not a balanced same-baseline rollover test.
Do not subtract their maxima or interpret 100 versus 101 as a causal threshold.

<a id="study-rights-window-boundary-2026-12-19"></a>
### Rights Unfinished-Window Boundary, 19 December

**48-target Vite observation.** A separate uniform publisher-Creator cohort
used the same verified local stack, freshly loaded Vite source and scripted
mounted Search editor as the ten-target study. There were 48 successful Rights
PUTs and derived POSTs, no trips or unknowns, and 50/50 independent full/owning
target and control checks including Copyright, originals and labels. The guard
restored with no pending writes. From submission: first/last Rights dispatch
199/1,167 ms, final Rights ACK 1,283 ms, final derived dispatch/ACK 2,745/2,939
ms, all-observed receipt 4,522 ms, finished receipt 4,606 ms and independent
checks returned at 5,111 ms. App work comprised 17 successful mgets requesting
256 IDs, 48 successful metadata reads and one successful count; verifier work
is separate. Peak intercepted outstanding writes/requests were 20/21, not server
concurrency. No source-mapped causal hooks were installed.

**Singleton setup and 49-target observation.** The adjacent 49th image was
changed in a separately guarded singleton action to match the 48 completed
Rights values. That setup sent one Rights and one derived write; all 3/3
target/control full/owning checks passed, with no trips or unknowns and restored
guard. Its final Rights/derived ACKs were 109/1,279 ms, receipt 2,911 ms and
independent checks 2,966 ms. Seven app mgets requested seven IDs; there was one
metadata read.

After the bulk comparisons, a separately guarded Vite singleton restored that
image's original starting Rights, with 3/3 checks and a 1,356 ms final derived
ACK. Kahuna then reloaded the same target, verified the same starting Rights,
grant and three full/owning baselines, and submitted the same Creator change
through its real form. Its one Rights and one derived write acknowledged with
3/3 full/owning checks, no guard trips or known unknowns, and clean restoration.
Rights dispatch/ACK were 10/1,136 ms, derived dispatch/ACK 1,709/1,777 ms,
batch event 2,331 ms and independent checks 2,395 ms. It made six successful
app image GETs, with peak one outstanding write/request. The Vite and Kahuna
submission and response boundaries differ; Kahuna's 1,136 ms Rights ACK in
this single local arm makes a client-speed conclusion unsupported.

The subsequent 49-target arm verified exact ordered membership and uniform
starting Rights, then changed the Creator on those 48 images plus the setup
image. All 49 Rights and derived writes acknowledged, 51/51 full/owning checks
passed including Copyright and originals, and the guard restored without trips
or unknowns. First/last Rights dispatch was 218/1,672 ms, last Rights ACK
1,706 ms, last derived dispatch/ACK 2,754/2,828 ms, observed/finished receipt
3,961/4,040 ms and independent checks returned at 4,578 ms. The app issued 17
successful mgets requesting 259 IDs and 49 successful metadata reads; peak
intercepted outstanding writes/requests were 20/21. No causal hooks ran.

The 48- and 49-target arms were sequential, changed different Creator values and
had different starting states; the singleton was conditioned between them. Their
2,939/2,828 ms final derived ACKs do not establish a boundary penalty or rule one
out.

**Same-cohort Kahuna 48.** After the 49-target comparisons, a guarded Vite
reconditioning action returned the first 48 images to their earlier starting
Rights. It recorded 48/48 Rights and derived ACKs, 50/50 full/owning checks,
zero trips or unknowns and clean guard restoration; its final derived ACK was
4,170 ms. Kahuna then reloaded those exact ordered recipients, checked 50
full/owning baselines and grants, and used the real form to apply the same
Creator change as the original Vite 48 arm. Starting Rights matched; identical
unrelated metadata at the two original action boundaries was not independently
established.

| Boundary from submission | Vite 48 | Kahuna 48 |
| --- | ---: | ---: |
| First / last Rights dispatch | 199 / 1,167 ms | 6 / 1,082 ms |
| Last Rights ACK | 1,283 ms | 1,704 ms |
| First / last derived dispatch | 1,749 / 2,745 ms | 766 / 2,472 ms |
| Last derived ACK | 2,939 ms | 2,608 ms |
| App receipt / batch event | 4,606 ms | 3,172 ms |
| Independent full/owning checks returned | 5,111 ms | 3,710 ms |

Kahuna had 48/48 successful Rights and derived writes, 50/50 full/owning checks,
zero trips or unknowns, and restored guard. It captured 288 app image GETs and
peak 30 outstanding writes / 48 requests. Its guarded real-form action and XHR
completion are not identical boundaries to Vite's mounted-store submission and
fetch response headers. Metadata-editor request logs in the two action windows
contained 48 successful Rights and derived handlers each, with Vite ranges
45-201 / 67-134 ms and Kahuna ranges 56-217 / 86-443 ms. They are not joined to
individual browser requests. The arms and intervening setups were sequential;
their small ACK difference is not a stable ranking or a causal attribution.

**Same-cohort Kahuna 49.** A separately guarded Vite reconditioning action first
returned all 49 images to the 49-target Vite arm's starting Creator. It completed
49 Rights and 49 derived writes with 51/51 full/owning checks, no trips or
unknowns and clean guard restoration; its final derived ACK was 4,654 ms, with
16 app mgets requesting 199 IDs. Kahuna then freshly loaded the same ordered
49 recipients, independently checked their common starting Rights, grants and
51 full/owning baselines, and submitted the same Creator change through its
real form. Both the exact input and complete model were checked; the category
had no lease definitions. The connection fence and XHR guard controls passed.

| Boundary from submission | Vite 49 | Kahuna 49 |
| --- | ---: | ---: |
| First / last Rights dispatch | 218 / 1,672 ms | 9 / 1,274 ms |
| Last Rights ACK | 1,706 ms | 1,660 ms |
| First / last derived dispatch | 1,601 / 2,754 ms | 795 / 2,299 ms |
| Last derived ACK | 2,828 ms | 2,376 ms |
| App receipt / batch event | 4,040 ms | 2,940 ms |
| Independent full/owning checks returned | 4,578 ms | 3,441 ms |

The Kahuna action had 49/49 successful Rights and derived writes, 51/51 exact
full/owning checks including Copyright, originals and both controls, no trips or
unknowns, and clean guard restoration. It captured 294 app image GETs and peak
30 outstanding writes / 49 requests; these are browser counts, not server
concurrency. The Vite arm used 17 mgets / 259 requested IDs and 49 metadata
reads. Verifier work is separate. The two clients used different submission and
response boundaries, and these sequential samples are not a balanced bracket;
the reconditioning arm's 4,654 ms ACK illustrates substantial variation. The
comparison does not establish a 48/49 threshold or a causal bottleneck.
Same-target completion-critical traces remain open.

Metadata-editor's documented request logger recorded 49 HTTP 200 Rights PUTs
and 49 HTTP 200 derived POSTs in each of the Vite, Vite reconditioning and
Kahuna windows. Handler duration ranges were respectively 26-105 / 45-137 ms,
35-140 / 50-871 ms and 62-235 / 62-192 ms for Rights / derived. These are
window-level route aggregates, not matched per-target service spans; in
particular, the 871 ms maximum does not explain the whole reconditioning tail.

<a id="study-rights-500-2026-12-19"></a>
### Initial Publisher Rights, 500 Targets

On the same verified local Vite/Grid stack, a read-only scan of 800 ordered
results found 685 consecutive images with unset raw Rights. A guarded scripted
Search-store action selected 500 of those images and set synthetic publisher
photography Rights; two separate images were excluded controls. The recorder's
500-target initial-set and populated-Rights refusal paths were first qualified
in the isolated fixture. The actual 500-member ordered fingerprint, fresh edit
grants and mounted editor were checked before dispatch; 502 full-image and
owning baselines were checked separately from timed app traffic.

All 500 Rights PUTs and 500 derived POSTs returned 200. First/last Rights
dispatch were 278/21,574 ms, last Rights ACK 21,763 ms, last derived
dispatch/ACK 22,987/23,281 ms, observed/finished receipt 24,403/24,471 ms and
independent full/owning verification returned at 29,239 ms. All 502 checks
passed for exact raw/effective Rights, derived fields, Copyright, other checked
metadata, originals, labels and both controls. No guard trips or unknowns;
cleanup restored the guard with no pending writes.

The app made 107 successful mgets requesting 2,063 IDs, 500 successful owning
metadata reads and three successful counts; verifier traffic was separate.
Peak intercepted outstanding writes/requests were 20/23, not server concurrency.
No source-mapped causal hooks were installed. Total size does not establish
that any individual app Rights poll included 200 IDs.

**Same-cohort creator comparison.** On these same images Vite next changed the
synthetic Creator, then a separately guarded Vite action returned it to the
original synthetic Creator before Kahuna made the same change. Both Vite actions
recorded 500 successful Rights and derived writes, 502/502 full/owning checks,
zero trips or unknowns and restored guards. Their final derived ACKs were
23,710 and 24,082 ms respectively. The comparison arm made 116 successful app
mgets requesting 2,109 IDs, 500 metadata reads and three counts; peak
intercepted outstanding writes/requests was 20/23. The reconditioning arm made
131 mgets requesting 2,139 IDs, 500 metadata reads and three counts.

Kahuna loaded the same 500-member set, although the ordered positions differed.
An initial parallel range refresh left the controller's array and reactive
selection source inconsistent, so that setup was discarded without a write;
it is not a capacity or product-defect conclusion. A fresh Kahuna document and
sequential range loads produced agreement, exact sorted membership, fresh
grants and 502 matching full/owning baselines. The guarded real form had the
exact intended input and model and no category lease definitions.

| Boundary from submission | Vite creator | Kahuna creator |
| --- | ---: | ---: |
| First / last Rights dispatch | 264 / 22,124 ms | 18 / 22,965 ms |
| Last Rights ACK | 22,264 ms | 24,070 ms |
| First / last derived dispatch | 1,093 / 23,635 ms | 744 / 25,642 ms |
| Last derived ACK | 23,710 ms | 25,748 ms |
| App receipt / batch event | 24,894 ms | 26,416 ms |
| Independent full/owning checks returned | 28,973 ms | 32,926 ms |

Kahuna recorded 500/500 successful Rights and derived writes, 502/502 exact
full/owning checks including Copyright, originals and controls, no guard trips
or known unknowns, and clean guard restoration. Its app traffic included 2,375
successful image GETs and two other successful reads; peak intercepted
outstanding writes/requests was 56/501. Both clients' browser peaks differ from
server concurrency, and independent verifier traffic is excluded. Kahuna's
scripted controller selection of 500 initially took about 4.2 s outside the
save timings; selection setup and subsequent rehydration were not matched.

The local metadata-editor request log contained 500 successful Rights and 500
successful derived handlers in each creator window. Handler median/p95/max
was 61/96/1,079 ms for Vite Rights and 87/136/1,178 ms for Vite derived;
Kahuna's corresponding values were 64/176/1,311 and 94/214/1,315 ms. These
are window-level aggregates, not exclusive CPU or joined per-target spans.
The sequential pair uses store submission versus a real form and fetch headers
versus XHR completion; app signals also differ. It demonstrates correct local
completion at 500 for these clients, not a universal speed win or production
capacity. No source-mapped causal trace or app 200-ID Rights-poll witness ran.

### Controlled Rights Failure and Conflict Witnesses

On the current checkout, focused existing unit fixtures passed for session loss,
refused and unsent derived work, publisher-field reassertion, same-image
serialization, and journal continuation after reload. The reload fixture
separately preserves a sent-but-unanswered Rights item as unknown and resumes
only provably unsent work or the separately guarded derived step. Another
existing fixture admits a Photoshoot edit while a Rights write is held; it does
not model the server's sibling syndication-rights side effects.

An isolated browser fixture additionally let the derived endpoint commit, then
dropped that response. The guarded recorder retained the operation as unknown,
left the guard installed and sent no second derived request; an independent
owning read found the committed Byline. This exercises a controlled lost-response
interleaving, not natural failure frequency or a live reload recovery. A separate
held-derived guard control and renewal-resend refusal also passed. These witnesses
do not establish all mixed partial outcomes, real session expiry, cross-client
atomicity or the Photoshoot sibling result.

<a id="study-rights-detail-2026-12-19"></a>
### Rights in Detail

On the verified local Vite stack, the source image from the Upload Form witness
was opened in the actual Detail overlay. Its mounted editor, fresh grant and
three full/owning target/control baselines were checked. A scripted edit used
the visible Rights form with the same configured publisher and a new synthetic
Creator. The guarded action sent one successful Rights PUT and one derived
POST; exact raw/effective Rights and derived fields, Copyright, original Rights,
original metadata, labels and both controls passed 3/3 full/owning checks. No
guard trips or known unknowns; the guard restored and the route returned to Search.

From the form Save, Rights dispatch/ACK were 130/187 ms, derived dispatch/ACK
1,268/1,358 ms, observed/finished receipt 2,901/3,001 ms, the next Edit Rights
control was ready at 3,019 ms, and independent checks returned at 3,183 ms.
The app made seven successful mgets requesting seven IDs and one metadata read;
verification traffic was separate. This is one scripted Detail witness, not a
matched Kahuna Detail timing or evidence for all Detail navigation states.

<a id="study-rights-competing-actions-2026-12-19"></a>
### Competing Rights Actions and the Read Boundary

The existing recorder was extended for one bounded case: five distinct,
simultaneously submitted 50-target Creator actions on 250 disjoint images.
Its isolated mounted-editor fixture first required five separate finished
receipts, 250 observed items and 252 full/owning checks. Separately, the
source-mapped Rights-observer poll hook was positively controlled against the
actual observer with 201 synthetic simultaneous waiters: it recorded one
200-ID poll and all controlled failure outcomes settled. This is a fixture
boundary witness, not live indexing or service capacity.

On the verified local Vite stack, five actions then changed the same uniform
publisher Creator across 250 distinct targets; two other images were controls.
All five receipts finished with 250 observed items. There were 250 successful
Rights PUTs and 250 successful derived POSTs, no guard trips or known unknowns,
and 252/252 independent full/owning checks including Copyright, original Rights,
original metadata, labels and controls. The write guard restored and the
poll logpoint was removed. The five actions' first Rights dispatches were
206-596 ms from submission, while their individual last derived ACKs were
8,086-9,497 ms, so their execution windows overlapped. Overall last Rights and
derived ACKs were 7,648 and 9,497 ms; all receipts finished at 10,611 ms and
independent checks returned at 13,259 ms.

The actual observer hook captured 35 polls, with at most 96 waiters and at most
34 IDs in a poll. No live poll had 200 waiting targets or 200 requested IDs;
the 250 total is not a read-boundary witness. App traffic contained 61
successful mgets requesting 1,074 IDs, 250 metadata reads and one count; peak
intercepted outstanding writes/requests was 20/25. Verifier traffic is separate,
and browser peaks are not backend concurrency. This is one local, instrumented
overlap with disjoint recipients and equal values, not a same-image ordering,
fairness, shared-capacity or production result.

<a id="study-rights-unfinished-counterfactual-2026-12-19"></a>
### Unfinished-Window Counterfactual, 100 Targets

**Question and falsifier.** With write permits, reserved capacity, group size,
read slots and observation policy unchanged, can a cohort-sized unfinished
window advance correct completion? If the hook does not bind to the actual
action, or correct completion and its work/interaction costs do not improve,
the candidate is not supported. This is a reversible browser-memory diagnostic,
not an application change or rollout decision.

The current Vite scheduler, operation and editor raw sources matched the local
checkout. Runtime reported 24 write permits, four reserved, group size 100 and
six shared read slots; the default unfinished window is 48. A source-mapped
logpoint at the scheduler's actual bound called an identity-scoped in-memory
hook. In a held synthetic scheduler control, the current/candidate settings
started 48/100 of 100 items before readback release while both peaked at 20
simulated shared write phases; all items settled. The actual live control and
candidate actions then hit the same bound hook, with no unexpected matches.
Only the exact 100-member action received a temporary `concurrency = 100` in
candidate arms; no source, global permits, read slots, group size or timing
policy changed. The hook and logpoint were removed afterward.

Four foreground Vite actions on the same uniform publisher cohort ran in
control / candidate / candidate / control order, alternating equal-length
synthetic Creator values B and E. Matching transitions are control 1 versus
candidate 2 and candidate 1 versus control 2. Timings are milliseconds from
mounted-store submission; fetch acknowledgements are response-header boundaries.
All arms used the same recorder and bound hook, so its unmeasured overhead is
present in both variants. This is not a light-versus-intrusive overhead estimate.

| Arm | Last Rights dispatch / ACK | Last derived dispatch / ACK | Finished receipt | App mgets / requested IDs | Peak writes / requests |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control 1, B to E | 5,218 / 5,277 | 6,314 / 6,358 | 7,533 | 32 / 434 | 20 / 21 |
| Candidate 1, E to B | 2,028 / 2,139 | 3,926 / 4,171 | 5,422 | 20 / 452 | 20 / 21 |
| Candidate 2, B to E | 2,240 / 2,361 | 4,879 / 5,134 | 6,447 | 16 / 507 | 20 / 22 |
| Control 2, E to B | 5,075 / 5,311 | 6,764 / 6,837 | 7,447 | 26 / 409 | 20 / 22 |

Each action acknowledged 100 Rights PUTs and 100 derived POSTs, and passed
102/102 independent full/owning checks including exact raw/effective Rights,
derived fields, Copyright, originals, labels and two controls. There were no
guard trips or known unknown writes and every write guard restored. The first
control's one app count request was still pending when its work summary was
sampled; the mgets and 100 metadata reads were successful in all arms. Verifier
traffic is separate. Actual hook hits were 424 / 457 / 306 / 398, with mutations
only in the two candidate arms and no unexpected matches.

For the same Creator transitions the candidate's last derived ACK was 1,224
and 2,666 ms earlier, while app mget IDs increased by 73 and 43 respectively;
fewer mget calls did not mean less requested-ID work. This is one local ABBA
bracket under matched instrumentation, not a production capacity measurement
or proof of earliest index visibility. Actual final-target grant/poll paths and
manual-interaction latency were not captured in these arms.

The metadata-editor request log contained 100 successful Rights and 100
successful derived handlers in each window. Rights handler median/p95/max was
53/94/989, 59/112/179, 63/101/126 and 60/118/139 ms; derived was
82/433/1,093, 85/237/279, 78/1,217/1,266 and 81/488/780 ms. These are
window-level aggregates, not matched exclusive stages; the candidate's second
derived p95 shows a real local service-time trade-off alongside the faster
batch, not a causal decomposition or a transferable budget.

**Decision:** prioritize a controlled follow-up on actual completion-critical
targets and independent interactive work, with an explicit acceptable read-ID
and service budget and Stop/session/unknown checks. A larger window is not
selected for adoption. The prior staged pipeline and early-read negatives apply
only to their tested variants; the earlier read-wait-release win predates the
current scheduler and is already reflected in its permit release, not a fresh
candidate result.

**Current same-target control trace.** A separate 100-target Vite Creator
action used the current 48-item unfinished bound and source-mapped hooks,
positively controlled for held shared permits, unfinished capacity, lane
blocking, six read slots, and separate Rights/grant predicate misses. The
mounted editor, guard and full/owning verifier were requalified. All 100 Rights
and derived writes acknowledged; all 102 full/owning checks passed including
Copyright, original Rights, original metadata, labels and two controls. No
trips, known unknowns or trace overflow; the guard restored. The trace covered
100 starts, owning reads, Rights ACKs, joint matches, derived ACKs and
receipt-observed items; all 22 poll/read-budget handoffs linked. It recorded
100 samples with current grant but mismatched Rights and 100 joint matches;
no other predicate-miss class was captured. These are sampled responses, not
the instant Rights first became available.

From submission, gate wait/ready were 1.8/2.1 ms, preflight 2.4-347.0 ms and
operation confirmation 347.9 ms. For the actual last derived-ACK target,
scheduler snapshots began at 349.1 ms and its item started at 5,095.6 ms;
snapshots included both unfinished-bound and shared-permit saturation, without
observed lane, chain, global-permit or backoff blocking. These flags overlap and
their counts are not additive durations. Its owning GET ran 5,096.0-5,285.9 ms,
Rights PUT acknowledged at 5,378.7 ms, and the write permit was released at
5,378.9 ms. Its first poll started at 5,416.0 ms and decoded a current-grant /
stale-Rights sample at 5,708.7 ms. Its second poll started at 6,709.2 ms and
decoded a joint match at 6,762.4 ms; read-budget waits were 0.1 and 0 ms.
Continuation reacquisition was requested at 6,763.4 ms and the scheduler
actually granted it at 6,763.6 ms. Derived dispatch/ACK were 6,765.1/6,860.5 ms;
the receipt first reported that target observed at 7,914.0 ms. The observed
receipt follows the `publishImages` call in source, but this hook does not
timestamp that call itself or prove paint.

The other final-eight targets matter: five requested continuation permits at
5,409.6-5,410.6 ms and obtained them at 5,552.7-5,604.5 ms, approximately
143-194 ms later. Their first samples had current grants and stale Rights;
their next joint matches decoded at 5,396.0-5,396.6 ms. The other two latest
targets, like the last one, reacquired in under 1 ms. This contradicts any
general claim that post-match permit wait is always negligible, but does not
identify the cause of those particular waits. Scheduler, due/read, network and
service windows can overlap; do not sum them or subtract different targets'
maxima. The action made 27 successful app mgets / 407 IDs, 100 metadata reads
and one count; verifier reads are separate. Receipt finished at 7,976 ms and
full/owning checks returned at 8,853 ms. Hook overhead is unmeasured, and this
control trace is not a matched candidate timing.

**Current candidate same-target trace.** On the same 100-target cohort, a
separate diagnostic changed only the in-memory unfinished bound to 100; the
bound hook was requalified after installation. A disposable synthetic editor
also positively controlled source-mapped publication-call and return hooks
against the actual callback. All 100 Rights and derived writes acknowledged,
102/102 full/owning checks passed, no trips or known unknowns occurred, and
the guard restored. The trace covered all 100 starts, owning reads, joint
matches, derived ACKs, publication calls/returns and receipt observations;
all 17 poll/read-budget handoffs linked, with no overflow. The 200 predicate
samples comprised 100 current-grant/stale-Rights samples and 100 joint
matches. App work was 22 successful mgets / 497 IDs, 100 metadata reads and
one count; verifier reads are separate.

From submission, gate wait/ready were 1.7/1.9 ms, preflight 2.2-374.0 ms,
and operation confirmation 374.7 ms. The actual last derived-ACK target was
the same ordinal as in the control trace, but the Creator transition and
instrumentation differed. Its scheduler snapshots showed shared-permit
saturation but no unfinished-bound, lane, chain, global-permit or backoff
block; it started at 3,430.7 ms. Its owning GET ran 3,431.5-3,567.4 ms,
Rights ACK was 3,878.9 ms, and its permit was released at 3,879.2 ms. The
first poll began at 4,084.9 ms and decoded current grant / stale Rights at
4,423.6 ms; the second began at 5,424.1 ms and decoded a joint match at
5,484.3 ms. Read-budget waits were 0.1 ms each; continuation request/grant
were 5,484.4/5,484.7 ms, and derived dispatch/ACK 5,485.1/5,531.6 ms.
Publication call/return for that target were 6,679.4/6,680.0 ms and receipt
observation was 6,680.7 ms; the finished receipt was 6,742 ms. Publication
is a state update, not proof of paint. These intervals are not additive, nor
does a sampled miss establish the earliest possible match. Extra publication
hooks and logpoint overhead make this an attribution, not a speed comparison
with the preceding control; use the separately matched ABBA for timing.
All owned logpoints and the in-memory bound probe were removed afterward.

**Interactive follow-up, first order.** The same 100-member cohort and
positively re-controlled bound hook were used for idle / control overlap /
candidate overlap / idle. In both overlap arms the real Description control
committed on the tenth successful Rights acknowledgement, with 90 remaining
and ten writes outstanding. Description timings are commit-relative; Rights
timings are Rights-submit-relative. A distinct image was edited, not one of the
Rights recipients. Separate full/owning verification checked all 102 images,
including Copyright, originals, original Rights and the excluded control.

| Arm | Description first PUT / ACK | Description receipt | Rights last derived ACK / receipt | App mgets / IDs | Peak writes / requests |
| --- | ---: | ---: | ---: | ---: | ---: |
| Idle 1 | 137 / 683 ms | 2,291 ms | Not applicable | 5 / 5 | 1 / 1 |
| Control overlap | 457 / 615 ms | 3,150 ms | 8,481 / 9,628 ms | 39 / 420 | 20 / 22 |
| Candidate overlap | 818 / 2,130 ms | 3,853 ms | 5,954 / 6,700 ms | 24 / 447 | 21 / 23 |
| Idle 2 | 92 / 152 ms | 1,246 ms | Not applicable | 4 / 4 | 1 / 1 |

All four arms had exact expected writes, successful app reads, 102/102
full/owning checks, no trips or unknown writes and restored guards. The
candidate bound hook hit the actual action; the control made no mutation.
First-order candidate bulk finished earlier, while the unrelated Description
PUT started and acknowledged later. Idle variation and the single order mean
this does not establish a causal responsiveness regression. Frame callbacks,
scripted input and browser-outstanding peaks do not prove physical-input or
server-concurrency behavior.

**Reverse order.** The same recorder, exact target cohort, tenth-ACK trigger,
full/owning verifier and hook were used again in idle / candidate overlap /
control overlap / idle order. The hook was positively re-controlled after
reinstallation, matched the candidate action and was removed with its
logpoint after the final clean arm.

| Arm | Description first PUT / ACK | Description receipt | Rights last derived ACK / receipt | App mgets / IDs | Peak writes / requests |
| --- | ---: | ---: | ---: | ---: | ---: |
| Idle 3 | 89 / 143 ms | 1,260 ms | Not applicable | 4 / 4 | 1 / 1 |
| Candidate overlap | 502 / 682 ms | 3,301 ms | 6,242 / 7,848 ms | 21 / 461 | 20 / 22 |
| Control overlap | 466 / 573 ms | 1,204 ms | 6,552 / 8,175 ms | 38 / 441 | 20 / 22 |
| Idle 4 | 90 / 130 ms | 1,239 ms | Not applicable | 4 / 4 | 1 / 1 |

All four reverse arms passed 102/102 full/owning checks with exact writes,
no guard trips or known unknowns and clean guard restoration. In matching
Creator transitions, the candidate's Description PUT began 45 and 351 ms later
and acknowledged 67 and 1,557 ms later; its bulk derived ACK was 2,239 and
598 ms earlier. Candidate mgets requested 41 and six more IDs respectively.
The first idle ACK varied from 130 to 683 ms across the four idle arms, and
local handler/network work was not joined to the Description target here.
This supports a possible responsiveness cost worth isolating, not a quantified
causal regression or evidence that the candidate is ready to adopt. The next
discriminator is same-target prerequisite/handler attribution under the two
variants, with a declared acceptable latency and read-ID budget; also retain
Stop, session loss, uncertain outcomes and competing Rights actions.

## Edit Comparison: Evidence Map

This index brings existing local observations together; it does not establish
production performance or exhaustive correctness. Times are seconds from the
action, shown as **last acknowledgement / app signal**. A Kahuna batch event,
selection clear and Kupua receipt are different signals; Fetch headers and XHR
completion also differ. Independent checks happened after those signals unless
the linked study says otherwise. These are mostly single sequential pairs, not
balanced repeated benchmarks. Do not compare different workloads as one curve.

### Delete and Undelete

**Current Kupua correctness, 20 December (not timing):** the isolated
[lifecycle store suite](../../../../../src/stores/image-lifecycle-store.test.ts)
confirmed exact 500-target Undelete rollover with bounded writes and held
readback, as well as no continuation after session loss. Two
[browser cases](../../../../../e2e/local/grid-mutations.spec.ts) passed for
Delete markers, protected-image preservation, archived restoration and
restoring a deleted Upload duplicate. No new hosted timing: the available
local corpus did not provide the archived targets and protected control,
and the lifecycle recorder requires a Vite source module. The table below
is historical, including the later overlap observations.

| Targets | Action | Kahuna ACK / selection clear | Kupua ACK / selection clear | Evidence |
| ---: | --- | ---: | ---: | --- |
| 5 | Delete | 0.207 / by 4.420 | 0.514 / by 5.180 | Distinct cohorts; explicit deletion markers verified. |
| 5 | Undelete | 0.461 / 1.034 | 1.322 / 2.529 | Both restored and archived; checked fields preserved. |
| 10 | Delete | 0.300 / 0.869 | 0.551 / 1.696 | Distinct cohorts; explicit markers and protected control verified. |
| 10 | Undelete | 0.498 / 1.078 | 0.579 / 4.347 | Both restored and archived; checked fields preserved. |
| 100 | Delete | 1.573 / 2.345 | 3.851 / 5.387 | Same cohort, earlier serial lifecycle implementation. |
| 100 | Undelete | 4.101 / 4.802 | 5.858 / 7.487 | Same cohort, earlier serial lifecycle implementation. |
| 500 | Delete | 8.905 / 18.442 | 20.677 / 22.221 serial; 13.397 / 14.901 later overlap | Later Kupua result is a store receipt, not selection clear. |
| 500 | Undelete | 13.942 / 22.431 | 31.990 / 33.501 serial; 21.535 / 23.009 later overlap | Same limitation; Undelete also archives. |

The [5/10-target pairs](#soft-delete-five-image-local-pair-12-december) used
different target sets; the [100/500 serial pairs](#delete-and-undelete-same-cohort-scale-13-december)
used the same targets. The [later 500-target Kupua repeat](#shipped-source-shape-repeat-500-lifecycle-targets-14-december)
used the implemented overlap path, but exact historical membership and identical
observers were not established; Kahuna was not rerun. Checked final states and
the protected control were preserved, not every possible field or failure mode.

### Metadata Comparisons

**Current hosted follow-up:** see the [same-cohort label refresh](#study-label-matched-refresh-2026-12-20)
for 1/10/100/300 add and removal and the [committed Rights refresh](#study-hosted-rights-by-id-refresh-2026-12-20)
for 10/50/100. At 300, label app completion was 7.892/7.213 s Kahuna
versus 11.716/9.852 s Kupua (add/removal); the write-handler audit precludes
a clean lead. The current [measurement fixture](../../../../../e2e/measurement/mixed-edit-recorder.spec.ts#L1324)
also verified 500 Rights writes, 500 derived writes and 502 independent
checks, plus separate 101-target rollover and lost-derived cases, on synthetic
transport. That is a correctness result, not a live latency comparison.

| Edit / targets | Kahuna ACK / app signal | Kupua ACK / app signal | Evidence and limitation |
| --- | ---: | ---: | --- |
| Description overwrite / 1 | 0.140 / 0.697 | 0.212 / 1.361 | [Singleton pair](#settled-singleton-description-13-december); distinct targets, one pair. |
| Credit overwrite / 100 | 3.277 / 12.841 | 5.454 / 6.573 | [Earlier Upload-arrow comparison](#r018r019-settled-100-image-credit-comparison-19-november); Kahuna's second value is all-target native reads, not a batch event; cohorts and recipients differ. |
| Label add / 1 | 0.173 / 0.716 | 0.112 / 0.748 | [Clean singleton pair](#small-label-add-ten-target-pilot-13-december). |
| Label add / 10 | 0.397 / 0.944 | 0.477 / 1.988 | [Scale series](#label-add-scale-1162-image-corpus-12-december); separate pilot also showed a gap. |
| Label add / 100 | 2.667 / 3.316 | 2.611 / 4.331 | Same scale series. |
| Label add / 300 | 5.972 / 6.640 | 6.042 / 6.901 | Same scale series. |
| Label add / 500 | 8.397 / 9.926 | 10.704 / 11.910 | Same scale series. |
| Label add / 1,000 | 17.560 / 24.386 | 19.714 / 21.317 | Same scale series. |
| Label add / 1,500 | 34.309 / 50.528 | 34.266 / 35.503 | [Different corpus](#label-add-1500-targets-12-december). |
| Rights creator / 100 | 5.483 / 6.046; 4.455 / 5.018 | 8.128 / 9.337; 7.591 / 8.763 | [Same-category bracket](#rights-parity-local-comparison-12-december); ACK is the final derived POST, two arms each. |
| Library add / 10 | 0.235 / 0.954 | 0.388 / 1.939 | [Library pairs](#library-add-and-remove-1510-image-corpus). |
| Library remove / 10 | 0.212 / 1.135 | 0.451 / 1.517 | Same study. |
| Library add / 100 | 24.543 / 30.437 | 3.091 / 4.443 | Same study; Kahuna refresh amplification is a measured contributor. |
| Library remove / 100 | 27.556 / 30.702 | 2.679 / 4.465 | Same study. |

The studies verified the requested values and the preservation checks stated in
each source, but these cells do not mean every raw field, failure and concurrent
edit was checked. The 100-Rights bracket additionally used the same post-signal
independent check, returning at 7.409/6.253 s for Kahuna and 9.726/9.124 s for
Kupua; those checks include sampling and retry time. Its derived POST is not an
ordinary scalar metadata PUT. Selection setup and comparison targets vary.

### Operation Families and Gaps

| Family | Execution boundary and distinguishing behavior | Existing evidence / decision-relevant gap |
| --- | --- | --- |
| Text, date, Location and pill metadata | Shared metadata editor; ordinary edits merge and replace metadata. Subjects are ordered; date and Location have distinct matching/merge semantics. | Singleton Description and earlier bulk Credit above; command and overlap fixtures exist. Do not assume this proves every append, removal or concurrent edit. |
| Labels | Shared editor, distinct add/remove/list commands and membership predicates. | Add has singleton and scale comparisons above. Remove and partial outcomes have different paths; an equivalent current paired timing is not established here. |
| Rights | Shared editor, Rights write, indexed Rights/grant observation and separate derived metadata write. | The [confirmation-path bracket](#rights-confirmation-path-local-bracket-18-december) and [phase attribution](#rights-phase-attribution-13-december) identify a gap; earlier accelerated polling exceeded its read budget. |
| Library | Shared editor, distinct archive command and archive-state predicate. | Both directions and 10/100 targets above; Kahuna's selection-wide lease refresh is a separate cost, not a shared scheduler result. |
| Collection membership | Shared editor, separate collection service and membership/filing-date checks. | [Local add/remove and cross-client read](#collections-local-membership-and-tree-witness-12-december); [earlier 100/200-target Kupua pressure](#local-collection-membership-pressure-24-november), including one unknown outcome. No matched Kahuna timing in these witnesses. |
| Leases | Shared editor, separate lease service with add/remove/replace and lease-set checks. | [Cross-client replacement and removal](#leases-cross-client-replacement-witness-12-december); no matched speed comparison in that witness. |
| Photoshoot | Shared editor, separate command and matching predicate. | Existing command tests and legacy inventory; set/clear and sibling effects need separate characterization. |
| Delete / Undelete | Separate lifecycle owner with bounded writes and overlapping grouped verification; shares image freshness and authorization boundaries, not the metadata queue. | Table above; preserve deletion markers, protected targets, restore/archive behavior and uncertainty. |
| Manual crop / Full frame | Separate single-crop and batch owners, using crop service and distinct observation/recovery. | [Cross-client crop](#manual-crop-cross-client-local-witness-12-december), [refusal and Full frame](#manual-crop-controlled-refusal-and-activity-12-december); no matched speed result there. |
| Collection tree administration | Separate administrative command and Browse reread, not collection membership execution. | [Create/delete witness](#collections-local-membership-and-tree-witness-12-december); no matched speed comparison there. |

The shared metadata coordinator does not make all edit types one operation:
commands, eligibility, services, conflicts and confirmation predicates differ.
See the [mutation architecture](../../../00%20Architecture%20and%20philosophy/mutation-architecture.md).
For a concrete correctness-first code investigation, [KUP-060](../../../bug-backlog.md#kup-060)
still records an unresolved cause for previously excluded overlapping edits,
despite later successful runs and a deterministic repair of one interleaving.
Do not assume the recorded failure persists or change scheduling without a
reachable counterexample and focused verification.

## Rights Read Opportunity: Controlled Counterfactuals, 18 December

An isolated Chromium fixture imported the real Rights readback observer and
intercepted its served module only inside the fixture. It changed no app source
or service policy. Each timed result is one controlled browser-clock run, not a
live save or independently verified user-visible completion. The grouped read
fixture used an existing due request at about 400 ms to carry up to eight pending
targets whose optional read was due by 1,000 ms. It did not extend that request's
existing deadline. These are deliberately favorable phase arrangements, not a
replay of the recorded live request sequence.

| Controlled case | Current observer | Spend optional check early | Early opportunity, retain retry |
| --- | ---: | ---: | ---: |
| Early-ready target match | 1,002 ms | 402 ms | 402 ms |
| Later-visible target match | 1,002 ms | 3,334 ms | 1,000 ms |
| Temporarily unavailable grant match | 1,002 ms | 3,334 ms | 1,000 ms |
| Grouped calls / requested IDs | 3 / 7 | 3 / 9 | 3 / 9 |

Spending the existing optional check early fails the agreed no-material-delay
gate: a miss at the earlier opportunity consumes the original check and sends
the two targets to the later fallback. Retaining the original retry after a miss
avoids that delay in this fixture, but can spend additional IDs. The same
interceptor limited this synthetic action to eight opportunistic IDs; the real
observer is shared by a tab, so an action-scoped or concurrent-action budget is
not implemented or validated by this fixture.

In two 100-target schedules, 91 targets matched on the first read, eight were
pending, and one host target entered at about 400 ms. When all eight became
ready before that host read, the current / retained-retry observers matched all
100 at 1,005 / 404 ms with 3 / 2 calls and 108 / 108 requested IDs. With two of
the eight still stale until after the host read, both matched all 100 at 1,002 ms,
with 3 / 3 calls and 108 / 110 IDs. This is observer settlement only: no Rights
PUT, derived POST, receipt, network transfer, service work or paint was modeled.
The fixture's read-failure control retained the original retry and its synthetic
session-halt control resolved both pending observations false. It did not cover
Stop, a lost derived response, concurrent actions or an actual session failure.

Three focused measurement cases passed in 3.5 seconds, and E2E typechecking
passed. The first fixture run failed because it asserted exact milliseconds
despite 1-6 ms of browser-clock scheduling variation; bounded timing assertions
then passed without changing read membership or expected ordering. The proposed
live diagnostic and matched 3/100-target brackets were not run: the previously
open local Vite origin returned HTTP 502 and had no port-3000 listener; hosted
Search returned an unusable redirect to the browser fetch. A separate local API
read returned HTTP 200 for a synthetic absent ID, which does not establish that
the app or full editing path is ready. No live mutations were sent in this task.

**Decision:** reject the no-extra-work substitution. The retained-retry variant
is a bounded diagnostic lead, not a selected policy or evidence of a live win.
After the operator restores an authenticated local app, check actual command
grants, original due times and pending-tail membership with one bounded grouped
shadow before attempting a candidate bracket. A credible implementation must
also define budget ownership across overlapping actions and preserve Stop,
session loss, unknown outcomes and the existing deadline. Do not infer production
service cost from fixture request counts.

**Local follow-up after restart.** The operator restarted the apps. Foreground
Vite reported media-api/local mode and `ApiDataSource`; the served Rights observer
source matched the checkout. The restarted Grid JVM had loopback Elasticsearch
connections and other TCP connections whose destinations were not attributed.
Browser connection fencing and positively controlled fetch/XHR guards restricted
mutations to the verified 100-image local cohort and exact synthetic values.
Each of two Creator transitions sent 100 Rights PUTs and 100 derived POSTs, all
HTTP 200; both receipts observed 100 with zero exclusions. Immediate independent
mgets confirmed exact raw Rights, raw/effective Byline, Credit and Image Type,
checked unrelated fields and an unchanged control. Copyright was not checked.
No mutation was replayed, and guards, logpoints and the disposable tab were removed.

At an existing due Rights read, a source-mapped observer selected at most eight
other same-action waiters after a previous miss, with their optional due time at
most 600 ms away and no later timeout than the host read. One independent mget
checked their actual captured command grants and exact Rights fingerprints; it
did not feed the app. In the first transition the trigger required at least 90
Rights acknowledgements: all eight matched, 278 ms before their actual app
matching predicates, but none was among the last eight derived acknowledgements.
In the second the trigger required all 100 acknowledgements: all five eligible
targets matched, 77 ms before the app predicates, again with none among the
last eight. The separate shadow budgets were one request / eight IDs and one
request / five IDs. App mgets, excluding shadow and verification, were 27 / 429
IDs and 21 / 418 IDs. Logpoints and the additional read can affect timing; this
is one sampled opportunity per transition, not an exhaustive search or a
matched candidate benchmark.

**Follow-up decision:** neither sampled opportunity met the proposed material
completion-tail gate. Do not run the candidate timing bracket or select an added
read policy on these observations. The earlier hosted H3 tail lead remains a
different, less tightly grant-attributed sample; these two Vite samples do not
disprove all opportunities or establish production capacity.

## Rights Confirmation Path: Local Bracket, 18 December

On the restarted disposable local Grid, the same 100 unique images were first
given equivalent Publisher Photography Rights. The timed real-form Creator
changes then ran Kahuna / hosted Kupua / hosted Kupua / Kahuna, alternating two
synthetic values. The hosted bundle served to the browser matched the local
generated artifact; its build provenance was not independently established.
Local service names resolved to loopback, the Grid JVM had loopback Elasticsearch
connections, and browser connection fences allowed only local origins. Existing
non-loopback JVM HTTPS sockets were not attributed. Per-arm guards positively
controlled fetch and XHR refusals and limited writes to the exact cohort and
synthetic Rights. Each timed arm had 100 successful Rights PUTs and 100
successful derived POSTs, no duplicate attempts, guard trips or pending writes.

Times are milliseconds from Save unless otherwise specified. The final eight are
the targets with the latest derived acknowledgements in each arm. Kahuna's app
signal is its batch-complete event; Kupua's is its observed receipt. They are
not equivalent completion guarantees. ACK-to-match and match-to-derived values
are per-target medians; p90 and maximum use the nearest-rank convention.

| Arm | All ACK-to-match median / p90 / max | Final-eight ACK-to-match median / max | Final-eight match-to-derived median / max | Last Rights ACK / derived ACK / app signal |
| --- | ---: | ---: | ---: | ---: |
| Kahuna K1 | 596 / 668 / 1,112 | 572 / 582 | 44 / 78 | 4,026 / 4,761 / 5,326 |
| Hosted H1 | 1,108 / 3,394 / 3,417 | 3,377 / 3,396 | 1 / 1 | 5,602 / 9,064 / 10,135 |
| Hosted H2 | 1,086 / 3,385 / 3,420 | 3,386 / 3,393 | 1 / 1 | 3,915 / 6,825 / 7,930 |
| Kahuna K2 | 599 / 650 / 1,172 | 577 / 637 | 75 / 166 | 4,530 / 5,258 / 5,838 |

For H1/H2, match is the actual hosted Rights fingerprint and current edit-grant
predicate. For K2, a source-mapped logpoint captured the actual Kahuna
`matches` equality callback for all 100 Rights resources; the earliest matching
singleton GET was 0-1 ms earlier at p90. K1's matching singleton GET is a
proxy: its caller was not independently identified. H1/H2 captured 136/123
app mgets requesting 436/443 IDs, including other app mgets. K1 captured 608
target singleton GETs; K2's GET count was not retained. These browser counts
are not server concurrency or capacity measurements.

Independent mgets checked exact raw Rights, raw/effective Byline, Credit and
Image Type, selected unrelated fields and an untouched control. H1/H2 and K1
passed all 100; K1's read began 41 seconds after Save because of controller
handoff and is not comparable latency evidence. K2's immediate event-triggered
read returned 100 correct Rights but four old raw/effective Bylines, all on
the last four derived writes, despite their HTTP 200 responses. The read took
469 ms; a later independent read returned all 100 correct. Parent and child
browser clocks had a measured 67 ms offset, so their absolute offsets were not
combined. Copyright and every possible unrelated field were not checked.

One additional Kahuna transition, K3, had 100 successful Rights and derived
writes and 100 actual confirmation callbacks. Its immediate event-triggered
independent read found all 100 exact and checked preservation; a second full
read also passed. K3 captured 600 target singleton GETs. Thus the four stale
Bylines in K2 were transient in this local observation and did not recur in K3;
this does not establish a maximum visibility delay or a persistent lost edit.
No completed write was replayed.

One subsequent hosted transition, H3, added a bounded read-only shadow sample
while the real operation was pending. At 5,365 ms, about 600 ms after the last
Rights ACK, it requested eight still-unmatched targets simultaneously using
eight singleton GETs and one eight-ID mget: nine extra requests and 16 requested
IDs. All singletons had exact raw Rights and the pre-save baseline edit link;
the mget had both for six, and did not for two. The reason for the latter
disagreement was not isolated. The six mget matches included six of the final
eight derived ACK targets, and the batched response decoded 539-1,221 ms
(median 1,047 ms) before their actual app matching predicates. The shadow did
not feed app state; its baseline-grant comparison is not proof of the app's
captured command grant at that instant. H3 completed with 100/100 observed, no
exclusions, and the same independent correctness and preservation checks.
App mgets totalled 132 requests / 428 IDs, excluding the shadow and verifier.

**Decision:** the local bracket supports a real confirmation-timing difference,
and H3 gives a concrete opportunity for an earlier *grouped* observation on
some completion-tail targets. It does not establish that an added read improves
end-to-end time economically: the earlier [100-image tail sample](#100-image-rights-tail-attribution-14-december)
found little tail advantage, and this shadow itself adds load. A next candidate
should test one budgeted grouped opportunity against the existing policy with
matched correctness, request/ID and interactive-latency measurements. Preserve
the Rights fingerprint, current grant, derived-field observation and unknown
outcome handling. Do not add per-image polling, increase permits, or bypass
confirmation on this evidence. These sequential local observations do not
establish production capacity or universal performance.

## Hosted Upload Comparison, 17–18 December

**20 December, new live pair on disposable local Grid.** Current hosted
Kupua (`index-BudiwhIy.js`, `byIdMax=50`) ran first, then Kahuna. Ten
captionless synthetic 768 x 512 JPEGs per arm, 661,766 bytes per app. The
pairs had identical decoded pixels and byte sizes; only equal-length JPEG
comments differed in the files. All 20 hashes were distinct and fresh.
These files are smaller than the historical ten-file workload below; do
not use the two series as a before/after comparison.

| App | Last storage ACK | Last status response | Last filename PUT ACK | App signal | Status GETs | Verified indexed Descriptions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Current hosted Kupua | 1.306 s | 8.023 s | 8.204 s | 8.721 s | 32 | 10/10 |
| Kahuna | 0.415 s | 5.751 s | 5.863 s | 5.809 s | 62 | 10/10 |

Both arms passed source size and MIME, effective and raw filename
Description, unrelated override, untouched JPEG control, and guard cleanup
checks. The app signals differ; Kahuna's jobs counter completed before its
last filename PUT. Local metadata-editor logs accounted for every filename
write. Kupua had two handlers over 300 ms (max 1,861 ms); Kahuna had none
(max 61 ms). The measured filename gap does not isolate a client delay.
This qualifies the fresh-input method at ten, not a repeatable speed ranking
or larger-file throughput. The guarded hosted and Kahuna upload fixtures
also passed. The reusable comparator is bounded to 60 files; qualify a
100-file extension separately before admitting that arm.

On an initially empty disposable local Grid, hosted Kupua and Kahuna uploaded
paired fresh-hash JPEGs. The same 20 and then 100 source images were copied
with distinct synthetic comments and equal-length filenames. The 20-image
pair matched after metadata removal; all 240 staged files had distinct hashes.
The 100-file copies had equal byte totals. The input files had no detected
embedded Description, so every upload required a filename follow-up. Vite
served the staged copies into page memory before the actual file-input change;
native picker and cold file I/O were excluded.

Hosted Kupua's loaded JavaScript matched its local artifact; the artifact's
timestamp followed the latest source commit, but its build provenance was not
independently established. Both apps used the same local API, loader and
metadata services; the Grid JVM was connected to loopback Elasticsearch.
Each foreground arm used a guarded real input change, with exact staged hashes,
local signed storage capabilities and one attempt per mutation. Before each
arm, its IDs were absent from indexed mget and loader status; a known uploaded
image was a positive mget control for the 100-image pair. The operator restarted
local nginx between the 20- and 100-file pairs. The index and rendered upload
history grew between arms; order was Kupua then Kahuna in each pair.

| Files / bytes per app | App | Last storage ACK | Last observed COMPLETED | Last filename PUT ACK | App completion | Status GETs | Exact indexed Descriptions |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 / 589,892 | Hosted Kupua | 2.395 / 0.282 s | 14.416 / 6.806 s | 14.823 / 7.134 s | 15.893 / 7.663 s | 8 / 6 | 2/2 both |
| 2 / 589,892 | Kahuna | 1.819 / 0.209 s | 14.313 / 5.687 s | 15.280 / 6.806 s | 14.433 / 6.451 s | 21 / 6 | 2/2 both |
| 5 / 1,063,141 | Hosted Kupua | 0.660 / 0.598 s | 2.801 / 2.859 s | 2.981 / 3.044 s | 3.916 / 4.304 s | 10 / 10 | 5/5 both |
| 5 / 1,063,141 | Kahuna | 0.241 / 0.228 s | 3.179 / 2.416 s | 3.279 / 3.618 s | 3.220 / 3.036 s | 15 / 12 | 5/5 both |
| 10 / 2,253,844 | Hosted Kupua | 1.119 / 1.163 s | 3.606 / 3.552 s | 5.532 / 5.835 s | 6.933 / 6.437 s | 20 / 20 | 10/10 both |
| 10 / 2,253,844 | Kahuna | 0.391 / 0.408 s | 3.305 / 3.554 s | 3.664 / 3.825 s | 3.501 / 3.726 s | 29 / 31 | 10/10 both |
| 15 / 3,506,246 | Hosted Kupua | 1.408 / 1.517 s | 6.493 / 4.498 s | 6.662 / 6.740 s | 8.045 / 7.306 s | 33 / 30 | 15/15 both |
| 15 / 3,506,246 | Kahuna | 1.694 / 0.499 s | 5.778 / 5.345 s | 5.900 / 5.474 s | 5.863 / 5.452 s | 56 / 46 | 15/15 both |
| 20 / 4,369,994 | Hosted Kupua | 1.736 / 1.595 s | 7.434 / 7.153 s | 9.911 / 7.446 s | 10.766 / 8.587 s | 51 / 46 | 20/20 both |
| 20 / 4,369,994 | Kahuna | 1.345 / 1.366 s | 7.199 / 6.559 s | 8.025 / 6.748 s | 7.351 / 6.706 s | 106 / 80 | 20/20 both |
| 40 / 8,585,870 | Hosted Kupua | 3.662 / 3.847 s | 13.192 / 13.370 s | 15.485 / 13.564 s | 16.515 / 14.414 s | 129 / 119 | 40/40 both |
| 40 / 8,585,870 | Kahuna | 2.154 / 2.337 s | 15.376 / 14.272 s | 15.582 / 15.237 s | 15.569 / 14.819 s | 303 / 276 | 40/40 both |
| 60 / 14,401,748 | Hosted Kupua | 6.034 / 5.425 s | 20.889 / 20.055 s | 21.056 / 20.230 s | 21.783 / 21.331 s | 195 / 190 | 60/60 both |
| 60 / 14,401,748 | Kahuna | 2.906 / 3.266 s | 21.165 / 20.394 s | 22.805 / 22.694 s | 22.098 / 21.869 s | 342 / 322 | 60/60 both |
| 100 / 27,686,244 | Hosted Kupua | 10.429 s | 31.292 s | 31.495 s | 32.557 s | 328 | 100/100 |
| 100 / 27,686,244 | Kahuna | 2.761 s | 33.744 s | 36.796 s | 36.088 s | 674 | 100/100 |

The 2/5/10/15/20/40/60 rows are two runs per app, shown first / second; 100
remains an earlier single observation. The repeated runs used the first N of
one 60-image captionless source set, with fresh hashes in every arm and equal
bytes within each size. Each size used Kupua/Kahuna/Kahuna/Kupua order,
reversed at 5, 15 and 60. The index started at 5,000 for the original repeated
sizes and grew by 528; the 20-file repeat started at 5,528 and ended at 5,608.
Retained upload histories also grew, so these are not a fixed-corpus series.
No editing was manually performed during these small-file runs.

The new 20-file arms used the reviewed upload comparator, with its browser
connection fence and additional response parsing; they are not identical
instrumentation to the other rows. All 80 files had distinct hashes, matching
per-image byte sizes and metadata-stripped content, with no detected captions.
Every arm independently verified all effective and raw filename Descriptions,
source sizes and MIME types, and an unchanged control. Each first read matched;
reads began 9.977–17.716 seconds after submission under operator control, so
their timing is not a matched measurement of index visibility. Guard controls
and cleanup passed. The 20-file status values are the latest recorded COMPLETED
responses, not necessarily the first per image: the instrument did not retain
the per-image timings needed to distinguish duplicate completed responses.
Other rows report the last first-observed COMPLETED. Earlier single 20-file observations, whose app-completion
signals were not captured, had last Description acknowledgements of 8.309 seconds
for Kupua and 6.761 seconds for Kahuna; they are not included in the new row.

Times start at the synthetic input change. Kupua's captured completion is the
Activity label after its follow-ups; Kahuna's is the current job controller's
remaining count reaching zero, which does not await filename writes. Fetch
acknowledgements are response headers, while Kahuna's XHR uses its completed
response. Independent mgets ran after the application signals and writes; apart
from the 20-file repeat above, they verified effective Descriptions, not raw
overrides or every unrelated field.
Every arm made exactly one successful storage PUT, queue notification and
filename metadata PUT per file; all guard controls and cleanup checks passed,
with no blocked or pending writes. This run's queued notifications returned
200, unlike older local GRID-024 observations.

For the repeated rows, the 2-file first Kahuna read matched 1/2 before a later
read matched both; exact recheck times were not captured for that arm. Other
initial Kahuna readbacks matched 1/2, 14/15, 39/40 and 35/40 in four arms and
matched all on bounded 500 ms rechecks. Each other repeated-row initial read
matched every Description. These independent reads started after app settlement
and filename acknowledgements; they do not timestamp index transitions.

**Interpretation:** this is an upload-plus-automatic-Description curve, not a
standalone edit benchmark or a universal crossover. At 10 and 15 files, both
Kupua last-Description acknowledgements followed both Kahuna values; at 40
the ranges overlap, and at 60 both Kupua values precede both Kahuna values.
Both Kupua five-file values also precede both Kahuna values; the two-file
first pair was much slower for both apps. Metadata-editor logged one 4.161 s
handler in that first Kupua arm,
consistent with the previously characterized local stall; do not subtract it
as an exact correction. At ten files, the last app-observed COMPLETED statuses
were close (Kupua 3.552–3.606 s, Kahuna 3.305–3.554 s), while final Description
ACKs were 5.532–5.835 versus 3.664–3.825 s. That identifies a post-status lead
for investigation, not its cause: indexing, client scheduling and service work
overlap. At 20 files, the respective first and second Kupua Description ACKs
were later than Kahuna's, but the ranges overlap and two observations per app
do not establish a general crossover. The [settled singleton Description](#settled-singleton-description-13-december)
and [small Label Add](#small-label-add-ten-target-pilot-13-december) results
measure different standalone edits and do not establish a general edit-size
threshold. Do not remove freshness checks or raise write/poll rates from this graph.

During the 100-file app-completion windows, Kupua/Kahuna respectively recorded
0/186 frame callback gaps over 100 ms (maximum 50/742 ms) and 0/57 long tasks
over 50 ms (maximum below 50/517 ms). The windows end at different app signals,
and Kahuna rendered its full jobs list while Kupua used virtualized Form. These
are instrumented callbacks, not physical input or paint measurements.

In timestamp-bounded local logs for the 100-file windows, loader recorded
100/1 successful prepare POSTs, 100/100 queued POSTs and 328/674 status GETs
for Kupua/Kahuna. Metadata-editor recorded 100 successful filename PUTs each,
with median/p95/max server spans 34/62/82 ms and 28/46/80 ms respectively.
One loader and one media-api ERROR header occurred in the Kahuna window; their
causes were not attributed. API logs also contain other reads and 404s with
multiple possible callers. These are single sequential local observations,
not a production capacity result or proof of a particular bottleneck. Larger,
mixed-format and editing-during-upload comparisons remain outstanding.

### 500 Files With an Overlapping Credit Edit

Hosted Kupua uploaded 500 fresh-hash JPEGs totaling 141,719,271 bytes, with
one scripted Credit edit in the actual Upload Form. The target's automatic
filename Description PUT had acknowledged before the Credit input was changed
and blurred at 4.651 s; 43 storage transfers had acknowledged at that point.
The Credit PUT returned 200 at 4.790 s. All 500 storage PUTs, queue notifications
and filename Description PUTs returned 200; their last acknowledgements were
50.075, 50.096 and 148.788 s. The last app-observed COMPLETED status was at
146.530 s and Activity reported completion at 149.830 s. There were 1,751 status
GETs. Independent chunked mgets after settlement matched all 500 effective
Descriptions and the intended target Credit. Raw overrides and other fields
were not compared. The foreground callback sampler recorded no gaps over 50 ms
and one long task over 50 ms (52 ms); this is not physical input or paint.
The local guard passed its controls, blocked no requests and was removed.

The matching Kahuna arm is **invalid**: the scripted Credit change reached the
guard at 6.975 s, with 81 storage acknowledgements, but its metadata payload did
not meet the guard's allowed shape. The guard refused the manual write and later
writes, so this is not evidence of a Kahuna failure or valid speed comparison.
All 500 storage PUTs had already been dispatched and ultimately returned 200;
81 queued notifications and one filename PUT had passed when the refusal was
first observed. The denied body was not retained, so its mismatch cannot be
diagnosed retrospectively. At 108 s, an independent mget returned 399 images
and found one Description. With no captured writes in flight, the tab was closed
with its guard still installed, preventing late unguarded follow-ups. A later
read returned all 500 images, still with only that one Description. The
missing follow-ups were caused by this guard intervention; no writes were replayed.

**Fresh Kahuna comparison.** A different 500-file cohort used the same sources,
equal byte total and distinct hashes. The guard accepted one targeted Credit
replacement even if it omitted Description, so the outcome could be observed.
After that target's filename PUT acknowledged, a scripted input and blur changed
its Credit at 7.906 s, when 131 storage PUTs had acknowledged; the Credit PUT
acknowledged at 8.631 s. Each of the 500 storage PUTs, queued notifications and
filename Description PUTs returned 200 exactly once, as did the single Credit
PUT. Last storage, first-observed COMPLETED and filename acknowledgements were
15.694, 202.008 and 554.797 s. Kahuna's controller reached 500 uploaded at
533.727 s, before the last filename acknowledgement, with no reported job errors.
It made 2,176 successful status GETs. No guard trips or pending writes remained.

Independent mget returned all 500 but matched only 499 expected Descriptions.
The mismatch was the manually edited target: its effective Description was
absent and its Credit matched. A separate owning-metadata read returned only
Credit, confirming that Description was absent from the stored override too.
The target's original filename PUT and later Credit PUT both acknowledged;
the recorder did not retain the latter body, so the exact construction of that
replacement is not directly observed. This is [KAH-003](../../../bug-backlog.md#kah-003),
not a valid all-correct completion-time win. No write was replayed or repaired.

Kahuna's app-completion-window sampler observed 1,338 frame gaps over 100 ms
(maximum 15.208 s) and 868 long tasks over 50 ms (maximum 512 ms). The driver
scanned the current 500 jobs during its frame callback; its overhead is included.
Kupua's corresponding sampler had different app instrumentation and its window
ended at a different completion contract. The sequential arms used different
index sizes and the earlier guard-aborted cohort was still being indexed before
the fresh Kahuna arm. These are local observations, not matched capacity or
physical-input evidence. In the respective captured windows, loader access logs
recorded 500/1 prepare POSTs, 500/500 queue POSTs and 1,751/2,176 status GETs;
metadata-editor recorded 501 successful PUTs in each arm, median/p95/max server
spans 34/63/254 ms and 31/89/245 ms. Loader logged three ERROR headers in each
window and media-api one in the Kahuna window; causes were not attributed.

### Seven Large Mixed-Format Files

After the operator raised the local upload limit and restarted nginx, Kahuna
then hosted Kupua uploaded distinct variants of the same seven captionless
files: five JPEGs, one TIFF and one PNG, 123,680,392 bytes per arm. Three
files exceeded 20 MB. ExifTool added distinct synthetic XMP labels; native
picker and cold disk I/O were excluded. All identities were absent from mget
and loader before their arm. Both apps used real input-change handlers and
local-only guarded writes, and both independently returned all seven expected
effective and raw filename Descriptions, source dimensions and source byte sizes.

| Boundary | Kahuna | Hosted Kupua |
| --- | ---: | ---: |
| Last storage PUT ACK | 4.305 s | 2.887 s |
| Last first-observed COMPLETED | 23.991 s | 23.065 s |
| Last filename PUT ACK | 24.155 s | 23.245 s |
| App completion | 24.062 s | Not captured |
| Successful status GETs | 81 | 58 |

Both arms made seven successful transfers, queue notifications and filename
PUTs; guard controls and cleanup passed. Kahuna's completion is its seven-job
remaining count, not its last metadata write. Kupua's Activity observer missed
the progress transition; its later label showed 627 just uploaded, but that
does not supply a completion time. The apps retained different preceding
upload histories and the index grew between arms. In their respective timed
windows, loader logs confirmed one versus seven prepare POSTs, seven queued
POSTs and 81 versus 58 status GETs. Metadata PUT server median/p95/max was
45/52/52 ms versus 39/50/50 ms. One loader ERROR header in Kupua's window
was not attributed. These are individual local observations, not evidence of
a repeatable speed difference or a shared-service capacity result.

### Local Corpus Replenishment

To prepare the index for later editing, hosted Kupua submitted two further
1,623-file JPEG batches, each 453,599,840 bytes, from fresh-hash variants of
the small source images. These were corpus-building runs, not matched Kahuna
comparisons. All 3,246 storage PUTs, queued notifications and filename
Description PUTs returned 200 exactly once. The last storage acknowledgements
were at 176.969 and 182.505 s; the last filename acknowledgements were at
509.050 and 498.659 s. Independent chunked mgets after settlement returned all
3,246 and matched all effective Descriptions. Raw overrides and unrelated fields
were not exhaustively checked. Activity completion times were not captured;
both guard controls and cleanup checks passed.

The default local Search count rose from 1,754 to exactly 5,000. Of those,
499 images from the invalid guarded Kahuna arm lack their intended automatic
Descriptions because the guard stopped those writes, and the KAH-003 target
lost its Description in the separate valid arm. None of those writes was
replayed. The corpus is disposable and useful for further editing, but these
500 Description outcomes must not be mistaken for a clean upload baseline.

## Full-Corpus Label Progress Without Concurrent Verification, 15 December

The now-retired UI recorder selected
3,910 of 3,911 disposable local Grid images with the rendered checkbox and
Shift-click controls and used the visible Add Label button. Each arm used a
fresh label on the same targets and retained the untouched control. A save-entry
logpoint selected and reported the mode; the transport guard required that
confirmation, exact payloads and one send per target. No independent verification
requests ran before the app receipt finished. All 3,910 labels, checked unrelated
fields and the control matched on the post-save sweep in every arm.

| Arm | Last write ACK | App receipt | Receipt publications | Post-receipt readback | Scroll gaps over 50 ms / max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Off | 147.454 s | 149.322 s | 8,025 | 14.423 s | 22 / 258 ms |
| On | 155.740 s | 157.483 s | 6,399 | 13.414 s | 21 / 250 ms |
| On | 164.810 s | 166.259 s | 6,446 | 12.492 s | 21 / 218 ms |
| Off | 163.823 s | 165.648 s | 8,023 | 14.911 s | 22 / 367 ms |

Times through receipt start at the UI commit. Readback is separately timed;
it confirms the result, not the index publication time. The six-second
scripted scroll travelled 2,924-2,998 px. Peak outstanding label writes were
20 in each arm. Batching removed about 20% of published receipt arrays but
did not make the last acknowledgement or verified app receipt earlier in
either adjacent comparison. Frame-gap counts were effectively the same.

In each timed window, metadata-editor logs accounted for 3,910 owning GETs
and 3,910 label POSTs, all HTTP 200. Label POST medians were 72/72/74/72 ms,
p99s 3.70/3.80/4.17/4.07 s, and 101/101/108/108 requests took at least 3 s.
Media-api logged 172/175/175/175 successful mgets with p95s of
645/732/814/649 ms; these are timed-window counts, not uniquely tagged calls.
The multi-second handler tails are consistent with the previously documented
[local stall](../../../bug-backlog.md#grid-035), but the access logs do not isolate the
cause or establish production saturation. Handler times and browser work
can overlap and should not be added as a wall-clock decomposition.

**Earlier controls:** a 3,910-target UI bracket with concurrent verification
gave receipt times 137.224/144.579/157.877/157.330 s (off/on/on/off), with exact
verification in every arm. A separate 50-target mode check proved the live
switch controlled the production branch: off entered the scheduling path zero
times and published 106 receipts; on entered it 52 times and published 83.
That check used a scheduler logpoint and is not latency evidence. All
instrumentation was removed and the browser reloaded after each bracket.

**Decision recommendation:** the browser-work reduction is real, but there
is no repeatable live save or browsing benefit in these workloads. Separate
the validated correctness repairs from a default-on performance commit. The
synthetic 5,000-target speedup remains valid only in its controlled topology.
No product policy was changed or committed in this experiment.

### Offline handler reconstruction

Using the retained local access logs, estimate handler start as the logged
completion timestamp minus the request duration. The four UTC windows below
run from UI commit to receipt on 15 December. Each matched 3,910 distinct
owning GET/label POST pairs, all HTTP 200, with neither route crossing the
window boundaries. The last server POST completion was 2-4 ms before the
browser's last ACK in every arm. Thrall's rotated and active segments were
adjacent with no overlap in this window. No new requests were made.

| Arm | UTC window | Slow POST clusters | Any slow POST active | Six slow POSTs active | Neither GET nor POST active, gaps of at least 100 ms | Last ACK to receipt |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| A off | 02:43:08.935 to 02:45:38.257 | 17 | 62.919 s | 54.327 s | 0.727 s | 1.868 s |
| B on | 02:46:07.381 to 02:48:44.864 | 17 | 66.792 s | 57.487 s | 0.715 s | 1.743 s |
| C on | 02:49:13.223 to 02:51:59.482 | 18 | 73.361 s | 65.473 s | 0.575 s | 1.449 s |
| D off | 02:52:24.215 to 02:55:09.864 | 18 | 76.374 s | 70.339 s | 2.451 s | 1.825 s |

Slow means at least 3 s; a cluster is a contiguous union of slow handler
intervals. Median spacing between cluster starts was 8.5-8.9 s. The inferred
peak was six combined owning GET/POST handlers in every arm, distinct from
20 browser-outstanding writes. POSTs under 3 s completed at 0.5-0.7/s during
clusters versus 40.5-43.7/s outside; owning GETs and timed-window mgets still
completed during clusters. Thrall processed 108-151 records during clusters
and 13-19 after the last server POST completion per arm. Those downstream
counts are temporal alignment, not per-write index visibility.

The label handler waits for synchronous Kinesis publication, but the retained
logs lack publication start/end markers. This is consistent with
[GRID-035](../../../bug-backlog.md#grid-035), not proof of the stalled phase or why only
six handlers overlapped. The gaps are not measured scheduler idle time: logs
lack browser dispatch readiness and group membership, and a handler can be
active while other work waits. Neither the gaps nor the stall totals establish
recoverable time. This bracket does not justify raising limits, changing
rollover, or repeating the run against TEST.

### Browser transport discriminator

Read-only controls on the disposable local Vite metadata proxy returned HTTP
200 and reported `http/1.1` in Chrome Resource Timing. With six concurrent
root GETs, all six took about 1 ms from fetch start to request start. With
12, the earlier six took 1-2 ms and the later six 16-30 ms; a second 12-GET
control showed 14-18 ms versus 66-71 ms. This reproduces a local six-request
transport queue without a save. It supports, but does not reconstruct, the
browser-to-handler gap in the earlier write bracket. It does not identify
the stalled server phase, establish a hosted transport limit, or justify
higher write concurrency. No service changes or mutations.

## Verified Peers Behind Standalone Detail Read, 15 December

An [opt-in browser fixture](../../../../../e2e/measurement/mixed-edit-recorder.spec.ts#L114)
held the full read for a standalone Detail image after two acknowledged
Credit writes returned matching indexed data. The current observer kept both
images pending. A fixture-only counterfactual published the already-verified
peer before waiting for the full read. The standalone image remained pending
until its own full projection passed the existing checks. Both arms sent
exactly two writes, read the same two indexed IDs and one full image, and
published both exact Credit values with Byline preserved after release.
The follow-up exercised the editor store and a second actual command. With
the old ordering, a peer's Byline save did not send during a 350 ms window
while the unrelated full read was held. With peer-first publication, the
Byline command sent during that hold. The production change calls the same
publication checks before awaiting the full read. Exact Credit and Byline
values matched, and the compared arms made the same reads and writes. With
a stale full response, Detail remained unconfirmed and the peer still saved.
This is an isolated store/observer result, not a measured typical live gap
or proof that all successors are affected; some already use an ACK witness.

The focused peer and rollover browser checks and E2E typecheck passed. The
first full unit run reported seven failures across startup and search tests;
all 4,455 passed on the full two-worker rerun without test changes. The
routine browser suite subsequently passed with both changes present, as noted
below.

Sol's cold review narrowed the scope: an ACK with a replayable metadata
witness already unblocks the same successor under the old ordering. The
updated browser comparison confirms that control, compares exact read
batches rather than flattened IDs, and covers a stale full response. The
final code checks that Detail still owns the request before starting it.
The reviewed gain is for successors that need indexed confirmation, not
ordinary witnessed Credit-to-Byline saves in general.

## Counted Upload Form Page, 15 December

The API datasource now gets the fitting first submitted-order batch page
and its exact count in one request. The lower-section count stays fresh and
independent. Pagination, ID probes, server sort, and deleted-duplicate cases
retain their existing paths. Sol identified a short-response fallback hazard;
the repair and regression case preserve the known lower-section offset rather
than filling it with a row from the wrong section. A failed fused read can cost
one extra request before fallback.

In the opt-in mounted Form comparison, old/new/new/old editability was
932/235/230/883 ms, with a synthetic 300 ms hold on the removed batch count.
The preceding bracket measured 880/217/188/861 ms. Each old arm used one
separate batch count, and each new arm instead used one counted row request.
These timings show a dependency on the measured route in that fixture, not
a live or typical speedup. The 129 owning DAL tests, E2E types, both focused
browser checks and all 4,456 full unit tests passed. On 16 December the full
routine browser suite passed 612/612 in 10.3 minutes. Port 9220 was occupied
by the intended Kupua fixture Elasticsearch, not a conflicting listener.

**Not selected:** journal projection caching preserved exact journal output
but measured 26/27/23/21 ms at the 5,000-item receipt shape (old/new/new/old).
Independent collection creates would need stronger protection against a
later tree response missing a prior write. Skipping a re-upload's recovery
baseline could forfeit recovery if an earlier positive becomes stale after
external deletion. Replacing the bounded observation membership check with a
set did not have evidence of a material app-level wait. None was shipped.

## Form Keywords Arrow With Held Observation, 15 December

A temporary mounted Form fixture held indexed readback after a source Keywords
save was acknowledged. With and without a raw metadata write witness, the
actual arrow stayed disabled and submitted no peer save while the Form still
displayed old Keywords. After the updated image was published, the arrow
submitted the exact updated Keywords to the peer. Both cases passed. The held
interval was artificial, not a live latency measurement.

The ACK's expected Keywords are computed before the write. The optional
fingerprint covers returned overrides for write ordering, not the current
effective source image or its grant. Independent review confirmed that even a
matching response cannot rule out a newer source edit before applying to peers.
Observation is a later check, not an atomic guarantee across images. Do not
enable the arrow on ACK or queue a click merely to defer the same write. No
product change; the temporary fixture was removed from the routine app suite.

## Bulk Rollover With Held Write and Readback, 15 December

An [opt-in browser fixture](../../../../../e2e/measurement/mixed-edit-recorder.spec.ts#L30)
submitted 201 Description edits through the real store and scheduler with four
synthetic write permits. It held target 100's write acknowledgement, the first
observation response, and group two's preflight separately. Group two's
preflight started before target 100 acknowledged. While preflight was held,
99 writes had completed, one was active, and no updated image had been
published. Releasing preflight let groups two and three write: 200 writes
completed with the same one write and observation still held. The first
group-two write started 1 ms after preflight returned on the fixture clock.
After releasing the remaining holds, all 201 expected values were published,
with the unrelated Credit intact in the synthetic readback. Peak two write
flights stayed within the fixture's four permits. The focused probe repeated
and E2E typechecking passed.

This refutes a rollover wait on the previous group's final ACK or observation
in this representative disjoint case with observation capacity available. It
does not measure real service latency, prove saturation behavior, or justify
speculating past a preflight that has not returned fresh authority. No product
changes, live requests, or restart.

## Full Frame Batch Discovery Reuse, 15 December

The now-retired opt-in fixture
ran the real crop command at the configured concurrency on 20 synthetic
targets per arm. Only the mocked Cropper root lookup was shared within an arm.
In current/shared/shared/current order, root GET counts were 20/1/1/20; each
arm still made 20 fresh image reads and exactly 17 expected POSTs. Revoked
authority, an existing full frame and a refused sending mark caused no POST;
a mismatched receipt remained uncertain and was not replayed.

The command phase took 411/172/173/412 ms with an injected 25 ms root lookup
and 15 ms crop POST. That demonstrates a mechanism, not a real speed estimate:
the fixture does not exercise the batch runner, live rendition or indexing,
or discovery failure and renewal under shared waiting. E2E typecheck passed.

Cropper's authenticated root returns a configured destination, not image
authority. Independent review favored batch-only successful discovery reuse
over in-flight-only sharing if real serial lookup cost is material. Preserve
per-command fresh image and crop-link checks, journal veto, exact receipts,
and independent observation. Never retain discovery failures, carry the link
into another batch or restored run, or retry a write. Shared discovery
failure, throttling and session loss need explicit tests before adoption.

**Disposable-local discovery check.** The reopened media-api app reported
local topology, the API root advertised local Cropper, and six serial Cropper
root GETs returned the expected destination. The first took 677 ms through
body decoding; the next five took 13-17 ms. The cause of the first delay is
unknown, and sharing successful discovery cannot eliminate that first lookup.
At two workers, a 10-target batch has four subsequent idealized waves, or
roughly 50-70 ms of repeat lookup time at these samples before other effects.
This is a sizing estimate, not a bound or a measured crop speedup. No crop
POSTs were sent. Keep current discovery unless a real workload shows repeated
lookups on the critical path at a material scale.

## Mixed-Format Upload: Transfer and Processing Attribution, 15 December

Two fresh cohorts used the same 17 source files (10 JPEGs, six TIFFs, one PNG),
412,721,356 bytes per arm, on the same disposable backend. ExifTool modified
copies only; captions and dimensions matched. Fresh hashes were absent from
media-api and loader. The now-retired opt-in recorder
applied the staged files through each Upload input, with bounded local write
guards and blocked fetch/XHR controls. The first Kahuna start was excluded:
one successful bulk prepare, zero storage writes, then the guard refused the
XHR-to-fetch capability handoff. The corrected recorder used a fresh cohort,
not a replay. The valid arms ran serially and had no guard trips.

| Boundary from input change | Kupua | Kahuna |
| --- | ---: | ---: |
| Last storage PUT acknowledged (17/17 in each) | 24.051 s | 11.871 s |
| Last QUEUED update acknowledged (17/17 in each) | 24.089 s | 11.891 s |
| Last app-observed COMPLETED | 176.069 s (17/17) | 97.414 s (15/17) |
| Last filename Description acknowledged | 176.787 s (16/16) | 97.659 s (14/16) |
| Captured app status GETs | 226 | 736 |

Independent indexed readback found all 17 images in each arm. Kupua had 16
exact filename Descriptions in raw and effective metadata plus one embedded
Description without an override. Kahuna matched 15/17 effective and raw
Description outcomes, including the embedded one, and lacked two filename
Descriptions. Independent loader readback showed all 17 Kahuna files COMPLETED
after its status requests had stopped; its mounted batch had 15 uploaded.
This is an incomplete Kahuna workflow, not a correct-completion speed win.
There was one extra diagnostic pass of 17 status reads during the Kupua tail,
excluded from the app count. Neither arm continuously sampled exact indexed
availability or edit control readiness. Both recorders restored their wrappers.

The loader logs paired one QUEUED request, processing start and successful
processing marker for every file in both arms. The last successful processing
marker came 145.274 s after the final queue response in Kupua and 154.744 s in
Kahuna. The respective last files waited 143.019/119.298 s from their own queue
responses to processing start, then spent 2.255/35.446 s in processing. Allowing
for differences in browser/server response boundaries, the final processing
markers were roughly 169/167 s from each input change: the 12.2 s transfer lead
did not carry through at the same size. Queue updates are a reference point,
not proof of enqueue time or of what delayed processing. This one sequential
local pair does not establish what caused the queue variation or prove a
polling or transfer concurrency benefit. Retain current upload behavior.

## UI Label Progress Comparison on Local Grid, 15 December

On foreground Vite Kupua with 3,911 results on disposable local Grid, the
now-retired recorder used the rendered
first checkbox and Shift-clicked the last checkbox, then checked exact
selection membership. The label was submitted through the visible Add Label
control. Search seeking was setup only. An entry logpoint verified batching
off/on/on/off in the same build and was removed before the tab reloaded.
Each arm used a fresh label on the same 1,500 targets and an untouched control.

| Arm | Last write acknowledged | App receipt finished | First exact sweep, start / return | Scroll gaps over 50 ms / max |
| --- | ---: | ---: | ---: | ---: |
| Off | 44.990 s | 46.214 s | 45.662 / 49.711 s | 24 / 217 ms |
| On | 47.369 s | 48.119 s | 47.600 / 51.848 s | 24 / 167 ms |
| On | 46.112 s | 47.290 s | 46.876 / 51.046 s | 23 / 216 ms |
| Off | 47.945 s | 49.170 s | 48.558 / 52.262 s | 24 / 126 ms |

Times start at the label button click. The verifier swept sequential chunks
of up to 200, so late starts slipped when the previous sweep was still running.
The returned match is not an exact all-images indexing timestamp. Every arm
recorded exactly 1,500 successful label POSTs, 20 peak outstanding writes, and
1,572-1,575 instrumented app reads. Exact labels, checked unrelated fields, and
the control verified independently in every arm. A scripted scroll from 5 to
11 s covered 2,934-2,999 px, not a native wheel comparison. Both 10-target UI
controls also verified (off/on first matching sweep returned at 2.171/2.051 s).
A separate direct-store diagnostic on the same local stack gave mixed
completion times and is not pooled with this UI comparison.

**Decision:** no repeatable live completion or responsiveness gain at 1,500
targets in this bracket. This does not invalidate the controlled 5,000-target
browser result, but does not justify growing the corpus just to repeat it on
live Grid. No scheduling policy changed.

## Dispatch-Only Progress Prototype, 15 December

Sol's review vetoed deferring per-image outcomes or relying on a bounded
receipt that cannot represent every live group. The default-off prototype
only delays queued-to-submitted publication for unbounded bulk receipts.
Focused Chromium checks verified exact labels, transport-triggered Stop,
successor ordering and obsolete callbacks, including a synthetic visibility
event. They do not exercise real tab backgrounding or transport recovery.

| Label targets | Immediate / prototype completion | Fixed scroll gaps over 50 ms |
| ---: | ---: | ---: |
| 5 | 547 / 545 ms | Not measured |
| 999 | 3.472 / 3.334 s | 1 / 0 |
| 5,000 | 46.031 / 34.778 s | 13 / 15 |

All edits were verified in the mounted loopback fixture. At the cap,
publication and synchronous subscriber time fell from 28.6 to 16.8 s.
One pair per size, prototype first at 999 only. This supports a remaining
completion lead, not smoother browsing or shared-service performance.
Keep off pending a reversed cap pair and real hide/show and recovery checks.

The next cold review found gaps in the browser witnesses, not a new
write-ordering regression in the narrowed store. The strengthened label
probe counts attempts before forwarding and distinguishes acknowledgement
from observation. It verified the same-image successor, synthetic visibility
flush and re-arm, and disposal of a known pending callback. In a separate
mounted reload test, the fixture applied one write but dropped its response;
the journal recorded it as uncertain and a peer as unsent. Reload sent only
the peer, both stored labels were exact, and the journal closed. Headed
Chromium tab switching left the saving document `visible`, so real hide/show
was not verified and the reversed cap benchmark was not run in this round.
An MCP tab switch produced no visibility event. A headed manual run reached
the pending-frame prompt, but a physical tab switch and minimizing/restoring
the window did not release its hide/show gate. That run was stopped without
verifying final writes. It used synthetic data, not live Grid.

A separate reversed-order timing pair ran the prototype first and verified
5,000 exact label writes in each arm, all acknowledged and observed, with no
duplicate attempts. Completion was 48.655 s immediate versus 35.131 s
prototype. The fixed scroll window recorded 16 versus 15 gaps over 50 ms,
with maxima of 100 versus 133 ms and travel of 2,272 versus 2,186 pixels.
This replicates faster completion in the rendered fixture, not smoother
browsing. Keep the prototype off: real hide/show remains unverified.

### Frame-independent prototype

Regular headed Chrome produced no visibility events in a two-page control.
The prototype now has no visibility listener or visibility-based policy.
In the mounted fixture, an acknowledgement published before any progress
callback, a current callback published, and replaying that callback could
not consume or replace a newer one. Successor ordering and exact labels
held through settlement. A forced exception before final publication kept
all 50 acknowledged outcomes, and a lost-response reload with a witnessed
held frame did not replay the uncertain write. These are adversarial
fixture checks, not observations of browser freezing or eviction.

At 5,000 labels, prototype-first completion was 34.118 s versus 46.326 s
immediate, with 5,000 acknowledged and observed writes in both arms and
no duplicate attempts. The scroll window had 14 versus 11 gaps over 50 ms
and maxima of 150 versus 183 ms (prototype versus immediate). Do not infer
smoother browsing from those results.

### Default enablement

The shared metadata editor now batches only queued-to-submitted display
progress by default for unbounded bulk receipts. Bounded receipts and
per-image outcomes still publish immediately. This supersedes the earlier
default-off decision. With no visibility listener or dependency on frame
delivery for execution or settlement, real hide/show is no longer an adoption
gate; browser freezing and eviction were not verified.

Mounted checks covered pending, current and obsolete callbacks, exact writes
for Stop and a same-image successor, disposal, and journal recovery after a
lost response without replaying the uncertain write. On exceptional exit, a
sent target with no recoverable outcome was reported as uncertain, and
never-started targets as unsent. The fixed-duration rendered comparisons
support faster verified completion at 5,000 labels in the loopback fixture,
not smoother browsing or a live shared-service throughput claim.

## Rejected Credit During Rights, 15 December

The opt-in browser witness uses the real editor, scheduler and Rights
continuation with stubbed commands and a controlled clock. One target's
Credit write returns 403; a second target stays in flight to keep the bulk
save open. The first target's derived Rights write then acknowledges.

| Mode | Rejection shown before derived acknowledgement | First target writes after rejection | Final Credit on first target |
| --- | --- | --- | --- |
| Immediate publication | Yes | Derived only | Rights credit |
| Deferred receipt used as authority | No | Derived, then extra Credit write | Manual credit |
| Deferred receipt, reassertion reads active command result | No | Derived only | Rights credit |

The peer's intended Credit completes in all three arms. This reproduces a
wrong extra write and changed value in the unsafe prototype, not in current
product behavior. The protected arm establishes that one authority decision
can be separated from a deferred snapshot. It is not a proposal to delay
user-visible errors and does not prove recovery, live transport uncertainty,
other receipt consumers, or the protected implementation's performance.

The rollover extension used 101/102 Credit targets with an initial group of
100. Rights finished only after the rejected target's operation retired and
while a later target was still held. With and without a later completed item,
the production refusal record prevented a second Credit write and retained
Rights credit. The unmodified display in these rollover controls also
retained the rejection; the original active-group counterexample was not a
reproduced rollover failure. Production display coalescing was still off
when these controls ran.

## Mounted Progress Correctness Checks, 14 December

The opt-in mounted label fixture replayed 999 targets with intermediate
display callbacks withheld. This models unavailable frame delivery without
changing browser visibility or timer throttling. The tests invoke the mounted
store and verify the independent fixture's stored label membership.

- **Stop at transport:** both baseline and candidate stopped at 30 dispatches,
  then observed exactly those 30, with no later sends. Both returned 370
  explicit stopped entries and 599 untouched targets from never-started groups;
  the existing UI counts omitted targets as not saved. The terminal receipt
  stayed stable when obsolete callbacks were delivered after settlement.
- **Overlapping saves and successor:** both modes submitted the other label
  batch during dispatch and removed the first actually dispatched image's
  label only after its add acknowledged. Both related saves were observed,
  all 999 primary writes were sent once, and final sets were exact. Injecting
  canceled callbacks during the active candidate did not publish a stale view.
- **Active disposal:** the original experimental callback published after
  disposal even though no further writes escaped; a `saving` state check is
  insufficient. The hardened injection rejects disposed or stopped saves and
  obsolete generations. Six deliberately delivered callbacks left the store
  unchanged after disposal; dispatch stayed at the already-sent 30.

These checks support a display-only design, not shipping the route patch. The
product implementation must still validate actual hide/show behavior, journal
recovery and session-loss/uncertain-write outcomes, with no frame dependency.
The experiment does not prove production cancellation, live backend timing,
or a shared implementation across independent stores.

## Mounted Progress Coalescing Across Edit Families, 14 December

Extended the same opt-in fixture and publication-only intervention to labels,
Description replacement, and publisher Rights with derived metadata. All arms
confirmed every intended target with zero exclusions and an untouched control.
The fixture state also checked exact Description overrides (including retained
domain metadata), Rights and derived replacements, and write counts for both
non-label families. These are synthetic loopback runs of the rendered app.

| Targets | Labels, baseline / coalesced | Description, baseline / coalesced | Rights, baseline / coalesced |
| ---: | ---: | ---: | ---: |
| 5 | 544 / 544 ms | 542 / 550 ms | 554 / 551 ms |
| 50 | 569 / 619 ms | 589 / 592 ms | 623 / 617 ms |
| 999 | 3.905 / 3.243 s | 5.029 / 4.194 s | 7.064 / 5.534 s |
| 5,000 | 54.229 / 26.356 s | 52.177 / 33.776 s | 129.670 / 74.410 s |

The 999-target row uses candidate-first runs with a fixed 1.5 s programmed
scroll, at 750-2,250 ms from submit, and near-matched travel. Earlier
baseline-first 999-target runs also gained in all three families. At 999,
frame gaps over 50 ms in that fixed window were 0/0, 1/0 and 2/0 respectively.
The 5,000-target label pair used the earlier progress-relative scroll; the
5,000-target Description and Rights pairs used the fixed schedule. At the cap,
fixed-window gap counts were 13/14 and 13/12 respectively; worst gaps were
167/67 and 167/183 ms. Those results do not establish smoother browsing at the
cap or represent physical input. At five and 50, publication cost was only
about 0-10 ms at baseline, and no completion benefit was established.

**Decision:** the large-save benefit is not label-specific. Design around
intermediate publication, not field names. Keep immediate publication for
interactive and terminal/control transitions; use existing bulk semantics as a
starting point, not a new cutoff extrapolated from these sparse volumes. Tests
cover representative accumulating, bounded, and two-stage receipts, not every
field or operation. Grouped archive/photoshoot, collection/lease changes and
separate lifecycle/crop/upload stores are not validated by these arms. The
experimental route patch is not a product implementation. Keep multi-group
ordering, successor, Stop and background/disposal checks before adoption.

## Mounted Large Label Progress Coalescing, 14 December

The [opt-in Chromium fixture](../../../../../e2e/measurement/mixed-edit-recorder.spec.ts)
rendered Grid and the selected metadata panel on loopback. Both arms used the
real editor, wire commands, in-memory indexed fixture, and normal journal and
gate paths. Only the experimental arm coalesced intermediate label progress
publication by frame. Every successful arm observed the exact intended labels
with zero exclusions and an untouched extra control.

| Targets | Order | Save finished, baseline / candidate | Frame gaps over 50 ms, baseline / candidate |
| ---: | --- | ---: | ---: |
| 999 | Baseline first | 3.884 / 2.847 s | 0 / 0 |
| 5,000 | Baseline first | 54.229 / 26.356 s | 433 / 129 |
| 5,000 | Candidate first | 55.723 / 28.034 s | 448 / 168 |

At 5,000, measured time in intermediate publication and synchronous subscribers
fell from 29.1-29.8 s to 2.88-3.06 s. Pending-field time overlaps the publication
measurement; do not add it. Key computation was much smaller. The scroll phase
was delimited by outcome progress, so the arms did not scroll for equal times
or distances. These are scripted frame callbacks with timing hooks, not paint,
physical wheel, or live-service throughput. Separate 999-target Stop arms
verified 278/280 saved and observed targets and 721/719 stopped targets (baseline
/ candidate), exact stored membership, and terminal stability across two frames.
Those arms called store Stop after published progress, not the same transport
milestone; they are not equal cancellation-timing evidence.

**Decision:** advance a product design for display-only progress coalescing.
At flush, rebuild from current live chunks and completed items, never a captured
receipt. Keep ordering, journal, Stop, halt, and terminal outcomes independent
of frame delivery. Before shipping, verify multi-group and overlapping saves,
successor ordering, Stop at a transport milestone, and hidden/disposed-tab
behavior; then compare fixed-duration rendered browsing and verified completion.
No live uploads were needed for this attribution.

## Upload Tail Retry Phase Check, 14 December

The [standalone model](../../../../../experiments/upload-tail-phase.test.mjs) checks
a last pending upload against the current initial two-second retry interval.
Moving just the first retry from 2 s to 1 s while retaining the 4 s retry
gains 1 s when readiness arrives by 1 s, but loses 2 s when it arrives
between 1 s and 2 s. Keeping the 2 s retry avoids that loss at the cost of
an extra status read, or an extra exact-image read if loader status has
completed but the image is not visible. This is an analytical counterfactual
with zero-duration reads, not a live workload distribution or a test of the
editor's failure and follow-up paths. No mutations ran.

**Decision:** reject an unconditional early retry without a read budget or
a signal that distinguishes ready uploads from misses. The earlier usable-image
witness still establishes an opportunity in individual runs; it does not
justify the timer change.

## Replacement Read Overlap in Local Grid, 14 December

The now-retired mounted-browser probe
compared serial/overlap/overlap/serial at five targets and reversed that order
at fifteen. Same targets within each bracket, fresh grants, distinct synthetic
Description replacements, and one untouched control. Vite Kupua in foreground
on disposable local Grid; a transport counterfactual allowed four outstanding
speculative owning reads, not a product implementation. The renewal-aware
guard allowed exactly 80 successful PUTs. Each mounted receipt observed every
target, and independent mgets confirmed exact raw/effective values, unrelated
fields and control preservation. No trips or pending writes at teardown.

| Targets | Policy | First PUT (ms) | Receipt finished (ms) | First matching independent sample returned (ms) | Peak prerequisite reads |
| ---: | --- | --- | --- | --- | ---: |
| 5 | Serial | 134 / 87 | 896 / 2,017 | 739 / 1,654 | 5 |
| 5 | Overlap | 79 / 64 | 1,789 / 1,765 | 1,660 / 1,769 | 9 |
| 15 | Serial | 162 / 264 | 1,986 / 1,604 | 1,707 / 1,717 | 15 |
| 15 | Overlap | 126 / 209 | 1,245 / 3,103 | 1,252 / 3,693 | 19 |

Both policies used two prerequisite GETs per target; background indexed read
counts and requested IDs varied. Independent sampling is coarse and adds
traffic; an exact match is not the publication instant. Overlap advanced the
first PUT in all adjacent pairs but did not consistently shorten confirmed
completion. The 15-target overlap acknowledgements also varied (746/1,451 ms
versus serial 434/600 ms), with no causal load attribution from this bracket.
**Decision:** retain serial; no size cutoff or live large-save expansion on
this evidence. The separate fixture sweep is not a rendered 5,000-target
browsing or shared-service capacity result.

## Replacement Read Overlap by Volume, 14 December

The opt-in Chromium fixture used the real editor, command, 100-target groups,
write permits, and indexed receipt. Transport had fixed synthetic delays (8 ms
original, 12 ms owning, 4 ms write/readback), immediate visibility after a write,
and no service contention or rendered Grid. One arm per setting per size, with
alternating serial/overlap order. Each arm sent one PUT and two prerequisite
GETs per target. Independently inspecting the fixture's saved bodies verified
every exact Description append and retained Credit; the real observer published
every target with zero exclusions. Indexed read counts and IDs matched between
settings at each size.

| Targets | Receipt finished, serial / overlap | Peak outstanding reads, serial / overlap |
| ---: | ---: | ---: |
| 5 | 552 / 532 ms | 5 / 10 |
| 15 | 542 / 532 ms | 15 / 30 |
| 25 | 542 / 530 ms | 20 / 40 |
| 50 | 542 / 530 ms | 21 / 41 |
| 500 | 1,084 / 889 ms | 21 / 42 |
| 1,000 | 1,769 / 1,345 ms | 22 / 42 |
| 5,000 | 7,280 / 4,969 ms | 22 / 42 |

First PUT moved 8-20 ms earlier. A third arm tried a fixed four-read budget:
when all slots were occupied, the command used the existing serial path instead
of waiting. At 15, 50 and 5,000 targets it settled at 530, 532 and 6,445 ms with
peaks of 19, 25 and 26. These are browser-side concurrent fixture reads, not
backend work or capacity. No callback gap exceeded 50 ms in this store-only
fixture; this does not address the measured stalls with a rendered Grid.

**Decision:** no evidence for a size cutoff or unrestricted overlap. The
budgeted mechanism is a candidate across sizes, not a selected limit. Keep
serial by default. Verify a meaningful gain for common small saves with live
service timing before expanding, and keep a rendered large-save check for
browsing, exact outcomes, Stop, and load. The fixture's generous parallel
transport and immediate visibility cannot predict any of those outcomes.

## Small-Edit Counterfactuals, 14 December

Two isolated opt-in browser cases ran current command/observer code with
experimental changes injected only into the served fixture modules. These
are controlled-clock mechanism checks, not live timing or rollout evidence.

- **Label first-read hold: rejected.** With a 100 ms cutoff, the same ten
  exact writes and indexed publications settled at 737 rather than 1,160 ms
  in one visibility phase, but at 737 rather than 660 ms in another. With a
  slow acknowledgement, settlement stayed at 840 ms and the first read grew
  from one to nine IDs. Keep current scheduling.
- **Scalar read overlap: startup mechanism supported.** The command sent an
  exact Description append preserving Credit and domain metadata at 106 rather
  than 195 ms in a fixture with 70/90 ms original/owning read delays. Healthy
  work stayed two GETs and one PUT. A missing full-image edit link blocked both
  variants, but overlap spent an extra owning GET. Earlier local singleton read
  spans imply only 20-25 ms of ideal idle overlap. Neither the fixture nor
  those spans prove earlier indexed completion or a safe shared-service peak.
  See the plan for the proposed singleton boundary and remaining gates.
  The same experiment was extended without field-specific branches: Description
  append, Credit overwrite back to its original (removing the override), Location
  partial overwrite (preserving country), and Keywords add (preserving the
  original member) all produced exact replacement maps with the same healthy
  request count. First PUTs moved 84-89 ms earlier in that fixture run. This
  supports the shared `edit-metadata` command as the candidate boundary, not
  separate field policies or applying the mechanism to other command families.

## Ten-Image Label Startup and Indexed Readback, 14 December

Two Kupua-only diagnostic saves on the verified disposable local Grid, using
the mounted Vite editor and a distinct synthetic label in each arm. The same
ten targets had fresh edit grants, with one disjoint control. The startup relay
guard allowed exactly ten label POSTs per arm, all successful, with no guard
trips or pending writes. Independent mget verified all expected labels,
unchanged unrelated fields and the untouched control. This is attribution,
not a Kahuna repeat or a candidate-policy test.

- **Startup arm:** the group preflight ran at 5-107 ms from submit (request to
  decoded body). The first writer's owning GET ran at 113-168 ms, followed by
  its POST at 169 ms. Ten owning GETs ran. All writes acknowledged by 328 ms;
  the receipt settled at 2,405 ms and independent verification at 2,560 ms.
  The startup path was dominated by the two sequential reads, not the time
  between a decoded owning GET and dispatch.
- **Visibility arm:** all writes acknowledged by 237 ms. The app's first
  observation sampled one acknowledged target at 164-221 ms and missed. Its
  10-target read at 666-774 ms also missed; an independent shadow mget at
  789-847 ms matched all ten. The next app read at 1,167-1,258 ms matched all
  ten and the receipt settled at 1,352 ms; independent verification finished
  at 1,509 ms. The second shadow slot was cancelled because the save settled.
  The shadow answer was available 320 ms before the app's next request began;
  this is one interval with proven searchable state, not a publication
  timestamp or a demonstrated speedup. The shadow read added work.

**Decision:** retain fresh preflight, owning reads and the current cadence.
For a bounded candidate, test whether reusing the existing first observation
for an all-target check after a quickly dispatched small label batch changes
confirmed completion, with a cutoff that retains early observation if dispatch
has a slow tail. The first partial observation was a miss in this arm; it can
be useful in other phases. Compare exact indexed state and receipt, slow and
mixed outcomes, and read requests **and IDs**; a wider first read isn't free.
Do not infer a net saving from this one visibility window or transfer a
candidate policy to other edit kinds.

## Browsing During a 999-Image Label Save, 14 December

One bounded foreground Vite diagnostic on disposable local Grid, not a Kahuna
comparison. Verified ApiDataSource, local topology and the JVM's loopback
Elasticsearch connection. The mounted editor submitted 999 fresh-grant targets
from a 1,510-result search; one more image was a disjoint control. The guarded
save sent exactly 999 label POSTs, all successful, with no guard trips. The
receipt finished at 25.624 s with no exclusions. Independent readback finished at
29.028 s and confirmed exact labels on all 999, unchanged checked unrelated
fields on all 1,000, and an unchanged control. Browser cleanup was verified.

Compared a six-second, 1,500-pixel programmatic forward/reverse scroll before
submit with the same programmed workload after at least 20 writes had started.
Used frame callbacks, Long Tasks and Long Animation Frame script attribution;
these are not native input, presented frames, or a matched performance campaign.

| Window | Frame gaps over 50 / 100 ms | Maximum gap | Long tasks | Script time attributed to `useScrollEffects.ts` |
| --- | ---: | ---: | ---: | ---: |
| Idle | 16 / 0 | 67 ms | 10 | 643 ms |
| Saving | 19 / 1 | 124 ms | 6 | 688 ms |

The active window also attributed 203 ms to two `grid-api-search-adapter.ts`
script entries. The save produced 2,050 subscribed store notifications and
published up to 999 receipt items. Notification count is not CPU cost; script
attribution can include callees and does not isolate receipt publication or
React subscriber work. The idle window already had substantial scroll work.
The active window was only an early slice and cannot rule out late or larger
save stalls. **Decision:** no evidence here to change receipt publication or
read/write policy. For a further responsiveness study, first isolate edit-only
work from the same retained scroll workload and cover a later save window.

## 100-Image Rights Tail Attribution, 14 December

One authorized, instrumented Vite Kupua save on disposable local Grid. The
foreground MCP Search tab used `ApiDataSource` and reported local topology;
the local Grid JVM had loopback Elasticsearch connections. The mounted editor
replaced only the Creator in an existing, freshly grant-checked cohort of 100
equivalent Publisher Photography images. No setup writes, Kahuna arm, cadence
change or restore. The renewal-aware guard passed its fetch/XHR control and
allowed exactly 100 Rights PUTs and 100 derived POSTs, all HTTP 200, with zero
trips. Peak guarded writes awaiting response headers was 20, not server
concurrency. The receipt observed all 100 with no exclusions at 8,988 ms.
Independent mget at 9,547 ms confirmed exact Rights and raw/effective Byline,
Credit and Image Type; checked unrelated fields and the untouched control were
unchanged. The guard restored with no pending writes.

After the last Rights acknowledgement, up to five read-only shadow mgets
could sample up to 20 recent acknowledgements still waiting after an app read
miss. Three ran (20, 20 and 12 IDs; the last two slots had no eligible waiters).
They never fed app state. App mgets in the capture separately totalled 29
requests and 441 IDs. Eight targets had an exact Rights and grant match decoded
by a shadow read before the app started its matching read; none were among
the final eight derived acknowledgements. Times below are from submit:

| Boundary for the final eight derived acknowledgements | Time |
| --- | ---: |
| Rights PUT acknowledgements | 6,099-6,311 ms |
| Last negative sample started / decoded | 6,862 / 6,937 ms |
| Matching shadow read started / decoded (12 pending targets, including these eight) | 7,262 / 7,419 ms |
| App matching read started / decoded | 7,372 / 7,441 ms |
| Derived POST dispatch after matching app body | 1-4 ms |
| Derived POST acknowledgements | 7,570-7,689 ms |

The last eight were absent from the negative sample. The next shadow read
started 110 ms before the app's matching request, but had a confirmed answer
only 22 ms before the app decoded its own. This brackets searchable visibility;
it does not timestamp index publication or prove what an earlier app request
would have returned. The shadow reads also add load and this is one arm, not a
paired timing or capacity result. **Decision:** early searchable targets exist,
but this run does not show a material observer delay on the completion tail.
Neither additional polling nor a permit change is supported. Keep policy and
do not repeat the arm without a new decision it can answer.

## Description During 100 Rights Edits: Disposable Local Grid

The operator authorized preparing the disposable cohort. Outside the timed
bracket, 100 guarded Rights PUTs and 100 derived POSTs established an equivalent
publisher-photography baseline. Independent readback verified all 100 and
preservation of unrelated fields, the separate Description target, and the
untouched control. Two attempts to stage the editor stopped before any timed
write. Staging was repaired to retain a matching selection and wait for an
editable Description with the expected value. The synthetic rehearsal passed
before the timed bracket ran.

| Arm | Description first PUT / ACK | App observed / visible | First matching scheduled sample returned | Rights last PUT / derived ACK / app settled | App reads / IDs / peak fetches |
| --- | ---: | ---: | ---: | ---: | ---: |
| Idle A | 90 / 137 ms | 1,167 / 1,273 ms | 1,157 ms | Not applicable | 7 / 4 / 1 |
| Overlap B | 493 / 650 ms | 2,451 / 2,564 ms | 2,135 ms | 4,164 / 5,459 / 6,202 ms | 138 / 443 / 22 |
| Overlap C | 502 / 741 ms | 1,263 / 1,370 ms | 2,218 ms | 3,633 / 5,688 / 6,350 ms | 136 / 423 / 22 |
| Idle D | 70 / 106 ms | 1,155 / 1,254 ms | 679 ms | Not applicable | 6 / 4 / 1 |

Description times are commit-relative; Rights times are submit-relative. Both
overlaps committed at the tenth successful Rights PUT acknowledgement, with 90
remaining and ten writes outstanding. Exactly 404 timed mutation attempts
completed: four Description PUTs, 200 Rights PUTs and 200 derived POSTs. All
edits and the control were independently verified in each applicable arm. No
guard trips or pending writes at cleanup. Peak counts are intercepted app
fetches awaiting response headers, not server concurrency. Verifier reads are
separate; the first matching scheduled sample is not the instant of publication.

**Decision: keep admission unchanged.** First PUT was about 0.4 seconds later
in both overlap arms. The three Description prerequisite reads (indexed mget,
image GET and owning-metadata GET) took about 476/486 ms combined during overlap
versus 67/54 ms idle. The first PUT followed the final read by 0-1 ms at the
recorded precision. This local bracket shows slower reads during overlap, not a
separate admission hold; it does not isolate the cause of the read slowdown or
establish production capacity. Visible settlement varied between overlap arms.

## Mixed Editing Recorder: Synthetic Fixture

An isolated mounted-editor fixture exercised an idle / overlap / overlap / idle
bracket on 100 synthetic Rights targets, a separate Description target and an
untouched control. Each overlap committed Description at the tenth Rights PUT
acknowledgement with the Rights receipt active and 90 targets remaining. Both
edits and the control were independently checked after each arm; the four arms
used 404 synthetic mutation attempts and verified guard cleanup. A common
300/650/1,100/2,000 ms independent Description-read schedule was used.

The fixture subsequently passed with a startup relay beneath session renewal.
A separate test of the actual renewal wrapper forces a 419 and confirms that
renewal attempts a resend but only one mutation reaches the underlying fetch.
The synthetic bracket is not evidence for an admission change.

### Combined Recorder: 24-Target Disposable-Local Smoke

MCP initialized the relay before the local Kupua app. A matched idle / overlap /
overlap / idle bracket reused 24 eligible same-category Rights images, a
disjoint Description target and an untouched control. The 24-target run qualified
live operation and was not a substitute for the 100-target comparison. A
read-only scan of 1,200 results in the 1,510-result local Search found no larger
equivalent eligible Rights cohort in the scanned window. No conditioning writes
were performed. Both overlaps committed at the tenth successful acknowledgement
with 14 targets remaining and ten writes outstanding.

| Arm | Description first PUT / ACK | App observed / visible | First matching scheduled sample returned | Rights last PUT / derived ACK / app settled | App reads / IDs / peak fetches |
| --- | ---: | ---: | ---: | ---: | ---: |
| Idle A | 242 / 519 ms | 1,560 / 1,675 ms | 2,083 ms | Not applicable | 6 / 4 / 1 |
| Overlap B | 225 / 272 ms | 1,808 / 1,909 ms | 2,022 ms | 918 / 4,503 / 6,638 ms | 47 / 143 / 21 |
| Overlap C | 193 / 229 ms | 1,842 / 1,961 ms | 2,030 ms | 633 / 2,398 / 3,705 ms | 42 / 148 / 21 |
| Idle D | 72 / 106 ms | 1,146 / 1,245 ms | 1,246 ms | Not applicable | 7 / 4 / 1 |

Description times are commit-relative; Rights times are submit-relative.
Counts exclude independent verification. Exactly 100 guarded mutation attempts
completed with all four Description edits, both 24-target Rights and derived
edits, preservation checks, and untouched control verified. No trips, uncertain
writes or failed cleanup. This local test did not exercise an actual auth
failure; the separate renewal fixture does. The two overlap first-PUT times
fell within idle variation. The measured overlap preflight was dominated by
indexed reads (123-136 ms), not a demonstrated queue hold. Keep admission
unchanged on this evidence. Reopen the 100-target decision only with an approved
equivalent cohort; the browser recorder is ready for supervised execution.

## Investigation Coverage: 12 December

This is a working map, not a claim of exhaustive coverage. The [visual ledger](../../../mutation-ui-visual-ledger.md)
owns UI-state inventory, the [Kahuna inventory](../../../01%20Research/01-kahuna-editing-inventory.md)
maps legacy behavior, and individual evidence below qualifies what was checked.
The remaining questions are not evidence that prior work never examined them.

| Workflow | Evidence available | Current investigation gap |
| --- | --- | --- |
| Activity and recovery | KUP-066/067 label repair, KUP-068 upload recheck, KUP-069 collection retry, KUP-070 lease identification, and KUP-071 restored lifecycle receipt; visual ledger. | Other operation-specific issues and recovery states; controlled receipts are not natural-incidence estimates. |
| Scalar, date and location metadata | Earlier metadata comparisons and command tests. | Current overwrite versus Description append/prepend/if-empty, source versus peer targets and raw-override preservation. |
| Keywords, people, subjects and labels | Local label pair below; existing list and label tests. | Removal, multi-value/partial outcomes and other list families in current local comparison. |
| Rights and derived metadata | Current same-category 100-target bracket, independent derived-value and unrelated-field checks below; earlier overlap studies. | Other categories, cohort sizes and failure/recovery states. |
| Leases | Cross-client syndication replacement and individual-removal witnesses, and large-selection read failure below. | Other terms, batch writes, and whether a failed refresh produces a visibly wrong summary; local lease service subsequently unavailable. |
| Upload | Current 17-file bracket, 20/100/500 JPEG series, mixed 34-file failure and recovery controls below; earlier studies. | Broader workloads and unfinished failure/recovery states. |
| Delete and Undelete | Five- and ten-image pairs below, plus deletion publication fixture. | Common settlement boundary, larger cohorts and navigation during work. |
| Library and archive | Current 10/100-target add/remove comparisons and bounded lease-refresh attribution below; existing command tests. | Other eligibility and larger-cohort behavior. |
| Photoshoot | Existing command tests and legacy inventory. | Set/clear behavior and effects on sibling images' inferred rights. |
| Manual Crop and Full frame | Cross-client manual crop and Full frame witnesses and controlled crop refusal below; existing owner tests. | Other failure/recovery states and any meaningful speed comparison. |
| Collection membership and tree commands | Local lifecycle witness below; existing collection tests and earlier membership pressure study. | Kahuna write comparison and current failure states. |
| Download and Share | Existing focused logic tests and visual inventory. | Current interactive outcomes and partial failures. |

**Graph boundaries:** target count, selected search-result corpus and total
indexed corpus are distinct. The label series holds the search corpus fixed
for 10 through 1,000 targets; the 1,500-target observation uses a different
corpus. No current series isolates total indexed corpus size while holding the
operation and cohort constant. Upload points vary bytes and starting corpus.
Plot independent checks separately from app-specific completion signals; do
not plot the mixed-upload error time as successful completion or infer a hard
capacity threshold from these local single observations.

## Backend Work and Correctness, 13 December

The evidence supports workload-specific differences in work sent to services,
not a whole-system or production resource percentage. In the
[100-image Library comparison](#library-add-and-remove-1510-image-corpus),
Kahuna issued about 10,100 singleton image GETs in an ordinary removal. A
no-lease diagnostic intercepted repeated selection-wide refreshes: around 130
GETs remained and Kahuna's app completion fell from roughly 30 s to 7.6 s.
Both paths preserved the final archive state and checked fields. This identifies
avoidable traffic and a latency mechanism, not a correctness failure caused by
load or a safe general lease cache.

In the [matched 100-image Rights bracket](#rights-parity-local-comparison-12-december),
both apps completed 100 Rights PUTs and 100 derived POSTs with correct results.
Kupua peaked at 20 browser-outstanding combined writes versus 47-60 for Kahuna.
Likewise, in the [500-image lifecycle pair](#delete-and-undelete-same-cohort-scale-13-december)
both apps sent one mutation per target; peaks were 3 versus 500. These are
different dispatch bursts, not lower total write counts or server concurrency.
Neither comparison isolates server CPU, database capacity, or contention.

The cited correctness losses have more specific explanations. In the
[concurrent upload comparison](#r014-kahuna-concurrent-retry-and-r012-comparison-19-november),
Kahuna's stale client-side check before a replacement write could overwrite
concurrent metadata. High traffic is not required for that race. In the
[mixed upload comparison](#mixed-upload-34-files-12-december), Kahuna abandoned
polling on 14 late jobs; all 34 eventually completed at the loader, but 13
expected follow-up descriptions remained missing. Backend delays were present;
the pair does not identify backend saturation or Kahuna traffic as their cause.

For a candidate, compare completed requests and targets by service, including
failed/retried work and effects on other actions, against exact independently
verified outcomes. Browser counts describe the workload, not resource cost or
available production headroom. Do not treat either Kahuna's fan-out or a low
aggregate utilisation figure as permission to load a particular dependency.

## Small Label Add: Ten-Target Pilot, 13 December

One foreground pair on disposable local Grid, Kupua then Kahuna. Vite Kupua
reported media-api mode and the mounted datasource was `ApiDataSource`; Kahuna
used the local media-api origin. The local Grid JVM was connected to the Docker
Elasticsearch listener, Docker LocalStack was running, and the label action
links pointed to local metadata-editor. No service or setting changed. Both
ordinary Search views had the same ordered first 25 results. Two disjoint
ten-image cohorts and a control had identical initial label sets. Selection
used the mounted Kupua store and scripted Kahuna checkboxes, with exact IDs
verified in each app before real Save controls were clicked. The Kahuna baseline
was refreshed after Kupua's arm to account for its new label on the other cohort.

| App | Admission signal | First label POST | Last acknowledgement | Visible label | App settlement | First sampled all-target match (start / return) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kupua | 5 ms | 311 ms | 1,131 ms | 55 ms | 2,319 ms | 2,000 / 2,145 ms |
| Kahuna | 2 ms | 3 ms | 310 ms | 886 ms | 852 ms | 1,101 / 1,198 ms |

Kupua visibility was optimistic, before any write; both visible times are
foreground DOM observations, not paint. Settlement was the mounted Kupua
receipt versus Kahuna's label batch-complete event; acknowledgements were
fetch headers versus XHR `loadend`. Kupua sent one mget at 49 ms, ten metadata
GETs at 152-154 ms and four later mgets starting at 449, 1,132, 1,633 and
2,134 ms. Individual mgets were not attributed to a specific owner or
predicate. Seven writes had acknowledged by 513 ms; the other three returned
at 1,121-1,131 ms. Kahuna made 30 image GETs; they are not individually
attributed. Both made ten successful label writes, peak ten browser-outstanding,
with no guard trips after two blocked transport controls per arm, no unknown
writes, and verified recorder cleanup. This does not measure server capacity.

Four independent mgets per arm at nominal 300, 650, 1,100 and 2,000 ms from
commit were separate from app traffic. Kupua observed 0/10, 0/10, 0/10 and
10/10 matches, Kahuna 0/10, 0/10, 10/10 and 10/10. Every sample returned all 21
images with unchanged effective and raw metadata and Rights; all 11 nontarget
label sets remained exact. A matching sample proves sampled state, not the
exact transition; Kahuna's first positive sample came after its batch event.

**Decision:** do not retime readback on this pair. The first positive Kupua
sample overlapped an app mget in flight; the preceding negative sample returned
at 1,301 ms. Roughly 0.82 s of the 1.47 s settlement difference was already
present at last acknowledgement. The roughly 0.31 s first-send gap coincided
with successful prerequisite reads; the three late acknowledgements are
unattributed. A reversed pair and singleton comparison would distinguish a
repeatable pre-send cost from a write or indexing tail. Neither this single
pair nor the earlier ten-target observations justify changing those checks.

**Singleton staging and partial arm.** Automated staging passed in both tabs
on disjoint one-image cohorts with the same ordered first 32 results and
matching starting labels. Only Kupua saved: first POST 95 ms, acknowledgement
152 ms, visible label 18 ms, mounted receipt 799 ms. The first all-target
independent match was the 651-815 ms sample; all four samples preserved the
checked raw/effective metadata, Rights and untouched control. One unexpected
guard trip rendered this arm unsuitable for a default-behavior timing comparison;
its route and time were not captured by that recorder version. The one write
was verified, with none unknown and wrappers restored. The Kahuna arm was not
sent, and the Kupua action was not replayed. In a plus/minus five-second local
log window there was one metadata-editor and five Thrall operation-marker lines,
with no ERROR markers in those two services; media-api had one ERROR marker.
These are uncorrelated window counts, not per-write phase timings.

**Clean singleton comparison.** Kahuna ran first. Its clean arm and Kupua's
next clean fresh-target arm used the same ordered result pool, matching starting
labels, one untouched control, and the same independent sampling offsets.

| App | First label POST | Acknowledgement | Visible label | App settlement | First independent match (start / return) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kahuna | 4 ms | 173 ms | 730 ms | 716 ms | 2,001 / 2,020 ms |
| Kupua | 69 ms | 112 ms | 14 ms, optimistic | 748 ms | 758 / 793 ms |

Both clean arms preserved the exact expected labels, raw and effective metadata,
Rights and the control. The 650 ms Kupua sample started late at 758 ms. Kahuna
still had no indexed match at the 1,100 ms sample. Its singleton app reads and
the common media-api mget use different backend paths (by-ID retrieval versus
an IDs search), so do not equate their observation times or infer an exact
index transition. The clean Kupua arm's preflight mget ran 10-44 ms and owning
metadata GET at 45-69 ms. The write itself took 43 ms. No guard trips or unknown
writes occurred in either clean arm, and cleanup passed.

An intermediate Kupua arm wrote a distinct new label at 82 ms, acknowledged at
140 ms and settled at 1,775 ms, but an unclassified same-origin POST route was
blocked at 1,455 ms. Independent post-run verification found the correct label
and preserved fields and control. This arm is not a default-behavior comparison
and was not replayed. The recorder now admits the product's exact read-only POST
allowlist. No additional allowed POST-read route was observed in the clean arm;
the blocked route's identity remains unknown.

**Singleton decision:** retain current behavior. Both prerequisites explain the
roughly 65 ms first-send gap in this pair, but final settlement differed by only
32 ms and Kupua acknowledged sooner despite the later send. Preflight resolves
fresh targets and eligibility; the owning read provides current label membership
so duplicate adds can be skipped. Ordinary metadata replacement also loads
original metadata and uses freshness checks for the merge. Do not generalize a
Label Add timing result to removing those reads. A settled ordinary metadata
witness is a better next cross-edit question than tuning Label Add from this pair.

**Where to spend the next measurements.** Small Label Add suggests prerequisite
read cost; it does not identify a safe read to remove or retime. The
[same-category Rights bracket](#rights-parity-local-comparison-12-december)
puts more of the comparable 100-target gap in the derived-write phase than
in the initial Rights acknowledgement. The [Library comparison](#library-add-and-remove-1510-image-corpus)
already attributes the large Kahuna setback to selection-wide refresh
amplification, so it is not evidence for a faster Kupua scheduler. Lifecycle
has a separate writer and observer; its [existing scale measurements](#delete-and-undelete-same-cohort-scale-13-december)
do not justify importing a Label or Rights policy. Use the same measurement
contract on a settled ordinary metadata edit before proposing a shared preflight
change. Keep network, final
state and recovery checks specific to the operation.

## Settled Singleton Description, 13 December

Question: does ordinary replacement have enough pre-send cost to make it a
better first lever than acknowledgement or readback? One local pair used
Kahuna Detail and Kupua Search Details, both foreground. Disjoint eligible
targets from the same verified Search pool started with no effective or raw
Description. Each committed an equal-length synthetic value using the real
editor and shared recorder. The same untouched control accompanied both.

| Arm | First PUT | Acknowledgement | First visible value | App settlement | First indexed match (sample start / return) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kahuna, blank to value | 4 ms | 140 ms | 10 ms | 697 ms | 1,101 / 1,125 ms |
| Kupua, blank to value | 153 ms | 212 ms | 1,378 ms | 1,361 ms | 2,002 / 2,049 ms |
| Kupua, value to value | 108 ms | 149 ms | 1,300 ms | 1,285 ms | 1,101 / 1,139 ms |

All three PUTs returned 200; exact effective and raw Description, all other
checked metadata and labels, Rights, and the untouched control were verified.
The guard allowed only the exact target and field-preserving payload and passed
both transport controls. No guard trips or unknown writes; wrappers restored.
Visibility is the first exact text observed in the DOM, not paint. Kahuna's
10 ms visibility is optimistic. Settlement is its matching `images-updated`
event versus Kupua's mounted receipt. XHR `loadend` and fetch headers differ.

In Kupua's paired arm, pre-send mget ran at 14-64 ms, original-image GET at
80-105 ms, and owning metadata GET at 107-152 ms. The follow-up arm had the
same sequence at 10-50, 56-76 and 77-108 ms. It was meant as the first arm in a
reversed pair but Kahuna's existing edit control did not become ready, even
after an app-view refresh. No second Kahuna save was sent. Do not treat that
arm as a second matched comparison or as evidence that Kahuna cannot edit the
field again by an ordinary user flow.

**Decision:** do not remove preflight or retime polling on these observations.
The first-write gap was 149 ms and the acknowledgement gap 72 ms versus a
664 ms gap in app settlement. This points investigation at post-write visibility
and publication rather than write admission. Kahuna's singleton app check and
the common indexed mget do not observe the same read path, so the event gap
alone does not identify a fix. In Kupua's follow-up, the first positive verifier
returned only 13 ms before an app mget started. That is not evidence of a large
avoidable poll interval; it does leave a specific question about response body,
predicate acceptance and publication after that read. Observe those boundaries
before changing cadence or optimistic presentation. No policy change selected.

**Kupua readback attribution.** One further settled replacement used the same
target, guard, foreground UI and independent verifier schedule. The recorder
observed each target mget's own `Response.json()` promise, without cloning the
response or adding requests. It checked the decoded raw and effective value
in memory and separately subscribed to the mounted receipt. The receipt's
`observed` transition follows accepted image publication in the operation
owner; it is not an exact CPU profile of the predicate.

| Boundary | Time from commit |
| --- | ---: |
| PUT dispatch / acknowledgement headers | 130 / 181 ms |
| Three nonmatching post-write mget bodies | 204, 723, 1,248 ms |
| Matching mget start / headers / JSON ready | 1,687 / 1,705 / 1,706 ms |
| Accepted publication reflected in receipt | 1,707 ms |
| Finished receipt / first visible exact DOM value | 1,793 / 1,808 ms |
| First positive independent sample start / return | 2,001 / 2,023 ms |

One successful write; both guard controls and cleanup passed, no trips or
unknown writes. Exact Description, preserved metadata, labels, Rights, and
the untouched control passed independent verification. JSON completed within
1 ms of headers on all measured mgets. The matching body advanced the mounted
receipt within approximately 1 ms, then about 101 ms elapsed to the sampled
visible text. That residual is not attributed to rendering or any one task.
Most post-acknowledgement time was spent before a matching indexed read; the
gap between the last negative and first matching reads does not reveal the
actual index transition. This bounded observation rules out a large JSON or
publication cost in this save, not an avoidable poll gap in general. Do not
retime polling or remove prerequisites on this evidence.

<a id="study-description-by-id-shadow-2026-12-13"></a>
**By-ID versus Search shadow check.** Two further same-target replacements
compared the existing media-api by-ID GET against independent indexed mget
at the same commit-relative offsets. The by-ID baseline had to match the
indexed before state and preserved fields. The three extra GETs per save were
measurement only: no earlier result entered the application, and its normal
observer, cadence and publication were unchanged.

| Arm | PUT ACK | First matching by-ID sample (start / return) | Paired indexed sample (start / return) | Matching app mget body / accepted publication / visible text |
| --- | ---: | ---: | ---: | ---: |
| E | 225 ms | 652 / 682 ms | 651 / 685 ms, old value | 1,262 / 1,263 / 1,365 ms |
| F | 550 ms | 1,102 / 1,130 ms | 1,101 / 1,133 ms, old value | 1,598 / 1,598 / 1,708 ms |

All shadow reads preserved the checked unrelated fields; final indexed readback
matched exact raw and effective Description and preserved labels, Rights,
metadata and the untouched control. Both guards and cleanup passed, with no
trips or unknown writes. The first positive by-ID response led accepted
publication by 581 and 468 ms, but sample timing does not establish exact
transition times or realizable UI savings. This is evidence of earlier
verified single-image data, not of faster Search indexing, safe broad
publication, or shared-service capacity. Do not add this probe on top of every
product save. Test a bounded use of the existing route for the edited field only
before considering a policy; keep existing Search reconciliation authoritative
for search membership and preserve all freshness and uncertain-outcome checks.

**Existing PUT response, no extra read.** Two additional guarded replacements
checked the successful response's parsed override object against the entire
metadata replacement sent. The exact object matched at 153 and 170 ms from
commit. In both, the first post-write indexed read was still stale. Accepted
indexed publication was at 712 and 710 ms; first visible text at 809 and
810 ms. Both independent checks found the intended raw/effective value and
preserved unrelated fields, Rights, labels and control; guard and cleanup
passed. No shadow GETs were run. These are opportunities for earlier field
feedback, not measured UI improvements.

The metadata-editor returns the override object from its completed store
operation; the command already parses it for the existing freshness witness.
Prefer testing this evidence over introducing another read. A candidate must
separately represent the exact Description stored at save time and the still
pending Search observation. Use it only for the same target and latest edit,
never publish it as a search result or use it to turn missing observation into
success. Missing, malformed or mismatched confirmation must not change the
display path. These single-client saves do not establish cross-tab ordering or
make an unobserved value current indefinitely.

**Scoped Details prototype.** On the same disposable local target, a guarded
replacement with the mounted prototype received exact stored confirmation at
176 ms and displayed the Description at 182 ms. The first three post-write
indexed reads were still stale; accepted indexed publication was at 1,708 ms
and the receipt finished at 1,803 ms. Independent final checks verified the
requested value and preserved unrelated metadata, labels, Rights and control.
No guard trips, unknown writes or extra verification route introduced by the
prototype. This is a single local behavior witness, not a general speedup or
production assertion. Focused coverage also tests mismatched evidence, another
selection and a newer draft. The operator rejected the two-stage spinner and
field-only presentation: it changed the visible clock, not confirmed completion.
The presentation code and its dedicated test were removed; keep the timings as
diagnostic evidence, not a policy result. Full units, E2E typecheck and focused
browser journeys passed with the prototype. The full browser rerun completed
after correcting the Upload Form native fullscreen-entry test race: 608
first-pass successes and two passes on retry (status badge sizing and hosted
commands). Neither test failed after retry. The fullscreen fix remains.

## One Indexed Read Retimed, 13 December

Question: can moving a read improve confirmed ordinary metadata completion
without adding work? In local Kupua Search Details after removal of the UI
experiment, one settled target received four equal-length Description changes
with a shared untouched control. Order was current / shifted / shifted /
current. Only the second app mget after successful acknowledgement, with the
exact target IDs, was delayed by 250 ms in the shifted arms. The browser
temporarily held dispatch, not results. Other requests, deadlines, and the
independent commit-relative sampling schedule were unchanged. The hold occupied
the existing app read turn; this is not a product scheduling implementation.

| Arm | ACK | Post-ACK app mget starts (ms from Save) | First accepted indexed publication | Finished receipt | App post-ACK mgets |
| --- | ---: | --- | ---: | ---: | ---: |
| Current A | 158 ms | 162, 662, 1,164 | 1,188 ms | 1,283 ms | 3 |
| Shifted B | 131 ms | 134, 883 | 924 ms | 1,021 ms | 2 |
| Shifted C | 153 ms | 156, 907, 1,157 | 1,184 ms | 1,280 ms | 3 |
| Current D | 121 ms | 124, 623, 1,124 | 1,166 ms | 1,251 ms | 3 |

All post-ACK app reads before the last were nonmatching. The held requests were
released after 250 and 251 ms; C's third read remained about 1,001 ms after
the first. All four writes and four independent mgets per arm completed. Final
raw/effective Description, other checked metadata, labels, Rights and control
passed; no guard trips, uncertain writes or cleanup failures. Independent
readbacks first matched at the 650 ms offset in B, and at 1,100 ms in A, C and
D. B's positive sample started 18 ms after the unshifted second read would
have started; it cannot establish that the earlier app read would have missed.

**Decision: keep the current cadence.** The shifted arm with earlier matching
state finished about 230-260 ms sooner than the current arms, while the other
did not improve. This small sequential bracket neither isolates the index
transition nor proves a repeatable cadence gain. The change can delay a save
already searchable at the ordinary second check. No additional polling or
product timing change is justified. Reopen only with a concrete plan to measure
earlier matches and delayed cases at a declared service budget.

## Rights Phase Attribution, 13 December

Two guarded local Kupua actions traced 24 exact targets from the mounted Search
editor (programmatic submission, not a UI speed comparison). The first changed
unset Rights to Publisher Photography; the second replaced only the creator in
that same category, on the same targets and with the same untouched control.
The observer passively timestamped the app's decoded mget bodies and matching
raw Rights. The interval from the first matching body to derived POST includes
any remaining client checks, continuation admission and dispatch, not separately
measured permit wait. No timing or scheduling setting changed.

| Boundary | Initial Rights | Same-category replacement |
| --- | ---: | ---: |
| Last Rights acknowledgement | 796 ms | 744 ms |
| Rights acknowledgement to first matching body, median / max | 1,491 / 1,906 ms | 1,413 / 3,509 ms |
| Matching body to derived dispatch, median / max | 2 / 4 ms | 2 / 4 ms |
| Derived POST round trip, median / max | 469 / 726 ms | 97 / 311 ms |
| Last derived acknowledgement | 2,814 ms | 4,209 ms |
| Mounted receipt finished | 4,034 ms | 5,342 ms |
| App mgets / requested IDs across the capture | 11 / 132 | 13 / 109 |

In the replacement arm, one independent shadow mget of all 24 targets began
652 ms after the last Rights acknowledgement and returned at 1,585 ms from
submit. It found 15 matching Rights values before any of those 15 derived
dispatches, and nine still did not match. The shadow did not feed the app and
is excluded from its work counts. Both actions verified 24 Rights and 24
derived changes, preserved checked unrelated effective/raw metadata, original
metadata and labels, and kept the control unchanged. No guard trips, uncertain
writes or cleanup failures. The traces don't establish an exact index transition,
shared-system headroom or Kahuna phase timings.

**Decision:** do not tune permits for this gap or bypass indexed Rights and grant
checks. These arms spent far longer waiting for a matching indexed read than
dispatching after it. The slowest target, not the median, can hold up the batch.
Next test whether one earlier grouped read gives a material verified benefit
without delaying slow targets or raising completed work beyond an agreed
budget. Preserve the existing later check and deadline; separately count calls
and IDs and check both the late tail and unrelated interactive saves. A 15/24
shadow match is evidence of opportunity, not approval to add polling or to
apply the same policy to ordinary metadata or lifecycle.

**Earlier optional check: stopped on budget.** A temporary browser logpoint
at the observer's next scheduling call was active in both arms. The recorder
identified all 24 same-action waiters and, in the candidate only, advanced each
existing optional check once by 350 ms (1,000 to 650 ms after the first miss).
Original later due times, deadlines, authorization and match predicates were
unchanged. No independent shadow reads during either action. Both arms used the
same resident cohort, same Rights category and publication, and new creator values
with independent before/after checks. This local instrumented comparison is not
a scheduler implementation or a browser/server capacity test.

| Boundary | 1,000 ms control | 650 ms candidate |
| --- | ---: | ---: |
| Last Rights acknowledgement | 1,408 ms | 675 ms |
| Rights ACK to first matching indexed body, median / max | 2,174 / 4,087 ms | 3,527 / 3,596 ms |
| Last derived acknowledgement | 4,950 ms | 4,386 ms |
| Mounted receipt finished | 6,145 ms | 5,576 ms |
| App mgets / IDs requested | 14 / 130 | 13 / 148 |

Both arms verified 24 Rights and 24 derived writes with checked preservation
and unchanged control; no guard trips or unknown writes. Logpoint and wrappers
were removed. The candidate finished 569 ms sooner overall, but the Rights
acknowledgement boundary was already 733 ms sooner. Last Rights ACK to receipt
was 4,737 versus 4,901 ms; that subtraction is diagnostic, not a causal estimate
because the phases overlap. The median wait to a matching indexed body worsened.
The trace shows total requested IDs, not that the retimed gate alone accounts for
every extra ID. Nevertheless, the candidate exceeded the predeclared local budget
of at most two more mgets and 12 more requested IDs per action. Stop after the
first pair, rather than running the planned reverse pair to seek a win. No
candidate selected. Revisit only with a specific way to reduce read work or
identify an earlier matching cohort without accelerating every target.

**Controlled scale boundary.** The shared Rights observer now has regression
coverage for one target above the 200-ID read limit and at the configured
selection cap (5,000 by default), with one in ten fixture values absent on the
first pass. At both sizes all first-pass matches settled independently, each
read stayed within 200 IDs, and the second pass read exactly the stale targets
once. With the defaults these are 201 + 21 and 5,000 + 500 requested IDs. These
are controlled observer outcomes with simultaneous waiters, not measurements
of browser latency, real indexing or server capacity. The real editor still
admits writes in bounded groups; existing execution tests cover group rollover,
Stop, and independent edit permits. A future performance candidate needs
representative real-path timing and correctness at more than one volume.

## Delete and Undelete: Same-Cohort Scale, 13 December

The operator authorized soft Delete and Undelete on a disposable local Grid.
Vite Kupua used local media-api mode; the Grid JVM had loopback Elasticsearch
connections. The checkout was `e5b54a718bd9`; served source was not independently
hashed. Both tabs had a 1306 x 915 viewport at DPR 2 when checked after the runs;
visibility was not continuously recorded. Selection used Kupua's mounted store
and Kahuna's results controller; the real two-step action controls were activated
with scripted clicks. Setup was excluded from the timings.

Both apps loaded the same ordered IDs, verified with a cohort fingerprint, and
advertised Delete for every target. To match starting state, Kupua first deleted
and restored 100 initially unarchived images. For the 500-image comparison it
similarly conditioned the additional 400. All conditioning writes acknowledged,
and independent reads verified the intended states and checked preservation.
Undelete archives images: all 500 remain restored and archived after the trial.
A separate cropped, non-deletable image was retained as an unselected control.

| Targets | Action | App | Last HTTP 202 | Batch event | Selection clear | Peak browser-outstanding writes |
| ---: | --- | --- | ---: | ---: | ---: | ---: |
| 100 | Delete | Kahuna | 1.573s | 2.276s | 2.345s | 100 |
| 100 | Delete | Kupua | 3.851s | Not captured | 5.387s | 3 |
| 100 | Undelete | Kahuna | 4.101s | 4.732s | 4.802s | 100 |
| 100 | Undelete | Kupua | 5.858s | Not captured | 7.487s | 3 |
| 500 | Delete | Kupua | 20.677s | Not captured | 22.221s | 3 |
| 500 | Delete | Kahuna | 8.905s | 16.209s | 18.442s | 500 |
| 500 | Undelete | Kupua | 31.990s | Not captured | 33.501s | 3 |
| 500 | Undelete | Kahuna | 13.942s | 20.720s | 22.431s | 500 |

Each measured arm issued exactly one successful mutation per target. Independent
post-action media-api reads returned every target with its explicit deletion marker
or its restored-and-archived state, as appropriate. Effective metadata, Rights,
labels, and crop and usage counts matched each target's before state. The separate
control remained undeleted with those checked fields unchanged. Raw metadata
overrides and lease state were not compared. The independent reads occurred after
app settlement and were not timed as a common confirmation boundary.

For 100 targets Kahuna ran its delete/restore pair first; for 500, Kupua ran first.
Each pair used the same cohort and archived starting state, but these are single
sequential observations, not balanced repeated benchmarks. Selection clear was a
Kupua store subscription versus a Kahuna DOM observer with a polling check; the
Kahuna batch event has different semantics. Fetch response headers and XHR loadend
are different acknowledgement boundaries. Browser-outstanding requests are not
server concurrency, and navigation during a batch was not tested. Do not infer a
production capacity limit or raise Kupua's concurrency from these numbers.

In-memory fetch/XHR collectors and local-only mutation guards were removed after
the runs; fetch guard controls passed in both tabs and an XHR guard control passed
in Kahuna. Both collectors recorded a successful target read. No guard blocks,
mutation failures, collector overflow or pending captured requests remained.
During 500-image actions, Kupua recorded 500 target GETs and ten mgets per action;
Kahuna recorded 500 target GETs per action through selection clearance. Their
callers were not individually attributed. A preliminary Kahuna setup requested
500 search results at once and received 422; no mutation was sent. Loading in
pages of at most 200 succeeded before the measured arms.

**Lifecycle scale attribution.** The client dispatches each group of at most
100 with three in-flight executions, then waits for that group's indexed
observation before admitting the next group. Thus a 500-target last-ACK time
includes earlier groups' observation waits; subtracting the final ACK from
settlement only captures the last tail. Do not attribute the 500-target gap
solely to write concurrency. The next controlled comparison should separate
first and last dispatch, final ACK, matching read and next-group admission
around 100/101 targets before choosing a lever. Delayed, rejected and uncertain
outcomes must retain their existing treatment; excluded targets must remain
untouched. A change that overlaps groups must bound outstanding unconfirmed
targets and prove Stop, session failure and browsing behavior before any local
bulk mutation comparison. A controlled 101-target fixture then held the first
indexed response after all 100 mock writes acknowledged. Target 101 did not
dispatch until the held response was released. Both groups were read once and
the final receipt confirmed all 101 targets. This verifies the dependency, not
its natural duration, shared-service cost, or a speedup from removing it.

**One-group overlap: controlled prototype, withdrawn after measurement.** A
temporary store variant let the next group write while the older group's
indexed verification was held, then waited before starting another group.
Mocked transport checks at 1, 101 and 500 targets confirmed exact dispatch and
final publication, sequential verification, and a peak of at most three writes.
With group one held, group two could write and group three could not. This
would increase the maximum targets with unresolved verification from 100 to
200. An unchanged write cap is not unchanged backend pressure: indexed reads
can now overlap writes. These are controlled ordering results, not a measured
speedup, completed-work comparison under real indexing, or capacity evidence.

The naive variant failed a session-loss fixture: group two lost its session
while group one's response was held; after restoration, the older response
could publish. Capturing the starting session loss marker and checking it
before dispatch and after awaited reads prevented old publication or third-group
admission in that case; the unknown write stayed uncertain and was not replayed.
The temporary code and fixture variants were removed, and the serial lifecycle
fixture passed again. No real lifecycle writes ran in this experiment.

**Decision:** keep serial groups for now. The remaining comparison is whether
one-group overlap materially reduces real independently confirmed completion
across rollover and a large action, with a declared budget for unconfirmed
targets and overlapping read/write work. Use equivalent disposable cohorts and
verify eligibility, protected targets, acknowledgement versus indexed state,
session loss, uncertainty, and browsing or unrelated editing during the batch.
Do not infer speed or acceptable service cost from the controlled hold.

### Bounded Lifecycle Overlap: Local 101 and 201, 14 December

**Question:** does overlapping one verification group with the next write group
shorten verified completion without increasing the three-write cap or weakening
lifecycle outcomes? On the operator's disposable local Grid, two paired sizes
used archived, undeleted, uncropped/unused images with fresh explicit Delete
actions and an untouched control. Within each size the exact cohort was the same
across modes. Each Delete was followed by a verified, archived Undelete before
the next Delete. The 101 pair ran serial then overlap; 201 ran overlap then
serial, spanning two rollovers. Each mode used the same source with a temporary
local switch. Commands were invoked through the app store with exact targets,
not native clicks or a browsing-responsiveness test.

| Targets | Action | Last 202, serial / overlap | Verified app completion, serial / overlap | App mgets / IDs, serial : overlap |
| ---: | --- | ---: | ---: | ---: |
| 101 | Delete | 4.959 / 3.164 s | 6.109 / 4.699 s | 4 / 136 : 3 / 118 |
| 101 | Undelete | 6.122 / 4.897 s | 7.267 / 6.481 s | 4 / 127 : 3 / 117 |
| 201 | Delete | 10.849 / 5.878 s | 11.996 / 7.564 s | 7 / 280 : 5 / 257 |
| 201 | Undelete | 11.711 / 9.718 s | 15.369 / 11.215 s | 7 / 233 : 5 / 223 |

First-group last ACK to group-two first write was 1,474/19 ms (serial/overlap)
for Delete at 101 and 1,486/17 ms for Undelete. At 201, same boundaries were
1,556/21 ms and 1,593/22 ms. Serial group two then waited about 4,084 ms to
start the last Delete, and 1,484 ms for the last Undelete; overlap gaps were
22 and 17 ms. These boundaries identify reduced admission wait, not reduced
per-write service latency. App by-ID reads equalled target count for every arm.
Indexed requests and requested IDs both fell here, excluding setup and the
independent verifier. The timing change can still increase simultaneous read
and write pressure and allows up to 200 instead of 100 unconfirmed targets.

Every arm returned exactly one successful 202 per target with peak three
browser-outstanding writes. Independent mgets after app settlement returned all
targets plus the control and verified explicit deletion or restored-and-archived
state, plus preserved effective/raw metadata, original metadata, Rights, labels
and crop/usage counts. No unexpected requests or unresolved receipts; guard
controls passed and wrappers/flags were removed. Both cohorts were left restored
and archived. The experimental source was withdrawn. Evidence is one local
pair per size, not production capacity, a physical interaction measurement,
or an observation of the maximum selection size under load.

**Decision:** select session-fenced one-group overlap for implementation and
regression validation, not deployment. The improvement appears at both sizes
with the same write cap and did not buy time with more completed app reads in
these arms. Keep bounded unresolved work and prove recovery, permission/protected
targets, browsing and unrelated editing while writing and verifying overlap.
Do not add more overlapping groups or assume production headroom. The previous
controlled tests supply behavior at one target and larger mocked batches, not a
substitute for the rollout budget or representative mixed-workload validation.

**Implementation validation.** The session-fenced two-group pipeline is now
implemented without increasing the three-write cap. Controlled tests verified
bounded admission at 1, 101 and 500 targets and that a session lost in the
successor group invalidates older held publication even after restoration.
The 201-target browser fixture withheld one Delete grant and held the first
indexed response: the second group wrote, the third waited, the protected
image received no write, and scrolling plus an unrelated Credit save completed.
These tests are correctness witnesses, not new natural timing or rollout data.
The corrected full Playwright rerun passed all 611 tests without retries. The
earlier two failures were in callers of a shared label-removal fixture; that
helper now waits for exactly one dispatch before checking the submitted state.

### Shipped-Source Shape Repeat: 500 Lifecycle Targets, 14 December

The implemented Kupua source, with no experimental switch, repeated the
[earlier 500-target workload](#delete-and-undelete-same-cohort-scale-13-december)
on disposable local Grid. The same catalogue size and 500 eligible archived
targets were observed; the earlier run did not retain an ordered cohort
fingerprint, so exact historical identity cannot be proven. The new arm used
one programmatic submission per action through the mounted lifecycle store,
with no setup on the measured clock. The earlier rows used the real confirm
controls and selection clear; the new endpoint is lifecycle store settled
with the exact confirmation receipt. These are corresponding completion
signals, not identical instrumentation. No Kahuna rerun was made.

| Action | Kahuna prior 202 / completion | Kupua serial prior 202 / completion | Kupua overlap repeat 202 / completion |
| --- | ---: | ---: | ---: |
| Delete | 8.905 / 18.442 s | 20.677 / 22.221 s | 13.397 / 14.901 s |
| Undelete | 13.942 / 22.431 s | 31.990 / 33.501 s | 21.535 / 23.009 s |

New Kupua sent 500 successful writes per action, peaked at three
browser-outstanding writes, and kept the four group rollover gaps within
19-26 ms after each preceding group's last acknowledgement. It recorded
500 singleton preflight reads per action, plus 10 mgets for 704 IDs on Delete
and 11 for 592 IDs on Undelete, excluding setup and independent verification.
Independent reads verified all explicit deletion markers and restored/archived
states, preserved checked unrelated effective and raw metadata, labels, Rights
and crop/usage counts, and found the separately selected crop-protected control
unchanged. The cohort was left restored and archived, with no guard trips or
unresolved writes and the recorder cleaned up. This repeat supports the local
speed gain at 500, not production capacity or a claim that either app always
wins. The historical and current 202 boundaries still differ for XHR and fetch.

## Label Add: 1,500 Targets, 12 December

On a 1,510-result local search, both apps selected the same 1,500 IDs using
the warm scripted Shift-range described below. Each then added a distinct label
through its real control; Kupua hydrated the targets after Kahuna's write.

| App | Last label POST ACK | App completion | Independent check | Correct labels / preserved fields | Save-window gaps over 100ms / maximum |
| --- | ---: | ---: | ---: | --- | --- |
| Kahuna | 34.309s | 50.528s | 75.205s | 1,500/1,500 | 465 / 167ms |
| Kupua | 34.266s | 35.503s | 36.386s | 1,500/1,500 | 51 / 222ms |

Each arm recorded 1,500 successful label POSTs; Kupua's receipt reported all
1,500 acknowledged and observed, zero excluded. Separate reads matched the
exact accumulated labels, checked unrelated effective/raw metadata, Rights,
crop and lease counts on all targets, and the untouched control. Kahuna's
capture also recorded 99 other XHR GETs ending with status zero; the browser
console reported 99 `ERR_INSUFFICIENT_RESOURCES` errors in the same broad
window, but individual requests were not attributed. Neither observation is a
failed label write. The app signals and fetch/XHR boundaries differ; independent
checks start after each signal. Samples are not physical-input or paint timing.
This is a single local pair on a different corpus from the 1,162-result series.
Guards and observers were removed.

## Warm Shift-Range Selection Scale, 12 December

Scripted first-item selection and Shift-click on the last item used the real
selection controls. Both apps selected the exact intended IDs. Search results
and target metadata were already at least partly warm; Kahuna loaded every
target resource before the action. Scrolling and loading are excluded. Kupua's
boundary includes completed range walking and metadata reconciliation;
Kahuna's is its selected-image stream plus visible count.

| Search corpus | Selected targets | Kahuna ready | Kupua ready | Kahuna maximum sampled gap | Kupua maximum sampled gap | Exact membership |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1,162 | 1,000 | 4.476s | 0.248s | Not captured | 125ms | Both 1,000/1,000 |
| 1,510 | 1,500 | 12.960s | 1.230s | 12.957s | 132ms | Both 1,500/1,500 |

At 1,500 the Kahuna callback sample recorded one gap over 100ms and Kupua two;
these are not physical-input or paint measurements. The 1,000 and 1,500 points
use different corpora and cache histories. Both actions succeeded: neither
establishes a maximum supported selection size. The separate model-selection
and label-save series below uses a fixed 1,162-image corpus.

## Library Add and Remove: 1,510-Image Corpus

One hundred identical local targets started unarchived and not otherwise kept
in Library: no labels, crops, leases or metadata overrides keeping them
persisted. A separate cropped control was not selected. The sequence was
Kahuna add, Kupua remove, Kupua add, Kahuna remove; target resources were
refreshed across clients before each relevant arm. Times are from the real
Library action; the independent 100-ID check starts after the app signal.

| Targets | Operation | App | Last archive PUT ACK | App completion | Independent check | Peak browser-outstanding archive PUTs | Correct / preserved |
| ---: | --- | --- | ---: | ---: | ---: | ---: | --- |
| 10 | Add | Kahuna | 0.235s | 0.954s | 1.253s | 10 | 10/10 |
| 10 | Add | Kupua | 0.388s | 1.939s | 2.164s | 10 | 10/10 |
| 10 | Remove | Kupua | 0.451s | 1.517s | 1.617s | 10 | 10/10 |
| 10 | Remove | Kahuna | 0.212s | 1.135s | 1.899s | 10 | 10/10 |
| 100 | Add | Kahuna | 24.543s | 30.437s | 32.616s | 30 | 100/100 |
| 100 | Add | Kupua | 3.091s | 4.443s | 4.790s | 20 | 100/100 |
| 100 | Remove | Kupua | 2.679s | 4.465s | 4.784s | 20 | 100/100 |
| 100 | Remove | Kahuna | 27.556s | 30.702s | 32.824s | 30 | 100/100 |

Each arm had one successful archive PUT per target. Separate reads verified the requested
archive state, checked metadata, raw overrides, Rights, labels, crop and lease
counts on all targets and the untouched control. Kupua's receipts reported
100 acknowledged and observed with zero excluded. Kahuna's final removal also
made 10,128 successful singleton image GETs during the action; that route count
was not attributed in the first arm. Guards and collectors passed controls and
were removed. App completion is Kahuna's batch event versus Kupua's editor
receipt; fetch and XHR boundaries differ. These are single local observations,
not shared-service capacity measurements. In the 10-target Kahuna add, an
in-memory attribution wrapper observed ten `images-updated` events and ten
`leaseService.getLeases` calls, each with ten images; 120 selected-image
singleton GETs completed during that action. The service's implementation
fetches each supplied image.

**Lease-refresh counterfactual.** On the same 100 targets, all independently
known to have no leases, a temporary in-page wrapper returned lease values from
the already refreshed image resources only during the next Kahuna add. It
intercepted 100 full-selection refreshes after 100 image-update events, with no
fallback; 130 selected-image singleton GETs remained. The app event was at
7.615s and the independent check at 8.115s. A subsequent normal removal, with
the wrapper restored, observed 100 update events, 100 lease refresh calls of 100
images, and 10,130 selected-image singleton GETs; its app event was at 31.024s
and independent check at 33.704s. Both arms made 100 successful archive PUTs
and preserved the checked fields and control. The earlier unmodified 100-target
add/remove were 30.437s/30.702s. This is one sequential no-lease counterfactual,
not a safe general caching design: concurrent lease changes were not tested.
It supports the read-amplification mechanism recorded as [KAH-002](../../../bug-backlog.md#kah-002),
not a production-capacity or universal speedup claim. All wrappers were removed.

**Large-selection refresh diagnostic.** With 1,500 images selected, deselecting
one triggered a single lease refresh for the remaining 1,499. A positive-controlled
read-only guard prevented mutations; the refresh wrapper and browser observer
recorded the following, excluding the separate positive-control GET:

| Selected after action | Target image GETs successful | Target GETs status zero / error | Lease refreshes rejected | Peak browser XHRs |
| ---: | ---: | ---: | ---: | ---: |
| 1,499 | 1,350 | 149 | 1 | 1,499 |

The console separately reported 149 resource-exhaustion errors. No incorrect
lease summary was demonstrated. A subsequent planned stale-summary witness was
blocked when the local lease service returned 500 even for a known control;
its logs pointed to an authentication-settings dependency failure, without
establishing why it occurred or whether it was related to the diagnostic. No
lease mutation was sent, and no service was restarted. This is a single local
read-only observation, not a general maximum selection size or capacity limit.

## Label Add Scale: 1,162-Image Corpus, 12 December

Both apps used the same ordered targets from a 1,162-result empty-query local
search. The first 1,000 had edit grants and no labels at baseline; a separate
image was an untouched control. Kahuna loaded target resources before scripted
selection through its selection model; Kupua used its selection store. Selection
readiness means the exact target membership and visible selected count, plus
Kupua's metadata reconciliation. This is synthetic setup, not a physical
shift-selection or an end-to-end selection limit. Cache warmth and differing
selection implementations are not controlled.

| Targets | App | Selection ready | Last label POST ACK | App completion | Independent check | Correct labels / preserved fields |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 10 | Kahuna | 0.108s | 0.397s | 0.944s | 1.560s | 10/10 |
| 10 | Kupua | 0.088s | 0.477s | 1.988s | 2.046s | 10/10 |
| 100 | Kahuna | 0.156s | 2.667s | 3.316s | 4.676s | 100/100 |
| 100 | Kupua | 0.643s | 2.611s | 4.331s | 4.651s | 100/100 |
| 300 | Kahuna | 0.539s | 5.972s | 6.640s | 8.017s | 300/300 |
| 300 | Kupua | 0.990s | 6.042s | 6.901s | 7.259s | 300/300 |
| 500 | Kahuna | 1.168s | 8.397s | 9.926s | 12.300s | 500/500 |
| 500 | Kupua | 0.963s | 10.704s | 11.910s | 12.330s | 500/500 |
| 1,000 | Kahuna | 4.523s | 17.560s | 24.386s | 34.076s | 1,000/1,000 |
| 1,000 | Kupua | 0.976s | 19.714s | 21.317s | 21.943s | 1,000/1,000 |

Each arm used a distinct label through the real Add label control, so later
arms encountered labels added by earlier arms. Selection times exclude target
loading and were sampled separately from saves. Kahuna's first 10-target save
was correct, but a verifier bookkeeping error invalidated its timed readback;
the table uses a second explicit, different label save and the first selection
measurement. All table rows returned the expected number of successful label
POSTs. Independent reads matched exact accumulated label sets, checked
unrelated metadata and Rights, and the control. App completion is Kahuna's
batch event versus Kupua's observed editor receipt; independent checks begin
after those signals and retry at 500ms when needed. Guards and collectors
passed controls and were removed. These are single local observations, not
balanced benchmarks. At 300 targets,
the selection sampler saw one Kahuna gap over 100ms (maximum 539ms) and none
for Kupua (maximum 80ms). During saves it saw 23 such Kahuna gaps (maximum
108ms) and two Kupua gaps (maximum 114ms). These are callback samples, not
physical-input latency. At 500, Kahuna's model-selection sample had one gap
over 100ms (1.168s), versus none for Kupua (maximum 90ms). Save-window samples
had 60 such Kahuna gaps (maximum 110ms) and three Kupua gaps (maximum 133ms).
At 1,000, model selection produced a 4.523s Kahuna callback gap versus a 137ms
maximum for Kupua. The save-window samples had 218 Kahuna gaps over 100ms
(maximum 127ms) and four Kupua gaps (maximum 159ms).

**Shift-range control at 1,000.** After loading all target resources and the
model-selection measurement, a scripted first-checkbox click and Shift-click on
the last target selected exactly the same 1,000 images in Kahuna; its action and
selected-count check took 4.476s. After the label saves, a scripted first-tick
and Shift-tick selected the same 1,000 in Kupua and reached reconciled readiness
in 0.248s, with one sampled gap over 100ms (maximum 125ms). Both paths were warm:
Kahuna had loaded the full range and Kupua had previously selected and hydrated
it. Neither observation measures physical input, cold range loading or a
maximum supported selection size.

## Mixed Upload: 34 Files, 12 December

This distinct mixed-format workload reexamines the earlier 34-file Kahuna
polling failure. Two fresh variants use the same 20 JPEGs, 13 TIFFs and one
PNG, with synthetic short names and distinct XMP labels. Email-bearing fields
were removed from the copies; all corresponding descriptions, actual file
dimensions and orientation matched the originals. One source required
ExifTool's malformed-EXIF tolerance; its checked fields still matched. Originals
were not modified. The browser tool supplied local files directly to each real
input; native picker UI time is excluded and the earlier hashing preflight
warmed the filesystem cache. This is not the preloaded JPEG workload below.

| Boundary | Vite Kupua | Kahuna |
| --- | ---: | ---: |
| Files / bytes | 34 / 816,319,038 | 34 / 816,319,071 |
| App-search corpus before arm | 1,442 | 1,476 |
| Last storage PUT acknowledgement | 25.285s | 14.964s |
| Last first-observed COMPLETED status | 237.775s / 34 | 105.538s / 20; 14 not observed by app |
| Last filename Description PUT acknowledgement | 238.277s / 29 | 104.258s / 16 |
| Application outcome | 34 complete at 239.346s | 20 uploaded, 14 polling errors at 119.203s |
| Correct independently read Descriptions | 34/34 | 21/34; 13 missing |

All Kupua identities were absent from local loader and media-api with positive
controls. It recorded 34 successful prepare, storage and queued-status requests,
735 successful status GETs and 29 filename PUTs; the editor had no attention or
pending follow-ups. Independent reads matched five embedded and 29 generated
Descriptions. The guard and collector passed controls and were removed; 18
other-route POSTs ended with status zero without captured causes. Frame samples
included 37 gaps over 100ms, maximum 411ms; these are not physical-input or
paint measurements.

The Kahuna identities were also absent from both services with positive
controls. Its bulk prepare, 34 storage PUTs and 34 queued-status POSTs returned
200. Fourteen jobs exhausted polling; the first error was sampled at 116.472s
and all jobs were terminal at 119.203s. The app observed 20 COMPLETED statuses
and sent 16 filename PUTs before its polling errors stopped those workflows.
An independent read after at least 186s found all 34 images: all 20 non-error
jobs had correct Descriptions, one errored job retained its embedded
Description, and 13 errored jobs lacked their expected filename Descriptions.
A later loader read showed all 34 COMPLETED, including all 14 errored jobs;
a later image read still found the same 13 Descriptions missing. No transfer
or edit was replayed. The 14 error states remained in Kahuna's job manager;
13 error messages were rendered in the inspected DOM. XHR, fetch and local-only
guard controls passed, no guard block occurred, and observers were removed.

This reproduces the earlier late-processing failure as [KAH-001](../../../bug-backlog.md#kah-001),
not a Kupua failure or a universal 34-file threshold. Kahuna's failed outcome
must not be graphed as a successful completion time. The two arms are one serial
local pair with different corpus sizes and uncontrolled backend load.

## Upload Scale Series: 20, 100 and 500 Files, 12 December

The following single serial pairs use evenly sampled JPEG subsets from the
same 500-file source workload, with 80% embedded Descriptions in each cohort.
All files were preloaded before a synthetic change on each app's real input;
each fresh identity was absent from local loader and media-api with positive
controls. File counts and bytes are both necessary axes: these points do not
represent the separate 17-file mixed-format workload below.

| Files | App | Bytes | Search corpus before | Last status or filename ACK | App completion | Verified Descriptions |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 20 | Kupua | 4,987,943 | 1,182 | 7.792s | 9.974s | 20/20 |
| 20 | Kahuna | 4,987,943 | 1,202 | 8.071s | 8.185s | 20/20 |
| 100 | Kupua | 26,677,071 | 1,222 | 33.863s | 33.967s | 100/100 |
| 100 | Kahuna | 26,677,171 | 1,322 | 36.427s | 36.742s | 100/100 |
| 500 | Kupua | 136,374,778 | 162 | 167.813s | 167.961s | 500/500 |
| 500 | Kahuna | 136,375,278 | 662 | 159.086s | 519.114s | 500/500 |

The common acknowledgement column is the later of the last app-observed
COMPLETED status and the last filename-Description PUT acknowledgement; it is
not an independently timed index-read boundary. Kupua's app completion includes
follow-ups; Kahuna's sampled uploaded state does not. Independent reads after
each arm matched every embedded and generated Description. The 20/100 arms
started with Kupua's selection cleared and Kahuna in a new upload tab. The 500
Kupua arm retained an earlier 100-image selection while Kahuna used a fresh tab.
The corpus grew between arms, and app/browser state and backend load were not
fully controlled. Do not fit a production throughput curve or infer a failure
threshold from these individual local pairs.

| Files | App | Sampled frame gaps over 100ms | Maximum gap | Long tasks over 100ms / maximum |
| ---: | --- | ---: | ---: | --- |
| 20 | Kupua | 14 | 500ms | 14 / 486ms |
| 20 | Kahuna | 21 | 636ms | 3 / 628ms |
| 100 | Kupua | 41 | 573ms | 35 / 559ms |
| 100 | Kahuna | 209 | 861ms | 4 / 626ms |
| 500 | Kupua | 187 | 401ms | 170 / 384ms |
| 500 | Kahuna | 1,258 | 15,179ms | 424 / 518ms |

Sampling stopped at each app's completion signal; these callbacks and long
tasks are not physical-input or paint measurements. All guards and observers
passed controls and were removed. A preliminary 20-file Kupua arm retained a
1,000-image selection; it completed correctly in 9.722s with 13 sampled gaps
over 100ms (maximum 651ms), and is excluded from the cleared-selection table.

**Status-zero diagnostic.** A separate fresh 20-file Kupua run, with selection
cleared and a positively controlled failure classifier, completed in 9.214s and
independently matched all 20 Descriptions. Its 14 status-zero fetches were
`AbortError` with their browser signals aborted: 12 count-class POSTs, one image
mget and one other API POST. The route class does not identify the caller, and
this sample cannot classify the earlier arms' status-zero requests. Browser
abort is not proof of upstream cancellation; [KUP-041](../../../bug-backlog.md#kup-041)
tracks that separate boundary. The diagnostic also sampled ten frame gaps over
100ms, maximum 467ms, but did not identify their cause. Both wrappers were
removed in reverse order.

### 500-File Detail

Two fresh 500-JPEG cohorts were generated from the same source files, with
distinct synthetic XMP labels. Each has 400 embedded Descriptions and 100
without; corresponding descriptions and dimensions were checked, and no
email-like metadata was detected. The files were preloaded as browser `File`
objects and delivered to the real input by a synthetic change event; native
picker and cold disk time are excluded. Before the first arm, all 500 hashes
were absent from local media-api and loader status, with positive controls.

| Boundary | Vite Kupua | Kahuna |
| --- | ---: | ---: |
| Files / bytes | 500 / 136,374,778 | 500 / 136,375,278 |
| App-search corpus before arm | 162 | 662 |
| Last storage PUT acknowledgement | 83.790s | 14.747s |
| Last first-observed COMPLETED status | 167.813s | 159.086s |
| Last filename Description PUT acknowledgement | 44.268s | 83.499s |
| App completion | 167.961s | 519.114s |
| Correct independently read Descriptions | 500/500 | 500/500 |
| Sampled frame gaps over 100ms / maximum | 187 / 401ms | 1,258 / 15,179ms |
| Sampled long tasks over 100ms / maximum | 170 / 384ms | 424 / 518ms |

The Kupua arm recorded 500 successful prepare, storage and queued-status
requests, 1,465 successful status GETs and 100 successful filename PUTs.
The upload store showed no pending or attention items and Activity displayed
`500 uploaded`. Independent reads matched all 400 embedded and 100 generated
Descriptions. The foreground sample recorded 170 long tasks over 100ms,
maximum 384ms, and no visibility change. Frame callbacks and long tasks are
not physical-input or paint measurements. The collector and local-only guard
passed controls, blocked no request and were removed. Another 447 POSTs ended
with status zero; their route and error causes were not retained, so they
cannot be attributed or classified as cancellations.

The subsequent Kahuna cohort was also independently absent from both services
with positive controls. A local cross-tab bridge passed a File SHA-1 control,
then supplied all 500 files to the real Kahuna input. It recorded one bulk
prepare, 500 successful storage PUTs and queued-status POSTs, 2,271 successful
status GETs and 100 successful filename PUTs. All 500 loader completions were
observed, and the upload manager was sampled with all 500 uploaded at 519.114s;
its sampled completion does not itself await filename follow-ups. Independent
reads matched all 400 embedded and 100 generated Descriptions. The XHR, fetch
and local-only guard controls passed, no guard block occurred, and the
observers and temporary bridge tab were removed. No visibility change was
recorded. The manager sample was scheduled every 250ms, but a busy page can
delay it; callback gaps are not proof of physical input or paint latency.

Both apps completed and preserved the checked data in this one serial pair;
Kahuna's sampled UI completion was about 351s later, after its loader statuses
and filename writes had already completed. The index grew between arms to
1,162 app-search results and backend load was uncontrolled. The app completion
contracts differ, frame-sampling overhead is present, and the user agents are
not a balanced bracket. This is a current local scale witness, not a universal
failure threshold, production-capacity result or proof of the jank source.

## Rights Parity: Local Comparison, 12 December

A fresh 100-image cohort had empty starting Rights, explicit edit grants, no
crops and no leases; a separate cropped image was retained as an untouched
control. Both apps computed the same ordered cohort fingerprint. Kahuna loaded
all target resources before synthetic selection; its real Rights form submitted
a synthetic creator. Its first arm recorded 100 successful Rights PUTs and 100
derived metadata POSTs, last acknowledgements at 4.808s and 5.698s, peak 51
browser-outstanding combined writes, and the Rights batch-complete event at
6.268s. Independent reads confirmed all 100 intended Rights and derived values,
preserved checked unrelated effective and raw override fields, labels, crop and
lease counts, and the separate control. XHR, fetch and local-only guard controls
passed; observers were removed.

The following Kupua arm is **invalid for the intended matched comparison**:
the browser driver appended the new Creator text to the existing text instead
of replacing it, and the combined value was submitted. The mounted editor
reported all 100 acknowledged and observed; independent reads confirmed all
100 Rights and bylines contained that actual combined value and preserved the
same checked unrelated fields and control. Its observer was removed. This is a
driver error, not evidence that Kupua appended a value submitted as replacement.
Do not use this arm's timing in the comparison. A future explicit attempt must
verify the actual input value before Save; no uncertain write is replayed.

Two subsequent Kupua saves used explicitly selected input text and verified
the exact Creator value before submission. Their 100 Rights PUTs and 100
derived POSTs all returned 200 in each arm, with peak 20 browser-outstanding
combined writes. Mounted editor receipts finished at 8.295s and 7.464s with
100 acknowledged and observed, zero excluded. Independent reads after each
matched every intended Rights and derived value, the checked unrelated raw and
effective fields, labels, crop and lease counts, and the separate control.
The final Kahuna arm reloaded its selected resources, verified all 100 current
values, and saved the other creator. Its 100 Rights and 100 derived writes
returned 200, peak combined writes were 51, and its batch event was at 5.653s;
the same independent checks passed. All relevant observers and guards were
removed. The first Kahuna arm changed the cohort from Unknown Rights, while
the later arms changed a creator within the same category. The independent reads
in this preliminary sequence were after the app signals, not timed to a common
readback boundary.

**Same-category bracket.** A subsequent Kahuna / Kupua / Kupua / Kahuna
sequence used the same 100 targets, alternating two verified synthetic Creator
values within GNM Photography. The selected values and exact memberships were
checked before each Save; Kahuna reloaded its target resources after the other
client's edits. After each app's completion signal, an identical read-only
100-ID media-api mget checked Rights, Byline, Credit and Image Type; when needed
it repeated after 500ms. Times are from Save, in seconds.

| Boundary | Kahuna first | Kupua first | Kupua second | Kahuna second |
| --- | ---: | ---: | ---: | ---: |
| Last Rights PUT acknowledgement | 4.682 | 4.641 | 4.362 | 3.703 |
| Last derived POST acknowledgement | 5.483 | 8.128 | 7.591 | 4.455 |
| App completion signal | 6.046 | 9.337 | 8.763 | 5.018 |
| All 100 independently verified | 7.409 | 9.726 | 9.124 | 6.253 |
| Verification reads | 2 | 1 | 1 | 2 |
| Peak browser-outstanding combined writes | 47 | 20 | 20 | 60 |

All four arms recorded 100 successful Rights PUTs and 100 derived POSTs.
Kupua's mounted receipts reported all 100 acknowledged and observed, with zero
excluded. Separate post-arm reads confirmed the checked unrelated effective
and raw override metadata, labels, crop and lease counts on all 100, and the
untouched control. Collectors and local-only guards passed positive controls,
reported no failures or overflow, and were removed. App signals differ:
Kahuna broadcasts batch completion; Kupua waits for its editor receipt.
The independent reads begin only after those signals and include response and
500ms retry timing; they are comparable checks, not exact backend transition
times. Fetch and XHR response boundaries also differ. This is one local bracket,
not a production or shared-service capacity result.

At this point the direct GET with omitted `q` returned 170 images, while the
default empty-query searches returned 162; the eight extra direct-GET hits had
soft-deletion markers. Omitted and empty `q` have intentionally different legacy
GET defaults ([deviations](../../../deviations.md)); both app searches used the latter.
All 100 selected targets were present in Kahuna's loaded results. Report 162 as
the app-search corpus, not 170, for this comparison.

## Upload Parity: Local Bracket, 12 December

The first arm of a planned Kupua / Kahuna / Kahuna / Kupua comparison used a
new 17-file cohort: ten JPEGs, six TIFFs and one PNG, 371,486,799 bytes.
It is based on the later 7 December workload; the exact 2 December source
manifest is not available, so this is not an exact rerun. Distinct XMP labels
create fresh identities and two email-bearing XMP fields were removed from all
variants. ExifTool checks found no email-like metadata and the same three
embedded descriptions and dimensions across each set. Browser input used local
files after preflight reading, not a cold native picker.

Before submission, all 17 first-arm identities were absent from both local
media-api and loader; a known image was a positive control for each. A loader
control then returned 502 before any files were submitted. Following the
operator's restart after laptop sleep, the Grid JVM was connected to loopback
Elasticsearch, five loader controls returned 200, and the full absence and
positive checks passed again. Sleep is a possible explanation, not an
established cause of the 502.

The first Vite Kupua arm recorded 17 successful prepare requests, storage PUTs
and queued-status POSTs, 17 first-observed COMPLETED identities and 14 successful
filename-Description PUTs. From the actual input change, the last storage
acknowledgement was 14.188s, the last first-observed COMPLETED status 106.194s,
the last filename PUT acknowledgement 106.469s, and the matching upload store
settled with no follow-up attention at 107.584s. Activity displayed `17 uploaded`.
Independent media-api reads matched all 17 identities and all 17 expected
Descriptions, including three embedded originals. A collector and local-only
guard passed positive controls, recorded no guard blocks or overflow, and were
removed. One other-route POST ended as a browser failure/abort without
attribution; no cause or downstream effect was established.

The following Kahuna arm used 17 distinct identities, independently absent from
the same services with positive controls; it contained 371,486,814 bytes. Its
real file input admitted all 17. The XHR and fetch collectors and local-only
guard each passed controls and were removed. Kahuna made one successful bulk
prepare, 17 storage PUTs, 17 queued-status POSTs, 483 successful status GETs
and 14 filename-Description PUTs. All 17 distinct statuses were observed
COMPLETED. From input change, the last storage acknowledgement was 9.801s,
last first-observed COMPLETED status 98.704s, and last filename PUT
acknowledgement 98.929s. Its matching upload-manager job was sampled with all
17 marked uploaded at 98.923s; unlike Kupua's store settlement this signal
does not itself await filename follow-ups. Independent media-api reads matched
all 17 identities and descriptions, including the three embedded originals.
There were no guard blocks or collector overflow.

The second Kahuna arm used another independently absent, disjoint cohort of
371,486,814 bytes. It recorded one successful bulk prepare, 17 successful
storage PUTs and queued-status POSTs, 17 COMPLETED identities, 466 successful
status GETs and 14 filename PUTs. Last storage, first-observed COMPLETED and
filename acknowledgements were 7.272s, 98.490s and 98.754s; the manager
sampled all 17 uploaded at 98.746s. Independent reads matched every image and
Description. XHR, fetch and guard controls passed; no guard block or overflow
was recorded, and observers were removed.

The final Kupua arm used a fourth independently absent, disjoint cohort of
371,486,799 bytes. It recorded 17 successful prepare requests, storage PUTs and
queued-status POSTs, 17 COMPLETED identities, 160 successful status GETs and
14 filename PUTs. Its last storage, first-observed COMPLETED and filename
acknowledgements were 14.612s, 105.978s and 106.395s; the matching upload store
settled without follow-up attention at 107.491s. Activity displayed `17 uploaded`.
Independent reads matched every image and Description. The collector and guard
controls passed; no guard block or overflow occurred and the observer was
removed. One other-route POST had status zero without a captured reason.

| Boundary, seconds | Kupua first | Kahuna first | Kahuna second | Kupua second |
| --- | ---: | ---: | ---: | ---: |
| Last storage PUT acknowledgement | 14.188 | 9.801 | 7.272 | 14.612 |
| Last first-observed COMPLETED status | 106.194 | 98.704 | 98.490 | 105.978 |
| Last filename PUT acknowledgement | 106.469 | 98.929 | 98.754 | 106.395 |
| App completion | 107.584 | 98.923 | 98.746 | 107.491 |

At the common later-of-status-or-filename-acknowledgement boundary, Kupua was
7.540s and 7.641s later than the adjacent Kahuna arms, about 7.1% of Kupua's
time. Each arm independently matched all 17 images and Descriptions. Kahuna's
sampled uploaded state does not await filename follow-ups; Kupua's store
settlement does. Fetch response headers and XHR `loadend` are different
boundaries, and visibility was not continuously recorded. The index grew and
backend load was uncontrolled. Local logs in the broader 16:48–17:05 window
contained ten loader and three media-api metrics-related error headers, no
other ERROR/FATAL headers in those services, and none in metadata-editor or
Thrall; no causal attribution was established.

This bracket repeats the direction of the [2 December comparison](#matched-large-file-upload-comparison-2-december),
but does not isolate transfer scheduling, backend processing or polling. The
earlier bounded-polling candidate remains an investigation opportunity, not an
approved change: extra reads can affect service load. No general production
parity or shared-capacity claim follows. Checkout HEAD was `244fc916898e`;
`kupua/src` and Vite config had no reported Git changes, but served module
contents were not independently hashed.

## Manual Crop: Controlled Refusal and Activity, 12 December

On the same local image, the real crop editor selected a new landscape crop.
A browser interceptor returned a synthetic 422 before the crop POST could reach
the service; it recorded one refusal and zero forwarded crop POSTs. Independent
readback retained all three existing exports. The editor stayed open and Activity
showed `Crop` / `Not saved`. After returning to Detail and clearing the existing
selection, `Select it` returned to Search and selected the intended image alone.
The local-only mutation guard passed a positive control and blocked no real
request; the interceptor was removed. This is a controlled rejection, not a
natural service failure, uncertain write, retry or acknowledged-but-unseen test.

## Full Frame: Local Save and Repeat, 12 December

The previously cropped disposable image was selected in Kupua. Its real
two-step Full frame action made one crop POST, HTTP 200. Independent media-api
readback showed the expected full-frame export at `(0, 0, 1280, 853)` alongside
both prior crops, with checked metadata, Rights and labels unchanged and no
collection membership. Once settled, the control reported `Already has a full
frame`; activating it again made no additional crop POST in the observed window.
Kahuna showed the full frame and loaded its thumbnail after reload. The local-only
guard passed a positive control, blocked no real request and was removed. This
is a single successful Kupua action and a cross-client read, not a Kahuna write,
failure/recovery or timing comparison.

## Collections: Local Membership and Tree Witness, 12 December

The disposable local tree was initially empty, so Kupua's authorized root
admin created a unique root, and its Browse tree created a child. Both create
POSTs returned 200 and independent collection-service reads showed the nodes.
With one explicitly selected image, the Browse action added the child path;
its POST returned 200. The collection service and media-api both showed that
exact membership, and Kahuna displayed it after reload. Before the add, the
collection service returned its normal no-record 404 and media-api showed no
membership.

Kupua's Browse removal returned 200; independent reads then showed an empty
membership list in both services, with checked metadata, Rights, labels and
crop count unchanged. Kahuna also showed no membership after reload. Kupua's
confirmed child deletion was verified by a fresh tree read; its browser
observer had expired before the action, so its response status was not
captured. The confirmed root deletion returned 202, and a fresh tree read
showed the original empty tree. The timed local-only guard covered both creates
and membership changes, but expired before child deletion; a new positively
controlled guard covered root deletion and was removed. This is a successful
Kupua lifecycle with cross-client reads, not a Kahuna write, failure-state or
speed comparison.

## Leases: Cross-Client Replacement Witness, 12 December

On the same disposable image as the crop witness below, the real Kupua Detail
form added an allow-use lease and an allow-syndication lease. Both POSTs returned
202 and an independent lease-service read showed both terms. Adding a deny-
syndication lease prompted for replacement; after confirmation the POST returned
202, the old syndication term was absent, and the unrelated allow-use term and
its notes remained. Its ID changed; its actor was unchanged. Kupua's Activity
badge remained at its two pre-existing issues. Kahuna, freshly reloaded, showed
the same two terms.

The real Kahuna form then confirmed replacement with allow-syndication; its POST
returned 202. An independent lease-service read showed the intended replacement
and the unrelated allow-use lease. Comparing all stored fields of that retained
lease against its pre-Kahuna state found only its ID changed; its actor remained
the same. The image's checked Description, labels and two crops remained. After
reload, Kupua showed both current terms, and its Activity badge still showed the
same two issues. Both local-only mutation guards passed positive controls and
blocked no real requests; observers were removed. This single-user success path
corroborates the identity-replacement part of [GRID-027](../../../bug-backlog.md#grid-027),
not its possible attribution change or failure-between-writes scenario. It is not
a matched timing comparison or proof of other lease paths.

**Individual removal.** Kahuna's confirmed delete removed the syndication
lease, HTTP 202; an independent lease-service read retained the unrelated
allow-use lease. Kupua still displayed the old cross-client value until it was
reloaded. Its confirmed delete of the remaining use lease also returned 202;
an independent service read was empty and Kahuna showed no leases after
reload. Both positively controlled local-only guards blocked no real requests
and were removed. These are sequential different-target-type removals, not a
timing comparison or proof of live cross-client synchronization.

## Manual Crop: Cross-Client Local Witness, 12 December

On a disposable image from the fresh Upload batch, unknown Rights initially
disabled cropping. The real Kupua Rights form set a synthetic local GNM
Photography creator; the Rights PUT and derived metadata POST returned 200,
and an independent read confirmed the resulting Rights, creator and credit.
Kupua's real crop editor then saved a square without its circular mask, with
bounds `(213, 0, 853, 853)`; its crop POST returned 200. An independent
media-api read showed one matching square export and 853 x 853 master. Kahuna
listed the export and loaded both its thumbnail and selected image.

Kahuna then saved a 16:9 crop of the same image, with bounds
`(0, 66, 1280, 720)`; its crop POST returned 200. An independent read returned
both exports with the requested bounds, aspect ratios and master dimensions.
After reloading Kupua, both crop thumbnails appeared and its selected Kahuna
crop loaded at 1280 x 720. The two untouched batch peers retained their checked
metadata, Rights, labels and filenames and had no exports. Local-only mutation
guards passed positive controls and blocked no real requests; both observers
were removed. This checks successful creation and cross-client display, not
pixel-level correctness, failure handling, timing parity or concurrent edits.

## Signed Upload: Existing Images and Same-Batch Copy, 12 December

Two diagnostic submissions each selected the same three existing local images
and a fourth filename containing byte-identical bytes to the first. The repeat
captured the actual input change: all four filenames were present. A source
logpoint observed the same-batch repeated-hash branch once. In each submission,
the browser observer recorded three successful prepare requests, three storage
PUTs and three queued-status POSTs; no non-local mutation was dispatched and
the observer reported no overflow. This is client-side request evidence, not a
measurement of backend bandwidth or a Kahuna timing comparison.

Activity displayed `3 already in Grid` and listed the three distinct filenames,
without a separate entry for the fourth. The omitted copy is the explicitly
accepted [same-submission coalescing trade-off](../../../deviations.md): the first
filename owns the result and later identical files have no separate receipt.
Independent reads after each submission returned all three images with their
checked metadata, Rights, labels and original filenames unchanged. The
observer and logpoint were removed. The separate opportunity to skip transfers
of images already in Grid remains [KUP-065](../../../bug-backlog.md#kup-065).

## Label Add: Partial Local Arm, 12 December

An exploratory ten-image Vite Kupua selection used a fresh synthetic label and
the same eligible, restored cohort as the lifecycle comparison below. Fresh
before reads confirmed the label absent from all 20 intended comparison targets
and a protected control. The mounted selection store established membership;
the real Details Add label control submitted the action. A positively identified
mounted editor subscription and bounded fetch observer captured the receipt and
requests; setup and later verification were outside the timed action.

The receipt finished at 1.197 s from commit with nine acknowledged and observed,
one rejected and zero excluded. Nine label POSTs returned 200, the last at
0.549 s; a tenth owning metadata GET returned 502 before its label POST. Peak
browser-outstanding label POSTs were nine. Independent mget returned all 21
images: the nine saved targets had the intended new label and checked effective
metadata and Rights unchanged, while the other cohort and protected control
retained their original labels and checked metadata. The tenth target did not
receive the label. Activity reported `Not saved on 1 of 10`, and `Select it`
selected the precise failed target. A later fresh singleton read could read it
but still found the label absent. No failed or uncertain operation was replayed.

The browser failure was on a read before dispatch, not a label-service refusal.
The operator supplied a Vite proxy error at 15:07:59 reporting `getaddrinfo
ENOTFOUND` for the local metadata hostname and the same image; the recorded
browser request ran from 15:07:59.455 to 15:07:59.538 UTC. This identifies a
local name-resolution failure at the proxy boundary, not a metadata-editor
rejection. The metadata hostname had no `/etc/hosts` entry but three later Node
lookups resolved to loopback; twenty later owning metadata reads returned 200.
Local API and loader names already had loopback entries. The historical
[local API DNS mitigation](../../../../experiments/es-transport/earlier-e2e-perf-failures.md#local-api-dns-failure-and-retained-mitigation)
preserves the HTTPS hostname using a targeted hosts entry; adding one for this
metadata hostname is a local operator decision, not a product fix or proof of
the underlying intermittent DNS cause. The broader nginx error window also
contained loopback LocalStack connection refusals, but no request-level link to
this 502 was established. Metadata-editor had no ERROR headers in the window;
media-api and loader had recurring metrics-related errors.

The observer was removed. This is a valid partial outcome, not a successful
ten-image timing baseline or evidence of frontend data loss; a Kahuna comparison
cannot establish speed parity against this incomplete arm. The failed edit was
not replayed.

**Hosts mitigation and distinct-label retest.** The operator added a loopback
hosts entry for the local metadata hostname. Node's system lookup returned only
loopback, and the already-running Vite process successfully proxied a fresh
metadata read for the previously failed image without a restart. Twenty further
concurrent owning metadata GETs across both cohorts returned 200. This confirms
the current setup works, not that intermittent DNS failures are generally fixed.

A different synthetic label was absent on all 20 targets and the control. In a
sequential Kahuna-then-Kupua pair, scripted selection setup preceded the real
label-entry controls; neither arm retried the earlier failed edit. Kahuna sent
ten label POSTs, all 200, last acknowledgement 0.249 s from Save, peak ten
browser-outstanding, and its label batch-complete event fired at 0.793 s. Kupua
sent ten label POSTs, all 200, last acknowledgement 0.462 s, peak ten, and its
actual mounted editor receipt finished at 0.940 s with ten acknowledged and
observed, zero excluded. Kupua also made ten owning metadata GETs and three
mgets; Kahuna had 30 singleton image GETs, not attributed to specific callers.
No failed requests or collector overflow were recorded; observers were removed.

Independent mgets after each arm returned all 21 images. Both cohorts had their
exact expected labels and unchanged checked metadata and Rights; the control
remained unchanged. The earlier failed label remained absent on its target.
The two cohorts were distinct and nine Kupua targets carried the prior trial's
label, so starting label sets were not identical. Media-api logged recurring
metrics error headers in the broad retest window; metadata-editor and loader had
no ERROR headers. These are single local observations with different completion
signals, not a production result, balanced bracket or proof of DNS stability.

## Soft Delete: Five-Image Local Pair, 12 December

The operator authorized mutations on a disposable local Grid and restarted the
backend before the trial. Vite Kupua used `ApiDataSource` with local API topology;
Kahuna was the legacy frontend. The Grid JVM had loopback connections to local
Elasticsearch. Checkout HEAD was `244fc916898e`; `kupua/src` and Vite config had no
reported Git changes, but served module contents were not independently hashed.

The existing scrolling publication browser case was extended to select a resident
Grid image, publish an explicit deletion marker, retain its and its neighbours'
geometry and selection, block ordinary image actions, and skip it in Detail
traversal. The three existing density cases passed; Table and Justified retained
their unavailable-slot checks. This is an isolated fixture, not a real Delete.

Fresh reads identified ten distinct images with no crops or usages and explicit
Delete grants, plus a crop-protected control without a grant. Five were assigned to
each app. Kupua selected through its mounted store; Kahuna used scripted selection
controls. Both used their real two-step Delete controls with scripted clicks. The
first Kupua confirmation expired during tool interaction and sent nothing; the
measured action used both activations in one browser job. Selection and independent
verification reads are outside the action timings. Bounded in-memory request
observers were removed; Kupua fetch collection saw a positive mget control. Kahuna
XHR collection observed all five actual Delete responses.

| Boundary | Vite Kupua | Kahuna |
| --- | ---: | ---: |
| Targeted soft deletes / HTTP 202 | 5 / 5 | 5 / 5 |
| Last response from confirmation | 514 ms | 207 ms |
| Peak browser-outstanding Delete requests | 3 | 5 |
| App completion event | Not captured | 764 ms |
| Selection cleared | By first check at 5.18 s | By first check at 4.42 s |
| Independent explicit deletion markers | 5 / 5 | 5 / 5 |

Independent mgets after each arm returned all 11 images. For each app's targets,
checked effective metadata, Rights, labels and crop/usage counts matched their
before state. The five other-arm images and protected control retained their expected
deletion state and checked metadata and crop/usage counts; the protected control's
Kupua Delete action was inactive. This does not exhaustively compare every field.
Both apps cleared selection; no Activity issue remained visible on Kupua at the
first check. Kahuna's completion event is not independent state confirmation.

The broader local log window contained ten Delete mentions and recurring media-api
CloudWatch/metrics errors, including before these actions; no causation or server-side
request duration was established. Metadata-editor and loader had no ERROR headers
in that window. This is one sequential local pair on different images, not a matched
bracket, physical-input measurement, production benchmark, or proof at larger sizes.
The ACK difference does not establish a comparable end-to-end completion difference.

**Kupua Undelete follow-up.** The same five Kupua targets were found in a normal
`is:deleted` search, then selected through the mounted store. Fresh mget returned
all five with explicit deletion markers; the UI offered Undelete. Scripted
two-step confirmation sent five PUTs, all HTTP 202: the last acknowledgement
was 1.322 s from confirmation, peak browser-outstanding PUTs were three, and a
selection-store subscription observed the selection clear at 2.529 s. Two mgets
were observed during the action; the bounded fetch observer recorded no failed
requests or overflow and was removed. An independent later mget returned all
11 targets and controls: all five restored images had no deletion marker and
were archived, their checked effective metadata, Rights, labels and crop/usage
counts matched baseline, and the five still-deleted Kahuna targets plus the
protected control retained their expected state and checked fields. This is one
local scripted-input observation, not an exhaustive integrity test.

**Kahuna Undelete follow-up.** The other five deleted targets were found in a
normal `is:deleted` search and selected through scripted controls. Scripted
two-step confirmation sent five PUTs, all HTTP 202: the last acknowledgement
was 461 ms from confirmation and peak browser-outstanding PUTs were five. The
Kahuna `images-undeleted` event fired at 1.020 s and a DOM observer saw selection
clear at 1.034 s. Ten singleton image GETs were observed; the bounded fetch/XHR
observer reported no failures or overflow and was removed. An independent mget
returned all 11: all five Kahuna targets had no deletion marker and were archived;
their checked effective metadata, Rights, labels and crop/usage counts matched
baseline. The five previously restored Kupua targets and protected control retained
their expected state and checked fields.

The observed selection-clear times, 2.529 s in Kupua and 1.034 s in Kahuna,
use different observers and include different frontend behavior. Both were
captured before the independent reads, not at the independent-confirmation
boundary. The sequential five-image pair is a lead on local latency and request
pressure, not a balanced benchmark, production claim or justification to increase
concurrency. The restored images remain archived by Grid's Undelete contract.

**Ten-image Delete follow-up, reversed order.** Both normal Search views had the
same initial 32-image order. Fresh singleton reads established two disjoint sets
of ten with explicit Delete grants and no crops or usages; each set had five
already-archived images. Kahuna ran first, using scripted checkbox selection and
two-step confirmation; Kupua followed with store-based selection and scripted
confirmation. Selection setup and independent verification reads were excluded.

| Boundary | Kahuna | Vite Kupua |
| --- | ---: | ---: |
| Delete requests / HTTP 202 | 10 / 10 | 10 / 10 |
| Last acknowledgement from confirmation | 300 ms | 551 ms |
| Peak browser-outstanding Delete requests | 10 | 3 |
| App completion event | 845 ms | Not captured |
| Selection clear | 869 ms, DOM observer | 1.696 s, store subscription |
| Independent explicit deletion markers | 10 / 10 | 10 / 10 |

Kahuna's observer recorded 20 singleton image GETs; Kupua's recorded ten
singleton image GETs and two mgets. No failed requests or recorder overflow
were recorded. Kupua's fetch collector passed an mget positive control; actual
Kahuna Delete responses positively witnessed its XHR collector. Each independent
mget returned all 21 images. Target effective metadata, Rights, labels, archived
state and crop/usage counts matched baseline; the ten other-arm images and the
protected control retained their expected deletion states and checked metadata
and crop/usage counts. The protected control was not included in either action.
Observers were removed after each arm.

This is a second small, sequential local pair with different cohorts and unequal
selection-clear observers, not an ABBA bracket at one workload or a production
capacity test. The independent checks were after app settlement, not timed as a
common boundary. Both sizes show a local acknowledgement and selection-clear
gap, but they do not by themselves justify changing concurrency or establish the
cost of a larger selection.

**Ten-image Undelete follow-up, reversed order.** Both `is:deleted` views
contained their exact ten-target cohorts from the preceding Delete pair. The
same setup and scripted confirmation methods were used, Kahuna first. A
store subscription measured Kupua's selection clear; a DOM mutation observer
measured Kahuna's. Both request collectors were bounded and removed; Kupua's
passed an mget control and Kahuna's observed its actual PUT responses.

| Boundary | Kahuna | Vite Kupua |
| --- | ---: | ---: |
| Undelete PUTs / HTTP 202 | 10 / 10 | 10 / 10 |
| Last acknowledgement from confirmation | 498 ms | 579 ms |
| Peak browser-outstanding PUTs | 10 | 3 |
| App completion event | 1.054 s | Not captured |
| Selection clear | 1.078 s | 4.347 s |
| Independent restored and archived | 10 / 10 | 10 / 10 |

Each independent mget returned all 21 targets and controls. Checked effective
metadata, Rights, labels and crop/usage counts matched baseline for all restored
targets; the other arm and protected control retained their expected state and
checked metadata and crop/usage counts. Kahuna made 20 singleton image GETs;
Kupua made ten singleton image GETs and three mgets. No failed requests or
recorder overflow were recorded. The later independent checks were not timed as
the same completion boundary. Local media-api logged two CloudWatch/metrics
error headers in the broader period; metadata-editor and loader logged no ERROR
headers. No timing impact is established.

In Kupua, the three mget responses ended at 0.623, 1.741 and 4.284 s from
confirmation, shortly before the 4.347 s selection clear; their callers and
bodies were not captured. The lifecycle owner has a bounded 0/1/2.5/5 s readback
sequence, but route timing alone does not prove those requests were its reads or
that an earlier read would have confirmed all targets. Kahuna's 20 GETs ended by
1.050 s. The consistent local selection-clear gaps across two different sizes
and the ten-image observation tail warrant a controlled, caller-attributed
readback study before changing polling. Neither browser outstanding requests nor
local CloudWatch behavior establishes shared-service capacity or server work.

**Readback attribution control.** The ten Kupua targets were explicitly
deleted again and all ten deletion markers independently verified before a
second scripted Undelete. Source-mapped logpoints in the actual lifecycle owner
recorded counts only. Ten PUTs returned 202, last at 0.682 s from confirmation;
the owner received ten images at 0.741 s but matched and accepted none. Its next
read returned ten at 1.828 s and matched and accepted all ten. Selection cleared
at 1.884 s. A later independent mget returned all 21 images, confirmed all ten
restored and archived, and matched checked effective metadata, Rights, labels,
crop/usage counts and the other cohort/protected controls. The fetch recorder
reported no failed requests or overflow; the observer and logpoints were removed.

This positively attributes these two reads and decisions to the lifecycle
owner, and establishes that its first response did not satisfy the restore
predicate in this particular repeat. It does not locate the exact backend
transition between reads, attribute the earlier 4.347 s run's three mgets,
or measure a shorter polling candidate. Logpoints add diagnostic overhead.
Any candidate still needs a matched comparison of correct confirmation,
request cost and failure behavior before changing the policy.

## Signed Re-upload Lookup Timing, 12 December

Foreground Vite Kupua at `c859111f44`, using the disposable local Grid and signed transport. Used the real upload store and submission path with an in-memory fetch probe, not native picker timing or a shipped feature. The probe started one authenticated exact-ID read alongside preparation and scored only validated responses delivered before the storage PUT. The grace variant waited at most a nominal 25 ms after preparation if the read was pending, with a 250 ms batch budget; this was implemented at the prepare-response boundary, before any existing transfer-recovery work. Browser timers can overshoot. No transfer was skipped or replayed.

Each arm used two known matches (187 KB and 51.3 MB JPEGs) and two distinct fresh controls (187 KB and 9.3 MB JPEGs) verified absent before submission. The small seed was generated in browser memory; the large files came from the cached large-reload cohort, with fresh variants made using JPEG comments. Six arms ran no-wait/grace/grace/no-wait at normal timing, then no-wait/grace with 40 ms injected only into delivery of the lookup result. A separate no-lookup/no-wait/no-wait/no-lookup bracket used equivalent files and fresh controls.

| Condition | Known matches before transfer | Deliberate wait | First PUT / batch settled |
|---|---:|---:|---|
| Normal, no wait (including bracket) | 8/8 | 0 ms | Bracket: 75-85 ms / 9.20-9.93 s |
| Normal, grace | 4/4 | 0 ms | 68-83 ms / 7.81-7.84 s |
| Lookup delivery +40 ms, no wait | 0/2 | 0 ms | 60 ms / 8.98 s |
| Lookup delivery +40 ms, grace | 2/2 | 86 ms summed | 122 ms / 9.23 s |
| No-lookup control bracket | Not checked | 0 ms | 83-108 ms / 8.84-10.09 s |

All 42 attempts including seeds had one HTTP-200 storage PUT, acknowledged queued notification, and a clean settled app outcome. Independent reads verified all 22 distinct identities. No fresh control was scored as a prior match. The probe blocked no requests and was removed. Batch settlement includes normal follow-ups; timing starts at store submission, not file selection, and does not measure paint.

**Recommendation:** start with no deliberate wait if implementing the lookup. Grace added no coverage at normal local timing, but recovered both delayed positives in one controlled pair. The baseline bracket did not show a consistent slowdown; its sample cannot rule out contention at scale. Lookup-only delay is not whole-network throttling or a production latency profile. The 250 ms batch ceiling was not exercised; no production policy, scale benchmark, or UI implementation was validated by this probe.

## Hosted 500-File Kupua Repeat, 8 December

One foreground hosted Kupua run on the disposable local Grid repeated the
[1 December workload](#post-fix-500-file-upload-and-overlap-1-december) on
commit `13bab18a8d`, bundle `index-Cwrfy0Yw.js`. The retained
`form-retest-500-V8kTyE` cohort has 500 unique JPEG hashes, 136,029,378 bytes,
100 files without embedded Descriptions and 400 with them. Its corresponding
files match the retained comparison copy after removing JPEG comments; which
folder supplied the earlier Kupua arm is not established. First, middle and
last were absent from the local loader and image API; five positive-controlled
image-API mgets found all 500 absent. A temporary loopback bridge preloaded the
files, then stopped before the real input received a synthetic change event.
The local-only request guard passed a positive control and blocked no workload
requests. Native picker, cold file I/O and shared-service capacity were not tested.

All 500 preparations, storage PUTs and queued notifications, and all 100
filename Description PUTs, returned HTTP 200 exactly once. The last storage
acknowledgement was at 50.93s, the last queued acknowledgement at 50.95s and
the last Description acknowledgement at 57.46s from input change. The first
one-second descriptor sample with all 500 complete and no metadata attention
was at 163.00s. The app made 2,018 successful loader status GETs. Independent
reads matched all 500 image identities and expected indexed Descriptions, and
all 100 generated filename Descriptions in the metadata source. The browser
recorded 447 aborted other-route fetches without attribution; abort does not
establish upstream cancellation. No page error or guard block was recorded.
The foreground frame sampler, which continued past settlement, saw one gap over
50ms, maximum 61.1ms, and no gap over 100ms. These are callbacks, not physical
input or presented-frame measurements.

After verifying source values, the Description arrow and Byline arrow each
targeted 499 peers. A scripted click submitted Byline 0.3ms after the first
Description acknowledgement. Each peer received two metadata PUTs, all 998
HTTP 200; the last first-field acknowledgement was at 13.24s, the first
second-field write began at 13.59s, and the last second-field acknowledgement
was at 24.44s from the first click. The actions overlapped in submission, not
in same-family write dispatch. Independent source and image-API reads matched
both intended fields on all 500; unrelated fields were not compared. No
exclusion or error notice remained. The source-field automation appended extra
characters to Byline and caused multiple source saves; the actual saved value
was verified before the arrows and used for the checks. This is a driver
limitation, not evidence of a product defect. Receipt completion times were
not recorded.

During the bounded upload window, local logs contained three loader metrics
errors, 32 Thrall CloudWatch metrics warnings, 500 loader warnings about asking
the PNG optimiser to handle an unsupported MIME type, and 502 media-api 404
warnings. One Thrall sync check reported a cohort image as extra in S3 during
ingestion; all 500 were indexed on the later independent read. The bounded
arrow window contained four Thrall metrics warnings and no ERROR/FATAL headers
in the four checked services. No causal link between these warnings and the
timings is established. Unlike the earlier run's queued-status 400s, all 500
queued notifications here returned 200. Different service state, growing index,
instrumentation and one local run prevent attributing timing differences to
the code change or treating this as a matched benchmark.

## Manual Batch Correctness Follow-Up, 8 December

Three disposable-local Search trials used real Details controls, with scripted
overlap after the first Description acknowledgement. Independent source and
index reads confirmed the intended values: 40/40 Description, Title and label;
100/100 Rights, Byline, Credit and Image Type; and 99/99 Description and Byline
on a fresh cohort. Each expected write returned 200 exactly once; checked
unrelated fields and untouched controls stayed unchanged. Four label writes
began before the final Description acknowledgement; the second metadata write
family in both overlap trials began only after the first finished. The Rights
trial reused the first cohort after the 40-image trial. Thrall logged six
metrics warnings; no ERROR or FATAL headers were seen in the bounded service logs.

An earlier 99-image setup was invalid: the driver appended to a prefilled Byline
and its guard blocked all 99 Byline writes before dispatch. Do not combine it
with the successful fresh repeat. These are correctness witnesses, not matched
performance or physical-input measurements. They did not cover Stop, reload,
leases, collections, photoshoot or cross-client edits, and do not close
[KUP-060](../../../bug-backlog.md#kup-060) or refute the equal-timestamp indexing defect.

## Matched Large-File Upload Comparison, 2 December

**Question.** Does Kahuna finish a successful, comparable upload faster, and
which part of Kupua's path is worth investigating? Four foreground local arms
ran in Kupua, Kahuna, Kahuna, Kupua order at `bc29b7761`, with hosted Kupua
bundle `index-Ctq6qdcq.js`. Each used fresh variants of the same 17 source files:
10 JPEGs, six TIFFs and one PNG, totaling 371,487,868 bytes per arm. Three
had embedded Descriptions. ExifTool changed an XMP label to create unique
identities and verified those Descriptions were unchanged; synthetic, distinct
short filenames avoided cross-arm ingest-key collisions. All identities were
absent from both local loader status and media-api before submission, with an
existing-image positive control. A loopback helper preloaded the files into
memory and delivered them to each real upload input; native picker and cold
disk time are excluded. The index grew between arms and backend load was not
controlled. This is one ABBA local comparison, not a production benchmark.

Seconds run from the input change. The common acknowledgement boundary is the
later of the last app-observed COMPLETED status and the last filename
Description PUT acknowledgement; independent reads occurred afterward.
Kahuna's sampled uploaded state does not itself await Description writes, while
Kupua's Activity completion includes its follow-ups.

| Boundary | Kupua first | Kahuna first | Kahuna second | Kupua second |
| --- | ---: | ---: | ---: | ---: |
| Last storage PUT acknowledgement | 8.44 | 5.88 | 5.90 | 8.74 |
| Last COMPLETED status observed | 98.91 | 93.14 | 92.94 | 99.27 |
| Last filename Description PUT acknowledgement | 99.11 | 93.26 | 93.13 | 99.45 |
| App completion | 100.15 | 93.25 | 93.11 | 100.48 |
| App status GETs | 162 | 463 | 451 | 160 |

In every arm all 17 storage PUTs returned 200, all 17 statuses reached
COMPLETED, all 14 expected filename Description PUTs returned 200 for distinct
images, and independent reads found 17/17 images and correct Descriptions,
including the three embedded values. All 17 queued-status POSTs in each arm
returned the known local GRID-024 400. Kahuna's job states were sampled every
100ms; it reported no job errors. Kupua's Activity row observer started after
submission and reported no warnings. The local-only request guard blocked no
requests. The second Kupua arm recorded 12 failed count fetches without reasons;
they cannot be classified as cancellations. Browser instrumentation and differing
app completion contracts limit timing comparisons.

Kahuna's common acknowledgement boundary was about 5.9 seconds faster in each
pair, roughly 5.9% of Kupua's time, while making about 2.8 times as many status
GETs. In the second pair its storage PUTs reached peak concurrency 17 versus
one for Kupua. The slowest completion was a different file in each app, and
the last status times include backend processing and client polling; the
comparison cannot assign the difference to either concurrent transfers or
polling. The prior 34-file Kahuna arm failed, so neither this success nor that
failure establishes a universal batch-size threshold or production safety.

**Readiness control.** A fifth fresh Kupua variant of the same files, 180 bytes
larger, independently polled just the three slowest files from the second Kupua
arm every two seconds after app status observation began. All 17 images and
Descriptions again matched; the app made 162 status GETs and the probe added
131 successful status GETs for those three images. Its first COMPLETED responses
preceded Kupua's by 10.01, 2.28 and 0.83 seconds. The last file was the 0.83s
case; the last Description acknowledgement was 99.06s and Activity completion
was 100.11s. These are status-detection differences, not independent proof that
each image was already readable and searchable at the probe's first COMPLETED.
The added reads may affect timing. Twelve app count fetches failed without
captured reasons; their outcomes cannot be classified. No transfer or edit was
replayed. Fetch/XHR wrappers, observers, helper tabs, bridge and fixture copies
were removed.

**Decision.** Do not copy Kahuna's concurrent polling or transfer behavior on
this evidence. A candidate worth testing is a globally rate-bounded shorter
observation interval only when a small number of accepted uploads remain,
preserving indefinite paced observation, actual failure handling, exact-ID
visibility, session ownership and once-only follow-ups. The 10.01s witness is
an opportunity for one image, not an established whole-batch saving. A shorter
interval can change poll phase and increase server load, so measure the actual
candidate against the current scheduler, including slow/failing images and
larger batches, before selecting a rate or claiming safety. No code changed.

## KUP-062: Controlled Late Completion, 2 December

One fresh, captionless 96-by-96 JPEG was generated in browser memory and
submitted through the hosted Upload file input on the disposable local Grid.
Its SHA-1 was absent from the image API and loader status before submission.
The single storage PUT returned 200; the queued-status POST returned the known
local GRID-024 400. Hosted Kupua served `index-Ctq6qdcq.js` at `bc29b7761`.

This was a controlled client-observed delay, not naturally slow backend
processing: the probe let the targeted status requests reach the loader but
substituted PREPARED for its COMPLETED responses. It held the override for
326.03 seconds from the first status request. During that period Kupua received
28 PREPARED responses, including 27 whose real status was COMPLETED. At ten
seconds the Activity control showed one upload in progress; from 30.27 seconds
until completion a MutationObserver tracked the actual Activity row and found
its spinner continuously present with no warning. The first 30 seconds were
not continuously observed at row level. No Description PUT was sent while held.

After release, without Check again or other intervention, the next normal poll
received COMPLETED and the Activity row completed 6.09 seconds after release.
The image loaded in the batch view. One Description PUT returned 200, and an
independent image-API read matched the filename stem; no second PUT was observed
in the following 20 seconds. The fetch wrappers and Activity observer were
removed. This single controlled witness exercises the real-time deadline, not
the incidence or timing of naturally late backend processing.

## Large-File Upload Comparison, 2 December

One operator-selected, foreground local pair used 34 files: 20 JPEGs, 13 TIFFs
and one PNG. Hosted Kupua served `index-Ctq6qdcq.js` at commit `bc29b7761`;
Kahuna followed on the same disposable local Grid. All initial identities were
absent before the Kupua upload. For Kahuna, ExifTool added an unused XMP label
in place; all 34 new identities were distinct and absent from local Elasticsearch.
The selected filename sets matched. The totals were 816,352,263 and 816,325,232
bytes respectively, so the files were not byte-identical. The index grew between
arms and load was uncontrolled. This is one instrumented sequential comparison,
not a production benchmark or a measured capacity limit.

Times are seconds from each real file-input change. The 25th completed status
is a cohort milestone, not necessarily the same 25 images in each arm. Kahuna
job states were sampled every 250ms; its uploaded state does not await metadata.

| Boundary | Kupua | Kahuna |
| --- | ---: | ---: |
| Last of 34 storage PUT acknowledgements | 14.70s | 9.83s |
| 25th loader COMPLETED response | 192.87s | 99.26s |
| All 34 loader COMPLETED responses | 225.43s | Not observed by app |
| Last filename Description PUT acknowledgement | 225.58s, 29 writes | 99.56s, 20 writes |
| Application outcome | 34 complete | 25 uploaded, 9 polling errors by 113.50s |
| Status GETs observed | 722 | 1,903 |

All 34 storage PUTs returned 200 in both arms, and all 34 queued-status POSTs
returned the known local GRID-024 400 in each. The Kupua observer also recorded
30 failed batch-scoped count fetches without capturing their failure reasons;
they cannot be classified as cancellations. Kupua's last positive exact-ID count
response was at 225.51s. Independent media-api reads found all 34 images, all
five embedded Descriptions preserved and all 29 filename Descriptions correct.
No upload exceeded the previous five-minute observation window, so this run does
not test the KUP-062 late-completion repair.

Kahuna's nine errors reported `gave up after 100 tries (apiPoll failed)`.
At 203s, independent local reads found eight of those nine available and one
still PREPARED and absent. At 321s, all 34 were independently readable; the
nine errored images lacked filename Descriptions, while all five embedded and
20 other filename Descriptions matched. No transfer or metadata edit was
replayed. The local log scan found no ERROR or WARN lines tagged with the batch
identities or filenames in the checked loader, Thrall and media-api logs; this
does not classify untagged errors or establish the cause of the delay.

The applications' completion contracts and observed outcomes differ. In this
pair Kahuna transferred bytes faster and reached 25 completed statuses earlier,
but it did not finish the same successful workflow. Neither timing difference
establishes causation or a repeatable performance ranking.

## KUP-062: 3,000-File Hosted Repeat, 2 December

One foreground hosted Upload run used `index-B3mS0DCJ.js` against an initially
empty disposable local index. Six cached 500-file cohorts supplied 3,000 distinct
JPEG hashes, all absent in 15 local mget prechecks. Files were preloaded through
a loopback browser bridge and renamed in memory to unique filenames; this was not
a native-picker or cold-I/O test. ExifTool found 600 inputs without embedded
Descriptions and 2,400 with them. The files totaled 816,133,768 bytes. Editing
and uploads were enabled, no preset labels were selected, and a local-only guard
blocked no workload request. The page-side fetch observer recorded aggregate
statuses without holding responses. This is one instrumented local run, not a
production capacity or representative-file-size claim.

All 3,000 preparation requests and storage PUTs returned 200; all 3,000 queued
status POSTs returned the known local GRID-024 400. At 365 seconds all transfers
had been acknowledged and 1,176 attempts were complete. By 684 seconds, Upload
had settled at 1,832 complete and 1,168 unconfirmed, with no pending follow-ups.
The observer counted 28,086 successful status GETs and 400 filename metadata
PUTs returning 200 by that checkpoint. The compact descriptor retained all
3,000 exact status IDs and measured 1,233,528 bytes, counting two bytes per key
and value character. No transfer or metadata edit was replayed.

Independent media-api mgets initially returned all 1,832 completed images and
853 of the 1,168 unconfirmed images. All 400 completed captionless images had
their filename Descriptions. All 200 indexed unconfirmed captionless images had
no Description; a sample of ten returned loader status COMPLETED. At 845 seconds
all 1,168 unconfirmed images were independently readable: the same 200 lacked
Descriptions and the other 968 had embedded Descriptions. Browser observers and
the temporary bridge were removed after the run.

**Backend timeline, recovered from local logs.** The batch was created at
12:32:03.704 UTC. Loader log records contain one LocalStack S3 ObjectCreated
event, one queued-status POST response and one successful-processing milestone
for each of the 3,000 distinct batch files; filenames and image IDs were used
only for correlation. All 3,000 storage event times ran from 12:32:04.726 to
12:37:41.983 UTC. The loader logged successful processing from 12:32:05.723 to
12:44:54.418 UTC. The latter milestone follows the loader's status-update path;
the log does not itself contain all returned status bodies or prove search
visibility at that instant.

| Final Kupua outcome | Images | Loader successful-processing range, UTC | Queue POST log to processing, median / p95 / max |
| --- | ---: | --- | ---: |
| Complete | 1,832 | 12:32:05.723-12:40:30.973 | 180.321 / 301.685 / 312.653 s |
| Unconfirmed | 1,168 | 12:40:31.188-12:44:54.418 | 377.749 / 428.510 / 432.406 s |

The unconfirmed group's minimum was 312.765 seconds; all 1,168 exceeded 300
seconds between the server's queued-status response log and the loader's
successful-processing log. So did 104 of the completed group. This is not the
exact client observation interval: the browser starts its deadline after the
response reaches and is handled by the app, and the precise client boundary was
not captured. The deadline repair also permits a COMPLETED response to receive a
visibility check after expiry. Do not classify every logged interval over five
minutes as an app timeout or infer precisely when the image became searchable.
The later independent mgets establish availability by 845 seconds, not the
individual indexing times. The ten later status reads confirm COMPLETED for that
sample, not the status body seen at each original deadline.

A full timestamp-filtered log scan for 12:32:03-12:46:10 UTC found 14 loader
ERROR entries, classified as recurring CloudWatch/metrics failures; none of the
batch-filename-tagged loader records were ERROR entries. Thrall, media-api and
metadata-editor had no ERROR headers in that interval. The loader also logged
3,000 upload-status/HTTP-400 warnings and other warnings not fully classified.
These aggregate log findings do not establish the cause of the processing delay
or the impact of metrics errors. No credentials, request headers or signed URLs
were retained in this record.

This reproduces KUP-062's slow-batch residual after descriptor compaction; the
saved identities avoid the separately repaired KUP-063 loss in this run. The
single observation does not prove the cause of the earlier 2,528 misses or a
safe production batch size. No overlapping batch edits were submitted, so this
run does not establish KUP-060's disposition.

## KUP-062: Controlled Late Processing and Recheck, 2 December

In a separate foreground hosted `index-B3mS0DCJ.js` tab against the disposable
local index, one captionless JPEG was confirmed absent before submission.
Editing and uploads were enabled. The normal Upload input submitted it once:
preparation and storage PUT returned 200, and queued status returned the known
local GRID-024 400. An independent mget found the image without a Description.

A page-local fetch wrapper preserved the actual status reads but returned
PREPARED to Kupua for this image. Of 150 HTTP-200 status reads, the real first
response was PREPARED and the other 149 were COMPLETED; the app saw PREPARED
for all 150. The interval from the first poll's start to the last response was
301.302 seconds, using the unmodified browser clock. Kupua stopped polling,
marked the attempt unconfirmed and showed one item needing attention. The image
was already indexed; this deliberately simulates delayed processing as seen by
the app, not an actual five-minute loader delay.

After the override was lifted, the real COMPLETED status was available to the
app. During the next 69.934 seconds, no automatic status read, Description PUT
or repeat transfer was observed; the image remained unconfirmed and its
Description was absent. Clicking the real **Check again** action issued one
status read returning COMPLETED, after which one filename Description PUT
returned 200. Upload showed one completed, and an independent mget matched the
filename Description. The storage PUT count remained one. No uncertain transfer
or metadata edit was replayed. The local-only guard blocked no workload request;
the response wrapper and disposable tab were removed afterward.

This directly demonstrates that a still-processing result at the deadline
ends automatic observation and postpones an as-yet-unsent filename follow-up,
while a same-tab explicit recheck can complete it. It does not establish the
natural frequency or original status responses of the 3,000-file run. The
existing [deadline unit test](../../../../../src/stores/upload-jobs-store.test.ts) covers
the processing-to-unconfirmed transition; this browser check adds the later
availability and explicit-recheck outcome. It does not select a polling policy
or authorize replay of uncertain work.

## KUP-060 Hosted Preflight Follow-Up, 2 December

On a fresh hosted local Search tab running `index-rhXB57N8.js`, Description and
Byline were submitted through the real Details controls for 99 selected images.
The selection was set through the mounted selection store. The images were
independently read with edit links and excluded from the original 3,480 upload
attempts and the later same-name cohorts; three unrelated images were controls.
A two-image Title edit positively checked the mounted contextual editor,
independent reads and the hosted minified preflight logpoint.

Byline was submitted 0.6 ms after the editor recorded the first Description
acknowledgement. Both receipts finished 99/99 observed with zero exclusions;
each field made 99 distinct HTTP-200 PUTs. Independent local mget confirmed
both intended values on every target, unchanged other effective metadata,
original metadata and Rights, and unchanged checked fields on all three
controls. The logpoint recorded one Description preflight and one Byline
preflight, each admitting all 99 with zero stale. The Byline preflight occurred
after all 99 Description PUT acknowledgements. This is a single instrumented
local Search overlap, not the original Upload-arrow workflow, and it did not
exercise either repaired stale-read path. It neither proves that KUP-060's
original 19 or later 17 exclusions are fixed nor identifies their causes.

Two smaller controlled setups did not reach the intended race. Holding an
eight-image Byline preflight for 21.2 seconds exceeded its 15-second timeout:
all eight were correctly reported not sent, no Byline PUT occurred, and
independent reads showed unchanged Bylines. A second fresh eight-image attempt
did not intercept the preflight because the async stack lacked the expected
caller; both edits finished 8/8 and the logged preflights had no stale targets.
Neither is a reproduction. No uncertain or excluded edit was replayed; the
held response, fetch guard, logpoint and cross-tab listeners were removed.

## KUP-062 Full-Resolution Upload Diagnostic, 1 December

**Question and limits.** A single foreground hosted local run tested whether
30 naturally processed, captionless 24-megapixel JPEGs approached the five-minute
upload observation deadline. The 30 distinct files were derived from only two
photographic sources using orientation, modest color adjustments and flips; they
are not 30 independent photographs or a representative production mix. They
were 6,000 x 4,000 or 4,000 x 6,000 pixels, 7,792,118-8,736,413 bytes each,
249,908,440 bytes total. All SHA-1 identities were distinct and absent from the
local index before submission; embedded captions and identifying metadata were
stripped. The hash precheck read the files before the run, so filesystem caches
may be warm. MCP-driven file-picker submission used hosted bundle
`index-CG3usjT0.js`, with editing enabled and no preset labels. The authenticated
tab remained foreground
throughout; local app, media-api, loader and signed-storage destinations were
verified. No test runner was found immediately before or after the run; system
load and other processes were not continuously monitored. The original 3,480-file
Upload tab was untouched.

**Outcome.** All 30 storage PUTs returned 200, all 30 queued-status POSTs
returned the separately known local 400, and all 30 attempts became complete in
Kupua. There were 295 status GETs and 45 app visibility checks. Each filename
metadata PUT returned 200, with no repeated transfer or metadata PUT. Independent
final local media-api reads found all 30 images searchable and all 30 Descriptions
exactly equal to their filename stems. No attempt reached the deadline; no
uncertain upload was rechecked or replayed. A passive fetch observer, a visibility
function logpoint and the mounted Upload store subscription add overhead; the
observer did not delay or alter responses. Wrappers and logpoint were removed.

**Timing.** The per-image origin is the mounted store's accepted-submission update,
immediately before the observation window is registered; this is a proxy for
observation start. All elapsed values use browser `performance.now()`. First poll
start median/p95/max was 0.001/0.030/0.037 seconds; first COMPLETED response
18.407/30.467/30.509 seconds; first successful app visibility check
18.473/32.559/32.593 seconds. P95 uses the nearest rank. The smallest margin from
successful visibility to five minutes was 267.407 seconds. Success means an
HTTP-200 app image read for the expected ID followed by an HTTP-200 ID-scoped
count of one; it does not measure paint. The local result does not establish a
safe batch size, production timing or whether a larger or more diverse cohort
could expire, and by itself does not select another fix.

**Per-file record.** All rows had one storage PUT 200, one queued POST 400,
last loader status COMPLETED, final app phase complete and one metadata PUT 200.
`Origin` is seconds from an instrumentation marker immediately before picker
submission, not a file-read or transfer-start timestamp. Other columns are
seconds from that file's observation-start proxy; poll pairs are request
start/response, and visibility is the first successful app count response.

| File | Origin | First poll | Last poll | COMPLETED | Visible |
| --- | ---: | ---: | ---: | ---: | ---: |
| F01 | 16.184 | 0.003/0.176 | 2.178/2.208 | 2.208 | 4.434 |
| F02 | 16.811 | 0.001/0.035 | 4.078/4.102 | 4.102 | 6.183 |
| F03 | 17.105 | 0.001/0.034 | 4.061/4.081 | 4.081 | 6.175 |
| F04 | 17.379 | 0.001/0.039 | 6.081/6.133 | 6.133 | 6.176 |
| F05 | 17.661 | 0.001/0.021 | 6.119/6.143 | 6.143 | 8.238 |
| F06 | 17.958 | 0.002/0.034 | 8.218/8.239 | 8.239 | 10.293 |
| F07 | 18.226 | 0.002/0.029 | 10.216/10.236 | 10.236 | 10.273 |
| F08 | 18.577 | 0.001/0.025 | 10.336/10.355 | 10.355 | 12.417 |
| F09 | 18.786 | 0.001/0.016 | 12.260/12.278 | 12.278 | 12.322 |
| F10 | 19.030 | 0.001/0.019 | 12.220/12.236 | 12.236 | 14.299 |
| F11 | 19.282 | 0.001/0.039 | 14.262/14.281 | 14.281 | 14.309 |
| F12 | 19.620 | 0.001/0.050 | 16.260/16.272 | 16.272 | 16.319 |
| F13 | 19.979 | 0.001/0.024 | 16.248/16.261 | 16.261 | 16.280 |
| F14 | 20.299 | 0.001/0.024 | 16.350/16.366 | 16.366 | 18.408 |
| F15 | 20.569 | 0.030/0.069 | 18.405/18.424 | 18.424 | 18.474 |
| F16 | 20.870 | 0.001/0.016 | 18.358/18.389 | 18.389 | 18.471 |
| F17 | 21.126 | 0.001/0.026 | 20.349/20.363 | 20.363 | 22.437 |
| F18 | 21.463 | 0.001/0.026 | 20.306/20.325 | 20.325 | 20.354 |
| F19 | 21.758 | 0.021/0.036 | 22.396/22.413 | 22.413 | 22.433 |
| F20 | 21.981 | 0.001/0.016 | 22.247/22.259 | 22.259 | 22.284 |
| F21 | 22.267 | 0.002/0.022 | 22.377/22.409 | 22.409 | 24.465 |
| F22 | 22.552 | 0.001/0.017 | 24.420/24.479 | 24.479 | 26.547 |
| F23 | 22.780 | 0.001/0.024 | 26.489/26.502 | 26.502 | 26.520 |
| F24 | 22.989 | 0.019/0.041 | 26.530/26.544 | 26.544 | 28.608 |
| F25 | 23.298 | 0.001/0.049 | 28.415/28.433 | 28.433 | 28.458 |
| F26 | 23.627 | 0.001/0.047 | 28.426/28.441 | 28.441 | 28.466 |
| F27 | 23.969 | 0.001/0.033 | 30.326/30.340 | 30.340 | 30.358 |
| F28 | 24.285 | 0.001/0.040 | 30.451/30.467 | 30.467 | 32.559 |
| F29 | 25.174 | 0.037/0.059 | 30.491/30.509 | 30.509 | 32.593 |
| F30 | 25.560 | 0.001/0.018 | 30.338/30.363 | 30.363 | 32.446 |

## 3,480-File Hosted Upload, 1 December

**Purpose and limits.** Populate the disposable local index for KUP-061
verification and observe a larger Upload batch. The initial media-api count
was 1,746. A 20-file pilot completed with independent image, dimension and
filename-Description checks. The following 3,480-file batch used 320x240
synthetic JPEGs, about 2.86 KB each, preloaded in memory; all 3,500 distinct
SHA-1 identities were absent before submission. This is one instrumented local
run, not cold file I/O, large-file bandwidth, physical input or production
capacity evidence. The foreground tab stayed visible; the in-memory observers
add overhead.

All 3,480 preparation requests and storage PUTs returned 200; the last storage
acknowledgement was 558.6s after submission. All 3,480 queued-status POSTs
returned the previously documented local 400. During the measured window the
browser recorded 21,060 successful status GETs, 3,707 successful mgets and
952 successful filename metadata PUTs. Mgets have multiple callers; these
counts do not identify server work or establish that reads can be omitted. A
250-response early status sample contained 235 PREPARED and 15 COMPLETED.
The mounted store ultimately had 952 complete and 2,528 uncertain at the
observation deadline; no upload was replayed. One completed item followed an
explicit recheck. Independent sampling, descriptor loss and recovery limits
are recorded in [Upload Activity](editing-activity-ui-and-journal.md#uploads-activity-and-interruption-questions).
At 1,043s the local search count reached 5,246; independent mget then returned
all 3,500 submitted identities. All 20 pilot and 952 completed large-batch
images had the expected filename Description; all 2,528 uncertain images were
indexed but had no Description. No other uncertain attempt was rechecked.

Opening Activity while the batch was running rendered all 3,480 rows and took
740ms to two animation-frame callbacks; the popup was then closed. Across the
instrumented window there were 17 long tasks over 100ms (maximum 401ms) and 57
sampled frame gaps over 100ms (maximum 434ms). This is a browser callback
measurement, not a physical-input or paint measurement, and does not attribute
all stalls to the popup.

An observer attached 338s after submission measured 2,976 successful upload
descriptor `sessionStorage.setItem` calls totaling 11.748s, maximum 50ms, before
the descriptor hit its 2 MiB budget and writes stopped; the count was unchanged
by 473s. This excludes validation, serialization and failed pre-write work, and
the observer has overhead. The descriptor was then stale while the mounted
batch kept changing. This identifies a large-batch persistence and recovery
pressure point, not a safe storage-policy change.

## Unconfirmed Scalar Recovery Reads, 1 December

In the controlled hosted KUP-061 interruption, the three-image append had one
successful response held from the app before reload. Before the explicit
fresh-read control, the browser observed two three-ID mget responses and 19
singleton mget responses, all HTTP 200, while the unconfirmed item remained
unresolved. No post-reload metadata PUT was sent. This is one instrumented
local run, not a natural-incidence or backend-cost measurement; the capture did
not attribute each request to its caller.

The recovery observer groups pending IDs rather than necessarily issuing one
request per item. For a restored scalar send with no recorded answer,
`restoreJournalItems` supplies an unknown result without an expected value;
the scalar `matches` predicate requires that value, while the observer can
continue reading until its deadline. This makes repeated reads a performance
lead for that specific recovery state, not proof that all such reads are
useless. Reads also participate in freshness and authority handling, and
ending observation earlier could change the treatment of a late write. Any
optimization needs to preserve those semantics and compare backend work and
user-visible recovery; do not infer a safe polling reduction from this run.
The selection-cache defect and fresh-read control are in [KUP-061](../../../bug-backlog.md#kup-061).

## Freshness Predicate Follow-Up, 1 December

In an instrumented local Vite overlap on 99 existing images, the initial
Byline preflight rejected 40 bodies whose reads were older than the accepted
read, despite matching its metadata version and projection; 59 others had
stale authority. The first reread admitted all 99. This identifies a
potentially relevant freshness predicate, but the final-exclusion predicate
for the earlier 17 remains unknown. It does not establish that relaxing the
rule is safe or that another reread would have admitted those 17. Logpoints
may affect timing; actions were submitted through the mounted store, not via
physical clicks. [Recorded failure](#recorded-preflight-overlapping-batch-edits-1-december).

## KUP-060: Controlled Hosted Selection Overtaker, 18 December

After commit `1265c28aa`, the restarted hosted tab loaded the local artifact
with a matching served SHA-256. API discovery advertised local auth, loader and
metadata origins; those names resolved to loopback and the Grid JVM had loopback
Elasticsearch connections. Existing non-loopback HTTPS connections from that
JVM were not attributed. A browser connection policy and positively controlled
transport guard restricted this action's writes to the local metadata route and
the exact approved targets and values.

A retained 100-image Upload batch supplied one source and 99 peers; all target
identities and local edit grants were independently checked. Two source field
edits were acknowledged and verified. The real Description arrow was followed
by the real Byline arrow after the first Description acknowledgement. The
Description and Byline arrows each sent 99 successful PUTs, with no duplicates,
guard trips or unresolved writes; both receipts reported 99 observed and zero
excluded.

This was a controlled interleaving, not a natural-incidence measurement. A
pass-through wrapper on the actual datasource held three completed Byline
preflight reads before returning their real responses: the initial 99-target
read, a 99-target reread and a final 25-target reread. While each was held,
the mounted selection store hydrated the same peer. Each selection read was
accepted as newer with the same current edit grant. On the final hold the
accepted image also matched the held metadata projection and version; the
repaired watcher was entered and its candidate map contained that newer read.
The peer's first two preflight passes marked it stale; the final pass found an
equivalent candidate and admitted it. Holds were bounded and released without
an abort or timeout.

Independent media-api readback returned all 99 peers, the source and an untouched
control. Every target had the intended effective and raw Description and Byline;
checked unrelated metadata, Rights, labels and available source/crop/usage
fields matched the baseline. The control matched after excluding its rotating
signed source URL. The transport guard, datasource wrapper, subscriptions and
logpoints were removed with no pending writes. The existing unit and mounted
selection regressions cover denied grants, older bodies, failed reads and
session loss; this live witness does not exercise those failures. It closes the
newly reproduced ordering gap, not the unexplained historical 17 and 19
exclusions or every possible ordering.

## KUP-060: External Freshness Overtaker, 18 December

The current metadata editor's final scalar reread records intervening images
published by that editor's observation callback. Search and selection can also
accept a fenced image through `acceptEnrichedImage`, advancing shared freshness
and edit authority without calling that callback.

An ignored, in-memory variation of the existing two-peer held-response test
kept the last Byline preflight reread held after both Description edits had
been observed. A separate read of that peer returned the same Description,
metadata version and edit grant; the real `acceptEnrichedImage` accepted it and
the freshness helper confirmed its grant was current. Releasing the held
reread then finished Description with 0 excluded / 2 observed, but Byline
with 1 excluded / 1 observed. The Byline executor was called only for the
other peer. An assertion expecting both Bylines failed with those counts; a
characterization assertion for the observed exclusion passed. The six
unmodified held-response cases also passed, including older-body, denied-grant
and failed-reread controls.

The newer accepted read overtook the candidate saved by the editor's callback;
the final reread was therefore rejected and no later reread remained. This
demonstrates a reachable ordering in the controlled store fixture, not a live
Search/selection reproduction or the cause of the earlier 17 exclusions. It
does not justify accepting an older body or grant, extending retries, or
retaining extra image bodies without assessing their lifetime and cost. No
product code or live data was changed. A repair needs a failing regression for
this ordering and the existing denied, older, failed, session and uncertainty
controls.

## Recorded Preflight: Overlapping Batch Edits, 1 December

**Question.** Can the previously unattributed 19-target exclusion recur with
the current scheduler, and which preflight decisions exclude targets? This is
one instrumented local Vite run, not a hosted comparison or proof of the
original run's cause. Source-mapped logpoints ran inside preflight and may
affect timing. The observed Vite source included the KUP-060 reread path.

The actual mounted contextual metadata-editor store was bound from the
rendered form. A one-image Description edit was acknowledged and observed,
independently checked, then its original value was restored and checked;
preflight logpoints recorded its eligible target. From an already-uploaded
local 500-image cohort, the first 100 distinct SHA-1 identities were checked
with local media-api: all 100 were present with edit links. No files were
uploaded in this run. Two batch-arrow actions were submitted programmatically
through the mounted store to the same 99 targets. Byline was submitted when
the store first recorded a Description acknowledgement. A local-only fetch/XHR
guard blocked no requests. The Vite tab showed HMR WebSocket and direct-origin
CORS errors; its configured same-origin local metadata proxy was available, and
the edits below actually completed through the app. No unhandled page errors
were recorded by the probe. Logged target positions were cohort indexes, not
image IDs.

| Boundary | Description | Byline |
| --- | ---: | ---: |
| Targets | 99 | 99 |
| PUTs acknowledged HTTP 200 | 99 | 82 |
| Store receipt observed | 99 | 82 |
| Excluded, not sent | 0 | 17 |
| Independent final values | 99 | 82 |

The first Description acknowledgement reached the store at 1.781s; Byline was
submitted at 1.783s, and the last Description PUT acknowledgement was at
5.003s. The 17 excluded positions were exactly the last 17 Description PUT
acknowledgements. Their original Bylines remained unchanged. Independent mget
returned all 99 targets and edit links, and checked other effective metadata
matched the pre-action baseline on all 99. Raw overrides and original metadata
were not exhaustively compared. No excluded edit was replayed.

**Preflight evidence.** Description's initial read returned 99 and admitted
99. Byline's initial read returned 99 but admitted 0 and marked 99 stale. Of
those, 17 reached target eligibility with a resource and were unresolved, not
ineligible or unavailable; the other 82 did not reach the target-count check.
The first reread returned 99, admitted 82 and again marked the same 17
resource-bearing targets unresolved. The second reread returned all 17, but
those 17 did not reach the target-count check; the final pass admitted 82 and
excluded those 17. With no pending target or availability flag, the recorded
resource-bearing unresolved decisions correspond to stale authority. For the
final 17, the preflight path skipped them at the body-freshness check; the
specific freshness predicate was not instrumented. A returned body or later
edit link alone is not a current-authority guarantee.

**Interpretation.** The repaired current scheduler can still produce a very
similar partial result under this overlap, with a recorded combination of
stale-body and stale-authority decisions that exhausts the bounded rereads.
The last-ack correlation matches the older 19 but cannot retrospectively prove
its cause. This run uses the actual store and local service but not physical
clicks, a fresh upload, or the hosted bundle; instrumentation and Vite may
change timing. Do not weaken authority or replay excluded/uncertain work to
make the receipt look complete. Investigate the precise freshness ordering and
safe bounded progress before choosing a repair.

## Cross-Tab Upload Description Ordering, 1 December

**Question.** What happens when a second tab changes a newly uploaded image's
Description while the automatic filename follow-up is in progress? Multi-user
lost updates are a known backend limitation; this is a controlled local check
for the actual ordering and application outcome, not a prevalence measurement
or a claim of cross-user transactions.

The authenticated DevTools browser used two disposable same-account hosted
Kupua tabs and the local index. The browser bundle and hosted artifact matched
SHA-256 `c923560519a48825eb14bc64090638f58a867bcf20428bd394b82c8b7facfa43`;
observed service names resolved to loopback. Three distinct captionless JPEGs
were generated in memory. Each hash was absent from local media-api before its
upload; an existing indexed image returned 200 as a positive control. The real
Upload input was used. Tab-local fetch/XHR guards blocked no requests. The tabs
and probes were closed afterward; no upload or uncertain write was replayed.

**Race.** After the automatic follow-up read the old overrides and constructed
its filename replacement, a probe held its PUT before dispatch. A scripted
client in the other tab read the same image and overrides, wrote a Description
using the normal whole-object metadata endpoint, received HTTP 200, and saw the
manual value in a separate media-api read. The probe then released the original
automatic request after 418ms, within the unmodified command timeout. That PUT
returned 200. The upload's actual follow-up record reported `Finished: 1/1
visible`, and an independent later media-api read and override read both showed
the filename Description, not the previously confirmed manual value. Original
metadata, other effective metadata and other override fields matched the
pre-manual baseline. This writer used the real endpoint from a second tab, not
the editor UI; application observation here refers to the upload follow-up,
not a second-tab editor receipt.

**No-race control.** For another fresh image, the probe held the automatic
source GET before dispatch. The same scripted second-tab client received a 200
for its manual Description and independently read it back before releasing the
GET after 425ms. The source GET returned 200, no automatic metadata PUT was
sent, and the follow-up reported `Finished: 1/1 visible`. Independent final
image and override reads retained the manual Description; the same unrelated
field comparisons matched. This controls the ordering, not different accounts
or users, and the tiny generated images are not a realistic workload benchmark.

**Invalid first attempt.** On a third image the second tab used Kupua's real
editor: its Description PUT returned 200, the editor displayed the value, and
an independent read matched it. The first tab's PUT was held longer than its
15-second timeout while driving the UI. Releasing it produced a local timeout
before network dispatch; the manual value remained. The upload follow-up
reported `Finished: 0/1 visible; 1 uncertain` and needed attention. This is not
an overwrite witness or proof of an ordinary network timeout. Known local
queued-status POSTs returned 400; the invalid file-source CSP attempt and
expected missing-image prechecks also generated console errors. No uncaught
page errors were recorded in the upload probe, but this bounded check cannot
establish general crash freedom or natural incidence.

**Interpretation.** A positive acknowledgement and upload-side observation do
not protect an intervening cross-tab edit from a later whole-object replacement.
When the competing value precedes the automatic source read, this control
preserved it. The frontend's same-tab ordering cannot establish atomicity across
clients; no backend change or multi-user guarantee is implied. The original 19
batch exclusions remain unattributed and are a separate question.

## Current Scheduler: Rights and Upload Overlap, 1 December

**Question.** With the current scheduler, do automatic filename edits make
progress while a large Rights edit is still writing, and are both outcomes
correct? The 27 November filename-turn comparison below used an older scheduler:
the current shared scheduler replaced that experimental boundary loan. This is
one instrumented local overlap and a later matched-file no-Rights control, not
a balanced benchmark, physical-input test or shared-service capacity measurement.

In the hosted Kupua tab, selected 130 distinct editable images from an existing
500-image local batch and read their initial metadata. The actual mounted
metadata-editor store was identified from the rendered component; a one-image
Description edit and restoration were independently read and observed as a
positive control. The Rights action was submitted programmatically through that
store, not by operating the Rights form. After the first Rights PUT response,
30 fresh captionless JPEGs totaling 7,779,368 bytes were supplied through the
real Upload input using a positively controlled in-memory file bridge. All
upload identities were absent before submission; native picker and disk-I/O
time were not measured. The hosted bundle matched the post-KUP-060 hash below.
The page was visible, timer checks were normal, the local-only fetch/XHR guard
blocked no requests, and the guard, subscription, frame recorder and bridge
were removed. No recorder overflow or diagnostic timeout occurred.

| Boundary | Time from Rights submission |
| --- | ---: |
| First Rights PUT acknowledgement / upload input change | 1.375s / 1.375s |
| First filename edit queued / first filename PUT started | 6.360s / 6.987s |
| Last Rights PUT / derived metadata POST acknowledgement | 10.520s / 13.563s |
| Rights receipt finished, 130/130 observed | 14.609s |
| Last filename edit queued / last filename receipt observed | 19.050s / 20.024s |

Seven filename PUTs started before the last Rights PUT acknowledgement, eleven
before the last derived POST acknowledgement, and seventeen before the Rights
receipt finished; eleven filename receipts finished before that Rights receipt.
The 30 filename receipts all observed their intended image, with no exclusions;
enqueue-to-observed median/p95/max was 1.200/1.839/2.035s. Activity showed all
30 uploads completed. The recorder saw 130 successful Rights PUTs, 130 successful
derived metadata POSTs, 30 successful storage PUTs and 30 successful filename
PUTs. All 30 queued-status POSTs had the known local GRID-024 400; 140 status
GETs returned 200. Those browser counts do not measure backend work.

Independent local media-api reads returned all 160 exact images: all 130 had the
requested Rights, creator, credit and image type; checked unrelated effective
metadata and raw metadata overrides, and original metadata, matched their
initial values. All 30 new images had their expected filename Descriptions.
Other raw fields and cross-client races were not exhaustively checked.

The frame sampler recorded two gaps over 100ms, maximum 268ms, but remained
active until after the recorded work settled and includes instrumentation and
controller delay. It does not identify the source or prove physical input or
paint responsiveness. Rights acknowledgement, receipt observation and the
independent final read are distinct boundaries.

**No-Rights control.** A subsequent hosted upload in the same tab used 30
fresh distinct files with the same names and lengths. ExifTool confirmed each
paired JPEG matched the overlap file after removing its comment; all identities
were absent before submission, with an existing-image positive control. The
same mounted editor, real input, in-memory bridge and receipt observation were
used; the bridge and request collector passed controls. No Rights action ran.
The index had grown, the prior visible batch differed, and service load and run
order were uncontrolled. These are one serial pair, not an ABBA comparison.

| Boundary | With Rights | No Rights |
| --- | ---: | ---: |
| Last storage acknowledgement from upload selection | 7.320s | 3.550s |
| First / last filename edit queued from selection | 4.985s / 17.675s | 2.439s / 14.269s |
| Last filename receipt observed from selection | 18.649s | 15.450s |
| Filename enqueue-to-observed median / p95 | 1.200s / 1.839s | 1.220s / 1.685s |
| Status GETs, HTTP 200 | 140 | 112 |

The control's 30 storage and 30 filename PUTs returned 200, all 30 filename
receipts observed with zero exclusions, and independent local media-api reads
matched all 30 exact identities and filename Descriptions. All 30 queued-status
POSTs returned the known local 400. Activity showed 30 completed. The visible
page had normal timer controls, no recorded visibility change, no guard blocks or
recorder overflow; wrappers, subscription, frame recorder and bridge were
removed. As in the overlap arm, frame sampling extended beyond settlement and
does not establish physical responsiveness or identify an app bottleneck.

**Interpretation.** The current scheduler let automatic filename edits progress
while Rights and derived writes were still in flight, and the checked outcomes
were correct. The overlap's last filename receipt was 3.199s later from upload
selection than the no-Rights control, but its last storage acknowledgement was
also 3.770s later and its final filename was queued 3.406s later. The per-save
enqueue-to-observed medians were similar in this pair. The final overlap
filename was not queued until after Rights finished; its later completion is not
by itself evidence of scheduler starvation. Different load, index and rendered
content preclude attributing the gaps to Rights or declaring parity. Do not
compare these numbers directly to the old scheduler's 27 November experiment.

## Upload Sign-In Recovery: Metadata and Storage Overlap, 1 December

**Question.** What happens when an automatic filename edit is refused during
sign-in loss while another upload's storage response has not reached the app?
This local, deliberately controlled overlap is not a real authentication-provider
failure or a natural timing measurement.

Selected three fresh local JPEGs totaling 1,104,299 bytes through the hosted
Upload input; all were independently confirmed absent, with an existing-image
positive control. A page-local wrapper returned a synthetic 401 for the first
automatic filename metadata PUT before it reached the service, and a synthetic
401 for the session probe. The quiet iframe was suppressed only in this tab.
The third storage PUT had already returned HTTP 200 to the wrapper, but its
response was held from the app until after the session loss. No real session
or credential was changed. A local-only fetch/XHR guard blocked no requests.

Before simulated sign-in, the first filename write was held, the second file's
Description follow-up was recorded as `not-sent`, and the third storage
response remained held. Releasing that response while the session was lost
left the third transfer acknowledged, but its queued-status write was blocked
before dispatch and its visibility became uncertain. The first two queued
requests had returned the known local GRID-024 400.

Clicking the normal Sign in button used a fake popup and allowed a real local
session read to verify the same account. The first held metadata PUT then
returned 200. The second, already-halted filename edit was not automatically
resent; its descriptor retained `not-sent` and `session-lost`. The third upload
offered `Check again`. An independent local read at this point found all three
images, but only the first had its expected filename Description.

After explicitly clicking `Check again` for the third image, its visibility was
confirmed and its filename Description PUT returned 200. An independent read
then matched the first and third Descriptions; the second remained absent.
Activity showed one item needing attention and its disclosure said `Filename
description: Finished: 0/1 visible; 1 not saved`; the stored more precise
outcome was `not-sent`. No transfer was replayed. The page was closed after the
probe, removing its wrappers and fake popup. This witness does not establish
real provider behavior, cross-client integrity or that an unconfirmed write was
safe to retry.

## Upload Sign-In Recovery: Held Preparation, 1 December

**Question.** When sign-in expires during upload preparation, what happens to
the held file, later files and automatic descriptions after the same account
returns? This is a controlled local browser scenario, not a real sign-in expiry
or a test of an authentication provider.

In a disposable DevTools MCP tab using the hosted bundle, selected three fresh
local JPEGs totaling 1,104,290 bytes. Their hashes were absent from local
media-api; an existing image was a positive control. The real Upload input was
used. Before application startup, a page-local fetch wrapper returned a synthetic
401 for the first preparation request, before it reached the loader. It also
returned a synthetic 401 for the first session check and suppressed the quiet
iframe attempt in that tab only. No real session was expired or signed out.
The normal sign-in button opened a fake popup; that action stopped the synthetic
session refusal, allowing the application to verify its actual current session
as the same account. No real popup, login or credential change occurred. A
local-only fetch/XHR guard blocked no requests; closing the disposable tab
removed the wrappers and temporary input styling.

Before the simulated sign-in, the notice said `Sign in and your change will be
sent`; only the synthetic preparation and session refusals had occurred. No
file had reached storage, and the two later files were still waiting. The page
also displayed `Upload permission is unavailable. Reload after signing in.`
and the upload activity control was unavailable during the session loss.

After the button action, a successful real local session read restored the app
without a reload. The held preparation was sent, and the three files produced
three successful preparation requests, three storage PUT acknowledgements,
three known local GRID-024 queued-status 400s and three filename-description
PUT acknowledgements. Activity showed three completed; an independent local
media-api read matched all three images and expected descriptions. The
synthetic first refusal was not sent to the loader. This does not establish the
behavior of an in-flight storage transfer, a refused automatic metadata edit,
a different account, or a failed real sign-in.

**Observed messaging gap.** The instruction to reload after signing in was
unnecessary in this same-account recovery and conflicts with the sign-in notice.
The permission state can have other causes, so the fix must distinguish current
session state from genuinely unavailable permissions rather than blanket-remove
failure handling. See the [Upload Activity questions](editing-activity-ui-and-journal.md#uploads-activity-and-interruption-questions).

## Upload Reload: Held Storage Response, 1 December

**Question.** After reload, can the user distinguish files never sent from an
upload whose storage outcome is uncertain, and see missing automatic metadata?
This is a controlled local scenario, not an assertion about how often a reload
or lost response occurs.

Selected three distinct fresh local JPEGs totaling 1,104,290 bytes, confirmed
absent by local media-api. The real hosted Upload input was used. A local-only
fetch/XHR guard blocked no requests. The probe let the first file's storage PUT
return HTTP 200, then held that response from the app; one preparation and one
storage request had completed, and no queued-status or metadata write had
started. The other two files were still waiting. This intentionally simulates
an uncertain response boundary, not a naturally interrupted transfer.

The activity button reported three in progress, and the tab's persisted batch
already represented all three as interrupted, with an identity for only the
first. Reload was accepted through the browser's unsaved-work dialog. After
reload, Activity showed three needing attention: the two waiting files each
said `Not confirmed` and had no `Check again` action; the first had `Check
again`. An independent local read found the first image and neither waiting
image. Clicking that one recheck produced `Image available; transfer not
confirmed`, preserving the distinction between availability and transfer
acknowledgement; the two other rows remained `Not confirmed`.

The first image had no Description before or after recheck, and did not have
the expected filename Description. Its restored upload descriptor had no
follow-up need, and Activity showed no metadata-attention message. The probe
did not submit a metadata edit or replay an upload. This demonstrates an
unreported automatic-follow-up gap in this controlled recovery path, not that
the transfer should be automatically replayed or the filename should overwrite
existing metadata. It also shows that the current display does not tell the
user that the two known-waiting files need reselection. The reload discarded
the held probe and temporary input styling; the three-file cohort is used.

The relevant owners are [upload persistence](../../../../../src/lib/local-batch-storage.ts),
the [upload store](../../../../../src/stores/upload-jobs-store.ts) and
[Activity rows](../../../../../src/components/UploadProgress.tsx). The broader Activity
UI coordination questions are recorded in
[Uploads: Activity and interruption questions](editing-activity-ui-and-journal.md#uploads-activity-and-interruption-questions).

## Upload Transfer Stage Witness, 1 December

**Question.** In a real hosted Kupua upload, how much of serial submission is
file reading and hashing versus preparation, storage and queued-status requests?
This is one instrumented local observation, not a matched candidate or a
production benchmark.

Twenty distinct fresh JPEGs totaling 5,439,753 bytes were absent from the
disposable local index; a previously indexed image was a positive control.
Browser automation supplied the disk-backed files through the real input.
The existing hosted tab used the post-KUP-060 bundle recorded below and had a
normal zero-delay timer (4ms before, 0ms after); it was visible. Instrumented
file reads, SHA-1, fetch and XHR preserved their receivers and responses. A
synthetic file read/digest and a local missing-status request were positive
controls. No non-local fetch/XHR was allowed or blocked, no recorder overflow
occurred, and all wrappers and temporary input styling were restored.

From the first file read to the last storage acknowledgement, the elapsed
browser window was 2,809.6ms. All 20 files had a captured read, digest,
preparation and storage PUT; the first 19 also had a queued response before
that boundary. Their measured intervals did not overlap:

| Stage | Browser interval sum |
| --- | ---: |
| Read 20 files | 86.7ms |
| SHA-1 for 20 files | 4.7ms |
| 20 preparation requests | 1,080.1ms |
| 20 storage PUTs | 781.3ms |
| First 19 queued-status requests | 794.1ms |
| Other time in the window | 62.7ms |

The first read began 43ms after file-input change; the final storage PUT
acknowledged at 2.853s, and the final queued response arrived at 2.878s. These
are browser-side spans including transport, scheduling and instrumentation,
not isolated backend CPU or a prediction of savings. The prior warm-file
control below was separate; this witness records the real upload's reads.

All 20 preparation and storage requests succeeded. All 20 queued-status POSTs
returned the known local GRID-024 400; do not remove that write or treat its
rejection as acknowledgement. Sixty-one status GETs also occurred during the
workload. All 20 filename-description PUTs acknowledged, the last at 9.285s;
Activity subsequently showed 20 completed, without a captured completion
timestamp. Independent local media-api reads found all 20 identities and
expected descriptions. Unrelated fields and cross-client behavior were not
exhaustively checked.

**Interpretation.** For this small local batch, preparation and queued request
intervals were a substantial part of the serial storage-submission path, while
file reading and SHA-1 accounted for much less. That identifies a concrete
candidate for investigation, not a demonstrated improvement: batching
preparation or overlapping steps changes timing, failure and ordering behavior
and needs a bounded counterfactual with readiness and integrity checks. R039
previously attempted notification overlap but achieved little actual overlap
and no faster full availability; its storage-time difference is not evidence
of a successful change. Local status rejection and service load may differ
from deployment, so neither percentages nor savings generalize.

**Batch-preparation assessment.** The loader accepts a map of identities to
filenames but signs and writes a PREPARED record for each entry; its combined
response has no independent failure receipts or rollback. One failed write can
withhold the combined response after another write has succeeded. Equal hashes
collapse to one map key; different hashes with the same filename target the
same uploader/filename storage key. See [loader preparation](../../../../../../image-loader/app/controllers/ImageLoaderController.scala)
and [storage signing](../../../../../../image-loader/app/lib/ImageLoaderStore.scala).
Kupua currently prepares and handles attempts individually. Earlier signing also
changes when status is written and how long a signed target waits before use.
These are correctness and failure-handling differences, not merely fewer HTTP
requests. No batch preparation change is selected on this evidence.

Before reopening it, measure singleton versus small paired preparation costs
under a separately bounded local experiment, including the loader's status
writes, first usable image, final usability, errors and exact final metadata.
Actual `/prepare` requests write status records even if no file is sent. A
simulation can explore latency trade-offs but cannot establish server costs or
safe failure semantics; do not fabricate a paired latency from the single-file
averages. If pairing benefits speed only by making failures affect more files,
the user-visible trade-off needs an explicit operator decision.

## Upload File Read and Hash Control, 1 December

**Question.** Are reading and hashing the 20 small files in the preceding
hosted upload likely to explain its multi-second storage-submission time?
This is a separate local browser control, not instrumentation of the upload
itself or a matched benchmark.

In the local Vite browser tab, read and SHA-1 hashed the same 20 JPEGs used by
the clean status-attribution run below, 5,439,653 bytes total. First constructed
in-memory `File` objects from preloaded bytes, then separately supplied the
disk-backed files to an inert, temporary file input through browser automation.
Neither control submitted an upload. All 20 disk-backed hashes matched the
previous cohort's identities. The input was removed. The tab was visible and
focused; zero-delay timer controls were 0-1ms. The browser's file-read and
digest methods were native in the first control.

| Control | Sum of file reads | Sum of SHA-1 digests | Whole serial loop |
| --- | ---: | ---: | ---: |
| Preloaded in-memory files | 7.7ms | 5.5ms | 13.6ms |
| Disk-backed files | 31.5ms | 4.7ms | 36.4ms |

The earlier upload's last storage acknowledgement was 4.187s, but the controls
ran separately, in Vite rather than the hosted Upload action. The disk files
were already warmed by the preceding reads; picker time, cold disk, large files,
and the upload application's own scheduling were not measured. These results
do not assign the upload's unmeasured gaps to any specific cause. They show
that this warm small-file read and hash alone did not take seconds in this
control; they do not establish a general disk-I/O or hashing cost.

R038/R039 already compared a proposed overlap of queued notification and next
file preparation. R039 produced little actual overlap and no improved full
availability; do not present its faster storage acknowledgement as proof of a
successful change. A new candidate still needs a discriminating stage witness,
matched availability and integrity checks, and bounded backend pressure.

## Upload Status Attribution: 20 Files, 1 December

**Question.** What do Kupua's repeated upload-status checks return, and what
loader work do they entail? This is a bounded local observation, not a changed
polling policy, formal benchmark or shared-service capacity measurement.

In a fresh hosted Kupua tab, the loaded bundle matched the post-KUP-060 hash
recorded below. Twenty distinct fresh JPEGs totaling 5,439,653 bytes were
confirmed absent via local media-api; a known indexed image was a positive
control for that check. The browser automation supplied local files through the
real file input; native picker interaction was not timed. A local-only fetch/XHR
guard blocked no requests, a missing-status control validated the collector, and
the page was visible. The native zero-delay timer measured 1ms at completion.
Fetch instrumentation cloned status bodies without delaying their delivery to
the app. The original fetch, XHR and temporary input styling were restored.

| Boundary | Observation |
| --- | --- |
| Storage | 20/20 PUTs acknowledged; last at 4.187s from file-input change |
| QUEUED status writes | 20 rejected with the known local 400 (GRID-024) |
| Status reads | 70 HTTP 200: 50 PREPARED and 20 COMPLETED; 20 distinct images |
| First status | All 20 were PREPARED; first check after QUEUED response median/p95 1/17ms |
| Per-image status count | Median/p95/max 3/5/5; successive starts median/p95 2,032/2,095ms |
| COMPLETED check | From QUEUED response to first COMPLETED check median/p95 4.112/8.240s |
| Loader status request spans | 70 HTTP 200; median/p95/max 17/50/101ms in local loader logs |
| Filename descriptions | 20/20 metadata PUTs acknowledged; last at 12.555s |
| App and independent read | Activity showed 20 completed; all 20 images and expected descriptions matched an independent local media-api read |

Fifteen status requests in the first, invalid-timing run and 25 in this clean
run started before the last storage acknowledgement. The logged loader spans
are handler durations, not DynamoDB CPU time or a production cost. The app
observation time was not captured as a timestamp; independent reads establish
the checked final descriptions, not unrelated-field or cross-client integrity.
The response marking COMPLETED bounds detection, not the actual loader transition.
The 50 PREPARED replies show repeated real reads, not that any given read can be
skipped without delaying readiness or failure discovery. The previous 60-file
study already found this state pattern under different overlap and runtime
conditions; this adds per-image timing and local loader spans, not a safe policy.

**Invalid timing control.** A separate fresh 20-file cohort had 20 first-check
COMPLETED responses and correct descriptions, but its older hosted tab's native
zero-delay timer took about 1s even after foregrounding. Status fetch intervals
were median 1,143ms while resource timing and loader spans were tens of
milliseconds. A newly opened hosted tab had normal timers; the cause was not
identified. Do not compare the invalid run's elapsed times or lower poll count
with the clean run as evidence for a scheduling change. Both cohorts are used.

**Next discriminator.** Compare one bounded delayed or adaptive polling
candidate with the existing policy under matched arrival patterns, including
an actual failed status. Measure loader work, earliest independently verified
readiness, app observation and automatic follow-up outcomes. Preserve status,
visibility and error semantics; do not infer the transition instant from a
polling response or adopt a candidate solely because it makes fewer requests.

## Post-Fix 500-File Upload and Overlap, 1 December

**Scope.** One serial local diagnostic pair, hosted Kupua then Kahuna, after
commit `2ec674adec`. Each received 500 fresh JPEGs totaling 136,029,378 bytes.
Every corresponding file had the same length and identical JPEG content after
comment segments were removed; all 1,000 identities were absent before the pair.
ExifTool created one ignored-cache cohort without changing its originals. Each
cohort contained 100 files without embedded Descriptions and 400 with matching
embedded Descriptions. Files were preloaded into browser `File` objects and sent
through the real upload input; this was not a native-picker or cold-I/O test.
The cross-origin in-memory bridge and each app's observation hook passed separate
two-file controls with independent peer reads. The checkout and hosted bundle
are identified in the 100-file post-fix witness below.

Both arms ran in the foreground without a recorded visibility change. The index
grew between arms, and the apps render different amounts of Upload content. The
recorders, polling and local service load add overhead; these are single local
observations, not a matched ABBA campaign, physical-input test or shared-service
capacity result. No non-local fetch/XHR was recorded during either workload.

| Measurement | Hosted Kupua | Kahuna |
| --- | ---: | ---: |
| Last storage PUT ACK | 46.55s | 20.79s |
| Last filename Description PUT ACK | 42.78s | 81.88s |
| Native upload completion | 152.06s, including follow-ups | 542.11s, before follow-ups by contract |
| Upload status GETs | 6,930 | 2,374 |
| Upload frame gaps over 100ms / maximum | 0 / 58ms | 749 / 14,984ms |
| Upload long tasks over 100ms / maximum | 0 / under 100ms | 452 / 668ms |
| Description arrow observed | 499/499 receipt at 15.25s | 500/500 matching job copies at 295.65s |
| Byline arrow observed | 499/499 receipt at 27.72s | 500/500 matching job copies at 295.65s |

Upload times start at the synthetic file-input change, with fixture preload
excluded. Kahuna's counter does not await filename follow-ups; its last such
PUT nevertheless preceded the counter in this arm. Independent reads verified
all 500 expected Descriptions in each app: 100 filenames and 400 embedded
values. Each made exactly 100 filename PUTs. Both had the known 500 queued-status
400s; Kupua also had 22 image GET 404s, not individually attributed. Browser
abort/cancellation and the server cost of each status check were not investigated.
The 6,930 status GETs are a concrete lead, not proof that checks can be removed
without changing readiness or that they caused the elapsed time.

All recorded status GETs matched one of the 500 submitted identities. Per-image
GET counts were median/p95/max 11/30/32 for Kupua and 5/5/5 for Kahuna. The
first 100 filename-description images accounted for 601/395 checks; the other
400 accounted for 6,329/1,979. Identity-set checks confirmed those groups in both
apps. From each queued-status response to the first status GET, median/p95 was
2.910/5.943s in Kupua and 8.302/9.078s in Kahuna; those clocks do not establish
when the loader completed. Kupua's current upload store schedules the next
unresolved attempt with a two-second due time and switches to image visibility
checks after a completed status. The recorder did not retain status response
bodies, so it cannot distinguish necessary polling from avoidable repeats.

For the overlap, both source fields were independently verified first. The Byline
arrow followed the first observed Description PUT ACK: at 0.83s in Kupua and
17.67s in Kahuna, with one ACK at each click. A Kahuna long task started 2.78s
after the first click and lasted 14.547s, ending shortly before the second click;
its source was not profiled. Kupua targeted 499 peers per arrow, Kahuna all 500
including the source. Times in the table are from the first click. The 998/998
Kupua and 1,000/1,000 Kahuna batch PUTs returned 200. Both Kupua receipts had
zero exclusions and exactly the intended 499 targets; independent final reads
matched both fields on all 500 images in each app. Unrelated fields were not
exhaustively checked, and success here does not establish cross-client safety.

The last batch PUT ACK was at 26.50s for Kupua and 71.84s for Kahuna; peak
browser-outstanding PUTs were 16 and 999, not server concurrency. Kahuna's
matching job-copy events can coalesce overlapping operations, so they are not
distinct receipts. All 500 later matching job-copy updates followed that image's
last PUT ACK, with median/p95 delay 145.008/215.722s. Through application
observation, sampled frame gaps over 100ms were 0 for Kupua and 860 for Kahuna
(max 14,724ms); Kahuna recorded 505 long tasks over 100ms, max 14,547ms. Frame
callbacks and long tasks are not a physical-input or paint measurement.

Across source preparation and batch, metadata-editor logged 1,000 Kupua and
1,002 Kahuna PUT completions, median/p95/max 89/198/520ms and 69/205/612ms;
none exceeded 1.3s and neither window contained a metadata-editor ERROR. These
are server spans, not the same boundary as browser request intervals, and do
not independently identify the browser delay's cause. The earlier local Kinesis
stall is not evidenced by these PUT spans.

**Interpretation.** In this pair Kupua completed the checked workload sooner
and maintained far shorter sampled frame gaps; Kahuna also reached correct
checked final values. The different confirmation mechanisms, overlapping click
times, app rendering, sequential order and uncontrolled load limit attribution.
Do not generalize a scale threshold from one pair or increase write concurrency
merely to imitate Kahuna. Investigate status-poll work only with a specific
readiness-preserving question and backend-work evidence; prior 60-file analysis
already characterizes some status and count traffic.

## KUP-060: Post-Fix Live Upload Witness, 1 December

Hosted Kupua was reloaded after commit `2ec674adec`; its loaded bundle and the
hosted artifact built after the commit both had SHA-256
`c923560519a48825eb14bc64090638f58a867bcf20428bd394b82c8b7facfa43`.
One fresh 100-file cohort matched the earlier cohort byte-for-byte after JPEG
comments were removed, had 25,410,408 bytes and was absent from the local index
before upload. A separate two-file control bound the actual mounted editor store;
its fresh one-peer receipt recorded acknowledgement and observation, and an
independent read matched. This is an instrumented local witness, not a repeated
benchmark, shared-service test or proof of every overlapping interleaving.

Upload activity reported all 100 completed at 33.14s from file selection; the
last storage PUT and filename Description PUT acknowledged at 10.13s and 31.62s.
Independent reads verified all 100 filenames as Descriptions. There were 100
known queued-status 400s and five image GET 404s, not individually attributed;
no non-local fetch/XHR was recorded. No sampled upload frame gap exceeded 100ms
(maximum 59ms). Filename completion is distinct from storage acknowledgement.

After both source fields were independently verified, the Byline arrow was
submitted 0.56s after the Description arrow, after one Description PUT ACK.
Both receipts captured exactly the 99 intended peers and finished without
exclusions: Description 99/99 observed at 3.41s, Byline 99/99 at 5.61s, both
from the Description click. All 198 metadata PUTs returned 200; independent
reads matched both requested fields on all 100 images. Metadata-editor logged
200 PUT completions in the source-preparation/batch window, median/p95/max
66/140/206ms and no ERROR. Other fields were not exhaustively compared.

The capture saw several overlapping grouped reads, including 99- and 40-image
requests, but did not identify their call sites or preflight decisions. It does
not establish that the repaired stale-authority reread was exercised, nor that
it caused the earlier 19 exclusions. The deterministic held-response control
below remains the proof of the repaired race; this live run shows the same
user-visible overlap succeeding once on the post-commit hosted artifact. The
full-suite failures reported with the commit remain unresolved historical gates.

## Receipt-Observed Repeat: 100 Uploads, 1 December

**Question.** Repeat the preceding hosted Kupua/Kahuna upload-page comparison,
adding positively controlled application-observation timestamps. One serial pair,
hosted first, on the same disposable local index; no formal performance campaign.
The new 100-file cohorts had 25,410,408 bytes each, identical paired JPEG bytes
after removing comment segments, and 200 distinct hashes absent before the run.
Two additional fresh files per app were used for positive controls. The prior
pair and controls had already populated the index, and the apps' rendered past
uploads and timing/load were not identical. Browser instrumentation and synthetic
input add overhead; these are individual local observations, not capacity claims.

**Observation controls.** A rendered hosted arrow supplied the actual contextual
metadata-editor store, not the exported default store. On a two-image control, a
fresh peer receipt recorded one acknowledgement, one observation and a successful
finish; an independent peer read matched. In the 100-image batch, an initial
fiber lookup saw a stale 99-member React alternate while the rendered arrow showed
99 peers. The binding was corrected by matching the host fiber's props to the
rendered DOM props; it selected the same positively controlled store and the
current 100-member context. Both captured receipt target sets exactly matched the
99 intended peers. In Kahuna, a root-scope `images-updated` observer recorded
matching values and subsequent job-copy changes for both images in a separate
two-image control; an independent peer read matched. A pooled Kahuna event can
represent overlapping saves, so field-value/job-copy observations below are not
two distinct per-arrow receipts.

**Upload.** Hosted Kupua reported 100 completed at 42.97s from file selection;
the last storage and filename Description PUT acknowledgements were 13.26s and
41.78s. All 100 filenames matched independent reads. Kahuna also uploaded and
independently verified all 100 filename descriptions. Its file-input node was
replaced after the positive control, so the selection marker failed: from the
first prepare request, its native counter reached zero at 46.99s and its last
filename PUT acknowledged at 48.62s. These are *not* selection-to-completion
times and must not be compared directly with the hosted values. Neither upload
was replayed. Each arm had 100 known queued-status 400s; hosted also had five
image GET 404s, not individually attributed. Foreground sampled frame gaps over
100ms were 1 (max 122ms) through hosted completion and 306 (max 967ms) from
Kahuna prepare through the later of its counter and filename ACK. These are
frame-callback samples, not physical input or presented-frame measurements.

**Corrected Kahuna upload.** To recover the missing selection boundary, a third
fresh 100-file cohort was independently checked absent and matched to hosted's
cohort byte-for-byte except JPEG comments, with the same 25,410,408 total bytes.
A document-level input listener was first checked on an inert file input, then
captured the real selection event. The old 100-image batch briefly remained
mounted and produced an early zero counter; it was excluded. The new batch was
observed at 100 remaining and later zero, and its exact filename/identity set
matched the prepared cohort. From selection, the last storage PUT acknowledged
at 3.98s, the native counter reached zero at 47.47s, and the last filename PUT
acknowledged at 47.88s. Independent reads verified all 100 descriptions. There
were 100 known queued-status 400s and no other captured HTTP failure. Through
the later of counter and filename ACK, 310 sampled frame gaps exceeded 100ms
(max 1,403ms). Metadata-editor logged 100 PUT completions, median/p95/max
32/73/108ms, with no ERROR. This separate later arm ran after the previous pair
and on a larger populated index; it was not a balanced repeat.

The corrected filename-ACK comparison is 41.78s hosted versus 47.88s Kahuna,
opposite in direction to the earlier pair's 47.91s versus 41.90s. Both pairs
verified all 100 descriptions, but their run order and load were uncontrolled;
the variation does not establish a repeatable winner or a causal lever. The
two native completion counters still have different semantics.

**Overlapping batch arrows.** Both source fields were independently verified
before the Description arrow; the Byline arrow followed the first successful
Description PUT response. Times below are seconds from the Description click.

| Boundary | Hosted Kupua | Kahuna |
| --- | ---: | ---: |
| Byline click / ACKs at click | 0.66 / 1 | 0.46 / 1 |
| Last metadata PUT start / ACK | 5.48 / 5.66 | 0.48 / 4.85 |
| Description application observation | Receipt finished 4.38, 99/99 observed | Matching job copies 16.64, 100/100 |
| Byline application observation | Receipt finished 6.81, 80/99 observed, 19 excluded | Matching job copies 16.64, 100/100 |
| Successful batch PUTs | 179/179 | 200/200 |
| Final Description / Byline on 100 images | 100 / 81 | 100 / 100 |

Kupua's Byline warning explicitly disclosed `Finished: 80/99 visible; 19 excluded`;
no excluded mutation was replayed. All 19 excluded images were returned on a later
independent read with an edits link and the new Description, but not the new Byline.
That later read cannot establish their grant, freshness or presence during the
original preflight. The 19 excluded images were exactly the last 19 Description
acknowledgements: their receipt ACKs fell at 2.984-3.280s; the 80 included targets
were acknowledged at 0.665-2.939s. The Description observation published those
groups at 4.365s and 3.681s respectively, while the first Byline PUT started at
4.047s. This is a strong timing correlation, not a recorded preflight decision or
proof of which gate excluded them. The earlier one-peer upload exclusion also had
an unrecorded cause and did not reproduce in its smaller follow-up.

Kahuna's 200 successful PUTs could be paired by image and request order; matching
field-value updates reached all job copies by 16.64s. For all 100 images, the
later matching job-copy update followed that image's last PUT ACK; the median/p95
interval was 7.414/11.392s. Because pooled updates may coalesce, this is not the
latency of a distinct receipt for each arrow. Independent final reads confirmed
both fields on all 100. The last PUT ACK to last matching job copy was 11.79s.

Metadata-editor logged 181 hosted and 202 Kahuna PUT completions in the batch
windows, including two source preparations per app. Median/p95/max server spans
were 83/123/515ms and 76/177/249ms respectively; no span exceeded 1.3s and no
metadata-editor ERROR was logged. Browser PUT median/p95 was 230/678ms for hosted
and 2,766/4,197ms for Kahuna; 0/179 versus 171/200 exceeded 1.3s. These are
different measurement boundaries, not subtractable percentiles or proof of the
cause of browser queueing. Through the last ACK, foreground frame gaps over 100ms
were 0 for hosted and 38 for Kahuna (max 398ms).

**Decision.** Do not call Kupua faster for this pair: its second action was
incomplete. Investigate the 19-target exclusion at the preflight/freshness and
authority gates using a deterministic held-response witness before choosing a
repair. Do not weaken freshness or silently retry excluded writes. The Kahuna
observation tail and browser/server span disparity are measured leads, not a
reason to copy its unbounded outstanding requests. The first Kahuna repeat's
selection-time measurement remains invalid; the later corrected arm is separate.

**Deterministic follow-up (KUP-060).** A two-peer held-response store test
reproduced the user-visible partial result with a different-sized cohort. Byline
was submitted after the first Description ACK. At 100 ms of virtual time, the
last Description ACK opened the Byline preflight and its response was held. The
second Description observation started at 500 ms and returned the last peer
with an edit link but an older Description. It advanced that peer's authority
cutoff without publishing a newer body. When released at 600 ms, the Byline
preflight contained both requested bodies and both links. Both bodies passed
freshness, but one link no longer passed the authority freshness check. There
were zero missing bodies, zero body-freshness rejections and one stale authority;
the old code only reread rejected bodies. Description observed 2/2 and Byline
observed 1/2 with one excluded, not sent.

With the repair, preflight rereads just the peer whose authority was superseded.
A fresh grant yields 2/2 observed for Byline; an explicit denial on the reread
still yields 1/2 and one excluded, with no write to that peer. This is a
demonstrated defect path, not a retrospective attribution of the 19 exclusions.
The DevTools MCP could not attach to its already-running browser profile, so no
fresh live Upload cohort was run before or after the repair.

## Hosted Upload and Batch Comparison: 100 Files, 1 December

**Scope.** One serial local pair, hosted Kupua then Kahuna, on the same disposable
index. Each received 100 fresh JPEGs, 25,410,408 bytes; all 200 hashes were absent
before the pair. Paired files had the same filenames, lengths, dimensions and
caption metadata, and their bytes were identical after removing JPEG comment
segments. None had an embedded description. Files were delivered through the
normal browser file input, not a native picker. The page recorder captured
fetch/XHR, foreground frame callbacks and long tasks; its overhead is included.
This is one diagnostic pair, not a repeated benchmark or shared-service capacity
measurement. No non-local fetch/XHR was recorded during the measured actions.

The runtime opt-in served the Kupua Upload page, unlike the older README's claim
that `/upload` stays Kahuna. The opt-in cookie was switched off before the Kahuna
arm. Hosted Kupua's loaded JS SHA-256 was
`7c3f26829f14944819c672a783e07ea089db6c6b44de82afb3ee9b8c0fdb65b8`;
the checkout was `dd963c0b6`, but the bundle was not proven to derive from that
checkout. Kahuna loaded 50 earlier uploads in addition to its current 100; Kupua
started with six earlier uploads. That difference, sequential order, local load
and recorder overhead limit the comparison.

| Measurement | Hosted Kupua | Kahuna |
| --- | ---: | ---: |
| Last of 100 storage PUTs acknowledged | 13.99s | 3.52s |
| Native upload completion | 49.1s, including follow-ups | 40.6s, before all follow-ups |
| Last of 100 filename Description PUTs acknowledged | 47.91s | 41.90s |
| Upload-window frame gaps over 100ms / maximum | 0 / 76ms | 271 / 830ms |
| Upload-window long tasks over 100ms / maximum | 0 / 67ms | 3 / 601ms |
| Overlapping Description and Byline arrows: last PUT acknowledgement | 5.99s | 4.57s |
| Overlap-window frame gaps over 100ms / maximum | 0 / no gap over 50ms | 38 / 253ms |

Upload times start at the file-input change. Kahuna's `remaining` counter is an
upload/image-read boundary and does not await the filename Description; Kupua's
activity reports completion after follow-ups. For the frame comparison the upload
window ended at Kupua's activity completion and at the later of Kahuna's native
counter or last filename PUT. Batch times start at the Description arrow and end
at the last metadata PUT acknowledgement; the Byline arrow was clicked after the
first observed Description acknowledgement, at 0.74s with two ACKs in Kupua and
0.31s with one ACK in Kahuna. Kupua targeted 99 peers per arrow, Kahuna all 100
including the source. App receipt-observed completion was not timed. Both batch
actions used source values independently verified before submission. All 198/200
batch PUTs returned 200, and later independent reads verified both expected fields
on 100/100 in each arm. Unrelated fields were not exhaustively checked; this is
not proof of correctness under other interleavings or across clients.

Storage peak outstanding requests was 1/100, and batch metadata PUT peak was
20/199, Kupua/Kahuna; browser outstanding requests are not server concurrency.
Each app had 100 queued-status POSTs return 400, the known local behavior. Kupua
also saw six image GET 404s during upload, not separately attributed. Both arms'
independent reads verified all 100 filename descriptions before batch editing.

**Typing during a separate Description batch.** After independently confirming a
new source Description, the first batch acknowledgement triggered scripted input
of 21 characters into the second image's Byline at a requested 90ms cadence.
Both fields stayed connected, focused and editable, and independent reads found
the intended Description and Byline on all 100 images in each arm. Kupua accepted
21 inputs in 1.89s, with median/max input-to-next-frame callbacks 6/9ms; all inputs
preceded completion of the 99 peer batch acknowledgements. Kahuna accepted 21 in
11.70s, with median/max callbacks 50/118ms; only two inputs occurred before 100
metadata acknowledgements, so the input sequences are not matched overlap windows.
Kupua sent 100 successful PUTs (99 peers plus the manual save); Kahuna sent 102
(100 batch plus two manual saves). The input was programmatic, not physical typing
or paint measurement. Two-second idle controls afterwards showed 240 frame callbacks,
no gaps over 100ms and 90ms median timer intervals in both foreground pages.

**Backend context.** Across the original upload, source preparation and two-arrow
windows, metadata-editor logged 300 hosted and 302 Kahuna PUT completions, matching
the expected writes. Their logged server durations had median/p95/max 80/155/646ms
and 70/205/582ms respectively; none exceeded 1.3s and no metadata-editor ERROR was
logged in those windows. This does not isolate individual browser delays or rule
out other service work; it does not support blaming the previously observed
multi-second local Kinesis stall for these PUTs. During the measured upload and
batch windows, Kahuna had 47 and 167 browser metadata PUT intervals over 1.3s,
versus zero in hosted Kupua, despite the shorter overall batch ACK span.

**Interpretation.** The one pair shows a roughly 6s filename-write ACK gap and a
1.42s two-arrow ACK gap in Kahuna's favor, with correct checked values in both;
no correctness reason for those gaps was demonstrated here. The much larger
Kahuna frame and scripted-input differences are bounded observations with the
unequal DOM and overlap limitations above, not a physical responsiveness rating.
Do not generalize parity or adopt scheduling changes from one pair. Capture receipt
observation and repeat under comparable load before attributing or selecting a
Kupua lever; the existing Kinesis and guarded-write evidence remains separate.

## Upload Page Reconnaissance, 1 December

With an initially empty disposable local index, uploaded three existing modified
sample JPEGs through Kupua Vite and three different copies through Kahuna. Both
apps displayed all three current uploads. Kupua showed three completed; both
apps' queued-status POSTs returned the previously observed 400. Kupua's three
images already had embedded descriptions; two Kahuna images needed automatic
filename descriptions. These different, tiny cohorts are not a throughput
comparison. Browser file upload could not access the external sample directory
directly; the existing copies under the workspace cache were accessible.

On each upload page, changed the first image's Description and used its batch
arrow. Kupua's arrow targeted two peers and produced two successful metadata
PUTs after the source save; Kahuna's targeted all three current uploads and
produced three successful batch PUTs. All six fields showed the intended value,
and independent singleton reads via Kupua's local media-api proxy confirmed the
exact effective Description on all six. No unrelated-field or overlapping-edit
preservation was checked. An initial read through Kahuna's own `/api` path returned
404; the later proxy reads succeeded, so those 404s are a diagnostic path mismatch,
not evidence of missing uploads.

Coarse local media-api, metadata-editor, image-loader and thrall log counts were
inspected without retaining log lines or credentials. CloudWatch-related log
entries and queued-status failures were present, but the aggregate counts include
other local activity and do not establish a cause for timing. The earlier Kinesis
stall finding remains relevant; this reconnaissance did not measure its occurrence.
The page-side recorder captured fetch/XHR route classes and statuses, but lacked
per-action start markers and a complete stage taxonomy; no upload or edit latency
is claimed from these observations.

Follow-up log inspection found that media-api and image-loader logged failures
publishing CloudWatch metrics, with CloudWatch HTTP 500 exceptions; thrall also
logged CloudWatch HTTP 500 exceptions before the first upload. LocalStack logged
CloudWatch query-protocol operation-detection errors reporting a missing `Action`.
These are shared local backend/telemetry failures, not app-specific browser errors;
the precise SDK/emulator incompatibility and any workload or timing effect were
not established. Both apps' exploratory uploads and edits completed despite them.

For a meaningful comparison, use fresh, size- and caption-matched cohorts and
separate caption-preserving from filename-follow-up uploads. Capture file-selection,
storage acknowledgement, indexed availability, automatic follow-up settlement,
source save, batch action, individual write responses, app-observed completion
and independent final reads. Record exact source/peer membership and successful,
failed or uncertain outcomes; Kahuna's source-inclusive arrow differs from
Kupua's peer-only arrow. Correlate local server-side write spans and Kinesis stalls
with each run, and sample responsiveness during the actual workload. Use hosted
Kupua for the production-style comparison and identify its build; Vite is useful
for debugging, not interchangeable with hosted rendering. Reuse prior measurements
where they answer the question and use repeats before making parity claims.

## Editing Baseline: M1-M5 and New Cases, 29 November

**Method.** `npm --prefix kupua run test:editing-baseline` (real store, executor and
scheduler; fake transport; jsdom; one Node 22 machine). Each size/scenario is one
warm-up plus 5 measured runs; medians with min-max are reported. M1 is a V8 profile
(50us sampling) of 25 submits per row, in-process. M3, M4 and M5 are single runs
(`EDITING_EXTENDED=1`). Test-only changes in `e2e-perf/research/editing-baseline.test.tsx`:
cases for a pending batch plus a superseding edit, label add/remove/add with per-label
keys, a Rights save (1,000 and 5,000), an opt-in `EDITING_LABEL_SIZE` case and an
opt-in `EDITING_DROP_JOURNAL=1` switch (see "Harness limit"). No product code changed.
Journal storage was dropped for all rows except the first table's "retained" rows.

| Case (5 runs, median, min-max) | Submit ms | Settle s | Store updates | setState total ms |
| --- | --- | --- | ---: | --- |
| Description 1,000 (retained) | 4.3 (1.9-5.3) | 0.84 | 1,103 | 20.7 |
| Description 5,000 (retained) | 16.5 (15.2-24.9) | 9.67 | 5,503 | 103.6 |
| Supersede 1,000: 1st / 2nd submit | 4.0 / 5.0 | 0.86 | 1,106 | 22.2 |
| Supersede 5,000: 1st / 2nd submit | 15.6 / 25.2 (20.5-26.5) | 9.23 | 5,506 | 103.2 |
| Labels 1,000: add / remove / add | 3.3 / 5.8 / 2.3 | 1.51 | 3,873 | 338 |
| Labels 5,000: add / remove / add | 15.6 / 23.0 / 13.0 | 36.3 (35.7-37.4) | 20,273 | 3,178 |
| Rights 1,000 | 4.8 (3.7-7.0) | 1.32 | 2,123 | 222 |
| Rights 5,000 | 29.4 (22.9-31.3) | 29.5 (29.3-29.7) | 10,603 | 3,975 (3,949-4,069) |

**M1 (synchronous submit).** Existing figures reproduce; per-submit cost is linear in
targets. At 5,000 a first submit samples 9.8-11.1ms (Rights 20.5ms); at 1,000, 2.1-2.4ms
(Rights 4.1ms). A superseding second submit is 20.3-21.4ms at 5,000 (4.1-4.5ms at 1,000),
of which `supersedeEarlier` is 11.9ms (2.55ms), about 55%. For a first submit at
5,000 (Description) the callees are `submit` own code 3.7ms, `openJournal` 2.1ms,
`reserve` (scheduler) 1.9ms, `supersedeEarlier` 1.3ms, the callback at
`metadata-editor-store.ts:620` 1.3ms and `watchQueuedLabelTargets` 0.6ms; `pairsFor`
is 0.16ms inclusive (1.2ms self within supersede). `laneKey` is 0.01-0.02ms, so the
per-label gate keys and lane lookup are not material; the label flip costs the same as
a scalar supersede (10.9ms in `supersedeEarlier`). Rights first submit is dominated by
`submit` own code and the callbacks at lines 620 and 597 (6.6 / 5.9 / 1.9ms), consistent
with building four derived field pairs per target. Spread across runs is 2-3x at 1,000 and
about 1.6x at 5,000, so differences under ~1ms are noise.

**M2 (receipt rebuild).** The rebuild runs inside `setState`; its total grows 17.9x for
5x the targets in Rights (222ms to 3,975ms) and 9.4x in labels (338ms to 3,178ms), against
about 5x for Description (20.7ms to 103.6ms). Store updates scale linearly (about 2.1 per
Rights target, 4 per label target), so growth comes from per-update cost, i.e. quadratic
total. A 5,000-image Rights save spends 13% of its 29.5s settle inside `setState`; the
largest single update is 139ms (median), which is a visible stall for a mounted UI but
not the main cost. Not measured: the effect with a real renderer beyond the benchmark's
20 subscribers.

**Cases (i)-(iii).** (i) A superseding edit on a 5,000-image pending batch costs 25.2ms
synchronous (10ms more than a first submit) and settles no slower than the plain batch
(9.23s vs 9.67s). (ii) Label add/remove/add: 36.3s at 5,000, 4x the Description settle
(three saves, 5,000 supersede items). (iii) Rights at 5,000: 29.5s settle, 10,000 writes
against the fake transport.

**Harness limit (new finding).** The work journal rewrites its whole record on every
item event: for labels at 5,000, 20,273 writes carrying 10.2G characters (Rights 9.8G;
2,000 targets 0.89G, 3,000 targets 1.89G). jsdom's `sessionStorage` retained that data
and the Node worker ran out of heap at 4,000 labels (default heap) and at 5,000 (8GB),
so these rows use `EDITING_DROP_JOURNAL=1` (the real `setItem` is skipped; the
write count, characters and the wrapper's own time are still recorded). Browsers
cap `sessionStorage` at about 5MB, so a 5,000-image save's journal behaviour in a real
browser (quota failure handling, cost of serialising ~0.5MB records 15,000-20,000
times) is not exercised and remains unmeasured; the quadratic journal volume itself is a
product observation to take to the owner, not a measurement of the browser. The
labels series with retained journal was 1.76s (1,000), 5.4s (2,000), 10.4s (3,000).

**M3 (queue-jump reach), 5ms fake latency, single run each.** Wait from a manual edit
to its PUT while a 5,000-image batch runs:

| Edited image | Rights batch wait | Keywords batch wait |
| --- | ---: | ---: |
| Outside batch | 1.28s | 0.86s |
| In batch, positions 0 / 1,500 / 3,150 | 1.32 / 1.15 / 1.26s | 0.87 / 0.92 / 0.89s |
| In batch, 3,300 | 2.46s | 1.61s |
| In batch, 4,999 | 12.56s | 7.65s |

Images inside the first 32 groups (3,200 targets) are promoted; images beyond wait for
observation capacity and the 4,999 case waited for 1,932 (Rights) and 1,941 (keywords)
batch writes to start first. The floor of ~1s for promoted work is scheduler dwell with
5ms latency; it is not comparable with the 0.257s browser measurement in the Phase 3
section. Real latency will scale the 4,999 case. Evidence for B1/P3 in a browser remains
the 100-image figures cited in earlier sections; a 5,000-image browser run was not done.

**M4 (deadline start), virtual time, 100ms writes.** Fake pre-send reads (two per item):

| N | Read | Result |
| ---: | ---: | --- |
| 100 | 1s / 11s | all 100 sent (13s / 111s) |
| 100 | 13s | 80 sent, 20 not sent at 131s |
| 100 | 20s | 40 sent, 60 not sent at 120s |
| 200 | 10s | all sent (201s) |
| 1,000 | 0.25 / 0.5 / 1s | all sent (30 / 55 / 105s) |
| 5,000 | 50 / 100 / 250 / 500ms | all sent (50 / 75 / 150 / 275s) |

Total elapsed far exceeds 120s without loss at 200+ targets, so the window counts from
the permit take (inferred from the pattern; the group boundary was not confirmed in code
here). A 100-target group fails when its five waves of 20 permits exceed 120s, i.e. around
12s per read. The only real latency in the record is the 100 independent reads at
concurrency 8 in 554ms (editing-stress-B1.md), about 44ms each, roughly 270x under the
threshold. No real slow-read was injected (that needs the B3 proxy).

**M5 (Rights re-assert), 100 images, 20ms latency, single run.** Rights save pending, a
Byline edit on three images and a Credit edit on one of them were sent 67-70ms after
submit. Each Byline was re-set once after the derived POST (153-177ms); the final bylines
were the manual value and unedited images kept the derived one. Writes: 207 total = 100
Rights + 100 derived + 7 metadata PUTs on the edited images (2, 3, 2), and `reapplied` was
3: exactly one extra write per edited Byline. The Credit edit was sent at 239ms, after the
derived POST, and was not re-set (final credits `Manual Credit`), so it cost no extra
write. This confirms one extra write per Byline field; a Credit edit submitted while the
derived POST was still pending was not exercised.

**B6 (harness fuzz, same day).** `B6 last-edit-wins fuzz` in the same file: seeded
(`EDITING_FUZZ_SEEDS`, `EDITING_FUZZ_OPS`), 100 images, 20-image cohort, about 10% 100-image
batches, random 1-3 image manual edits with random 0-8ms gaps, fake latency 2ms. Families:
Description, Title, keywords add/overwrite, label add/remove, Rights, Byline, Credit. A model
applies every submitted intent in submission order and predicts final Rights, metadata,
keywords and labels. Not covered: leases, collections, photoshoot, Library, reloads, 429/5xx.
8 seeds x 300 operations: 0 unfinished saves, 0 unexpected requests, and 5 of 8 seeds matched
the model exactly (seeds 1, 3, 6, 7, 8). Seeds 2, 4 and 5 failed:

| Seed | Mismatches | Shape |
| ---: | ---: | --- |
| 2 | 4 | Image type missing after a Rights save |
| 4 | 1 | Image type missing |
| 5 | 50 | Credit left at an older manual value and Image type missing, on 25 images |

Every case traced to one sequence on the image: metadata read, Rights derived POST 1-2ms
later, then a PUT whose body (built from the earlier read) lacks the derived Byline, Credit
and Image type and replaces them. Previously reported as lost: the derived Image type is
never restored. The pattern "manual Byline/Credit sent during an earlier Rights save is
re-applied after a newer Rights save" occurred in 85 cases and follows decision 5 / R3, so
the model counts it separately (`re-assert-explained`) rather than as a mismatch. The fuzz
mismatches were not seen in the browser trials (below). KUP-059 follow-up (same day): a
one-image sweep (Rights save, then a manual Byline after a delay) reproduces it
deterministically, and the code and server read explain it; see bug-backlog KUP-059 for the
mechanism, sweep numbers (window about one to two request latencies wide) and options. Recorded as KUP-059 in `bug-backlog.md`, and the journal volume as KUP-058.

**B1 (local Grid stack, browser, trimmed).** Scope: 100-image Rights save (creator change)
through the real Rights form, then, 15-16 acknowledgements in, the selection narrowed to one
in-batch image and a Byline typed through the real By editor; plus a 100-image Description
save started 15 acknowledgements into a second Rights save. A page-side recorder captured
method, route, image and status of every non-GET (no payloads kept). Single runs.
Rights + manual Byline: the single-image By editor opened 87ms after the selection change and
the manual PUT was sent 849ms after commit while the batch was in flight, not queued behind
it. The image's writes were Rights PUT, manual PUT, derived POST, then one re-assert PUT:
exactly one extra write. Totals 100 Rights PUTs, 100 derived POSTs, 2 metadata PUTs, all 200.
Independent reads of all 100 images: Rights creator on 100, derived Byline on the 99 others,
the target kept the manual Byline. Rights + 100-image Description: 100 Rights PUTs,
100 derived POSTs and 100 metadata PUTs; all 100 images kept the Rights creator, the
Description, derived Byline and Credit, and Image type "Photograph"; the only status 0 was a
read (mget). The 28 November driver failure did not recur. Not run: label, collection, lease,
photoshoot, Stop; no Kahuna arm. The test ids and values are disposable local data.

**KUP-059 fix check (same day).** After the per-image lock (see the changelog), with the same
harness: the one-image sweep lost 0 Credit/Image type at every delay (was 6/8 and 5/5 at the
worst delays); the fuzz had 0 mismatches on 32 seeds x 300 operations (seeds 1-8 earlier had 3
failing); the re-assert-explained pattern is unchanged. Write counts per seed were within the
earlier range (about 1,100-2,300), so no extra writes were introduced. Not re-measured: the
5,000-image settle times and M3/M5 under the lock (it adds at most one write latency per
image and only where a manual edit overlaps a derived write); not verified on the real stack,
where the window was never hit.

**Real-browser label save (29 November, KUP-058).** Local Kupua in the MCP Chrome, local media-api, disposable index; one multi-image label add per size through the real Add label field (single run each, no repeats). A page-side recorder wrapped `Storage.prototype.setItem` for journal keys, timed `JSON.stringify` results over 20,000 characters, observed long tasks and `requestAnimationFrame` gaps, and logged non-GET requests (no payloads kept). Baseline `sessionStorage` use was about 0.22M characters. Journal and recorder overhead are inside the numbers.

| Images | Label PUTs (200) | Send span | Journal writes | Journal characters | `setItem` total (max) | Large `stringify` total (max) | Long tasks (>100ms) | Frame gaps >50 / >100ms (max) | Largest record |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 1,000 | 27s | 2,024 | 346M | 0.63s (8.4ms) | not timed | 31 (4) | 41 / 4 (171ms) | not recorded |
| 2,000 | 2,000 | 56s | 4,044 | 1.42G | 3.9s (3.5ms) | 3.6s (5.7ms) | 87 (5) | 91 / 5 (151ms) | about 0.7M chars (est.) |
| 5,000 | 5,000 | 180s | 10,103 | 9.06G | 35.2s (22.6ms) | 22.8s (12.4ms) | 158 (156) | 1,003 / 500 (224ms) | 1.31M chars |

No quota error occurred at any size and every write succeeded. At 5,000 images the journal alone spent about 58s on the main thread (about 31% of the 185s run) and the page had 500 frames over 100ms, so the tab was visibly sluggish for the whole save; at 2,000 it was occasional (5 long tasks over 100ms). Journal characters rise 4.1x from 1,000 to 2,000 and 6.4x to 5,000, matching the quadratic model. The jsdom receipt-rebuild cost for the same 5,000 labels was about 3.2s (setState total), roughly a twentieth of the journal's browser cost, so the journal is the larger lever; the receipt's share of the browser long tasks was not separated. Limits: one run per size, the page-side recorder adds some overhead, other tabs and extensions were not controlled, quota behaviour with two or three concurrent 5,000-image saves (about 2.6 MB of UTF-16 per record if stored at two bytes per unit) was not tested, and the true per-origin quota was not measured.

**Real-browser label save after the new journal layout (29 November, KUP-058).** Same method, stack and field as above (header, state string and detail pages; single run each; the label add through the real Add label field). Recorded after the build and the cold-review fixes; the 1,000 and 2,000 runs show elapsed time from submit to the last journal key being removed, which includes the observation tail.

| Images | Elapsed | Journal writes | Journal characters | `setItem` total | Large `stringify` total | Long tasks (>100ms) | Frame gaps >100ms | Largest value |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | about 46s | 3,059 | 3.3M | 48ms | 23ms | 5 | 5 | 43K chars |
| 2,000 | 59s | 6,117 | 10.7M | 113ms | 96ms | 5 | 5 | 86K chars |
| 5,000 | 159s | 15,293 | 57.0M | 330ms | 665ms | 216 (max 208ms) | 227 | 215K chars |

Compared with the table above: characters fall by about 100x at 1,000, 130x at 2,000 and 160x at 5,000 (9.06G to 57M); `setItem` at 5,000 falls from 35.2s to 0.33s and large `stringify` from 22.8s to 0.67s, so the journal's main-thread cost is about 1s (previously about 58s). The largest stored value falls from 1.31M to 215K characters (the header, written once). Writes are more numerous (15.3k against 10.1k) because every state change now writes, but each is a plain string of at most a few KB. No quota error and no failed request occurred. Frames over 100ms halve (500 to 227) but the page still has 216 long tasks over 100ms at 5,000 images, as it did before (156): the journal was never the only source, and the remainder (the receipt rebuild measured at about 3.2s in jsdom, observation and rendering) is not separated here. At 1,000 and 2,000 images the counts are unchanged from before (5), so they were not journal-bound. Limits: one run per size, recorder overhead is inside the numbers, concurrent large saves against the quota were not tested, and the "large `stringify`" counter also includes any other serialisation over 20,000 characters.

**Kupua against Kahuna, same backend, label add (29 November, after the journal work was committed).** Both apps in the MCP Chrome on the same local Grid and index (no sensitive data). Kupua: select the first N images by upload time via the selection store, then the real Add label field. Kahuna: load N images with its own `loadRange`, select through its controller (only loaded images count, as a user must scroll), then its Add label form. A page-side recorder (identical code in both pages) logged non-GET fetch/XHR timings, frame gaps and long tasks. One run per cell, a unique label per run. Afterwards the API showed every label on exactly the expected number of images (100/300/1,000 for both apps). Kahuna was not run above 1,000 (its selection already freezes the page); the Kupua 2,000 and 5,000 figures are from the journal re-measurement above.

| Images | Kahuna: select to UI ready | Kahuna: save done | Kupua: select to UI ready | Kupua: save done | Kupua / Kahuna save |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 0.30s | 2.10s | 0.25s | 3.26s (6.50s in a repeat) | 1.6x (3.1x) |
| 300 | 1.38s (page frozen 0.66s) | 6.83s | 0.26s | 11.29s | 1.7x |
| 1,000 | 22.5s (one 10.7s freeze) | 37.7s (worst frame gap 5.0s, 222 frames over 100ms) | 0.27s | 39.0s (worst gap 159ms, 6 frames over 100ms) | 1.0x |
| 2,000 / 5,000 | not run | not run | 0.3s | 59s / 159s | n/a |

Select plus save end to end at 1,000 images: Kahuna 60s, Kupua 39s. At 1,000 images Kupua kept 8.3ms median frames throughout while Kahuna's page was unresponsive for 22s while selecting and had 5s gaps while saving.

**Why Kupua looked slower at 100 and 300: a server stall, not the client.** The metadata-editor access log (server-side durations of `POST .../labels`) shows, for both Kahuna and Kupua, that median server time is 60-75ms but 2-2.4% of label POSTs take 1.3-5.2s. They come in clusters of exactly six requests (the browser's HTTP/1.1 per-host connection limit, `nextHopProtocol` was `http/1.1`) at intervals of about 9.4s during sustained writing (22:54:29 to 22:55:02 at 8.1-8.6s spacing; 23:24:32 to 23:24:51 and 23:25:22 to 23:25:50 at 9.4-9.6s). Kupua log: 552 of 23,100 label POSTs (all days); Kahuna: 54 of 2,800. The cause was identified afterwards: it is LocalStack's Kinesis, not Grid or either client. `kinesisClient.putRecord` runs synchronously inside every metadata-editor write, and a 60 s script sending `PutRecord` to a scratch stream stalls 3.3-3.9 s every 8.4-8.8 s with 1, 3, 6 or 20 workers, while DynamoDB `UpdateItem` at the same concurrency never exceeded 389 ms. Routes that do not publish (`GET /metadata/ID`) show no tail; every route that does (labels, usage-rights, derived metadata, metadata PUT) does. Not label-specific. Full record: GRID-035 in `bug-backlog.md`. It is a local-development artefact, so the Kupua/Kahuna comparison that counts is the stall-free one. Kupua's 20-permit pool sits idle behind the six blocked connections for the whole stall: in the traced 300-image run no POST started between 5.3s and 9.2s (20 in flight, all 20 ended at 9.2-9.4s with 4.07s duration, 6 of them with 2.9s server wait, the rest queued behind them in the browser).

| Images | Stalls in the run, Kahuna / Kupua | Stall time, approx. | Save without stalls, Kahuna / Kupua |
| ---: | ---: | ---: | ---: |
| 100 (first runs) | 0 / 0 | 0 | 2.1s / 3.3s |
| 300 | 0 / 1 | Kupua 4.1s | 6.8s / 7.2s |
| 1,000 | 3 / 4 | Kahuna 14s, Kupua 18s | 23.5s / 21s |

So outside stalls, Kupua writes about 55 label POSTs per second (per-second starts 58, 52, 49, 60), about the same as Kahuna's 57-62 per second, and is level or slightly ahead at 1,000. The remaining deficit at 100 images is about 1.2s of fixed start-up (first preflight mget 0.4s, first label POST at 0.6s against Kahuna's 0.01s; the 20-permit pool filled over the first second) plus the pool filling; at 100 images that is a third of the run. Stall counts are per-run luck, so parity claims need repeats and stall counts beside them.

**Nothing irregular found in the writes.** The "extra" non-GET requests the recorder counted (105 at 100 images, 314 at 300, 1,047 at 1,000) are `POST /api/images/mget` and `count` reads (6, 15 and 47), which are POSTs by method; the label writes were exactly one `POST .../labels` per image, all HTTP 200, with a GET of the owning metadata per image before it (300 GETs for 300 images). Peak in flight 20 label POSTs. Kahuna sent exactly one write per image.

**Levers (not applied).** 1) The server stall is a local LocalStack Kinesis artefact (GRID-035), not a Kupua lever; it only matters for how local numbers are read. 2) Start-up of about 1s before the first label POST at any size (the preflight mget and permit ramp) is 30% of a 100-image save. Safe variant (no correctness given up): shorten the first preflight (a first group of about 20 reads in about 0.1s instead of 0.4s for 100) or preflight the next group while the current one dispatches, keeping every write behind its own authority and freshness read; the expected gain is 0.3-0.5s and was not measured. Not safe: sending writes while the preflight is in flight, which would drop the per-image eligibility and exclusion accounting. 3) The per-image owning GET before each label POST (GET alone 33 ms median, about 170-200 per second in isolation) is used for the labels URI (the same path is the fallback) and to skip images that already hold the label (`unchanged`). Removing it outright changes receipts and adds a no-op write plus a Kinesis publish per already-labelled image (the server's `setAdd` is idempotent, so no data is wrong). A variant that keeps the outcomes: write directly when the preflight mget shows the label absent and keep the GET only when it shows the label present; the residual difference is a stale-index race where the receipt says acknowledged rather than unchanged. Theoretical ceiling under six connections about 77 per second against about 55 measured; it is not needed for parity (Kahuna 57-62 per second). 4) At 5,000 images the CPU work per store update (`hasPendingField`, `editKey`, `labelTargetKey`; about a third of the traced 8s) is the remaining client lever. Labels-specific: the per-image GET and `labelTargetKey`. General: the stall, the preflight start-up, `hasPendingField`/`editKey`, and Kahuna's selection freeze. Not measured: Rights saves against Kahuna at these scales, other fields, repeats.

**Not run / remaining.** M3/M4 against real latency, three concurrent large saves against the quota, the real-renderer cost of the receipt rebuild on its own, and B1's label,
collection, lease, photoshoot and Stop steps are unmeasured. M3-M5 and B1 are single runs.

## Phase 3 Scheduler: Matched Rights Bracket, 28 November

The built Phase 3 scheduler (Rights permit released during indexing, shared
readback, pool of 24 with 4 reserved) was compared with Kahuna on the same
100-image cohort as the bracket below (sorted-ID SHA-256 prefix `6a19ec9c`).
Each arm alternated the Rights creator, was submitted through the actual
Rights editor and was timed from Save to the application's completion signal:
Kahuna's batch-complete event, and Kupua's save reaching finished with all 100
items observed. Independent grouped reads after each arm verified every Rights
and derived value; all other metadata fields were unchanged on all 100 images.

| Arm | Completion | Verified | Peak combined writes | Last Rights PUT | Reads |
| --- | ---: | --- | ---: | ---: | --- |
| Kahuna | 6.469s | 100/100 | 52 | — | 500 image GETs |
| Kupua | 9.255s | 100/100 | 20 | 4.921s | 29 mgets, 417 ID occurrences |
| Kupua | 7.919s | 100/100 | 20 | 5.538s | 27 mgets, 419 ID occurrences |
| Kahuna | 6.498s | 100/100 | 54 | — | 518 image GETs |

Every arm made 100 successful Rights PUTs and 100 derived POSTs, with no
request errors or blocked non-local requests. Kupua also made 100 source GETs.
Another Kupua arm was discarded as invalid because a probe bug switched the
request-log phase during the run; its final values were checked and were
correct. These are single local instrumented observations, not shared-capacity
results.

**Interpretation.** Phase 3 lands within the earlier cap-50 range (8.44–9.52s)
while peaking at 20 concurrent writes rather than 50, but it is not at Kahuna
parity. Two limits are visible in the first Kupua arm's timeline:

- **Write permits.** Bulk can use at most 20 permits (24 minus 4 reserved), and
  each permit covers the source read and the Rights PUT, so the last PUT began
  about 5s after Save. Kahuna peaked at 52–54 combined writes.
- **Readback cadence.** The median wait from Rights acknowledgement to derived
  POST was 1.58s, and the 90th percentile 3.16s. Items whose Rights were not yet
  visible at the 1s early read waited for the next scheduled read.

Raising the pool size is a shared-service capacity decision for the operator.
Tightening the cadence after the early read would add reads. Neither was
changed here.

**Manual Description during the batch.** A Description edit for an image
outside the cohort was submitted through the mounted editor store, as an
interactive single-image save, 600ms after the fifth Rights acknowledgement
(the form's typing delay). Its PUT started 0.858s after that fifth
acknowledgement, or 0.257s after submission, and the PUT was acknowledged at
0.903s. The earlier shared-queue controls took 6.652–8.093s from input to PUT.
The edit was observed, verified by an independent read with other fields
unchanged, then restored and re-verified. The concurrent Rights arm completed
in 8.175s with all 100 values verified. It made 101 source GETs and
33 mgets.

## Decision Summary: Matched Rights Bracket, 28 November

The local 100-image Rights comparison shows a repeatable completion gap. All
arms independently verified every Rights and derived value and the checked
unrelated effective metadata. Kupua's receipts also reported every Rights and
derived operation acknowledged and observed. This does not establish shared
service capacity or cross-client guarantees.

| Candidate | Completion | Correctness | Peak combined writes | Decision |
| --- | ---: | --- | ---: | --- |
| Kahuna | 5.936 / 6.104 / 6.416s | 100/100 per arm | 44 / 60 / 56 | Local comparison |
| Kupua cap 30 | 12.111 / 10.853s | 100/100 per arm | 30 / 30 | Slower |
| Kupua cap 50 | 8.436 / 9.517s | 100/100 per arm | 50 / 50 | Faster than 30, still slower |

Order was Kahuna / 30 / 50 / Kahuna / 50 / 30 / Kahuna on the same
verified cohort, with synthetic input, local guards and instrumented browser
timings. Each arm issued 100 successful Rights PUTs and derived POSTs. Kahuna
issued 554 / 500 / 512 selected-image GETs before completion. Kupua issued
33 / 34 mget calls at cap 30 and 17 / 17 at cap 50; these include UI work,
and their 400 / 414 and 415 / 449 submitted ID occurrences are not unique
images. One cap-30 mget hit a bounded timeout; later observation succeeded.

Kupua's last command starts were 7.481 / 8.017s at cap 30 and 5.445 / 4.918s
at cap 50. Last derived responses were 11.030 / 9.755s and 7.295 / 8.349s;
the last observed receipts followed about 1.0-1.1s later. At cap 50 that last
observation tail is smaller than the 2.0-3.6s difference between its runs and
the Kahuna range. This does not rule out an observation improvement, but does
not support treating tail tuning alone as the parity solution. Compare a staged
Rights/derived counterfactual at a similar observed combined-write peak before
selecting an architecture.

The instrumentation was positively controlled with a real one-image edit and
restore: cap, command start, matching Rights read, per-item receipt subscription
and final completion all fired. An initial source-mapped receipt logpoint did
not fire correctly and was replaced before the bracket. Kahuna completion events
were backed by independent final reads rather than treated as proof of success.
Local media-api logs in the interval contained nine ERROR markers and recurring
CloudWatch exceptions; metadata-editor logs had no ERROR markers. Log keywords
alone do not establish a causal relationship to this workload.

**Staged counterfactual.** A browser-memory scheduler called the actual Kupua
Grid command and Rights-readback functions, but did not use the application
queue or its receipts. Each arm independently read all 100 final Rights,
derived and checked unrelated fields; all 100 commands acknowledged both stages.
The staged candidate released its Rights-stage slot only after a matching read
and admitted derived work through a separate 20-slot bound, with 30 Rights-stage
slots. A one-image edit and restore proved both schedulers and the staged
admission hook before the batch comparisons.

| Control / candidate / candidate / control | Final read matches | Peak combined writes | Result |
| --- | --- | --- | --- |
| 50-slot control: 8.003s | 100/100 | 50 | Baseline |
| Staged: 10.883s | 100/100 | 34 | +2.880s |
| Staged: 9.032s | 100/100 | 35 | -1.305s |
| 50-slot control: 10.337s | 100/100 | 50 | Baseline |
| 35-slot control: 8.867s | 100/100 | 35 | Near-equal-peak baseline |
| Staged: 10.106s | 100/100 | 30 | +1.239s |
| Staged: 11.062s | 100/100 | 35 | +0.554s |
| 35-slot control: 10.507s | 100/100 | 35 | Equal-peak baseline |

Times run from synthetic dispatch to the first post-completion grouped read
where all 100 values match; they are not application receipt times. Each arm
made 100 successful Rights PUTs and derived POSTs with no captured request error.
An earlier 50-slot pilot's commands completed in 8.287s but its observer was
attached late, so its observation time is invalid. Another exploratory staged
arm matched all values in 8.309s with peak 34 writes; it is not a bracket.

**Decision:** this particular 30/20 pipeline does not earn an application queue
redesign: at near-equal or equal observed write peaks it was slower in both
adjacent pairs, and at cap 50 the adjacent comparisons disagreed. The synthetic
workloads do not test same-image queue ordering, Stop, partial/session outcomes,
concurrent editing or application receipt behavior, so they cannot certify a
redesign or rule out a different staged architecture.

**Independent manual edit at cap 50.** The actual Description field first
passed an edit-and-restore driver control with independent reads. In a real
navigation trial, the field became ready after 32 Rights acknowledgements;
the unrelated Description PUT started 6.729s after input. Rights were observed
at 9.880s after batch submission. All 100 Rights/derived values and the manual
Description matched independent reads, with checked other fields preserved.

For a closer five-acknowledgement control, the unrelated field was already
open and editable while the captured, mounted application editor store
synthetically submitted the 100-image Rights action. The input was dispatched
on exactly the fifth successful Rights acknowledgement. Its PUT began 8.093s
after input and acknowledged at 8.134s; Rights observation was 12.037s after
submission. All 101 final values and checked other fields matched. One bounded
read timed out and subsequent observation succeeded. This measures the actual
queue and field with synthetic batch submission; it is not a single-tab
navigation timing. The earlier Kahuna two-tab PUT start was 0.764s after input,
but that does not establish equivalent single-tab flexibility.

Both Kupua manual receipts were acknowledged and observed. The five-ACK field
remained focused and connected across 2,938 sampled frames; p95 frame interval
was 9.3ms and maximum 192.3ms. This is instrumented synthetic input, not a
physical-input or paint measurement. The result leaves a material manual wait
even at cap 50; faster bulk dispatch alone does not resolve independent-work
latency.

**Kahuna single-tab comparison.** The same outside-image field passed an
edit-and-restore control in Kahuna. A same-cohort Rights action was followed by
navigation to recent uploads after its first acknowledgement. The field became
editable 1.840s after batch submission, with 30 Rights acknowledgements; its
Description PUT started 1.019s after input and acknowledged at 1.516s. The
batch-complete event was at 8.495s. All 100 Rights/derived values, the manual
Description and checked unrelated effective fields matched independent reads.
There were 100 successful Rights PUTs and derived POSTs and no captured request
errors. Selection had to be reconstructed after the driver control: all 130
search results were loaded and exact 100-image membership checked before save.

In the Kupua navigation trial above, input came 1.655s after batch submission
with 32 acknowledgements and the PUT began 6.729s later. These are single
instrumented synthetic-input observations with similar, not identical, timing
and app contracts; they support a material local manual-latency gap, not a
general physical-input or service-capacity claim.

**Independent-lane counterfactual.** A second, separately queued instance of the
real metadata editor submitted an unrelated Description while the mounted editor
ran the 100-image Rights action at cap 50. This intentionally bypassed shared
queue ownership and is a performance probe, not a proposed implementation.
The control used the mounted queue for both operations. Both used synthetic
submission after exactly five Rights acknowledgements and the existing 600ms
typing-delay interval; no actual form input or navigation was measured.

| Control / candidate / candidate / control | Manual PUT after synthetic input | Rights observed | Peak combined writes |
| --- | ---: | ---: | ---: |
| Shared-queue control | 6.652s | 7.883s | 50 |
| Isolated lane | 0.658s | 9.072s | 50 |
| Isolated lane | 0.656s | 8.369s | 50 |
| Shared-queue control | 7.601s | 9.314s | 50 |

All four arms had 100 successful Rights PUTs and derived POSTs, one successful
manual PUT, observed receipts and independently matched final values for all
101 images, preserving checked unrelated fields. Page mgets were 24 / 20 / 20 /
18, with 418 / 484 / 476 / 444 submitted ID occurrences; these include UI work.
There were no captured request errors. The lane improved manual PUT start by
5.994s and 6.945s against adjacent controls; Rights observation changed by
+1.189s and -0.945s. The two individual samples do not settle the tail cost.

**Decision:** an early independent turn is worth designing and testing, unlike
the staged prototype above. This probe does not preserve or test shared-queue
ordering, same-image conflicts, earlier waiting operations, Stop, session halt,
uncertain writes or upload fairness. It cannot be shipped as-is or establish
the safety of an implementation. A real design must retain those contracts and
measure their cost, including under overlapping upload and navigation.

**Bounded read-wait release counterfactual.** A second browser-memory scheduler
called the actual Grid command and Rights-readback functions. Unlike the staged
prototype above, it released the Rights-stage slot when the acknowledged write
entered readback, before the matching read; readback plus derived work was held
to ten slots. Rights had at most 25 slots. The original Rights fingerprint,
metadata fingerprint and grant checks still preceded each derived POST. A
one-image edit and restore positively controlled both synthetic schedulers.

| Control / candidate / candidate / control | Final matching read | Peak combined writes | Grouped reads |
| --- | ---: | ---: | ---: |
| 25-slot control | 9.751s | 25 | 29 |
| Read-wait candidate | 6.574s | 25 | 32 |
| Read-wait candidate | 6.315s | 25 | 31 |
| 25-slot control | 10.977s | 25 | 38 |

Each arm acknowledged 100 Rights PUTs and derived POSTs, independently matched
all 100 final Rights/derived values and preserved checked unrelated metadata;
no request errors were captured. Against adjacent controls the candidate's
final matching reads were 3.177s and 4.662s earlier. A separate 35-slot control
bracket observed 9.419 / 7.034 / 7.256 / 9.222s, with write peaks 35 / 25 /
25 / 35, also with all outcomes verified. Timings include the synthetic
post-command grouped observer, not Kupua's application receipt; grouped reads
include that observer and other UI activity. These comparisons are local and
instrumented, not a matched Kahuna parity or shared-capacity result.

**Decision:** investigate read-wait release alongside the independent manual
turn. This probe retains matching before derived writes but bypasses the shared
application queue: it does not preserve or test same-image ordering, Stop,
earlier waiters, session halt, partial/unknown outcomes or application receipt
ownership. Releasing a write slot must not become the previously rejected blind
acknowledgement release of same-image work. A real candidate requires explicit
ownership through observation and focused failure and ordering controls before
performance comparison or adoption.

**Filename turn at cap 50.** A local control/candidate pair used the same 130
Rights targets and two fresh 30-file in-memory upload batches. The mounted
editor submitted Rights, and the actual file input began each upload after one
Rights acknowledgement. The control suppressed the existing filename loan at
the nonfinal group boundary; the candidate retained it. Both verified all 130
Rights/derived values and preserved checked unrelated fields, all 30 filename
Descriptions, all 30 upload completions and no follow-up attention.

| | Control | Candidate |
| --- | ---: | ---: |
| Upload submitted after Rights submission | 1.040s | 1.153s |
| First filename enqueued | 9.654s | 5.675s |
| First filename started | 15.972s | 11.117s |
| All filename follow-ups observed | 28.851s | 24.325s |
| First / final Rights group observed | 11.212 / 16.573s | 11.116 / 19.363s |

The candidate started filenames at the first group boundary and completed them
4.527s earlier, while the final Rights group completed 2.790s later. Enqueue
timing differed by 3.979s, so the total follow-up difference is not solely the
loan effect. Each arm is one instrumented observation, not an adoption or
capacity decision. Both emitted 30 HTTP 400s in an initially unclassified
bucket; a candidate-side observer identified its 30 as upload-status POSTs.
The candidate also had 19 browser-aborted image POSTs, three image GET 404s and
one bounded mget timeout. Uploads and follow-ups nevertheless completed and
verified; browser abort does not prove server cancellation. Control response
routes were not captured and cannot be attributed by count alone.

**Crop while Rights reconcile.** On an eligible image outside the 100 Rights
targets, the actual crop editor submitted two distinct rectangles. The idle crop
was acknowledged in 2.262s and the crop save finished in 2.561s. During a
cap-50 Rights action, a second crop was submitted after one Rights
acknowledgement; its acknowledgement took 2.372s and its save finished in
2.794s. Independent image reads found both exports with dated, usable assets;
the busy Rights action also verified all 100 final values and checked unrelated
fields. A bounded mget timed out during the batch, then all items were observed.
These are single local observations with different crop rectangles, not crop
parity against Kahuna or a physical-input performance measurement.

**Validation and remaining limits.** The temporary source-level debugging
variable was removed. All 4,188 unit tests passed. Two full retry-free browser
runs each passed 601/602: the first timed out on the grid explicit early-clear
detail-restoration case; the second timed out on the table explicit
early-traversed restoration case. Each failed case passed independently with one
worker and no retries. Neither full run is a clean gate, and the causes are not
established. The manual-navigation and crop checks do not establish arbitrary-
position browsing or physical-input performance under load; shared-service
capacity and a correct shared-queue lane remain separate questions.

## Rights Throughput, Manual Priority and Kahuna, 28 November

**Question:** why is a correct single Rights batch slower than Kahuna, and can
an unrelated manual edit progress without sacrificing bulk throughput? The
operator requires at least parity with correct Kahuna behavior at supported
scales, while preserving Kupua's broader navigation and editing flexibility.
These are bounded, instrumented local observations on the same index and exact
100-image cohort, not shared-service capacity or deployment approval.

**Kahuna controls.** A normal descending search returned 130 images containing
the exact 100 targets as the contiguous range 31-130. All 130 were loaded by
scrolling before a synthetic first-checkbox/Shift-preview range selection; the
selected-image stream contained exactly the 100 expected resources. A 100-ID
search attempt failed; the operator confirmed the URL selection limit is 44.
The normal selection batch produced 100 Rights PUTs and 100 derived-metadata
POSTs with 200 responses and reached its batch-complete event in 6.176s. There
were 532 selected-image GET completions before that event. Independent reads in
four groups of 25 matched all 100 Rights, creator, credit and image type and
preserved their other effective metadata. The batch event alone is not proof of
success; raw metadata and cross-client behavior were not exhaustively checked.

A separate two-tab Kahuna run used the same selected cohort and a different,
already-uploaded image. An edit/restore control first verified the actual outside
Form field and independent readback. After a real Rights acknowledgement, a
cross-tab signal triggered one synthetic Description input in the second tab:
its PUT started 0.764s and returned 200 at 2.019s after input, before the Rights
batch-complete event at 6.613s. Independent reads matched all 100 Rights/derived
values and the manual Description while preserving the checked other effective
metadata. Browser clocks differed by about 34ms, so sub-100ms cross-tab timing
is not reliable. This does not establish equivalent single-tab flexibility:
the operator notes Kahuna's fresh-upload batch arrows disappear on navigation.

**Smaller Rights groups.** A temporary local candidate used groups of 25 rather
than 100, reusing the existing settled-boundary loan. The same 100-image Rights
action and an unrelated manual Description ran in control/candidate/candidate/
control order. Source-mapped controls held control groups at 100; observed group
sizes confirmed the intended arms. All four independently verified every Rights,
derived and manual value and the checked other effective metadata.

| Arm | Manual PUT after input | Manual observed after input | Rights observed after submission | Successful page mgets |
| --- | ---: | ---: | ---: | ---: |
| Control 1 | 36.386s | 38.170s | 40.461s | 168 |
| Candidate 1 | 12.144s | 12.913s | 48.227s | 180 |
| Candidate 2 | 8.425s | 9.722s | 49.387s | 167 |
| Control 2 | 40.684s | 42.447s | 44.326s | 184 |

Manual PUT started 24.242s and 32.259s sooner in the adjacent candidate pairs;
Rights observation was 7.766s and 5.061s later. A separate batch-only ABBA on
the same targets observed control/candidate/candidate/control at
39.874/49.544/43.684/44.177s; its adjacent Rights-tail differences were +9.670s
and -0.493s. Each arm had 100 successful Rights PUTs and derived POSTs and
independently verified final values. Mget totals include UI and preflight work;
their variation does not isolate the group-size cost. The unconditional 25-image
prototype and its experimental-only tests were withdrawn; these observations do
not justify adopting it as a parity solution.

**Dispatch attribution.** For another batch-only comparison, source-mapped
logpoints held groups at 100 and varied only the Rights command concurrency cap;
the existing authority, fingerprint, deadline and observation rules remained.
Control/candidate/candidate/control used 5/20/20/5; two further cap-30 runs were
bracketed by the preceding and following cap-5 controls. All seven arms had 100
successful Rights PUTs and derived POSTs, 100 observed outcomes and independently
verified final values/preservation. No 401/419, captured HTTP failure, fetch
failure or non-local guard block occurred.

| Cap | Observed completion | Last command start | Rights HTTP median / p95 | ACK to matching Rights read median / p95 | Page mgets / submitted ID occurrences |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 43.014s | 38.337s | 48 / 111ms | 1,080 / 3,415ms | 183 / 426 |
| 20 | 15.585s | 12.322s | 131 / 600ms | 1,439 / 3,577ms | 85 / 458 |
| 20 | 14.030s | 9.167s | 125 / 387ms | 1,238 / 3,468ms | 80 / 423 |
| 5 | 41.207s | 38.018s | 44 / 88ms | 1,083 / 3,407ms | 207 / 427 |
| 30 | 11.337s | 7.088s | 426 / 1,750ms | 1,342 / 2,064ms | 35 / 403 |
| 30 | 11.500s | 8.701s | 346 / 1,815ms | 1,498 / 3,509ms | 31 / 420 |
| 5 | 43.545s | 38.905s | 53 / 226ms | 1,083 / 3,400ms | 183 / 422 |

Each cap was confirmed by the logpoint and peak active command starts. HTTP
intervals are browser fetch intervals, not backend CPU; the command slot extends
through matching readback and derived response. The configured fixed start
interval is zero, apart from throttle backoff; the five-slot bound still paces
the batch because each slot is held through that work. Page mgets include UI work and
ID occurrences are not unique images. One preliminary run's command-finish
logpoint threw and its timing was excluded; a replacement did not fire, so
command-finish timing is unavailable. The table uses independently observed
group completion, command starts, matching reads and mapped fetch responses.
The extra concurrency substantially improved local completion but increased
individual request latency; it remains slower than the single Kahuna result and
does not establish an acceptable shared-service rate.

Kahuna's [batch implementation](../../../../../../kahuna/public/js/util/batch-tracking.js)
uses up to 30 independent tasks; its [edit service](../../../../../../kahuna/public/js/edits/service.js)
also waits for a matching indexed Rights read before derived metadata and polls
again afterward. Its [poller](../../../../../../kahuna/public/js/util/async.js) shares a
10-wide queue and starts retries at roughly 510ms. Kupua's grouped Rights read
also checks the original metadata fingerprint and edit grant, with an added 1s
opportunity after the first miss. The client comparison does not establish that
either app skipped readback, that their protection contracts are identical, or
that increasing concurrency is the only useful change.

An additional Kahuna stage trace on the same selected 100 images completed its
batch event in 8.296s and independently matched all final values. Across 100
images, actual Rights PUT acknowledgement to derived POST start was median/p95
652/1,228ms. A creator-only matching singleton-read proxy was 584/1,222ms after
Rights acknowledgement; a derived metadata-match proxy was 568/2,195ms after
derived acknowledgement. These proxies do not reproduce the complete app
fingerprint checks. The capture observed 100 Rights PUTs, 100 derived POSTs and
533 selected-image GETs, with peak 30 Rights PUTs, 22 derived POSTs and 44
combined writes. Browser HTTP median/p95 was 597/2,137ms for Rights and
571/778ms for derived metadata. The application uses the same Rights PUT and
derived POST operations, but Kupua also makes an owning metadata read per target
and uses grouped reads with additional fingerprint and grant safeguards.

**Higher bounds and cadence.** With the existing 1s early read and the group held
at 100, two cap-50 batch-only runs observed all 100 values in 7.735/8.564s,
versus adjacent cap-30 controls at 10.821/10.447s. A further cap-75 point took
11.333s, followed by a cap-50 control at 8.979s. All final values and checked
preservation matched. Network intervals witnessed peak 50 versus 75 simultaneous
Rights PUTs; cap-75 Rights HTTP median/p95 was 1,163/3,233ms versus
392/688ms and 508/1,223ms in the first two cap-50 runs. This bounded local curve
does not establish a general capacity threshold or authorize those production
limits. A separate cap-50 manual overlap verified the manual PUT 4.738s after
input and Rights observation at 8.699s after submission. Input occurred after
60 Rights ACKs, unlike the earlier five-ACK controls, so it is not a matched
fairness comparison.

An experimental extra 500ms read preserved the 1s and original later retries,
but control/candidate/candidate/control at cap 30 observed completion at
10.821/10.924/12.988/10.089s. Rights-read calls and ID occurrences were
27/201, 73/282, 66/259 and 32/200. Candidate arms had two and three bounded
mget timeouts; all writes and independently checked final values succeeded.
This extra polling did not improve the local batch and was removed, along with
its experimental-only test; the earlier 1s opportunity remains. Browser abort
or timeout does not establish server cancellation.

**Visibility shadows and logs.** A cap-30 diagnostic scheduled 40 read-only
checks for ten acknowledged targets at 250/500/750/1,000ms; combined predicates
matched 3/3/3/10, but responses completed 554-642/768-905/1,125-1,176/
1,433-2,169ms after ACK. It did not record separate predicates, and an already
completed derived write can change the metadata fingerprint. A second diagnostic
recorded separate Rights, metadata and grant checks for five targets at the same
offsets: all matched, but reads only completed 2,197-2,409ms after ACK despite
starting on schedule. These additional checks perturb load and cannot establish
that an earlier production poll will help; all final values were verified.

In the local service-log interval for throughput trials, media-api recorded 22
ERROR markers with CloudWatch SDK HTTP 500 exceptions; metadata-editor and
image-loader recorded no ERROR markers. No throttle, timeout or connection-refused
markers matched. The CloudWatch exception class also occurred in the previous
day's local archive. These counts do not attribute telemetry failures to edits or
prove shared-service capacity. In the later cadence, cap-50/cap-75 and Kahuna
stage interval, media-api recorded 27 ERROR markers with CloudWatch HTTP 500
exceptions; metadata-editor and image-loader again recorded no ERROR markers,
and no throttle, timeout or connection-refused markers matched. Local browser
captures had no failed writes or 401/419. All owned guards, listeners, frame
samplers and temporary browser storage were restored or removed. The 25-image
grouping and extra 500ms read were withdrawn; the pre-existing 1s read and
filename-turn candidates remain uncommitted and are not rollout decisions.

Sanitized local logs from the broader attribution interval contained 1,510
successful image-mget Elasticsearch elapsed spans, median/p95/max 3/16/104ms,
and 1,510 corresponding-class media-api mget HTTP durations, 13/153/1,239ms.
They also contained 2,734 successful singleton image Elasticsearch spans,
2/9/131ms; 2,100 Rights PUT HTTP durations, 64/313/2,156ms; and 2,100 derived
POST HTTP durations, 89/864/2,186ms. These are mixed-workload aggregates, not
per-arm matches, exclusive CPU or a basis for subtracting percentiles. They show
that local backend spans are available for investigation, not which stage caused
any individual browser wait.

Prior evidence also found Kupua faster on a settled 300-image Credit/Byline
arrow comparison, with both final states verified; confirmation mechanisms
and source inclusion differ. See [R036](#r036-result-kupua-300-image-arrow-contention-19-november).
That is not evidence of parity for Rights or for every overlapping workflow.

## Manual Description During 100-Image Rights Save, 27 November

**Question:** with the earlier Rights read enabled, can one user edit an unrelated
image while a single 100-target Rights action is running? This is one instrumented
local observation, not a matched performance campaign or native-input measurement.
The Rights targets were 100 of the earlier verified local images; the manual image
was a different completed upload. All 101 were read and had edit grants.

Before the overlap, the actual Form field was checked editable and focused. A
programmatic input event changed its Description, produced one successful PUT and
an observed receipt, and independent readback matched. A second save restored the
original value and was also independently verified. This established that the
driver was not a guarded no-op. A first 100-image Rights action completed before
the coordinator reached the manual field; no manual edit was submitted. All its
Rights and derived values and other effective metadata were independently checked.
It is not an overlap witness. The second action used a different creator, not a
replay of an uncertain mutation.

In the valid trial an in-page driver waited for an actual Rights acknowledgement,
navigated to the unrelated upload, and changed its editable Description only while
the Rights group was still active. At input, five of the 100 Rights PUTs had been
acknowledged. Times below are relative to the changed input event:

| Event | Time |
| --- | ---: |
| Manual save enqueued | 0.603s |
| Manual save started / PUT started | 35.782 / 35.855s |
| Manual PUT acknowledged | 35.898s |
| Rights group observed | 36.310s |
| Manual Description observed | 36.638s |

Rights observation was 38.141s after its submission. The manual save started
before final Rights observation, consistent with the existing witnessed
final-group dispatch release; do not describe it as necessarily waiting for
full Rights observation. The measured enqueue-to-start delay was 35.179s.
Source-mapped events recorded one manual PUT and one 200 acknowledgement; all
100 Rights PUTs and derived-metadata POSTs returned 200. Independent reads matched
all 100 Rights and derived values, preserved their other effective metadata,
and matched the manual Description while preserving its other effective metadata.
Raw fields and cross-client writes were not exhaustively checked. No 401/419,
fetch error or local-only guard block occurred.

The programmatic field stayed focused and connected for all 4,376 sampled animation
frames through manual observation. The first callback followed input by 6ms;
sampled frame gaps had p95 10.2ms, maximum 20.2ms and none over 33.3ms. This is
not physical-keyboard, paint or presentation evidence, and the sampler itself
adds work. The apparent long delay is a dispatch wait, not proof of visual jank.
All logpoints, sampler frames and the guard were removed; native fetch was restored.

**Decision:** the early Rights read does not remove this material manual wait in
the observed 100-target case. Investigate a bounded way to give independent
manual work an earlier turn, but do not change scheduling based on this one run:
preserve same-image ordering, fresh preflight and no-replay guarantees, and measure
the cost to Rights completion and read traffic. This result does not establish a
universal delay or justify a shared-service capacity claim.

The current [metadata scheduler](../../../../../src/stores/metadata-editor-store.ts) makes
groups of at most 100 and considers boundary loans only when another group remains.
Making Rights groups smaller could reuse a boundary but would alter preflight,
read traffic and bulk completion. Lending inside an active group could instead
change concurrent work and ordering. Neither approach is selected or authorized;
a local counterfactual must distinguish its actual effect before product changes.

## Combined Filename Turn and Early Rights Read, 27 November

**Question:** does the automatic filename turn still earn its complexity with
the earlier Rights read enabled? Four serial local Vite arms used control,
candidate, candidate, control. Each edited the same 130 completed local images
and uploaded 30 distinct captionless JPEGs after the first Rights acknowledgement.
The control suppressed only the automatic boundary loan with a source-mapped
logpoint; the early Rights read remained enabled in every arm. These are two
instrumented local pairs, not a shared-service capacity test or rollout approval.

The 130 targets were reconstructed from the original 50- and 80-image cohorts;
all were returned and had edit grants. Four sets of in-memory JPEGs were made
distinct by comments, and all 120 identities were absent from the local index
before submission. A local-only fetch guard, source-mapped logpoints, a subscription
to the mounted upload store and a per-frame Form sampler were active. Files were
delivered to the real input, not through a native picker. Instrumentation and
local load affect the numbers. One initial grant check used a duplicate Vite
module and was discarded; the adapter's actual dependency established all 130
grants. No write was made by that failed preflight.

| Arm | Upload after Rights submission | First filename enqueue / group start | First / final Rights group observed | All filenames observed |
| --- | ---: | ---: | ---: | ---: |
| Control 1 | 0.757s | 3.252 / 57.118s | 43.050 / 58.180s | 59.047s |
| Candidate 1 | 0.495s | 2.830 / 38.241s | 38.233 / 58.266s | 42.227s |
| Candidate 2 | 0.651s | 3.099 / 37.682s | 37.675 / 52.751s | 40.662s |
| Control 2 | 0.562s | 2.920 / 48.235s | 34.697 / 49.287s | 51.427s |

All times are from Rights submission. In the adjacent pairs the candidate's
filenames were observed 16.820s and 10.765s earlier; the Rights tail was 0.086s
and 3.464s later. Boundary records showed a filename Description at the head in
all arms; the control suppressed the loan and the candidate used it. These
differences include scheduling and local variation, and the early-read frequency
was not independently counted in this comparison. They establish a remaining
local benefit, not that the trade-off or service capacity is universally acceptable.

Every arm recorded 130 successful Rights PUTs, 130 successful derived-metadata
POSTs, 30 successful filename metadata PUTs and 30 completed uploads. Independent
reads matched all 130 intended Rights, creator, credit and image type, preserved
the other effective metadata against the initial baseline, and matched all 30
filename Descriptions. Other raw fields and cross-client races were not checked.
No follow-up needed attention, no 401/419 was captured, and the guard blocked no
request. The usual queued-status POST returned 400 for all 30 files in each arm;
that known response is not itself evidence of failed uploads. Browser fetches
reported 20, 22, 20 and 18 AbortErrors; browser abort does not prove server
cancellation. The page made 244, 238, 234 and 214 successful grouped image-read
requests respectively; those include other upload, preflight and UI work and
do not isolate the loan's cost. Final verification reads are excluded.

The Form sampler recorded one pending-authority state in candidate 2 and three
in control 2: Rights and keyword controls remained present and disabled at a
1,163px card height. No sampled card reverted from a nonempty Description to
empty. This is a bounded programmatic overlap witness, not proof of all timing,
focus, native-input or permission-withdrawal paths. Logpoints, sampler frames,
subscription and guard were removed and native fetch restored.

## Upload Form Pending Authority and Arrivals, 27 November

The operator reported a top Form card collapsing around automatic filename
Description confirmation, with Rights controls disappearing. Screenshots do
not establish a precise state sequence. Local in-memory JPEG uploads reproduced
the collapse without a preceding bulk Rights action, so this is related visual
evidence, not a recreation of the complete original overlap. A per-image DOM
observer found the same mounted cards becoming read-only, losing the Rights
form and empty metadata controls, and shrinking from about 1,170 to 837 pixels
while the save was pending. In these samples Description was empty before the
filename was observed; they do not show a previously saved value being lost.

The Form now keeps the automatic Rights form and metadata sections visible but
disabled while an active operation temporarily withholds authority, including
when the card first mounts in that state. A focused test failed first and covers
the pending state, disabled controls and a subsequent fresh denial. In a fresh
eight-file local run after reloading and verifying the actual mounted component,
Rights and keyword controls remained present and disabled; observed pending
cards measured 1,163 rather than 1,170 pixels. Confirmed filenames then appeared.
This is an instrumented local observation, not native input or proof for every
Rights/upload overlap. A trial against the stale pre-reload Vite component was
excluded; the browser's HMR connection had failed. All temporary observers and
timers were removed.

Separately, a ten-file run showed the first displayed batch image replaced by an
earlier submitted filename as arrivals became visible; a later image moved down
in the page. The untouched viewport was at the top, where the existing follow
policy tracks the start of the ordered batch. This is not the same-card collapse,
and its relationship to the operator's original Rights overlap is unknown. The
operator confirmed that following the ordered batch start as earlier files arrive
is correct. Do not change that behavior to conceal the movement.

After these source changes, full units passed 4,188 tests; production build and
browser typecheck passed; the full retry-free browser suite passed 602 tests in
11.5 minutes. The build emitted WASM-resolution and large-chunk warnings. The
earlier 600/602 and 599/602 browser runs remain historical failures, not evidence
that their timeout causes were identified.

## Overlapping Upload Batches and Rights, 27 November

### Question and Limits

Can a user upload a second 500-file batch while edits to the first are still
running, understand what remains outstanding, and trust the final result? This
is one instrumented local observation, not a matched benchmark, a physical-input
measurement, or evidence of production capacity. The operator confirmed that the
local Grid and Kupua do not contact non-local infrastructure. No remote system
was intentionally contacted. No credentials, signed URLs or image identities
are retained in this record.

The existing [manual group-boundary measurements](#manual-scalar-priority-matched-decision-26-november)
cover user-initiated edits, not automatic filename follow-ups behind a rights
edit. Earlier [R012](#r012-concurrent-upload-and-metadata-19-november) covers
different upload/edit overlap, not this two-batch workload. Neither is a matched
control for the new observation; do not repeat an unchanged upload-only or
Kahuna baseline merely to obtain another number.

### Experiment Steps

1. The operator restarted local Grid after an earlier blocked attempt described
  below. The agent reloaded the existing local Upload page, installed an
  in-memory fetch observer and a two-second state sampler, and cleared the old
  interrupted Activity notices without deleting their batch history.
2. Prepare the two 500-file fixture folders
  `kupua/node_modules/.cache/form-retest-500-cCbOVm/` and
  `kupua/node_modules/.cache/form-retest-500-V8kTyE/`. Fixture bytes were
  preloaded into browser `File` objects, 259 MiB in total, and delivered through
  the page's file input. This is not a native file-picker or cold-I/O timing.
3. Submit the first 500. During transfer, change the first image's Description
  and use its batch arrow. The input driver appended the test text to the
  existing value; this was a real change, not an exact-value typing test. The
  arrow captured 87 *other* images, plus the separate source-image save.
4. While the first batch was still processing, set the first image's rights to
  GNM Photography, The Guardian, Alicia Canter, save it, and apply rights to
  316 other images. At batch-rights submission, 174 uploads were still
  processing; transfers had finished.
5. When all 500 first-batch images were available, start the second 500 while
  the 316-target rights save was still running. The second batch had 100
  filename descriptions to create and 400 images whose existing descriptions
  were preserved. Open Activity briefly during progress and once for the
  error; the 500-row popup and instrumentation themselves add work.
6. Observe queue and UI states to completion. One second-batch status GET
  returned 502. Use the UI's **Check again**, a read-only status check, rather
  than replaying an upload. It returned COMPLETED and the image became visible.
  Inspect the first batch's Description warning after the run.

### User-Visible and Editor Evidence

| Observation | Evidence and boundary |
| --- | --- |
| Description coverage | The source and 87 peers were targeted out of the eventual 500. The app observed the source plus 86 peer saves; one peer was excluded. The other 412 were not targets because they arrived later. |
| Rights coverage | The source and 316 peers were targeted and the app reported all 317 observed. The other 183 eventual arrivals were not targets. These are captured membership snapshots, not future-arrival subscriptions. |
| Excluded Description | The disclosure said `Finished: 86/87 visible; 1 excluded`, but did not identify the excluded image or explain the reason. The missing peer had a completed earlier filename save; that sequence is a clue, not proof of causation. |
| Pending filenames | In the second batch, 100 filename saves queued behind rights. The first queued state appeared about 3 seconds after submission; saving first appeared about 199 seconds after submission and all 100 finished by about 211 seconds. State sampling was every two seconds. |
| Misleading progress | The Form presented a queued Description as `Saving Description`; the field could still appear empty with required-field guidance. Activity showed spinners and filenames without saying which work was queued. |
| Masked work | After one status check failed, the badge showed `1 need attention` while many other uploads were still processing. The affected row offered `Check again` but no visible reason. |
| Completion | Both batches reached 500 complete after that manual status recheck. Each batch had 100 filename descriptions saved and 400 existing descriptions preserved. The rights batch save reported 316/316 peers observed. |

The observed rights operation took approximately 261 seconds from its batch
apply to app-observed completion. The roughly 196-second gap between the first
queued sample and first saving sample is evidence of a long wait in this run,
not a guaranteed per-item latency. Counts above are from the running app's
receipts and readback; there was no independent full-cohort verification of
every final value, unrelated field, or cross-client write. The excluded peer's
exact preflight failure was not recorded.

### Browser, Console and LocalStack Evidence

Before the manual recheck, the observer recorded 14,745 events without overflow
or sampler errors. The observer held image IDs in memory for correlation alongside
route classes, methods, statuses, timings and selected processing states. It did
not retain headers or signed URLs; image IDs are not included in this record.

| Browser route class | Results |
| --- | --- |
| Prepare POST / storage PUT | 1,000 successful of each |
| Queued-status POST | 1,000 HTTP 400 responses |
| Upload-status GET | 5,027 requests: 5,026 successful, one 502 |
| Image-count POST | 2,580 requests: 1,870 successful, 710 browser `AbortError` |
| Image-read GET | 1,341 successful, 22 HTTP 404 responses |
| Metadata GET / PUT | 604 successful of each |
| Metadata POST | 317 successful |

The 1,000 queued-status 400s are consistent with known GRID-024 behavior; they
do **not** establish 1,000 failed ingestions. No loader FAILED status was
observed, and both batches completed after the one explicit recheck. Browser
abort counts do not establish whether the proxy or server stopped work. The 22
image-read 404s were observed but not independently attributed. Request counts
include the instrumented workflow and UI inspection, not a controlled server
load measurement.

The console recorded `Queued status update rejected` at stage `queued` with
HTTP 400 for the queued-status failure. For the 502 it recorded `Status could
not be checked. No upload was replayed`, but the structured diagnostic still
labelled the stage `queued` and omitted the HTTP status. The browser separately
reported a 502. The cause of that 502 is unknown. A Vite WebSocket failure and
a metadata-service CORS error were also logged on reload before the run; no
causal connection to the observed save or status outcomes was established.

LocalStack logs were **not monitored live**. Retrospective, aggregate inspection
of 16:56-17:08 GMT found 1,000 DynamoDB `UpdateItem` 400 responses and 1,000
`ConditionalCheckFailedException` lines, matching the queued-status failures by
count and approximately by minute. The [status-table condition](../../../../../../image-loader/app/lib/UploadStatusTable.scala)
requires an existing PREPARED record for QUEUED; aggregate logs do not reveal
each record's prior state. LocalStack also logged 1,000 S3 `HeadObject` 404s,
whose purpose was not correlated, and 176 CloudWatch Missing Action/protocol
error lines. Similar CloudWatch errors were already recurring before and after
the trial. None of these observations establishes the cause of the status 502.

### Earlier Blocked Attempt

Before the successful run, the local loader listened but did not respond: four
prepare requests timed out after 15 seconds and a fifth was aborted when the
agent stopped the queue. No storage PUT or image submission was observed. The
agent dispatched `pagehide` to stop the remaining 495 waiting files, and the UI
then showed 500 needing attention; this was an interruption state, not 500
confirmed failures. No mutation was automatically replayed.

The local loader log recorded coordinated shutdown at 16:31:47 GMT. Two JVM
thread snapshots showed nine requests blocked on the same Play development
application-provider lock, held by a thread waiting in `Play.stop` during
reload. A loader stream was in a synchronous SQS long poll; it is a possible
shutdown contributor, not a proven cause. The reload trigger and unfinished
shutdown task were not established. The operator restarted local Grid; a later
thread snapshot no longer showed that lock stall.

### Follow-Up Checks, In Priority Order

These are proposals, not permission to change scheduling, contact shared
systems, change backend safeguards or run a performance campaign. Use the
existing local fixtures, tests and evidence where possible; do not replay an
uncertain mutation automatically. Preserve immutable target sets, fresh
same-image merges, session/stop behavior and accurate acknowledgement versus
observed outcomes. Do not save credentials, raw request bodies, signed URLs or
private traces in the repository.

#### 1. Reliability: Identify the Excluded Peer

Reproduce a smaller active-upload Description arrow with a preceding filename
follow-up. Capture, per target in memory, whether grouped hydration returned the
image, whether freshness accepted it, and whether edit authority was present;
report only aggregate categories and relative times. If the missing peer can be
reproduced, add a deterministic held-response control at the responsible gate and
independently read the intended and unrelated final fields. This decides whether
the exclusion is a real eligibility failure, stale-read race, or missing result;
the existing receipt cannot distinguish them. Do not invent a cause or weaken
the warning if it does not reproduce.

#### 2. Speed: Automatic Follow-Up Fairness

On equivalent fresh local cohorts, compare the current queue with a bounded
candidate that lends a group-boundary turn to independent automatic filename
saves behind a 316-target rights edit. Keep ordering, concurrency limits and
other conditions unchanged; alternate arm order in matched runs. Measure enqueue
to dispatch and observed completion for the first and last filenames, the
rights bulk tail, concurrent writes, request counts and exact final values.
Include same-image conflict, stopping, session failure and uncertain outcomes in
focused controls. The existing manual-edit lending evidence does not establish
this automatic-follow-up trade-off. Reject a candidate that loses values,
violates conflict ordering or buys responsiveness with an unacceptable bulk
tail or added server pressure. An operator runs formal performance measurements.

#### 3. Speed: Count and Status Request Work

In one bounded local overlap reproduction, classify image-count requests by
purpose and captured scope without retaining image IDs or bodies. Correlate
browser cancellation with proxy/server request start and completion to determine
whether the 710 aborts in this run saved backend work. Separately attribute the
5,027 status GETs to actual polling and readiness. Compare any proposed
coalescing or polling change with the same arrival pattern and correctness
checks; do not infer a backend bottleneck from browser aborts or request counts
alone. The earlier upload evidence already measured other polling and count
optimizations, so this check must answer this overlap-specific question.

#### 4. Messaging: Truthful Scope and State

After reliability and speed are understood, exercise the same local workflow
with queued, actively saving, confirmed, excluded and uncertain examples. Show
separately what is uploading/processing, waiting to save and needing attention;
ensure an error does not conceal concurrent work. A controlled single status
GET failure should display its reason, preserve outstanding counts and allow a
read-only recheck without resubmission. Verify the excluded target and reason
can be located. Make the batch arrow's **currently available targets** clear;
do not silently extend an edit to future arrivals without an explicit product
decision. The misleading existing states were directly observed and do not
need another broad usability experiment before a focused repair.

## Upload Exclusion and Rights Queue Diagnostics, 27 November

These are instrumented local functional checks, not production-capacity or
matched performance measurements. The operator confirmed that the local index
is disposable and that the investigation must not contact remote AWS. A
browser request guard allowed only local hosts; it blocked no requests. Image
IDs and credential-bearing URLs are not retained here.

### Description Exclusion

An initial 50-file upload finished before the arrow was clicked because the
driver expected an exact replacement while the input operation appended text.
It is a settled control, not an upload-overlap result. Its 49 peers were all
returned by preflight, accepted as fresh and eligible. Independent readback
matched the resulting Description on all 50 images. The corrected input driver
was separately checked with a one-image save and fresh readback.

A fresh 80-file upload then exercised two Description arrows. The first captured
three peers while 76 uploads were active, all three after their filename saves
had finished. The second captured 70 peers while nine uploads were active; 64
peers had completed filename saves at the click. All 70 were returned, passed
the freshness gate and were eligible. Independent readback matched the second
Description on the source and all 70 targets; the nine remaining images had
their filename descriptions. All 80 uploads and their follow-ups completed.
The original one-peer exclusion did **not** reproduce, so its cause remains
unknown; this is not proof that it cannot recur. No full baseline comparison of
unrelated fields was made for this overlap check.

### Rights Batch and Upload Follow-Ups

Selected 130 images from those two settled local cohorts and submitted GNM
Photography rights with The Guardian and Alicia Canter through Search Details.
After the first rights acknowledgement, submitted 30 fresh captionless files
through the upload input. Browser logpoints recorded queue and rights stages;
the files were in-memory `File` objects. Instrumentation and local service load
affect timing. No policy or concurrency setting was changed.

| Event | Time from rights submission |
| --- | ---: |
| First rights acknowledgement / upload submission | 0.7s / 0.7s |
| First / last filename follow-up enqueued | 3.2s / 14.0s |
| First 100 rights targets observed | 77.5s |
| First filename follow-up group started | 100.0s |
| All 130 rights targets observed | 100.7s |
| All 30 filename follow-ups observed | 102.6s |

The first filename group started approximately 96.8 seconds after the first
filename enqueue, near the final rights group's dispatch release and before
its final observation. It did not start at the first settled group boundary.
The existing focused `library/automatic head` test independently confirms the
ordering rule for an automatic single-image save behind a multi-group action;
it passed unchanged. The test's parent is Library, not rights.

For all 130 rights targets, the rights PUT was acknowledged, its rights state
became visible, and the derived metadata POST returned 200. The instrumented
acknowledgement-to-rights-readback intervals were median 3.403s, p90 3.487s,
range 3.372-3.785s. The rights command waits for that readback before its
derived metadata POST; the measurement does not establish why its earlier
read did not match or isolate service latency from polling cadence. Independent
readback returned all 160 images: all 130 had the intended rights, byline,
credit and image type, and retained their earlier Descriptions; all 30 new
images had their filename Descriptions. Other fields were not compared.

No 401 or 419 was recorded during these trials, and no uncertain mutation was
replayed. Before the trials, the operator reported that visiting Kahuna in TEST
and local restored access without signing in again; the cause of the initial
unauthorized responses is unestablished. Vite WebSocket and local metadata CORS
errors also appeared on reload, with no established link to these results.

**Decision:** the long wait has two distinct contributors in this local
workload: repeated rights readback before derived metadata, and automatic
follow-ups waiting behind the rights batch. Neither this smaller run nor the
previous instrumented 316-peer run establishes a safe faster policy. Compare
the bounded automatic-follow-up turn and rights bulk tail before changing
scheduling; investigate rights readback cadence separately with preservation
and traffic controls. Do not repeat an unchanged Kahuna baseline.

## Automatic Filename Turn: Local Candidate, 27 November

On the same 130-image rights selection, four serial local Vite runs used the
order control, candidate, candidate, control. Each changed the photographer
and submitted 30 fresh captionless uploads after the first rights acknowledgement.
Source-mapped logpoints recorded submission, group boundaries and readback.
The control changed the temporary rights-boundary compatibility value in the
debugger to suppress the automatic loan; no other user edit or shared waiter
was present. The candidate retained the normal guarded implementation. Local
load and file contents varied, and instrumentation affects timing: this is a
bounded diagnostic, not a formal performance campaign or production capacity.

| Pair | First filename enqueue to group start, control / candidate | All filename saves observed, control / candidate | All rights observed, control / candidate |
| --- | ---: | ---: | ---: |
| Control then candidate | 98.78 / 77.96s | 104.78 / 86.06s | 103.83 / 110.09s |
| Candidate then control | 96.78 / 73.66s | 102.27 / 79.70s | 101.01 / 104.05s |

**Per-run detail.** The same 130 IDs were selected in every arm. Each arm
alternated the photographer between two values; the 120 upload files were
distinct comment-only JPEG copies checked absent from the local index before
submission. Upload bytes were preloaded into browser `File` objects, not read
through a native picker during timing. The local-only browser fetch guard was
installed, and source-mapped logpoints captured the actual editor and command
execution. The control's one-boundary debugger change was applied at each
eligible rights boundary; the boundary records confirmed the expected control
or candidate arm and a Description at the private queue head. There were no
additional user edits or shared queue waiters during these trials.

| Arm | Upload submission | Rights ACKs at upload | First / last filename enqueue | First / last rights group observed | Filename group observed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control 1 | 0.83s | 3 | 3.40 / 15.30s | 79.19 / 103.83s | 104.78s |
| Candidate 1 | 2.76s | 5 | 5.20 / 15.73s | 83.16 / 110.09s | 86.06s |
| Candidate 2 | 0.72s | 5 | 3.13 / 13.46s | 76.78 / 104.05s | 79.70s |
| Control 2 | 0.61s | 2 | 2.96 / 14.68s | 76.76 / 101.01s | 102.27s |

All times are from rights submission. Rights ACK-to-visible medians across the
four arms were 3.405, 3.426, 3.407 and 3.405 seconds, respectively; the maximum
was 3.892 seconds. Per arm, captured successful requests included 130 rights
PUTs, 130 derived-metadata POSTs, 30 filename metadata PUTs and 30 storage PUTs.
All 30 queued-status POSTs returned the known 400 in each arm; no loader failure
was inferred. The grouped-read counts in arm order were 220, 187, 205 and 230;
the observer included upload, preflight and readback requests and cannot split
out the loan's incremental traffic. Browser-aborted API POSTs were 20, 20, 18
and 19; server cancellation was not established. Captures excluded the final
independent verification requests and had no 401/419 or guard blocks.

The last two columns start at rights submission. Candidate filename work began
after the first 100 rights targets were observed; control waited until the final
group's dispatch release. The rights batch waited for the borrowed filename
group's readback. Each arm sent 130 rights PUTs, 130 derived metadata POSTs and
30 filename PUTs. Mget counts ranged 187-230 across arms and included other
upload/readback work; they do not isolate the loan's incremental traffic.
Independent reads checked the exact 130 rights/derived values and preservation
of other effective metadata, plus all 30 filename descriptions, in every arm.
Other stored fields and cross-client races were not independently assessed.
No 401/419 or non-local request was recorded. One control's per-file completion
observer subscribed to a duplicate Vite store; its group readback and final
values were still checked, but first individual completion is unavailable.

The experimental implementation limits the loan to automatic filename
descriptions on images outside a rights batch and groups consecutive eligible
work within existing limits. The first ordering witness failed before the
candidate. Focused controls cover same-image ordering, session failure and
stopping the parent while readback is held. The latter leaves a stop message
and no dispatch for the remaining rights image; the existing rights receipt
does not synthesize an individual stopped row. Full units passed with four
workers, build and E2E typecheck passed, and retry-free E2E passed 602 tests.
The initial default-worker unit run failed on a startup timeout; the startup
file passed separately. The candidate remains uncommitted and its 3-6 second
rights-tail trade-off is not a general deployment or performance decision.

## Rights Readback Timing: Local Shadow Checks, 27 November

**Question:** did the roughly 3.4-second rights acknowledgement-to-readback
interval reflect data being unavailable for that whole time, or Kupua's next
scheduled check? The existing 130-image diagnostic recorded only the
acknowledgement and successful readback; it could not answer when an earlier
matching read became possible.

Used 20 of the previously verified local images, all initially bearing the
same GNM Photography rights, and changed the creator through Search Details.
The running app used the experimental filename-turn candidate, but no upload
or competing edit was submitted. Source-mapped logpoints observed the actual
rights acknowledgement and each check's image, edit grant, rights fingerprint,
metadata fingerprint and deadline. The browser loaded the exact Vite module
instances used by the app for those comparisons. Five of the 20 images also
received read-only shadow mget checks scheduled at 250, 500, 1,000 and 2,000ms
after their rights acknowledgement. These used the same matching rights,
unchanged pre-derived metadata and edit-grant predicates, without admitting or
publishing their results to application state. At most 20 extra reads were
scheduled; all 20 completed. Their additional local traffic and logpoints can
affect timings, so this is a diagnostic observation, not a matched benchmark.

| Read | Images | Result | Completion after each image's rights ACK |
| --- | ---: | --- | ---: |
| App's first read | 20 | All returned with matching grant and unchanged metadata; all 20 still had nonmatching rights | 21-54ms |
| Shadow at 250ms | 5 | All five still had nonmatching rights | 277-314ms |
| Shadow at 500ms | 5 | All five still had nonmatching rights | 522-533ms |
| Shadow at 1,000ms | 5 | All five matched rights, prior metadata and grant | 1,033-1,050ms |
| Shadow at 2,000ms | 5 | All five still matched the three predicates | 2,031-2,050ms |
| App's second read | 20 | All 20 matched rights, prior metadata and grant | 3,388-3,437ms |

The shadow results show that matching reads were available before the app's
second check for those five images. They do not establish the exact instant of
index change, the earliest visibility of the other 15 images, or production
latency. After an unsuccessful first read, `createRightsReadback` schedules the
next check using a portion of the remaining ten-second window; in this run that
schedule is consistent with the roughly 3.3-second gap. Do not infer that a
500ms interval would be safe merely from this sample: it returned stale rights
for all five, and increasing read frequency adds request pressure.

All 20 rights PUTs and derived metadata POSTs returned 200. An independent
final read returned all 20 exact targets and verified the intended rights,
creator, credit and image type, plus preservation of their other effective
metadata and other raw metadata overrides. There was no cross-client writer.
The observer recorded 54 mget requests during its lifetime, including the 20
shadow checks and final verification; it also covered normal application and
selection work, so it is not an isolated policy traffic count. No request
failed, no 401/419 was observed, and the local-only guard blocked no request.
Logpoints and shadow timers were removed and the original fetch restored.

**Next discriminating comparison:** preserve the existing deadline, exact
grant/rights/metadata checks and no-replay behavior while testing a bounded
earlier read opportunity. Compare both rights completion and total read work
on equivalent local cohorts, including delayed visibility, permission loss,
read failure and session expiry. Keep the filename-loan decision separate:
this check did not measure a changed readback policy or prove its safety.

## Rights Readback Timing: Local Candidate Comparison, 27 November

**Question:** does one bounded earlier read improve completion enough to justify
the extra read work? This is a local, instrumented comparison, not a shared-service
capacity test or rollout approval. The candidate remains uncommitted and experimental.

Using local media-api mode and Vite, four serial ABBA arms edited the same 100
previously verified images, alternating the creator between Sarah Lee and Alicia
Canter. There were no uploads or competing user edits. Each arm captured the exact
same selection and submitted one rights action. The existing experimental filename
turn was present but had no upload work to lend. Source-mapped logpoints recorded
rights ACK, each matching check, group completion and actual read invocations. The
control logpoint suppressed the candidate's added 1s opportunity by restoring its
saved original next due time before scheduling; it did so for all 100 images in
each control. Candidate arms did not suppress it. Thus the controls retain the
original later cadence within the same running source, but the logpoint and Vite
instrumentation can affect timing. Completion is submission-to-observed group,
not paint or production latency. The checked source was HEAD `949959605`, with
`metadata-operation.ts` SHA-256 `b59f3f7a368ea6ca9281c3d826607b6f7e24af58281e85e1c7eafd5de08bd219`;
the session-error handling described below was added after these measurements.

| Arm | Creator | Group observed | ACK-to-visible median / p90 | Rights read calls / image IDs | Early matches / checks | All page mget requests |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Control | Sarah Lee | 74.844s | 3,397 / 3,425ms | 163 / 200 | 0 / 0 | 167 |
| Early read | Alicia Canter | 36.004s | 1,073 / 3,396ms | 197 / 216 | 84 / 100 | 202 |
| Early read | Sarah Lee | 35.621s | 1,071 / 3,380ms | 187 / 215 | 85 / 100 | 193 |
| Control | Alicia Canter | 74.956s | 3,399 / 3,430ms | 162 / 200 | 0 / 0 | 167 |

Every initial app read found stale rights. In the early arms, the added check
matched 84 and 85 images; the other 16 and 15 still had stale rights and matched
at the original later check. Each control matched all 100 at its original later
check. Compared with the adjacent controls, the candidate took about 39 seconds
less for the group and made 34 or 25 more grouped rights-read calls, respectively.
It read 16 or 15 more image IDs in total: the 100 extra early checks replaced
later checks for the 84 or 85 early matches. Calls and image IDs are distinct
measures. Total page mgets also include unrelated selection, preflight and UI
work and do not isolate policy traffic. No production load or concurrency limit
can be inferred from this local measurement.

Each arm recorded 100 successful rights PUTs, 100 successful derived-metadata
POSTs and 100 metadata GETs. Independent final reads returned all exact targets
and verified intended rights, creator, credit and image type, as well as all
other effective metadata and raw metadata overrides. There was no cross-client
writer. No 401/419 occurred; the local-only guard blocked zero requests. The
logpoints were removed and native fetch restored.

The timing witness failed against the original cadence and passed with the
candidate. Focused tests also cover later or absent visibility, withdrawn edit
grant, changed metadata, read failure and preserved original check times and
deadline. Investigating session handling then exposed a pre-existing gap: a 419
from rights readback was swallowed instead of invalidating the session. A
failing-first test and boundary change now send that failure through the existing
session handler and resolve pending readbacks without replay; the command-boundary
test separately checks that an expired session prevents derived metadata POST.
This safety repair postdates the local timing comparison; it was not exercised
by those four successful arms. Full units passed 4,181 tests; build and browser
typecheck passed. The retry-free browser suite completed with 599 passes and
three timeouts: settings reload, density navigation and detail restoration.
The two navigation cases passed in a single-worker diagnostic run, but Vite
watched that run's output directory and repeatedly reloaded. The settings case
failed during those reloads and passed when rerun with output under the ignored
test-results directory. These diagnostics do not make the full suite a pass or
establish why the original timeouts occurred.

## Upload Overlap: Count and Status Work, 27 November

**Question:** in a Rights/upload overlap, which work generates count and status
requests, and do browser-aborted counts finish at media-api? The earlier
500-file observation counted these requests but did not classify or correlate
them. This bounded local diagnostic is not a 500-file benchmark, production
capacity measurement, or a comparison of changed polling policies.

In local media-api mode and Vite, submitted a GNM Photography creator change on
the same 100 existing selected images, then 60 fresh, in-memory JPEG copies on
Upload 15.96s later, after 39 Rights PUTs had returned 200. The copies had
distinct SHA-1 identities and were confirmed absent from the local index before
submission. The browser file input received 14,513,732 bytes; this is not a
native-picker or cold-I/O measurement. There was no other intentional user edit.
The experimental early Rights read and filename turn were present; this 100-image
Rights action had no nonfinal group boundary at which to lend an upload turn.

An in-memory fetch wrapper classified actual count call stacks as per-upload
visibility or Upload section bounds and recorded browser fetch outcomes. It added
an anonymous unique query parameter to each local count request; a separate
unmodified single-request control confirmed that the parameter was accepted and
appeared in the local media-api access log. Server logs were read locally and only
aggregate results retained. These tagged URLs and observation have overhead and
could affect timing; no response body, credential, user identity or raw image ID
is included here. The request tags changed the URLs, not the count bodies or
application scheduling. Fetch's original receiver was preserved.

| Count purpose | Requests | Browser HTTP 200 | Browser fetch aborted |
| --- | ---: | ---: | ---: |
| Current batch bounds, after upload submission | 48 | 30 | 18 |
| Other uploads bounds, after upload submission | 50 | 32 | 18 |
| Per-image upload visibility | 70 | 70 | 0 |
| Bounds before upload submission | 4 | 4 | 0 |
| **Total** | **172** | **136** | **36** |

Of the 172 individually tagged requests, the media-api completion log contained
171 distinct HTTP 200 completions: all 136 browser successes and **35 of the 36
browser-aborted requests**. The remaining aborted request had no matching
completion record; it may have been cancelled before reaching the server, or the
record may be absent. Do not infer its fate. For the 35 matched requests the
server's count handler completed despite the browser fetch abort. This does not
measure Elasticsearch's internal work or prove cancellation behavior in every
topology. Browser fetch completion is the measured boundary; a later abort while
reading a response body would not appear as a fetch rejection in this tally.

The 60 submitted images generated 247 successful loader status GETs: 187
reported PREPARED and 60 COMPLETED. Each image received two to seven status GETs;
there were 70 subsequent visibility count requests across the cohort. Those
counts establish repeated checks, not the exact index visibility instant or a
reason to weaken per-image readiness. No polling or pacing change was tested.

All 100 Rights PUTs and 100 derived metadata POSTs returned 200. Independent
reads returned the exact 100 Rights targets and verified their requested rights,
creator, credit and image type plus preservation of other effective and raw
metadata overrides. The exact 60 upload identities completed; all 60 automatic
filename descriptions independently matched their expected extension-stripped
names, and their follow-up receipts were observed. Other upload fields and
cross-client changes were not independently compared. No 401/419 appeared on
the captured count, status and mutation routes; the local-only fetch guard blocked
no request. All captured fetches settled and native fetch was restored.

The checkout was HEAD `949959605`; source SHA-256 fingerprints at capture were
`metadata-operation.ts` `c6d3f575f68064059000a95a3071f1c6556d654d0b2a7d68c14cef871582b1fb`,
`metadata-editor-store.ts` `970524b5188e3bb227baec908a6ff47a545a0cebb74ffc40dc2ac39c146f13f8`,
`upload-jobs-store.ts` `a24856c60939cc3f4b09d64e1bddd0d51dd8dcf08c048915c093ab390edf3ced`,
`upload-commands.ts` `735f0cc4d97328dab8db27a6c162e1f7b90e3602f0d04441050158c9dcf780ee`,
and `upload-page-reader.ts` `3da3db4b65bd000d788342b6c3bb7f4c8a2d395cd3febb9a53fd6dbfb2739cd0`.
The runtime used Vite; the hashes identify the checkout, not independently
verified browser module instances. No source change or test suite followed.

**Interpretation:** the observed browser aborts are not evidence of saved
media-api count work. The section-bound counts are a concrete optimization
lead, but the earlier membership-continuity work already removed other redundant
counts. Before proposing coalescing, identify which remaining bound reads can
share a result without hiding arrivals, changing section membership or delaying
explicit navigation; compare an equivalent overlap with the same correctness
checks. Status polling is a separate lead and its required readiness semantics
must remain intact.

## Upload Bounds: Call Origins and Freshness, 27 November

**Question:** are the aborted section counts redundant seeks, overlapping
identical reads, or another workflow? Can an earlier count be reused without
missing new section members? This is an instrumented local diagnostic, not
a matched performance comparison or a policy change.

Repeated the preceding 100-Rights/60-upload overlap with a new creator value
and 60 fresh, distinct in-memory JPEG copies, verified absent before submission.
Upload began 12.456s after Rights submission, with 28 Rights PUTs acknowledged.
The local-only fetch wrapper recorded sanitized call-site names and interned
identical request bodies to private numeric keys in page memory. It did not
change request URLs, bodies, scheduling or responses. Unlike the preceding
experiment, server completion of aborted requests was not separately measured.

| Origin and section, after upload submission | Count requests | Browser HTTP 200 | Browser fetch aborted |
| --- | ---: | ---: | ---: |
| Page, current batch | 23 | 23 | 0 |
| Page, other uploads | 24 | 24 | 0 |
| Background position map, current batch | 23 | 6 | 17 |
| Background position map, other uploads | 24 | 7 | 17 |
| Per-image upload visibility | 70 | 70 | 0 |
| **Total** | **164** | **130** | **34** |

There were another five count requests before submission. No count in the
post-submission capture had the Upload seek call site. Each of the 47 position-map
counts had an earlier completed page count with a byte-identical request body;
the map count started 445-1,264ms after the matching page fetch completed,
median 622ms. This establishes identical request parameters, not identical
server data or a one-to-one logical operation identity. No repeated exact-body
request started while its predecessor's fetch was still in flight. The 34
aborted fetches were all position-map section counts. The previous experiment,
not this one, showed that most sampled browser-aborted counts still completed
at media-api.

An isolated control invoked the real `UploadPageReader` with a deterministic
in-memory source. The first page saw one batch image and zero other uploads;
an other-upload image appeared before the position-map call. The existing fresh
count included it in a two-image map. Blindly reusing the page's zero bound
would instead skip the other section and omit that image. This shows a concrete
freshness difference, not an observed user-facing failure of the current app.
Reusing the old counts across that interval is therefore not established as
safe. Simply sharing concurrent identical requests would not have reduced the
counts observed here.

All 100 Rights PUTs and derived metadata POSTs returned 200; independent reads
verified the exact target set, intended rights and derived fields, and other
effective/raw metadata preservation. All 60 exact upload identities completed,
their filename descriptions matched independent reads, and their follow-up
receipts were observed. Other upload fields and cross-client outcomes were not
independently checked. No 401/419 appeared on the captured routes, the fetch
guard blocked no requests, captured requests settled, and native fetch was
restored. The local Vite checkout and existing experimental candidates were
unchanged from the preceding overlap; runtime module identity was not separately
fingerprinted. No product change or test suite was made for this diagnostic.

**Decision:** do not cache or reuse section bounds across page and position-map
reads on this evidence. Investigate a narrower way to avoid redundant counts
only if it preserves fresh membership, empty/error distinction and explicit
navigation; compare actual request work and the same arrival behavior before
adopting it. The existing measurements do not justify trading away the map's
ability to discover a newly nonempty section.

## Upload Position Maps: Fresh Keys Prototype, 27 November

**Question:** can a position map read fresh keys directly instead of counting
each section first, and what work does that trade? The prototype was installed
only in browser memory; no product source or polling policy was changed.

The ordinary API key-map reader returns `null` both for an empty result and a
failed read, so calling it for both sections without the counts cannot safely
distinguish an empty section from failure. The prototype instead walks the
existing API key-page method separately for each section, retains submitted
filename order and qualified section cursors, returns an empty map for a
successful empty read, and returns `null` on failure or cancellation. It does
not reuse the earlier page's counts. Deterministic in-memory controls passed for
an empty section, an other-upload arrival after an earlier empty view, failed
read, pre-aborted signal, missing identity and batch order. These are controls,
not a full failure or cross-client correctness proof.

**Settled ABBA.** Four serial local Vite reads used the same 5,755-image scope.
All four maps had exactly the same IDs and sort values in the same order.

| Arm | Elapsed | Count requests | Key requests |
| --- | ---: | ---: | ---: |
| Control | 214ms | 2 | 2 |
| Fresh keys | 165ms | 0 | 2 |
| Fresh keys | 142ms | 0 | 2 |
| Control | 213ms | 2 | 2 |

The isolated reader used a separate Vite module instance. These are instrumented
local request-to-result timings on a settled scope, not paint, production latency
or shared-service capacity.

**Upload overlap.** A source-mapped logpoint captured the actual mounted
`UploadPageReader`; the logpoint was then removed. A temporary per-instance
wrapper ran the original method for a control, then the prototype for a
candidate. Each arm submitted Rights for the same 100 existing images, then
60 new in-memory JPEG copies through Upload. All 120 copies had distinct SHA-1
identities and were confirmed absent from the local index before submission.
Both cohorts were 14,514,032 bytes. Upload began at 13.529/12.839s after Rights
submission, with 36/45 Rights PUTs acknowledged, control/candidate. The first
cohort became other uploads for the second arm, so the maps and backend state
were not identical; these are two local observations, not a balanced benchmark.
The previous experimental Rights and filename-turn candidates remained enabled.

The table covers calls started after each upload submission; request counts are
browser fetch starts attributed to each map call by its abort signal. Fetch
aborts do not prove upstream cancellation.

| Measure | Control | Fresh keys |
| --- | ---: | ---: |
| Map calls / completed / aborted | 30 / 7 / 23 | 27 / 8 / 19 |
| Map count requests: started / 200 / aborted | 59 / 17 / 42 | 0 / 0 / 0 |
| Map key requests: started / 200 / aborted | 17 / 15 / 2 | 53 / 15 / 38 |
| Completed map duration, median | 345ms | 231ms |
| Other count requests / loader status GETs | 135 / 265 | 123 / 295 |

No completed map call failed and no captured request remained pending at
closeout. The prototype started 23 fewer map requests overall in this pair,
but started 36 more key reads; the browser aborted 38 of its 53 key reads. The earlier
count experiment showed most sampled aborted *counts* still completed on
media-api; it did not establish what happened to these key reads or their
Elasticsearch work. Key reads and counts have different payloads and costs,
so fewer fetches alone do not establish less backend load. Completed-map
medians cover only seven/eight non-aborted calls with different arrival timing;
they do not establish a user-visible speedup.

In each arm all 100 Rights and derived metadata writes returned 200. Independent
reads verified all intended Rights/derived values, preserved other effective and
raw metadata overrides, and all 60 exact uploads' filename descriptions. Each
final map contained the full batch in filename order and exactly matched an
independent original-reader map, including sort values: 5,815 distinct IDs in
the control and 5,875 in the candidate. Other upload fields and cross-client
changes were not compared. After the candidate settled, one scripted scrubber
click reached a middle position with a visible result and the batch-start control
returned to zero; this is not physical-input or comprehensive navigation proof.
No 401/419 appeared on captured routes, and the local-only fetch guard blocked no
request. The mounted method and native fetch were restored, with no captured
request pending. A preliminary React-hook scan accidentally invoked an unrelated
callback and logged a TypeError before the measured arms; that scan was stopped.

**Decision:** the prototype is promising for a settled map, but do not adopt
it on request counts alone. Determine whether the additional aborted key reads
reach and complete at media-api, and compare their backend work with the removed
counts under an equivalent overlap. Preserve empty versus failed reads, arrivals,
ordering and navigation. No new product code or test suite resulted from this
experiment.

## Upload Position Maps: Server Work Comparison, 27 November

**Question:** did the prototype's browser-aborted key reads still execute, and
what did the local Elasticsearch client log for them compared with the removed
counts? The preceding overlap identified 38 aborted prototype key fetches but
could not observe their server outcomes.

Repeated the local, instrumented control then fresh-keys prototype overlap:
each arm edited the same 100 Rights targets and submitted 60 fresh, distinct
in-memory JPEG copies, 14,513,672 bytes per cohort. Upload started 13.485s /
11.997s after Rights submission, with 42 / 36 Rights PUTs acknowledged. As in
the earlier comparison, the first cohort became other uploads for the second;
backend state, load and arrival timing were not controlled. This is one local
pair, not a production-capacity test or a balanced performance campaign.

The same in-memory prototype and mounted-reader intervention were used, with
independent empty, arrival, failed-read and pre-aborted controls. Only map
count/key requests received anonymous query tags, classified by their map's
abort signal and section. The unchanged local request logger records an access
completion and request ID; `executeAndLog` records a correlated Elasticsearch
client query completion and elapsed span. A separate successful tagged key read
validated the join before the trial. The log parser retained aggregate counts
and durations only, not request IDs, image IDs, bodies, identities or credentials.
Tags and instrumentation can perturb timings; their requests remain local reads.

| Arm and section | Browser requests | Browser aborted | Server HTTP 200 | Elasticsearch completions | Sum of logged ES elapsed spans |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control, batch count | 27 | 21 | 27 | 27 | 117ms |
| Control, other count | 28 | 21 | 28 | 28 | 119ms |
| Control, batch keys | 6 | 0 | 6 | 6 | 22ms |
| Control, other keys | 7 | 1 | 7 | 7 | 421ms |
| Fresh keys, batch | 24 | 17 | 24 | 24 | 89ms |
| Fresh keys, other | 25 | 17 | 25 | 25 | 1,617ms |

These counts cover map reads started after upload submission. Every one of the
117 tagged requests had a distinct HTTP 200 completion and matching successful
Elasticsearch query log, including all 43 control and 34 candidate browser
aborts. The candidate made 49 map requests versus 68, but its summed logged
Elasticsearch client elapsed spans were 1,706ms versus 679ms, about 2.5 times
the control in this pair. Other-section key reads accounted for 1,617ms versus
421ms; the candidate's 17 browser-aborted other-section keys alone accounted for
1,122ms of logged spans. These are elapsed query-execution spans, not exclusive
CPU time: they may overlap and include client/scheduling delay. They demonstrate
completed local server work and a material trade-off, not a universal cost ratio.

After upload submission the control/candidate had 28/25 map calls, of which
6/8 completed and 22/17 were aborted. Median completed-map duration was
307/224ms, based only on the completed calls; this does not establish a
user-visible improvement. Other count requests were 126/119 and status GETs
237/226. No additional polling or pacing policy was introduced.

All 100 Rights PUTs and derived metadata POSTs returned 200 in each arm.
Independent reads verified each target's intended Rights/derived values and
preserved other effective/raw metadata. All 60 exact upload identities and
filename descriptions were verified in each arm. Each final map contained its
60 batch images in order and matched an independent original-reader map including
sort values: 5,935 / 5,995 distinct IDs. Other upload fields and cross-client
changes were not independently compared. No 401/419 appeared on captured routes;
the local-only fetch guard blocked zero requests. Native fetch and the mounted
reader were restored, and no captured fetch remained pending. No product code
or test suite was changed or run.

**Decision:** withdraw the fresh-keys prototype as a candidate for this workload.
The observed reduction in HTTP requests and completed-map time came with substantially
more completed other-section key work, much of it from maps already abandoned by
the browser. No equivalent user-facing benefit has been established. Do not
generalize the exact ratio to production. Move to the already-observed Upload
status and scope messaging issues rather than repeatedly tuning this prototype;
the independent Rights-readback and filename-turn candidates remain undecided.

## Single-User Reconciliation: Evidence Assessment, 27 November

Independent desk assessment of whether one user can browse, type, edit and
upload while background work reconciles. No test, service or live system was
run. Read: this ledger's 27 November sections, Executive Summary, Current
Decisions, R012/R014/R017/R029/R036/R040/R041, the worklog, and the queue,
lending and rights-readback source cited below. **Not read:** the API contract,
upload-jobs/page-reader source, Form/virtualizer source and E2E specs; claims
about them rest on ledger records only.

**What the evidence supports.**

- *Data integrity under single-user overlap.* Representative Kupua runs
  independently verified intended values and the stated preservation checks
  ([R012](#r012-concurrent-upload-and-metadata-19-november),
  [R036](#r036-result-kupua-300-image-arrow-contention-19-november)), while
  Kahuna lost five descriptions under a similar workload
  ([R014](#r014-kahuna-concurrent-retry-and-r012-comparison-19-november)).
  These checks did not cover every field or every overlap. The observation
  barrier mitigates the same-image stale-override replacement risk identified
  in the [rejected probe](#rejected-acknowledgement-release-probe-19-november);
  it is not proof of the cause of every successful run or a cross-client guarantee.
- *Honest outcomes.* Unknown outcomes are not replayed, browser abort is not
  treated as server cancellation, and the 419 swallowed by rights readback is
  now routed to the session handler
  ([candidate comparison](#rights-readback-timing-local-candidate-comparison-27-november);
  [metadata-operation.ts](../../../../../src/lib/metadata-operation.ts#L34-L41)).
- *Narrow manual priority.* Group-boundary loans made unrelated manual edits
  observable 0.5-5 seconds sooner with small bulk-tail costs
  ([matched decision](#manual-scalar-priority-matched-decision-26-november),
  [label](#manual-label-during-library-26-november)), and R029 showed an
  identical repeat reusing one receipt.

**What the evidence does not yet support.**

1. *Manual responsiveness inside a 100-target Rights save can be poor.* The
  [local overlap](#manual-description-during-100-image-rights-save-27-november)
  found a 35.179s enqueue-to-start wait for an independent Description, with
  correct observed results. This is one synthetic-input observation. The new
  automatic filename turn requires a nonfinal group boundary
  ([metadata-editor-store.ts](../../../../../src/stores/metadata-editor-store.ts#L494-L528);
  groups are [100 targets](../../../../../src/lib/batch-execution.ts#L3-L21)), so it
  cannot lend within a 100-target Rights action. Existing manual paths have
  separate rules, and a final group can release dispatch before observation
  when all required write witnesses exist
  ([metadata-editor-store.ts](../../../../../src/stores/metadata-editor-store.ts#L460)).
  Earlier 36s versus 75s Rights-only comparisons did not measure manual wait;
  choose an intervention only after assessing its ordering and throughput costs.
2. *Speed is dominated by rights readback, not dispatch.* The 3.4-second
   ACK-to-visible interval is mostly Kupua's schedule: shadows matched at 1s
   ([shadow checks](#rights-readback-timing-local-shadow-checks-27-november)).
  The early read halved group completion at 15-16 extra IDs per 100 in that
  local comparison, retaining the matching predicates and configured deadline.
  A later cold review found that a stalled early read could consume original
  retry opportunities; a focused repair and regression now address that path
  ([source](../../../../../src/lib/metadata-operation.ts#L21)). Its local read cost
  cannot be extrapolated to production capacity.
3. *The filename turn is real but bounded.* The original comparison measured it
  without the early read. The [combined comparison](#combined-filename-turn-and-early-rights-read-27-november)
  also found earlier filename confirmation, with a variable Rights tail cost.
  It only helps when a Rights action has an eligible nonfinal group boundary;
  local measurements do not establish shared-service capacity or universal benefit.
4. *Browsing during reconciliation is barely measured.* Matched browsing
   evidence had editing enabled but no active work, and showed a 13.5% Table
   renderer-work increase still unattributed
   ([browsing](#client-batch-progress-and-browsing-26-november)). During
   overlap there is one scripted scrubber click and repeated aborted Upload
   map rebuilds whose server work still completes
   ([server work](#upload-position-maps-server-work-comparison-27-november)).
   Typing during ingestion has input-to-frame evidence after several repairs,
   but the last human 500-file retest failed with focus loss and no matched
   human rerun followed (22 November in
   [Current Decisions](#current-decisions-and-open-questions)). These are
   unmeasured, not proven failures.
5. *Visible failures already observed.* Queued work shown as
   `Saving Description`, an unnamed excluded peer, a 502 hiding concurrent
   work and mislabelled as stage `queued`, and silent future-arrival exclusion
   ([user evidence](#user-visible-and-editor-evidence)). These do not need more
   experiments to justify a focused repair.
6. *Unexplained and historical gates.* The original excluded peer did not
  reproduce and remains unexplained. The E2E runs before and after cold-review
  repairs were 599/602 and 600/602, respectively; a subsequent run after the
  Form repair passed 602/602. The causes of the earlier failures remain unknown.
  The fresh-keys map was a browser-only prototype, withdrawn, and is not product code.

**Recommendations on retained candidates.**

| Candidate | Recommendation |
| --- | --- |
| Shared queue + observation barrier | Keep. Do not trade it for ACK release. |
| Early rights read (1s) | Local benefit and combined overlap are measured; shared-service capacity and deployment acceptance remain separate decisions. |
| Automatic filename turn | Local benefit persists with the early read; the Rights-tail trade-off and deployment acceptance remain explicit decisions. |
| Section-bound reuse / fresh-keys map | Do not pursue; freshness risk and more completed server work. |
| Status/scope messaging | Deferred by the operator until broader evidence clarifies what can be stated truthfully. |

**Prioritized next actions** (only where existing evidence cannot decide):

1. *Manual edit during a 100-target Rights save:* investigate the measured
  35-second queue wait and compare bounded intervention options against their
  Rights-tail, read-traffic and ordering costs. The local observation establishes
  a problem, not permission to change the scheduler or shared-service policy.
2. *Navigation during reconciliation:* extend evidence-led work beyond Upload
  to ordinary browsing, arbitrary positions, focus, manual edits and other
  connected actions. Choose representative overlap checks only where existing
  results cannot answer a named decision. Compare with the relevant existing
  baseline and distinguish programmatic from native-input evidence.
3. *Adoption and communication:* reassess the two experimental candidates,
  including combined benefit, failure controls and shared-service capacity;
  then select truthful messaging. A clean 602-test E2E run now exists on the
  current source, but passing it is not a rollout or commit decision.

Do not repeat unchanged Kahuna or upload-only baselines, reopen the rejected
map prototype, add durable sessions or change the backend without a distinct
question and authorization.

### Cold Review and Repairs

A separate GPT-6.2 Sol review of the uncommitted code identified three
reachable issues after the local measurements: a stalled early read could
consume original retry opportunities; a late Rights acknowledgement could
restart readback after session expiry; and the acknowledged Rights result
could omit the reload reason when derived metadata was not sent. Focused
regressions failed first and passed after bounding the early read by the next
original retry, latching the readback halt, and carrying the reload reason
without fabricating an HTTP status. A real readback-419 command control checks
that the derived write is not sent; an existing UI suite now checks the reload
disclosure. The existing queue test was extended for a later same-image conflict
and an intervening manual save. It still mocks command execution and injects
the upload origin; production callback wiring is not independently exercised
by that test. These repairs postdate the timing comparisons and do not turn
those measurements into production-capacity evidence. Full units passed 4,187
tests, and build and E2E typecheck passed. The full retry-free browser run passed
600/602 in 11.5 minutes: the B19 seek-table reload and the guarded-proxy settings
reload timed out waiting for page load. The latter also timed out in the earlier
599/602 run; it passed independently before these repairs. Causes are unestablished,
and neither run is a clean browser gate.

## Tuning or Redesign: Experiment Program, 28 November

Independent Claude Opus 5.5 desk assessment following the
[27 November assessment](#single-user-reconciliation-evidence-assessment-27-november),
revised in place after coordinator review. Read-only: no test, experiment, service,
live system or source change; only this section was edited. The first draft
inspected only the `main.tsx` diff and mis-described Kahuna's queues; this
revision replaces it.

### 1. Decision served and premise

Decision: can bounded tuning of the existing Rights command model reach correct
Kahuna parity for the measured single-batch workload and give independent work
an acceptable turn, or does a structural change earn its cost? The operator's
target is parity or better where Kahuna is correct and supports the workload,
with exceptions where Kahuna loses data or cannot work. This section does not
add a numeric margin; branches below compare against measured run-to-run spread.

No universal scheduler is justified. The large measured gaps (100-image Rights
completion, the 35s manual wait) trace to one code path, below. That does not
mean every other family meets its baseline: R036/R034 is one 300-image two-arrow
workload in which Kupua was faster, R026 left Kahuna labels slightly faster, R042
beat Kahuna on 100-file completion while R032/R035 storage transfer was far slower
at 300, and crop and general navigation during work have no comparative evidence.

### 2. Code-grounded operation and queue map

**Kupua metadata (shared `editingQueue`).** [main.tsx](../../../../../src/main.tsx#L84-L107)
creates one queue for the metadata and label editors; upload follow-ups submit into
the metadata editor ([main.tsx](../../../../../src/main.tsx#L91-L100)). The queue retains one
active and at most one waiting admission ([batch-execution.ts](../../../../../src/lib/batch-execution.ts#L8-L10),
[admit](../../../../../src/lib/batch-execution.ts#L106-L160)); others stay in the store's
pending list. Groups are at most 100 targets. A single-intent multi-target
metadata or Rights group dispatches with concurrency five; labels/Library use the
default three; Photoshoot one ([metadata-editor-store.ts](../../../../../src/stores/metadata-editor-store.ts#L446)).
The start interval is zero except throttle backoff ([batch-execution.ts](../../../../../src/lib/batch-execution.ts#L4-L7),
[pump](../../../../../src/lib/batch-execution.ts#L196-L212)).

One `edit-rights` command occupies its slot through the owning read used for
preflight, the Rights PUT, a grouped Rights readback and the derived POST
([grid-commands.ts](../../../../../src/lib/grid-commands.ts#L506-L536)). Readback requires
the Rights fingerprint, unchanged pre-derived metadata fingerprint and the same
edit grant. Each waiter is first due at ACK ([metadata-operation.ts](../../../../../src/lib/metadata-operation.ts#L65-L71)).
From the code, after a miss the original next opportunity is about a third of
the 10s window away; the uncommitted candidate inserts one read at 1s and keeps
the later dues, with at most three counted attempts ([metadata-operation.ts](../../../../../src/lib/metadata-operation.ts#L47-L63);
[policy](../../../../../src/lib/batch-execution.ts#L16-L18)). The measured ACK-to-match
median near 1.08s and p95 near 3.4s are consistent with that schedule; this is
an inference, not a traced attribution.

After all commands return, a separate receipt observation reads the group. During
dispatch it reads only once ([metadata-edit-execution.ts](../../../../../src/lib/metadata-edit-execution.ts#L244-L247));
afterward it polls every 500ms within its window ([finishDispatch](../../../../../src/lib/metadata-edit-execution.ts#L195-L202),
[dispatch](../../../../../src/lib/metadata-edit-execution.ts#L399-L424)). For a final group,
dispatch is released before receipt observation only when every item is
acknowledged or unchanged with a metadata witness ([metadata-editor-store.ts](../../../../../src/stores/metadata-editor-store.ts#L460-L464));
an acknowledged derived Rights result supplies that witness ([grid-commands.ts](../../../../../src/lib/grid-commands.ts#L536)).
Nonfinal groups can lend one boundary turn to an eligible independent single
([metadata-editor-store.ts](../../../../../src/stores/metadata-editor-store.ts#L494-L530)).
Hence a 100-target Rights action has no boundary: an independent manual save
waits for the group's dispatch to finish, not necessarily observation. The
27 November manual PUT started 0.45s before Rights observation, consistent with
this. If any item lacks a witness, the wait extends through observation.

**Uncommitted diff (experimental, not policy).** The requested six-file diff
contains: the automatic filename submission marked `"upload"` ([main.tsx](../../../../../src/main.tsx#L97));
upload-only lending of a bounded group of independent `if-empty` Descriptions at a
settled nonfinal Rights boundary, with the borrowed group's halt returned to the
parent ([metadata-editor-store.ts](../../../../../src/stores/metadata-editor-store.ts#L371-L377),
[completion](../../../../../src/stores/metadata-editor-store.ts#L621)); the 1s early read,
bounded by the next original due and latching a session halt ([metadata-operation.ts](../../../../../src/lib/metadata-operation.ts#L9-L71));
and `reloadRequired` on an acknowledged Rights result when the session ends,
which stops the unsent suffix ([grid-commands.ts](../../../../../src/lib/grid-commands.ts#L518-L527),
[metadata-edit-execution.ts](../../../../../src/lib/metadata-edit-execution.ts#L26)).
The plan, teeth and deviations diffs label both candidates experimental with
shared-service capacity and rollout undecided. The temporary mutable cap
variable recorded in the worklog is not present in this diff.

**Server contract.** Rights PUT and derived POST both go through `jsonAdd`, which
issues `setExpr(key, lastModified)`: it replaces the whole attribute at that key
(the Rights subdocument or the metadata-override map) and the last-modified value,
not the entire edits record, and carries no version or condition expression
([DynamoDB.scala](../../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/aws/DynamoDB.scala#L151-L159)).
The derived endpoint reads the stored edits and the image's current metadata,
then writes the merged user metadata ([EditsController.scala](../../../../../../metadata-editor/app/controllers/EditsController.scala#L177-L206)).
A concurrent same-image metadata write can therefore be replaced. Kupua's
same-image ordering and pre-derived fingerprint mitigate this for one client;
nothing here establishes cross-client correctness.

**Kahuna Rights.** `save` runs four chained tasks per image: Rights update,
lease broadcast, derived metadata, final image read ([usage-rights-editor.js](../../../../../../kahuna/public/js/usage-rights/usage-rights-editor.js#L213-L225)).
`trackAll` gives each task its own 30-wide queue and chains them per item
([batch-tracking.js](../../../../../../kahuna/public/js/util/batch-tracking.js#L5),
[withQueues/process](../../../../../../kahuna/public/js/util/batch-tracking.js#L24-L45)).
`update` is PUT then `getSynced`, which polls the image until `matches` finds equal
edit data ([service.js](../../../../../../kahuna/public/js/edits/service.js#L46-L64),
[update](../../../../../../kahuna/public/js/edits/service.js#L157-L167)). The derived step
likewise posts then polls ([service.js](../../../../../../kahuna/public/js/edits/service.js#L174-L184)).
Each poll attempt occupies the shared 10-wide queue, then waits 500+10n ms outside
it, up to 100 tries ([async.js](../../../../../../kahuna/public/js/util/async.js#L55-L77)).

So a Kahuna Rights queue slot **is held through Rights polling**; the 10-wide poll
queue bounds simultaneous GETs, not slot release. The first draft's statement
that Kahuna decouples writes and observation was wrong. What differs is
**pipelining**: once an image's Rights match, its Rights slot passes to another
image while the derived POST and its polling run in a separate 30-wide queue.
That is consistent with the observed 44 combined writes against 30 Rights
PUTs. Kahuna's batch event follows `Promise.allSettled`, so rejected items only
reach the console ([batch-tracking.js](../../../../../../kahuna/public/js/util/batch-tracking.js#L47-L57));
its matching lacks Kupua's pre-derived fingerprint and grant checks. In the
two-tab overlap, the manual edit ran in another JS context with its own queues,
so it shared no client-side capacity with the batch.

**Crop.** A manual crop does not enter either queue: `saveCrop` claims a per-image
crop lock, posts and polls its own readback ([crop-save-store.ts](../../../../../src/stores/crop-save-store.ts#L66-L71),
[saveCrop](../../../../../src/stores/crop-save-store.ts#L94-L125)). Full-frame batches use
a separate queue instance ([main.tsx](../../../../../src/main.tsx#L86)), concurrency two, no
dispatch deadline and batch-level crop polling ([image-action-store.ts](../../../../../src/stores/image-action-store.ts#L45),
[execution](../../../../../src/stores/image-action-store.ts#L96-L150), [concurrency](../../../../../src/stores/image-action-store.ts#L142)). Kahuna posts a crop
and polls until created ([crop/controller.js](../../../../../../kahuna/public/js/crop/controller.js#L189-L203)).
By code, Rights dispatch should not delay crop admission; shared server or read
load is unmeasured. No Kahuna full-frame analogue was inspected.

**Upload.** Kupua transfers one file at a time and observes processing with one
serial observer and 2s retries for up to five minutes ([upload-jobs-store.ts](../../../../../src/stores/upload-jobs-store.ts#L150-L208),
[observer](../../../../../src/stores/upload-jobs-store.ts#L210-L275)); visible images start
follow-ups ([upload-jobs-store.ts](../../../../../src/stores/upload-jobs-store.ts#L238-L251)).
Kahuna starts all transfers concurrently and polls status through `apiPoll`
([manager.js](../../../../../../kahuna/public/js/upload/manager.js#L16-L55),
[fileUploader](../../../../../../kahuna/public/js/upload/manager.js#L106-L127)). This matches
R032/R035: Kupua storage acknowledgement was far slower at 300 files although
overall completion was faster in that run.

Kupua's signed transfer per file hashes the whole file, prepares, PUTs to storage
and posts `QUEUED`, with 15s bounds on non-storage requests and no automatic
retry ([upload-commands.ts](../../../../../src/lib/upload-commands.ts#L92-L158)). Kahuna
polls each job's status and then its image concurrently, and only then sends the
filename description if the read copy lacks one, with no server-side if-empty
condition ([upload-jobs.js](../../../../../../kahuna/public/js/upload/jobs/upload-jobs.js#L63-L115)).
That client-side check-then-replace is the mechanism behind R014's five lost
descriptions; Kupua's `if-empty` intent kept 100/100 in R012.

Filename follow-ups are not user singles. The store classifies an `"upload"`
single-target `if-empty` Description separately from user singles
([metadata-editor-store.ts](../../../../../src/stores/metadata-editor-store.ts#L235-L240)):
only user singles wake the pump and are admitted with an image/effect descriptor
([admit](../../../../../src/stores/metadata-editor-store.ts#L325)); upload singles are
eligible only for the experimental Rights-boundary loan after a settled nonfinal
group ([L507](../../../../../src/stores/metadata-editor-store.ts#L507),
[L377](../../../../../src/stores/metadata-editor-store.ts#L377)). A 100-target Rights group
has no nonfinal boundary, so both kinds wait for its dispatch, but with different
admission and priority semantics thereafter.

**Crop request.** [crop-request.ts](../../../../../src/lib/crop/crop-request.ts#L90-L102)
only builds the geometry body; transport, lock and polling are in
`crop-save-store.ts` as cited above.

**Coverage.** Read: the files and lines cited here; ledger records named in this
section, including R012, R013, R014 and R029 bodies; the requested diffs; plan,
teeth and deviations diffs; worklog entries for the 28 November series; AGENTS
crop row. **Not read:** Kahuna leases and full-frame paths, `lib/crop/*` beyond
the request builder, upload store internals beyond cited lines, all E2E specs and
Form/virtualizer source. AGENTS'
crop row still says crop does not send; `crop-save-store.ts` does. That is a
coordinator note, not changed here.

### 3. What existing evidence already answers

The 28 November series already captured, per arm, 100 per-image command starts,
Rights ACKs, ACK-to-matching-read distributions, command-start-to-derived-response
distributions and peak active starts (recorded per arm in the session worklog,
not yet in the table above). Median/p95 command start
to derived response was 1,271/3,981 and 1,260/3,561ms at cap 5;
2,217/3,991 and 1,764/3,914ms at cap 20; 2,305/3,904 and 2,520/5,555ms at cap 30.
The command-finish logpoint threw once and its execute-return replacement never
fired, so slot release was **not** traced; derived response is the closest
captured proxy. Do not retry the same logpoint without a positive control.

Upload records already answer: R012 (Kupua, concurrency three, before later caps)
was correct but manual acknowledgements took 2.3-4.8s versus R014 Kahuna's
0.3-0.5s, which lost five descriptions; R013 says not to run more upload-only
baselines; R029 shows an identical repeated arrow reuses its receipt at the
five-command cap. Those questions are not reopened here. Whether current code
changes R012's manual wait is unmeasured.

From the recorded last command start to observed completion, the residual was
4.7/3.2/4.6s at cap 5, 3.3/4.9s at cap 20 and 4.2/2.8s at cap 30 (arithmetic on
recorded values). That residual contains the last commands' own work plus
post-dispatch receipt observation; the split between them was not captured.
Cap-50 last start is unavailable because its start logpoint did not fire.

Supported: raising the command cap from 5 to 30 moved the last start from about
38s to 7-9s and completion from 41-44s to 11.3-11.5s; cap 50 reached
7.7-9.0s and cap 75 regressed locally. Kahuna completed in 6.18/8.30s batch-only
and 6.61s with a second-tab edit. **Hypotheses, not attributions:** (H1) the
remaining gap at cap 30-50 is mainly the post-dispatch residual, including
receipt-observation cadence; (H2) Kahuna's per-stage pipelining keeps more
images progressing at equal per-stage bounds. Medians from different runs are
not combined into a causal slot-occupancy calculation.

### 4. Strategies

| | A. Cap tuning | T. Tail tuning | P. Stage pipeline | B. Read-wait release | C. In-group manual lane |
| --- | --- | --- | --- | --- | --- |
| Change | Raise Rights single-intent cap; model unchanged | Let receipt observation read acknowledged items during dispatch, same predicates | Release the Rights command slot after its Rights match; derived POST in its own bounded stage, as Kahuna does | Release the write slot during Rights readback | Admit an independent single inside an active final group |
| Contracts retained | All current ones | Same matching and witness rules | Derived only after that image's Rights match, fingerprint and grant; same-image ordering | Same, but readback and derived become uncoupled from the slot | Same-image exclusion and halt propagation |
| Changes | Peak concurrent commands and reads | More reads while dispatching | Command result and final-group witness contract; combined peak up to both bounds | Stop, session halt, unknown and `not-sent` handling per image; stronger departure than Kahuna | Cross-intent ordering |
| Capacity | Peak writes = cap | More read requests, unmeasured | Up to two stage bounds of writes | Writes bounded; observers less bounded | Adds the manual's owning read, write and readback during the batch; peak increase unmeasured |
| Rejected when | Repeated matched runs show it slower than Kahuna, or its measured request counts, rates, errors or responsiveness are an unacceptable trade-off (a local peak above Kahuna's is examined, not disqualifying) | Tail does not shrink by most of its measured size | Not faster than A at equal observed combined-write peak | P suffices or any control fails | The measured input-to-manual-PUT interval already meets the relevant supported-workflow comparison |

The first draft's "split write and observation" is **B**: it is stronger than
Kahuna, not an analogue. Current code can already release a final group before
observation when witnesses exist; a full per-image observed barrier would be a
stronger proposal with its own trade-off, not an unchanged invariant.

Not reopened without new evidence: ACK release without observation
([rejected probe](#rejected-acknowledgement-release-probe-19-november)), 25-image
groups, the extra 500ms read, the fresh-keys map, backend changes and durable
sessions.

### 5. Ordered program

Common controls: local stack and the exact verified 100-image cohort; local-only
fetch guard; independent final reads of every Rights, derived and checked
unrelated effective field; record 401/419, unknown outcomes and no replay; report
synthetic timing, browser request intervals and server-log spans separately. No
raw IDs, cookies, tokens, signed URLs or emails retained. Routine local arms
continue without per-arm approval once live local work is authorized; formal perf
campaigns remain operator-run. Escalate only an observed trade-off.

1. **Same-session parity bracket with tail decomposition.** Remaining questions
   only: is Kupua at cap 30 or 50 at least as fast as Kahuna on the same
   100-image Rights workload with equivalent completion semantics (all Rights and
   derived values verified, Kahuna's acknowledged-only items counted as such), and
   is any gap dispatch span or post-dispatch tail? Cap-5/20 arms are not rerun.
   Order K/A30/A50/K/A50/A30/K, same guard on both apps. Cap witness: overlapping
   Rights PUT intervals from the network record, independent of logpoints. Any
   in-page timing point must fire in a pre-run positive control or is replaced by
   a network or store-snapshot timestamp. Per image: PUT, ACK, matching read,
   derived response and receipt-observed time; Kahuna stages as in its trace.
   *Uncertainty:* enough repeats per arm to show whether the difference exceeds
   within-arm spread; overlapping ranges alone do not show parity. If spread
   cannot separate them, report unresolved rather than adopting. *Branches:*
   supported parity at A30 or A50 makes A the tuning candidate, with its counts,
   rates, spans, errors and responsiveness compared against Kahuna's; a higher
   local peak is a recorded trade-off, escalated only if judged unacceptable.
   Otherwise step 2 tests T when the last-derived-to-observed residual is at
   least the gap, else P. Local results are not production capacity.
2. **One discriminating counterfactual** (temporary uncommitted prototype,
   ABBA against A at the same cap). T predicts a shorter residual without a
   longer dispatch span; P predicts faster completion at equal observed combined
   peak. Each fails if its prediction fails. Consider B only if P is limited by
   Rights-read occupancy. In the same session: Stop mid-batch, a local read
   failure, session halt after ACK (derived not sent, `reloadRequired`, no
   replay) and a same-image edit waiting for its command.
3. **Manual and upload turn.** Same outside-image Description driver, input
   after five ACKs as before. By code, manual start should follow dispatch end;
  if so and the input-to-PUT interval meets the relevant supported-workflow
  comparison, reject C. If it starts
   later, inspect the witness path before considering C. Repeat the combined
   130-target filename workload once to confirm the nonfinal lend still helps.
   A single-tab Kahuna manual run is justified only if Kupua remains slower than
   the two-tab witness; the two-tab run does not prove equal single-tab UX.
   Filename singles are checked separately from user singles, since their
   admission differs.
4. **Cross-family regression where code changes.** Cap affects every
   single-intent multi-target metadata field ([store](../../../../../src/stores/metadata-editor-store.ts#L446)).
   If the candidate is not Rights-only, repeat the Kupua side of the R036
   two-arrow workload once and reuse Kahuna R034. Labels/Library only if shared
   code changes.
5. **Crop and navigation.** One manual crop during the candidate batch versus
   idle, because crop shares server/read load but not the queue. Navigation uses
   the [26 November protocol](#client-batch-progress-and-browsing-26-november)
   with active work; physical input and the 500-file human retest are
   operator-run.
6. **Capacity record.** Report command, HTTP write and read counts, rates,
   peaks, spans, errors and responsiveness beside the local Kahuna capture. A
   single local peak is not a capacity limit; being above or below it does not
   show production equivalence, since request types, stage overlap and timing
   differ. Escalate an observed unacceptable trade-off, not a number comparison. Shared-service acceptance is a
   separate decision and does not automatically require shared-system tests.

### 6. First step, exclusions and tests

First: step 1. It extends existing results instead of repeating cap-5/20
baselines or the captured start-to-derived and ACK-to-match distributions. It
adds only the matched Kahuna comparison, the post-dispatch residual and the
cap-50 start-to-tail span that the 28 November series lacked.

Excluded: direct-ES/media-api navigation comparisons, cross-client correctness,
production capacity, physical input. Remaining gaps: Kahuna single-tab manual
overlap; crop latency in either app; Kahuna full-frame and leases paths;
current-code manual wait during upload versus R012; Kupua 300-file transfer
remains a separate upload question.

Likely affected tests: [batch-execution.test.ts](../../../../../src/lib/batch-execution.test.ts),
[metadata-edit-execution.test.ts](../../../../../src/lib/metadata-edit-execution.test.ts),
[grid-commands.test.ts](../../../../../src/lib/grid-commands.test.ts), metadata-editor-store
queue/loan tests and [MultiImageMetadata.test.tsx](../../../../../src/components/MultiImageMetadata.test.tsx).
Any product change requires full units and E2E.

## Client batch progress and browsing, 26 November

**Receipt work, not database traffic.** The same store fixture submitted 5,000 eligible IDs to each of Library, Photoshoot and Byline. Before the scalar fix, 6,250 Byline progress publications exposed 15,312,500 completed-prefix item slots cumulatively; the largest active snapshot contained 5,000 rows. Afterward, all three actions exposed zero completed-prefix slots, at most 100 active rows and 4,900 prior confirmations at the last group. Each finished with all 5,000 observed outcomes in order. This counts consumer-visible rows in these executions, not retained heap, wall time or distinct images. The expensive-size control is opt-in (`KUPUA_RECEIPT_SCALE=1` with the `accounts for every grouped target` unit filter); routine coverage uses 201 IDs. Scalar presentation changed, not whole-group admission or the ordering of writes. List and rights editors that need per-image pending or derived outcomes do not use this scalar shortcut.

**Mounted scan controls.** With the last member of a 200-image Form batch, two displayed arrows previously read 400 target IDs to show the peer count; after reusing the provider's membership guarantee they read zero and still showed 199 peers. With Detail showing the last member, ten unrelated editor updates formerly read 2,000 target IDs and 2,000 active receipt items; both counts went to zero after the initial membership check. This does not eliminate initial membership admission or finished-issue processing, and is not a frame measurement.

**Manual save queue, private loopback.** Three runs per bulk action. Median milliseconds from submitting a changed manual Credit value, not physical click or paint. Outside = unselected image, submitted after the first successful bulk PUT. Late = last selected image, submitted after 151 acknowledgements. Receipt visibility required matching revisioned fixture readback.

| Bulk action | Manual submission | Saving began | Manual PUT began | HTTP ACK | Observed |
| --- | --- | ---: | ---: | ---: | ---: |
| Library | Idle | 1 | 15 | 16 | 20 |
| Library | Early outside | 1,170 | 1,192 | 1,194 | 1,198 |
| Library | Late member | 462 | 484 | 488 | 998 |
| Photoshoot | Idle | 1 | 16 | 19 | 24 |
| Photoshoot | Early outside | 1,140 | 1,169 | 1,172 | 1,175 |
| Photoshoot | Late member | 306 | 334 | 336 | 846 |

Each run recorded 204 successful PUTs (idle, 201 bulk, outside, late) and independently verified all 203 fixture images. Idle-to-observed ranged 20-25 ms; early outside under load was 1,148-1,219 ms. The late recipient also had the outside save ahead of it. Earlier invalid fixtures with refusal or stale revisions were excluded. This measures a client FIFO delay, not AWS latency. Keep scheduling unchanged on this evidence: a candidate allowing an unrelated scalar save through needs a matched comparison of manual **and bulk** completion, same-image exclusion, stop/session failure and fairness before adoption.

**Matched editing-enabled browsing.** Private loopback production builds, reference `f23f53404` versus the combined dirty candidate at HEAD `34e1e97fd`, before the scalar receipt repair. SHA-256 fingerprints of built assets: reference `e358f988a2bdac78cddc21d541162ebfc677ea5c29b114701d8bb9731556865f`, candidate `4f930401f4afbcd6044b6ec06e9e809b51f7b7815e2ae9d6da7d2e773622ee03`. Within each mode: ABBA ABBA, four runs per arm, warm three-image fixture, editing enabled/editor closed, Library badges, Labels and Collections present, Chromium 151, 1600 x 900 DPR 1. Programmatic forward to 6,000 px and back to zero in six seconds; all trials reached both endpoints, with identical request deltas (200 generated rows, one page read, one search read, zero mget).

| Mode | Renderer task time, median (before / after) | Script | Layout | Style recalculation | Frame interval p99 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Grid | 868 / 943 ms | 230 / 225 ms | 15.5 / 18.5 ms | 71 / 76 ms | 9.30 / 9.30 ms |
| Table | 3,405.5 / 3,865.5 ms | 928 / 998 ms | 206 / 234 ms | 256 / 305 ms | 9.30 / 9.35 ms |

Grid task-time ranges overlapped. Table ranges did not: 3,374-3,511 ms before versus 3,774-3,926 ms after. This **13.5% increase in Table renderer work** warrants isolating the responsible change; it is not proof of visibly worse scrolling or evidence against a specific control. Neither Table arm had a sampled frame gap over 25 ms. Grid had one reference interval over 50 ms. Programmatic scroll, warmed synthetic media and animation callbacks are not native input or presented-frame evidence. No canonical perf campaign or shared-system measurement was run.

## Manual scalar priority: matched decision, 26 November

Follow-up to the FIFO measurement above. Twelve accepted serial Chromium 151 loopback runs, three matched pairs per family, alternating arm order. Same dirty checkout and revisioned fixture in both arms; the control disabled only the new group-boundary loan. In each run an outside Credit save was submitted after the first bulk ACK and a last-selected Credit save after ACK 151. Medians below are milliseconds from editor submission, not physical click or paint. Bulk finish is measured from bulk submission.

| Parent / manual source | Outside PUT start, FIFO / loan | Outside observed, FIFO / loan | All 201 bulk observed, FIFO / loan |
| --- | ---: | ---: | ---: |
| Library / Details commit | 1,148 / 556 | 1,153 / 562 | 1,225 / 1,239 |
| Photoshoot / flushed Form draft | 1,133 / 547 | 1,138 / 551 | 1,205 / 1,221 |

Across pairs, the outside edit became observable 572-601 ms earlier; bulk finished 4-42 ms later. Outside dispatch followed 100 rather than 201 bulk ACKs; the last selected recipient still waited for all 201. The next group started after the borrowed save was observed. Each run made 204 successful PUTs and independently verified all 203 images including unrelated field preservation. Grouped reads rose from 15 to 16; singleton GET counts were unchanged. One preliminary run rejected an invalid driver assumption about within-group start order and was excluded. This measures connected browser behavior on a fixture, not production latency or backend rights propagation. Keep the narrow loan; do not infer priority for membership edits, derived rights or automatic follow-ups.

**Scale follow-up, 1,001 Library images.** Two private loopback pairs in FIFO/lending then lending/FIFO order. Same connected Chromium editor, same fixture semantics as the 201-target trial; only the loan was disabled in the control. Early outside Credit submitted at bulk ACK 1; late selected Credit at ACK 951. Times below are submission-to-observed in milliseconds, not paint or production latency.

| Pair | Outside Credit FIFO / lending | All bulk observed FIFO / lending |
| --- | ---: | ---: |
| 1 | 5,793 / 611 | 5,891 / 5,872 |
| 2 | 5,733 / 615 | 5,804 / 5,859 |

Outside dispatch followed 1,001 vs 100 bulk ACKs; the late selected recipient waited for all 1,001 in both arms. Each run made 1,004 successful PUTs (including idle and late controls), peaked at three simultaneous PUTs, and independently verified the initial and final state of all 1,003 images. Grouped reads: 43 FIFO vs 44 lending. An initial run with a misclassified grouped read was excluded. No consistent bulk completion penalty or benefit across the two pairs. No Kahuna trial.

## Manual label during Library, 26 November

Two matched pairs (FIFO/lending, then lending/FIFO), fresh Chromium contexts and private loopback fixtures. The connected native label editor submitted `prepareLabels` on an unselected image immediately after the first successful PUT of a 201-image Library action. Reference disabled only the shared waiter's group-boundary handoff; both arms used a fixture read adapter and 5 ms server-side write delay. Times are medians in ms **from label submission**, not click, paint or production latency.

| Event | FIFO | Lending |
| --- | ---: | ---: |
| First label POST | 1,043.9 | 513.6 |
| Label HTTP acknowledgement | 1,051.8 | 522.5 |
| Label observed | 1,054.2 | 525.6 |
| All Library edits observed | 1,040.5 | 1,060.5 |

The label POST followed 100 bulk acknowledgements rather than 201. Group two's preflight started after the label was observed in both lending runs. Every trial independently verified all 201 archive flags, both existing and new labels on the outside image, and unrelated Credit on all 202 images. No extra writes or reads: 201 archive PUTs, one label POST, nine grouped reads, unchanged singleton reads, and peak three concurrent mutations in both arms. This witnesses one newly eligible non-scalar workflow, not identical gains for every family. Unit controls separately exercise the reverse owner direction, head ordering, conflict vetoes, Stop, disposal and session expiry. No backend, cross-tab or Table changes.

## Local collection membership pressure, 24 November

**Subsequent UI verification:** a 504-image selection in local Vite added the same fixture membership through Details, then removed it. Grouped media-api reads verified all 504 transitions in each direction and the selection was unchanged. This confirms the multi-group UI path separately from the timed command trials below; it is not a rate measurement.

One authenticated HTTPS Vite tab, throwaway local Grid, distinct images, five concurrent per-image command executions, no intentional start delay. The browser invoked the real gated command executor, not selection UI or a simulated service. Each collection command read the full image and owning memberships, then followed its advertised action. Grouped media-api mget reads checked all target IDs after dispatch. A 200-ID browser workload is not an increase in the shared scheduler's per-group limits. No direct ES, TEST or external publication.

| Workload | Images | Command completion, add / remove or restore | All observed, add / remove or restore |
| --- | ---: | --- | --- |
| Metadata-editor label | 100 | 1.92 / 2.24 s | 3.09 / 3.70 s |
| Collection A | 100 | 2.68 / 3.09 s | 3.88 / 4.40 s |
| Sibling collection B | 100 | 2.69 / 3.05 s | 3.86 / 5.08 s |
| Metadata-editor label | 200 | 3.93 / 3.53 s | 5.43 / 6.40 s |
| Collection, completed pair | 200 | 5.43 / 5.87 s | 7.05 / 7.53 s |
| Ordinary scalar override | 200 | 4.67 / 4.57 s | 6.48 / 7.07 s |

The two-path order was add A, add B, remove A, remove B. All 100 images retained B after removing A. An identical one-image add returned unchanged. The first 200-image collection add **did not complete**: dispatch stopped at 144 acknowledged and one unknown. No automatic replay. Later owning and projected reads agreed on 144 memberships across all 200 images. Deliberate cleanup acknowledged 144 removals, skipped 56 absent memberships, and confirmed 200 clean. No causal HTTP status was recovered. During the later successful 200-image pair all 400 membership writes returned 200; expected first-record GET 404s were not mutation errors. Final checks verified all 200 complete scalar override objects against their originals, zero owning memberships, empty projected memberships and absence of the trial label. Two empty fixture paths remain for UI testing.

**Decision:** no collection-specific numeric limit on this evidence. Use ordinary shared pacing and do not retry uncertain appends. Collections were slower than labels, but only modestly slower than ordinary metadata on this cohort. This is a local functional pressure trial, not a measured AWS capacity, multi-user, large per-image list, sustained traffic, or end-to-end selection UI guarantee. GRID-011's concurrent list-replacement race remains separate. The final stricter tree/404 checks were verified with one fresh add/remove, not another timed campaign.

## Executive Summary (20 November)

| Question | Headline result | Limit |
|---|---|---|
| 100 captioned uploads, no presets | R042 Kupua **28.048s** all available vs R038 **35.077s** and Kahuna R031 **29.601s**. First ready lead **3.646s** vs R038 **4.417s**. All 100 captions verified; **100 owning-metadata reads removed**, no writes. | One local comparison. The full timing gain is not attributable to the removed reads alone. No top jump observed in R042; earlier runs did see one. |
| 300 captioned uploads | Kupua **142.609s** vs Kahuna **151.381s** to all jobs complete; both correct. | Kupua had a leading-row display defect in that run. Not a scale ceiling or a clean UI win. |
| Settled batch editing and labels | Same 300-image batch, Credit/Byline acknowledgement: Kupua **11.018/21.557s** vs Kahuna **19.864/30.539s**; both final states verified. At 100 selected Labels: Kupua **2.173s ACK / 2.863s observed** vs Kahuna **2.15s / 2.70s**. | Kupua excludes the source from arrow writes; visibility mechanisms and label cohorts differ. Label removal not measured. No cross-user guarantee. |
| Editing during upload | Kupua preserved all intended values; Kahuna acknowledged faster but lost five descriptions. | Different target membership and timings; not permission to excuse slower unrelated workflows. |
| Experiments not retained | Parallel transfers, queued-request overlap and two observers did not earn their complexity or read cost in full availability. | Storage acknowledgement and first-check latency are not usable completion. |
| Pre-commit checks | Build and **3,960 units with four workers** passed. Full E2E **596/598**; U5 passed, and both density failures passed unchanged in isolation. | Default-worker startup timeout recurred; causes unestablished. No clean full browser gate. Upload messaging and review remain open. |

Use the [plan](2026-12-19-editing-performance-work-plan.md) for workload definitions, reset and
measurement rules. This is the cumulative sanitized record across sessions, not a
new runner or a promise that all operation families are implemented.

## Current Decisions and Open Questions

**24 November: manual Details Credit during a 300-image Search Title edit.** Local Vite, same ordered selection and three recipient positions before and after; one run per case and revision. Times in seconds, before/after. Manual times start at Commit, bulk times at bulk Commit. Visible means a matching image in the app's search readback, not paint.

| Recipient | Bulk ACKs at manual Commit | Bulk ACKs at manual PUT | Manual PUT / ACK / visible (before; after) | Last bulk ACK / all visible (before; after) | App bulk-read requests / IDs (before; after) |
| --- | --- | --- | --- | --- | --- |
| Outside | 11 / 10 | 300 / 100 | 8.655 / 8.681 / 9.216; 3.413 / 3.442 / 4.001 | 9.333 / 10.045; 10.616 / 12.178 | 17 / 733; 20 / 806 |
| First recipient | 100 / 100 | 300 / 100 | 5.785 / 5.810 / 7.355; 0.378 / 0.406 / 1.432 | 8.830 / 10.375; 11.383 / 12.525 | 19 / 767; 19 / 774 |
| Late recipient (281st) | 10 / 11 | 300 / 300 | 8.220 / 8.245 / 9.816; 8.896 / 8.920 / 10.507 | 8.854 / 9.526; 9.512 / 10.207 | 18 / 735; 19 / 767 |

All six runs sent 301 PUTs, peaked at five simultaneous PUTs and independently verified both intended fields across the same 301 images. No latency or fleet-capacity guarantee: eligible manual visibility improved by 5.2 and 5.9 seconds, while all-bulk visibility finished about 2.1 seconds later in both lending runs; the no-loan control was 0.68 seconds later too. Read counts exclude independent verification; overlapping IDs count again on each read. The candidate waits for the borrowed Details readback before resuming; existing Form release rules are unchanged.

**23 November: receipt history, settlement and Upload persistence (local checks).**

| Question | Result | Interpretation |
|---|---|---|
| Does prior history make new submissions costlier? | With dispatch held, 100 new-revision submissions to one image took 2.47 ms with no prior settled saves, 4.50 ms with 500, and 32.55 ms with 5,000. Each history grew by 100. | Single Node observations of the metadata store, not browser latency or heap measurements. Do not evict unresolved receipts on this evidence. |
| Did settlement copy millions of receipts? | At 10,000 targets the old append expression would copy 49,995,000 earlier item references. At 499 targets a counting iterator measured 124,251 earlier references copied before the fix and zero after, with the same output order. | **Fixed for the private settlement accumulator.** These were browser-memory copies, not Grid reads. Progress snapshots still copy prefixes; no end-to-end speedup was measured. |
| Does every follow-up update need a descriptor write? | The jobs test counted two writes when only progress wording changed, versus one after the fix. Going from pending to uncertain also retains the same recovery marker. | Presentation-only updates skip membership rebuilding and persistence if the last write succeeded. Changed recovery facts still persist, and a prior storage failure can retry on a changed report. No frame-time claim. |

**22 November: post-review verification.** The production and hosted builds,
E2E typecheck and all 4,010 unit/component tests passed. The full synthetic
E2E wrapper then passed all 599 tests in 10.6 minutes. These checks cover the
reviewed Rights, save-feedback and Upload Form changes; they do not replace
the pending operator retest of focus, card position and flicker during a fresh
500-file upload. The local performance trials below predate the final review fixes.

**22 November: bounded fairness candidate and matched local recipient trial.**
On the same settled 500-image cohort, second recipient visible before typing,
the previous pump took 11.897s from individual enqueue to PUT (13.091s in an
earlier run). With a borrowed turn at a settled group boundary, the individual
PUT started after 200 peer starts, 1.240s after enqueue. Last key to enqueue
601ms, PUT to HTTP 200 44ms, acknowledgement to observed receipt 1019ms.
13/13 keyboard inputs overlapped peer dispatch with no read-only keys, wrong
target, focus loss or sampled viewport/field displacement. All 499 distinct
peer PUTs acknowledged with at most five PUTs in flight; the application
reported 499 observed, and an independent recipient read confirmed both fields.
Last peer start 16.490s versus 17.406s before; final peer ACK 16.535s, finished
receipt verified by 17.197s. One local comparison, not a throughput guarantee.
One input-to-frame callback reached 230ms; this is not queue wait. A synthetic
browser-store scheduling probe timed out and is not evidence. The owning
deterministic test failed before the repair on command order. It covers early
and late peers, delayed single readback, an existing shared waiter and borrower
session rejection with explicit unsent remainder. No speed knobs changed.

**22 November: attribution of long frames.** In an idle six-card Vite dev Form,
two page-only reads of 200 images had 21/13ms maximum frame gaps. Passive search
with one results publication had 158/243ms. The marked replay trace showed a
383ms instrumented task with React development task/JSX and Form render stacks;
trace overhead and nested stacks preclude exclusive production cost claims.
With peer arrays allocated only on click, a clean native-debug-task replay
gave 174/177ms. Suppressing console.createTask before dev startup gave
112/115ms, and restoring it reproduced the larger delays. This was diagnostic
only. Shallow memoization of scalar metadata fields reduced a subsequent
native-hook replay to 135/139ms; 10/11ms for raw reads. These are short
comparisons, not isolated per-component CPU savings. A marked live trace caught
a 205ms ingestion gap, but aggregate extraction failed on trace size; the raw
file was removed and no CPU attribution from that trace is claimed.

Two fresh 500-file local ingestion runs used verified comment-only cohorts,
the same two typing bursts and default filename sort. With final code in Vite
dev: 43/43 inputs, exact canonical Description, two pending transitions, no
read-only keys or measured focus/style/position regression. During typing,
median/max input-to-frame callback 3/18ms and largest sampled rAF gap 349.4ms.
A longer capped 20,000-frame sample gave p99 113ms, max 403.3ms (included the
short trace window). With production React in an isolated same-origin frame,
the compiled laptop client used the real local API/loader/edits and canonical
media, the same app entry, site settings and Form styling. All 43 inputs and
both pending transitions were verified again; median/max input-to-frame 3/9ms,
largest gap during typing 31ms. Longer capped 20,000-frame sample: p99 16.8ms,
max 32.8ms, no interval above 50ms. Both batches completed and retained 500/500.
Separately, a production diagnostic passive replay on the settled cohort had
15/20ms publication gaps and 11/13ms page-only gaps. The diagnostic frame and
local API mode are not a hosted deployment or physical-paint measurement;
these runs distinguish renderer/build effects without proving a universal bound.

**22 November: settled recipient scroll control and visible-recipient repeat.**
With no batch operation, focus with preventScroll left the second Description
1488px below the region top at offset zero (919px viewport). One browser key
brought it to 892px, exactly 596px of container scroll, without detachment. The
test character was removed and the original Description independently verified.
This reproduces the prior scripted-focus displacement without any batch writes;
it does not explain earlier operator-reported jumps while editing visible cards.

In a second settled 499-peer Credit action the recipient was deliberately brought
into view (442px) before measuring. All 16 keyboard inputs overlapped dispatch;
the original field stayed focused with zero sampled field or scroll displacement,
no read-only keydowns, and exact final Description and Credit on fresh readback.
499 distinct peer writes acknowledged, not 499 independent readbacks. Median/max
input-to-frame callback 4.3/8.8ms. Seven long tasks were observed across the action,
maximum 250ms. The recipient's peer write acknowledged 570ms after click; its
Description enqueued at 5581ms and dispatched at 17478ms (11.897s queue-to-PUT),
72ms after the last peer dispatch. HTTP 200 followed in 30ms, observed receipt
1027ms later. The pump releases dispatch only in the final group or at completion;
this is not network latency, nor authorization for a new scheduling policy.

**22 November: post-CSS live visual acceptance.** Fresh tab/cohort, 491 active
when binding the first submitted filename. Two pending-grant transitions, 36
keyboard inputs, two writes and matching final readback with 415 still active.
No measured position, focus, rights-arrow, reason order, empty-Credit red border
or Taken background artwork/position change. This is a DOM/style observation,
not paint certification. Median/max input-to-frame callback 3/32.1ms; maximum
sampled frame gap 275.9ms. All 500 ultimately completed and were retained in the
tab's batch descriptor, with no pending follow-ups or persistence issue. Targeted
Chromium separately opened the native datetime picker by clicking the painted icon.

During a separate 77s instrumented ingestion window there were 95 combined
searchAfter completions and 2316 batch sessionStorage writes (1.062s total
inside native setItem, maximum 3ms; excludes validation and serialization).
The five longest retained script spans (178-189ms) had at most 1ms of storage
calls and about 1ms of forced layout each. Chromium identified a promise
continuation at readJson's res.json().catch(...) call, not exclusive JSON-parse
CPU time. A scoped first-iteration observer on ten search-after response arrays
of 200 images measured at most 1ms per decode walk. The iterator wrapper can
change callback attribution: these are bounded controls, not a full CPU profile
or a finding that all downstream work is cheap. No pacing/cache changes selected.

**22 November: agent-driven local MCP run after the typing repair.** A separate
tab with verified runtime fixes and empty batch history submitted 500 matched
JPEGs. The first filename was focused with 489 active. 57 MCP keydowns and two
separately timed insertText commands (450 and 448 active in the pending-grant
state) produced 59 inputs; a fresh read matched the entire expected Description.
No tracked scroll displacement, read-only keydown or focus loss. Median/max
input-to-frame callback 4/31.4ms, maximum sampled frame gap 191.5ms. On the
second filename after deliberate scrolling, 29 keys produced 29 inputs, no
blur or scroll change, and the exact value was confirmed with 317 still active.
These were driven browser interactions, not a human responsiveness rating.
The operator saw empty Credit lose its red border and Taken's calendar flicker;
the first observer measured neither the Credit border nor calendar pixels.
The existing U5 fixture reproduced the red-to-gray transition before the CSS
repair and checked consistent red and calendar artwork afterward.

After all 500 completed and follow-ups settled, one confirmed source Credit
was applied to 499 peers. All 23 recipient Description inputs overlapped peer
dispatch, with no read-only keys, wrong target or blur. All 499 distinct peer
PUTs got successful HTTP responses; only the recipient's final Credit and
Description were independently read back. Last input to enqueue 600ms;
enqueue to PUT 13.091s; PUT to HTTP 200 27ms; response to observed receipt
522ms. Median/max input-to-frame callback 3.8/318.1ms. Container offset changed
by up to 596px after scripted focus; sampled field position on resize changed
by up to 18px. Cause and visual impact of that movement were not established.

**22 November: verified resident-slot repair, human 500-file ingestion.** The
running Form store was checked after reload. No reported jump, sampled region
movement, or target detachment. The operator still reported flicker and typing
blocks. The recorder counted 209 keydowns, 101 trusted inputs, and 20 keydowns
while the original Description was read-only; these counts do not measure lost
characters. One retained interval began after HTTP 200 but before canonical
observation, with focus, body identity and raw edit link intact, while effective
and pending grants were both false. The recorder did not identify every internal
read sequence or measure changes to neighboring controls in this trial.

The mounted held-response fixture reproduced the read-only transition when a
membership response followed dispatch and a newer, not-yet-matching confirmation
read retained the same edit link without publishing a body. The repaired local
draft check recognizes the newer authority read; the fixture also covers disabled
dispatch, remount/resumption and an unpublished permission withdrawal. No matched
human retest of this latest typing repair. The concurrent history-saving warning
was separately verified as the tab's local batch descriptor budget, not evidence
of credential expiry.

The U5 synthetic Chromium save journey now holds the fixture PUT, delivers a
later matching permission read ahead of publication of an earlier body, and
requires the mounted Description to show pending grant with its arrow disabled.
Browser keystrokes sent to the focused field extended its draft; after release,
the fixture backend contained the complete value. This isolates keyboard and
save behavior, not live ingestion load or timing after HTTP acknowledgement.

**22 November: post-repair human ingestion failed.** The operator reported
flicker, a large visible jump and loss of focus. Binding began with 486 of 500
attempts active. All five recorded text inputs went to the original Description.
Two sampled intervals had raw grant present but editable and pending-grant both
false; the still-focused field was read-only. Later the field emitted focusout,
then the virtualizer requested offset zero at zero, then the original input was
sampled detached (53ms after focusout). The recorder stopped on detachment with
no observed change to that region's scrollTop. This does not exclude a visible
content replacement or later movement; cause and later input destination are
unknown. No reload took place during the upload. The settled resident position
of the image identified by the last tracked Description receipt was zero; its
position during detachment is unknown. A focused synthetic early-batch growth
control (two to 22 members) passed without a product change. Membership growth
alone in that fixture did not reproduce this failure.

**21 November: matched 500-file local Form retest after draft retention.** All
500 completed; at closeout there were no active attempts or pending follow-ups.
The operator typed slowly across autosaves and at normal pace, and reported no
large or small jump. From binding to freeze the one-field recorder saw 386
scroll requests, no change in the tracked region's scroll offset, no sampled
target loss and 355 trusted text inputs, all on the original field. Six keydowns
on that field occurred while read-only; key contents were not retained, so
lost characters cannot be inferred. At least 52 retained input samples overlapped
sampled active ingestion. The last 256 input-to-next-frame callback delays had
a median of 2ms; the whole capture maximum was 65ms, with a separate maximum
frame gap of 218ms. These are instrumented callback timings, not paint latency.
The prior 631px jump did not recur and remains unattributed.

There were 34 tracked image-metadata PUT starts and 34 HTTP responses. For the
last Description receipt, last input to enqueue was 602ms, enqueue to PUT 50ms,
PUT to HTTP 200 55ms, and response to observed receipt 545ms. Ingestion was
already settled for this example. This was not the 499-recipient arrow workload.

The operator repeatedly saw the missing-credit and no-rights reasons swap order
after typing paused; the Usage Rights arrow, date-picker icon and field borders
disappeared. Those controls and reason order were not instrumented. The rolling
event detail does not establish their timing relative to the six read-only
keydowns, or that focus was lost during those changes. The existing held-read
fixture has one reason and exercises the focused Description, not those sibling
controls. No write-authority change follows from this observation.

**Settled single-card control, same batch.** With 500 complete and no pending
follow-ups, a one-character Description append and its exact restoration each
reached an observed receipt. A targeted fresh read confirmed the original
Description afterward. A card-scoped DOM observer saw no change in the order
of the two reasons (credit then rights), rights-arrow presence, Description
focus/read-only state, date input read-only state, or either input's computed
border colour. This checks DOM/style state, not painted native calendar-icon
pixels. No batch arrow was used. Settled autosave alone did not reproduce the
reported ingestion flicker in these two saves.

**21 November: typing during local 500-file ingestion.** On a foreground MCP Chrome
Form, the operator began typing with 13 attempts complete and 35 active. A bounded
observer tracked the original Description, its image identity, focus, native input,
scroll offset, card position and field offset. About three seconds after focus,
the still-focused input became read-only, its border transparent and its arrow
disabled. While the input was attached, a 899px viewport shift was accounted for
by container scrolling, not movement of the card in the list or the field in the
card. Later a blur was followed by a sampled detached input. None of eight recorded
text-input events targeted another image. Capture stopped during ingestion; the
operator subsequently reported completion with two errors. No failure causes inferred.

In the existing Chromium arrival fixture, starting a membership refresh *before*
entering the Description reproduced a shift from 100px to 1,226px below the viewport
top without losing DOM identity. Sampling the active Form target and position before
publishing the first page preserved the 100px position, caret and composition. A held
autosave alone allowed continued typing and saved the final value. Neither fixture
establishes that every live focus loss is fixed or explains which freshness/authority
check withheld editing. No matched post-fix 500-file trial or latency claim.

**Subsequent 500-file local MCP trial, same evening.** With the first-page placement
repair loaded, the operator focused Description with 27 complete and 45 active.
All 500 later completed. For the focused ID, all 434 sampled data-source results
advertised edits (calls can be nested; this is not a network-request count).
At the first read-only transition the mounted body was current, both attached and
shared overlays granted edits, but the command fence selected the unavailable
authority sentinel. There were 15 read-only transitions, 11 keydowns while read-only,
32 trusted input events and none on a different image. Unlike the earlier capture,
there was no sampled detachment or blur. The largest sampled displacement was 631px
of scrolling with stable card and field offsets; the longest sampled frame gap was
220ms. These are instrumented observations, not attribution of every stall.

A mounted fixture reproduced read-only on a parent rerender before readback, even
when an old granted response alone did not reproduce it. Form now separates the
active local draft from dispatch during that interval, preserving server validity
wording. A fresh grant can resume an unsent revision after remount; a withdrawn
grant keeps the draft read-only. Notice order was not recorded live. This repair
has not yet had a matched live rerun and does not establish the source of the
remaining viewport movement. Fresh ExifTool-comment copies of three existing local
cohorts were prepared for retest; no new upload was submitted during preparation.

**Acceptance clarification, 19 November:** Kupua must match or beat correct Kahuna
operation at shared supported scales, allowing only tiny differences. Slower is
permitted only where Kahuna is proven to lose data at that speed or cannot operate
at that scale; neither exception transfers to other workloads. This supersedes earlier
"provisionally adequate/ballpark" verdicts, not their measurements. Recent U0 and S1
results are summarized above. The operator's roughly300-versus5000 selection-scale observation
is context, not a measured threshold or permission to lift existing action limits.

| Decision/question | Current status | Evidence / next discriminating check |
|---|---|---|
| U1 automatic-description upload speed | Local ballpark criterion met for now; stop repeating unchanged Kahuna baselines | R007/R008, with R002/R003 context; not production capacity proof |
| A final common policy | Not selected for rollout; local candidate retains guarded source evidence, eight connected Label commands and five for a captured bulk ordinary-metadata save | Latest 3,960 units/117 files with four workers and build pass; latest full browser 596/598 and both isolated passes are not a clean full gate. See summary above. |
| U2 concurrent editing during uploads | R023 preserved all values on the guarded candidate; slower manual acknowledgements than R014, which lost five descriptions | Workload-specific correctness evidence only. Target membership and workload conditions differ; no excuse for the 100-file U0 gap. |
| Natural-cadence typing (M1) | R017 passes bounded resumed-typing correctness and immediate blur submission |21native character insertions/21trusted input events, resume during autosave; debounce602ms, final blur ACK131ms/observed1758ms. Scripted cadence, not physical keyboard certification |
| No-auto uploads (U0) | R042 beats valid R031 at 100 in one local comparison; attribution and repeatability not established | R042 28.048s vs R038 35.077s and Kahuna R031 29.601s. R042 removed 100 owning-metadata GETs; all captions correct. R032/R035: 142.609s vs 151.381s at 300, both correct; R032 had a separate leading-row display defect. |
| Selected-label editing (S1) | R026 closes most of the measured 100-image add gap; retain eight as local candidate, not general parity | 2.173s ACK/2.863s observed versus Kahuna R011 2.15/2.70s; both correct. Single local result, different Kahuna cohort; removal not rerun |
| Ordinary selected metadata (S2) | R027 bulk Credit faster at both measured boundaries; paths differ | Kupua 2.986s ACK/4.053s observed; Kahuna R019 3.277s/12.841s after Upload arrow, 101 writes including source blur. Both correct; no blanket parity claim |
| Settled Upload arrows | R029 repeated identical click produced one receipt; R036 same-target 300-image Credit/Byline comparison favored Kupua | R036 ACK 11.018/21.557s vs R034 Kahuna 19.864/30.539s; both correct. Confirmation mechanisms differ; not ingestion overlap or general fairness proof. |
| Collections / lifecycle operations | Contract/feature-gated, not performance-tested | Separate C1/C2/C3 and D1/D2 after the owning capability decisions |
| Shared deployment | NOT established by local tests | Capacity/admission decisions and final implementation gates remain separate |

After R041, the next candidate removes redundant work rather than adding
parallel requests. An owning regression reproduces Credit A, B, A leaving
the overlapping peer at B; the fix preserves A while coalescing an adjacent
repeat. The persistence witness sent three follow-up reports with two status
transitions: the identical second report previously wrote the descriptor again;
the candidate writes only the two real transitions, synchronously. This is a
controlled test, not a live estimate of main-thread savings. The caption fast
path reuses validated positive evidence from the required exact visibility
read, retaining the guarded filename action for empty or inconclusive data.
Compare owning-metadata reads, follow-up settlement, and first/full image
availability separately (see R042 for the live result).
The amended U5 browser journey passed, including caption preservation, a preset
label and only that label's owning metadata read. Full E2E (retries off) was
596/598: two density cases timed out and passed unchanged in isolation. This is
not a clean full gate; the causes were not established.

## Variant Register

Never silently change the meaning of an existing variant ID. Record unknown legacy
fields as unknown; do not manufacture a historical source fingerprint from today's tree.

| ID | Known distinguishing policy |
|---|---|
| P-SERIAL | Upload filename saves each own the shared slot through observation; configured write ceiling3/start250ms; earlier bounded/stretched readback |
| P-GROUP | Already-waiting independent saves co-admit; write ceiling3/start250ms; connected readback three attempts, minimum1s with stretched final check |
| P-CADENCE | Grouping retained; write3/250ms; connected regular1s reads to existing deadline; upload retry interval2s; Form debounce600ms |
| P-ZERO | Temporary write3/0ms; connected read interval0; upload observation interval0; Form debounce0. Serial upload/observation ownership and shared edit ordering retained; deadlines/server backoff unchanged |
| P-GUARDED | Frontend-only acknowledgement-content guard and bounded earlier metadata execution release; write3/0ms; two retained slots/groups,200 observation-target entries; readback500ms; typing600ms; Uploadretry2000ms; source reconciliation3reads/100ms/one15sdeadline. Settled saves, labels, character input and bulk Credit evidence R015-R019 |
| P-GUARDED-AUTH | Same pacing/queue policy as P-GUARDED, with exact-accepted-read authority preserved when metadata has no edit timestamp. Repair after R022; no live timing yet.3953units/build/types pass; full E2E596/598 plus2isolated passes, NOT clean |
| L-250 / L-100 | Historical selected-label experiment: three image executions, respectively250/100ms start spacing, three grouped reads and stretched final check |
| K-NATIVE | Unchanged native Kahuna for each cited run; upload bulk prepare/concurrent starts; shared polling queue10, retry waits510ms upward; Form typing750ms/blur0. Label action concurrency differs from Upload arrows |

P-ZERO's connected reads are time-bounded, NOT capped at eleven attempts. Its build
passed; the earlier3,945-unit/cadence review and full E2E results do not validate these
later zero settings. Full E2E before zero was595/598, then the three unchanged cases
passed separately; do not turn that into a clean full run.

## Run Register

All timings are seconds from the stated submission/action. Legacy uploads used
different sample ranges, not a verified exact-byte/reset pair. "Confirmed" below is
the recorded app/observer boundary, independently checked afterward, not the time of
that separate verification request. Transport timestamps retain their historical
fetch/XHR boundary limitations. Missing cells mean not recorded/not applicable, NOT zero.

| ID | Case / app / variant | Samples; files; bytes | Last storage ack | Last metadata ack | Metadata confirmed | Correctness and limits |
|---|---|---|---:|---:|---:|---|
| R001 | U1 Kupua P-SERIAL,18Nov |31-130;100;27774867|26.805|238.450|239.702|100 descriptions verified;100 metadata PUTs;319 captured mgets |
| R002 | U1 Kupua P-GROUP,18Nov |131-230;100;30307254|27.245|49.344|54.702|100 descriptions verified;100 PUTs;19 mgets |
| R003 | U1 Kahuna K-NATIVE,18Nov |231-330;100;27345698|3.751|37.335|37.960|100 descriptions verified;100 PUTs; native uploaded35.471 |
| R004 | U2 Kupua P-GROUP,18Nov |371-390;20;4548554|3.815|32.586|37.808|All20 intended descriptions/Credit/Byline/unrelated metadata;34 PUTs; six peers per arrow; source separate |
| R005 | U2 Kahuna K-NATIVE,18Nov |391-410;20;5646481|1.540|7.919|-|VALID CORRECTNESS FAILURE:18/20 descriptions; two overwritten despite200 acknowledgements. Intended Credit/Byline correct; two recipients including source;27 PUTs |
| R006 | U2 Kupua P-CADENCE,19Nov |411-510;100;26994460|34.260|52.457|53.719|All100 intended fields/unrelated metadata verified;119 PUTs; NOT an upload-only comparison |
| R007 | U1 Kupua P-ZERO,19Nov |611-710;100;30314742|27.767|37.516|38.468|100 descriptions/unrelated metadata verified;100 PUTs; no manual actions |
| R008 | U1 Kahuna K-NATIVE,19Nov |711-810;100;30220686|4.573|42.201|43.267|100 descriptions/unrelated metadata verified;100 PUTs; no manual actions |
| R012 | U2 Kupua P-ZERO,19Nov |811-910;100;28249011|36.280|81.654|82.102|100 descriptions/Credit/Byline/unrelated effective metadata verified;108 PUTs; three peers per arrow plus source; overall parity NOT established |
| R013 | Intended U2 Kahuna K-NATIVE; INVALID overlap capture |911-1010;100;27223526|4.881|45.479|46.684|Driver selector failed; ZERO manual actions. Incidental U1 result:100 descriptions/unrelated effective metadata correct; not a concurrent comparator |
| R014 | U2 Kahuna K-NATIVE,19Nov |1011-1110;100;25405130|4.643|46.069|-|VALID CORRECTNESS FAILURE:95/100 descriptions, five overwritten; all Credit/Byline/unrelated metadata correct;114 PUTs all200; five/six arrow recipients including source |
| R015 | Settled explicit saves, Kupua P-GUARDED,19Nov |Existing811/812;2images;4saves in two segments|-|0.494/0.371 from each action in measured second segment|1.541/0.914 from each action|All final intended/unrelated metadata checks pass; first segment interrupted by driver readiness error, NOT a complete four-save timing or U2 comparison |
| R017 | M1 Kupua P-GUARDED,19Nov |Existing813;1image;21character insertions/two saves|-|1.106 after first burst /0.131 after final blur|2.132 after first burst /1.758 after final blur|21/21characters accepted; exact final Credit and unrelated metadata preserved; scripted native editing, not whole-value injection or physical keyboard |
| R018 | S2 Kupua P-GUARDED,19Nov |Existing811-910;100selected;Credit overwrite|-|5.454|6.541|100/100 intendedCredit and preserved descriptions/unrelatedeffective/rawmetadata/otheredits;100PUTs, max3submitted |
| R019 | Settled100-target Credit arrow, Kahuna K-NATIVE,19Nov |Existing1011-1110;100;source included|-|3.277 fromarrow;3.391 frominput|12.841 fromarrow;12.954 frominput|100/100 finalCredit and preservation;101PUTs include sourceblur;95existing descriptions remain95, no new loss |
| R020 | U0 Kupua P-GUARDED; INFRASTRUCTURE-BLOCKED |Captioned copies1111-1210;100;30082933|19.017|-|-|100storage200/local,0indexed/100uncertain at cutoff; SQS502/504 consumer failure. No metadata saves started; U0caption/correctness/performance not established |
| R021 | U0 Kahuna K-NATIVE,19Nov |Captioned copies1211-1310;100;26526163|4.160|-|32.804 embedded captions/readability|100/100captions/filenames/preserved effective metadata/raw overrides/labels; zero metadata mutations; native counter also32.804 |
| R022 | U0 Kupua P-GUARDED,19Nov |Captioned copies1311-1410;100;27742885|32.643|-|39.457 images available;40.662 follow-ups|100/100captions/filenames/preserved effective metadata/raw overrides/labels;100unchanged follow-ups, zero metadata mutations; Activity40.725 |

| ID | Selected-label workload,10Nov | Last acknowledgement, add/remove | All observed, add/remove | Correctness / interpretation |
|---|---|---|---|---|
| R009 | S1 Kupua L-250;100 targets each |24.98 /24.96|30.01 /30.01|All100 each;100 prerequisite GETs+100 writes+3mgets per action; same-cohort control |
| R010 | S1 Kupua L-100;100 targets each |10.13 /10.10|15.16 /15.15|All100 each; only spacing changed; not an adopted default or cloud-capacity calibration |
| R011 | S1 Kahuna K-NATIVE;100 targets each |2.15 /2.42|2.70 /2.94|All100 each; comparison with earlier250ms Kupua baseline, not the later100ms pair; up to30 client writes outstanding |
| R016 | S1 Kupua P-GUARDED,19Nov;100 existing targets, ADD ONLY |3.473 /not run|5.031 /not run|100 exact label sets and preserved effective/raw metadata/other edits; max3submitted; historical comparison, not matched rerun |

Historical sources: [Upload grouping/overlap report](gradually-growing-teeth.upload-workplan.md),
[selection addendum](gradually-growing-teeth.kupua-edits-steps.md#step-6-local-testing-addendum-10-november-2026).
R006-R008 were recorded in the live worklog and sanitized browser summaries, now retained
here so resetting the worklog cannot erase them. Exact legacy source/corpus fingerprints
were not recorded; their absence must remain explicit.

### Details That Affect Interpretation

- R004 queue waits were about8.4/15/23s. R005 native counter finished7.877s;
  only18 descriptions were visible by8.502s, and singleton reads continued through
  an approximately62s cutoff. That tail is right-censored, not a known finish time.
  Later repair of those two descriptions does not change the failed outcome.
- R006 Credit at8.882s targeted5peers; Byline at13.225s targeted12peers; individual
  Credit at13.884s. A3.684s readiness wait prevented the intended200ms action gap.
  Queue waits were about4.1/6.8/12.5s. First image6.929s, ingestion40.280s,
  Activity53.805s.30mgets/219singleton reads. Operator reported a page jump, but no
  position trace exists. Those19 fields were restored before the later no-restoration
  instruction; never repeat that housekeeping.
- R007 first image2.412s, ingestion36.282s, Activity38.485s.338mgets,
  201singleton requests,345status requests (245success+100known queued400),
  358other image reads (290success/68abort),1,643 captured requests. No recorder
  errors, overflow or unfinished requests at stop; all storage destinations local.
- R008 first image5.107s, uploaded/counter40.667s, last singleton43.879s.
  One prepare,963status requests (863success+100known queued400),550singleton,
  1,717 captured requests. No recorder errors, overflow or pending requests at stop.
- These request totals cover their capture windows, not a normalized equal-duration
  load interval. Mget counts include preparation/observation where route classification
  did not distinguish them; do not label all338 as pure confirmation retries.
- Earlier331-350/351-370 submissions were invalid OVERLAP witnesses because of stale
  store and read-only-input instrumentation failures. Their successful ingestion does
  not supply concurrent-editing evidence. The later single-image preflight is not a
  settled-batch arrow test. No need to repeat these failed measurement approaches.

### R012: Concurrent Upload and Metadata, 19 November

Operator selected the prepared811-910 cohort on the same local Kupua Vite/Grid
setup. Live editor and0ms autosave, served0ms start/read intervals and concurrency3
were checked before selection. Existing recorder/driver reused; no source change,
reset, new instrumentation or value restoration. Selection was exactly100 files,
28,249,011 bytes. All100 captured storage destinations were local.

| Action | Time from selection | Captured peers | Queue wait | Submission to finished |
|---|---:|---:|---:|---:|
| Credit arrow |12.128s|3|1.718s|2.920s|
| Byline arrow |12.427s|3|2.663s|3.563s|
| Newer individual source Credit |12.845s|Single source|4.212s|5.306s|

At both arrows four images were available, ingestion continued, and one automatic
follow-up remained pending. Source Byline saved separately (3.541s queue/4.513s
completion); the earlier unsent source Credit was superseded without a write.
Controls were ready within0.1ms of each driver readiness check. This is whole-value
browser input, not a natural-typing or settled100-target arrow witness.

First image available3.072s; ingestion complete79.757s; final metadata readback
82.102s; automatic follow-ups complete82.129s; Activity completed82.150s. All108
metadata PUTs returned200 and were observed. Independent post-run mget returned100
distinct targets and verified all100 descriptions, expected Credits/Bylines and
unrelated effective metadata. Four images were affected by manual actions; the
other96 kept baseline Credit/Byline. The latest individual source value survived.
An extra original-metadata equality check was invalid: full singleton baselines
contain three original fields while lean mget returns an empty object. Original
metadata was therefore NOT independently assessed; this is not a value-loss finding.

Traffic:100 prepares,100 storage PUTs,730 status requests (630success/100known
queued400),208 singletons,108 metadata-original reads,625mgets and395 other image
reads (320success/75without HTTP status),2,374 total. Mgets include preparation and
observation, not625 identified retries. No recorder errors, overflow, sampled
foreground loss or pending requests at stop. Recording stopped at358.549s after
selection, but the final captured request ended84.106s; do not call the idle tail
workflow latency. All cleanup checks passed; useful capture/helpers remain.
Seven recorded focus/scroll events had document/region offsets0; no displacement
was recorded, but this is not frame-by-frame geometry or responsiveness certification.

Compared with R007's retained capture, prepare median rose54->97ms and status
median41->62ms; metadata PUT median was126->122ms. This local run used different
files and eight additional writes, without controlled backend conditions: neither
a causal slowdown from manual edits nor polling overload is established. Manual
waits are shorter than earlier witnesses, but recipients differ. **Verdict: bounded
concurrent correctness passes; five-second individual saving and82-second total
are not accepted as the performance finish line.** Next candidate: finite polling
with immediate write dispatch and short typing debounce, then representative checks
across connected paths. No new policy value or queue redesign selected by this run.

### R013: Failed Concurrent Driver, 19 November

All100 files uploaded, but the driver timed out at its first readiness condition
without sending any manual edit. The agent used `.current-uploads` as an editor
container; it is only the heading. The capture is INVALID for U2, not a product
correctness failure or evidence that Kahuna has no overlap opportunity. The recorded
model reached four uploaded images at8.786s, with only three descriptions visible.

Recorder stopped/cleanup passed, with no pending requests or overflow. The selector
was corrected in the retained helper/sessionStorage to
`section[aria-label="Your current uploads"] ui-required-metadata-editor`.
Immediate read-only validation found exactly100 current-job IDs, all with baselines
and enabled Credit/Byline inputs/arrows, excluding50 recent-upload editors. No field
was changed by that validation. This checks the corrected selection, not successful
execution of the full concurrent driver; at that checkpoint no retry had run.
R014 below records the subsequent operator-approved retry.

Incidental upload-only result: first uploaded5.364s; storage4.881s; native uploaded/
counter43.655s; last metadata acknowledgement45.479s; all descriptions46.684s;
last singleton47.275s. Independent mget verified100 distinct images, all100 expected
descriptions and all unrelated effective metadata, including unchanged Credit/Byline.
Exactly100 metadata PUTs returned200. Traffic: one prepare,100storagePUTs,995status
requests (895success/100known queued400),550singletons,100metadataPUTs,one image-read
and three other reads; all100 prepared storage destinations local, no sampled
foreground loss. Capture stopped81.120s; idle tail is not workflow latency.

Do not compare46.684s to R012's82.129s as equivalent workloads: R012 includes manual
edits, R013 does not. Retain as another upload-only observation, not a reason to run
more upload-only baselines. Samples911-1010 are USED. The missing concurrent comparison
needs a fresh cohort and the corrected driver; no reset, restoration, product edit
or test suite followed. Report the agent's selector error explicitly, not as a
Kahuna timeout or a successful concurrent witness.

### R014: Kahuna Concurrent Retry and R012 Comparison, 19 November

Operator approved/submitted100 fresh files1011-1110,25,405,130bytes. Corpus hashing
found no duplicates; the pre-run915-image catalogue contained no candidate filenames.
Reload removed old current groups; presets0 and local services verified. Corrected
driver completed all three actions with no capture errors/overflow or sampled
foreground loss; all100 storage destinations were local.

| Action | Time from selection | Actual targets | Action to all relevant acknowledgements |
|---|---:|---:|---:|
| Credit arrow |7.608s|5 including source|0.528s|
| Byline arrow |8.039s|6 including source|0.346s|
| Newer individual source Credit |8.386s|1|0.275s|

At Credit, five images were uploaded, one description visible and three metadata
writes outstanding; at Byline, six uploaded/one described/four writes outstanding.
At individual entry six were uploaded/one described, with no metadata PUT currently
outstanding. Ingestion and automatic metadata genuinely overlapped the arrows.
Requested200ms gaps became431/347ms. Six images manually affected,94 excluded;
recipient growth/source inclusion differ from R012, so no exact throughput ratio.

First uploaded5.406s; storage4.643s; native uploaded/counter44.261s; last metadata
acknowledgement46.069s. Model reached95 descriptions at47.334s and never100 during
capture. Independent mget returned100 distinct images:95 descriptions correct,
all100 expected Credits/Bylines and unrelated effective metadata correct, including
the newer individual Credit. Five manually affected images had empty descriptions.
Each had an acknowledged filename-description PUT and a later-started acknowledged
editor replacement omitting description. This repeats R005's loss at100-file scope;
it is not an HTTP failure or permission to repair Kahuna. No values restored/repaired.

All114 metadata PUTs returned200. Traffic: one prepare,100storagePUTs,861status
requests (761success/100known queued400),1,518singletons,one other image read and
five other reads:2,600 total.819singletons began after the95-description boundary.
Last captured singleton ended109.274s; recording stopped109.294s with no request
then pending. Native scheduled polling may continue: the tail is right-censored,
not proof all application work ended. Fetch/XHR/listener/driver cleanup passed;
helpers/private capture retained. Three focus events had offsets0, not frame-level proof.

**Speed AND correctness comparison:**

| Measure | Kupua R012 | Kahuna R014 |
|---|---:|---:|
| Credit arrow: action to all acknowledgements |2.271s (3 peers)|0.528s (5 including source)|
| Byline arrow: action to all acknowledgements |3.333s (3 peers)|0.346s (6 including source)|
| Individual Credit: action to acknowledgement |4.838s|0.275s|
| Pre-execution queue wait: Credit/Byline/individual |1.719/2.663/4.197s|Not separately measured|
| Native ingestion/readability completion |79.757s, includes indexed visibility|44.261s, native uploaded|
| Overall intended metadata correctly completed |82.129s follow-ups; final values verified|Not achieved: five descriptions lost|
| Final Description / Credit / Byline / unrelated metadata |100/100 each|95/100 descriptions;100/100 other checks|

Kupua acknowledgement timestamps are receipt events after response; Kahuna uses XHR
loadend and first matching per-target payload after each action. Kupua's observed
values arrived2.876/3.523/5.247s after recorded actions; R012 terminal save times also
include publication/store settlement. Kahuna's acknowledgement is NOT canonical
confirmation; intermediate manual readback timing was not captured. Different files,
recipients, native ingestion contracts and uncontrolled backend conditions remain.

**Decision:** preserve correctness protections but reject long manual queue waits
as their price. Zero timers have not removed those waits. Investigate the smallest
shared execution/observation ownership change using this capture and existing
regression witnesses before another upload or unrelated tuning. Queue release alone
still conflicts with single-group freshness admission; no generic scheduler or
weakened same-image protection is selected. Finite polling/typing debounce remain
candidates, not a demonstrated queue-wait repair. No product change or tests here.
The concurrent comparator is now available; do not repeat it unchanged for a new agent.

### Rejected Acknowledgement-Release Probe, 19 November

Operator selected investigating/removing the measured queue wait. Two temporary
tests in the existing metadata suite held confirmation while submitting a same-image
or independent successor. Both failed on the current queue, then passed a candidate
that released execution after acknowledgement and bounded overlapping confirmation
to two groups/200 target entries (500ms read interval). This established the waiting
mechanism, NOT safety of the real source merge: the mock supplied current overrides.

Independent GPT-6.1 Sol review found a P1 same-image preservation risk. The existing
[override read](../../../../../../metadata-editor/app/controllers/EditsController.scala#L73)
uses [DynamoDB get](../../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/aws/DynamoDB.scala#L39)
without strong consistency. After description write A is acknowledged, successor B
can receive pre-A overrides and send a whole-object replacement that drops A. This
source-supported scenario was not reproduced live. Eventual consistency predates
the candidate; releasing while all visibility remains pre-write newly exposes it.
The current confirmation barrier mitigates this window, not cross-client races.

The candidate and inadequate temporary tests were removed; earlier dirty work and
all four diagnostic zero settings were restored. Two existing draft-coalescing/
uncertain-no-replay cases passed afterward (3.25s runner). Wider candidate tests
had15 failures across the two owning suites; timing-policy changes affect several
assertions, but no complete causal classification or full-gate pass is claimed.
No new live mutation, backend edit, dependency, E2E run or performance claim resulted.

The initial recommendation for a narrow strongly consistent pre-save endpoint read
was explicitly DECLINED: the operator prohibits backend changes at this stage.
Such a future change would cost twice the per-read Dynamo capacity and still leave
cross-client GET/PUT races; it is an improvement idea only, not a prerequisite or
pending permission request. The frontend-only research below supersedes that route.

### Frontend-Only Research and Stale-Read Probe, 19 November

At the operator's request, two read-only Explore delegates investigated existing
scheduling and source-response evidence independently. No backend/live changes.

- **Existing acknowledgement evidence:** the metadata PUT response contains the full
  stored override object, derived from DynamoDB ALL_NEW, after configured domain-field
  filtering. It does not contain the enclosing edit timestamp; owning GET timestamps
  are application wall-clock values, not conditional-write revisions. See the
  [setter](../../../../../../metadata-editor/app/controllers/EditsController.scala#L155) and
  [Dynamo update](../../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/aws/DynamoDB.scala#L195).
  Kupua currently discards that successful response body.
- **Preferred candidate:** retain validated acknowledgement content only as bounded
  comparison evidence for an active/pending same-image save chain. Require the next
  owning GET to match before constructing replacement from THAT GET, never from the
  witness. A read mismatch permits bounded read-only reconciliation, not mutation
  replay or blind merging. Missing/malformed evidence must retain acknowledgement but
  cannot authorize early release; preserve the existing confirmation path. Persistent
  mismatch/unknown writes remain unsent or uncertain, not success. Lifecycle, limits,
  receipt publication and queue integration still need implementation/review.
- **Independent smaller candidate:** broaden existing co-admission from disjoint
  singleton saves to disjoint multi-target actions, bounded by union<=100. Adjacent
  peer-arrow/source saves could share one observation round while same-image barriers
  remain. Source-supported only, not measured or implemented; cannot remove all waits.
- **Higher-cost option, deferred:** combine already-queued distinct-field writes into
  one per-image PUT. This requires multiple receipt/draft owners and field-level Stop
  handling; do not implement merely by concatenating payloads or cancelling whole images.

**Reversible real-executor probe:** added one case to the existing command suite.
Filename Description PUT returned the resulting full overrides, including Credit,
an explicit empty keyword list and nested domain data. The next Credit save received
pre-write overrides: a temporary optional required-metadata argument refused it
without a PUT. After the fixture supplied matching GET content (reversed object-key
order), a new explicit invocation wrote Credit and preserved all other fields.
No cached body was used as the replacement base and no mutation was replayed.

The test failed first because the executor discarded acknowledgement content, then
passed the temporary guard. All17 command tests passed with the probe (0.486s runner),
including existing empty-response acknowledgements and unknown-outcome checks.
Probe source and test were removed afterward; all16 original command tests passed
(0.558s). No product change remains and no live latency claim follows. The retired
probe used optional `metadataWitness` on acknowledged results, an optional comparison
argument to executeGridCommand, sorted-object-key JSON equality before metadataChange,
and validated successful response data; it did not modify the queue or persist evidence.

**Limits before adoption:** one fixture proves this stale-GET refusal/preservation
path, not complete normalization or conflict handling. Full comparison must distinguish
absent overrides from explicit empty text/list, account for unordered Keywords/People
versus ordered Subjects, and handle date/domain serialization conservatively. Ordinary
Dynamo GET converts null to empty string, whereas ALL_NEW does not: do not normalize
ambiguous differences into an unsafe match. Exact content equality protects the known
same-client base, not freshness against another user or conditional-write semantics.
An independent metadata change may legitimately mismatch; no automatic overwrite of
that disagreement. Bound read attempts AND time; current0ms polling is not that budget.
Keep witnesses in existing operation/freshness ownership, not a second display/data cache.

### Guarded Implementation Checkpoint, 19 November

P-GUARDED integrates the frontend comparison evidence with the shared queue. Earlier
execution release requires acknowledged/unchanged metadata with usable evidence;
confirmation remains separately owned. At most two slots/groups and200 observation
entries remain retained, with only one executing write group and three command
flights. Non-final chunks of larger actions still wait for confirmation. Details and
limits belong in the [command contract](../../../../../src/dal/grid-api/README.md#u5-ordinary-metadata).

Evidence is captured before executor awaits, retained only with image reservations,
and omitted from receipt history. Missing successful response content preserves ACK
and withholds the fast path; accepted canonical raw overrides can supply missing
comparison evidence. Stale owning GETs are bounded read-only reconciliation, not
mutation retries. A newer canonical override object matching newer source evidence
can settle an obsolete same-field observation as superseded without stale publication.
This protects active/pending chains, NOT general later independent saves or other users.

Independent GPT-6.1 Sol review reproduced two gaps: disposal clearing evidence before
capture, and stale owning reads after missing-body fallback. Both received failing-first
real-executor regressions and repairs. A fresh accumulated review found no blocker
within the stated guarantee; its missing final-chunk/earlier-target coverage was added
to the existing101-target test. No new test suite or E2E journey. Old250ms-start tests
now hold real flights/unsent work under zero spacing, preserving Stop, throttle,
authentication, coalescing and unknown assertions. Seven unit cases added overall.

Validation on retained source: full units3952/117files passed with two workers
(136.92s); normal build and browser typecheck passed, existing WASM/chunk warnings
remain. Full retry-free E2E597/598 passed (12.3m), NOT clean: reloaded detail/table
cancel timed out waiting for a position-map entry at ui-features.spec.ts:2437.
Its preserved trace had zero metadata writes; cause unestablished. The unchanged
case passed separately with retries disabled (9.4s total,4.6s case). Artifacts:
`kupua/node_modules/.cache/guarded-editing-e2e/full-run/`. Do not combine these into
a598/598 full pass. The initial full-unit attempt stopped on the prior zero-delay
Upload experiment; restoring the existing2000ms retry interval made its unchanged
10-case suite pass before the successful full-unit run.

No backend change, real edit/upload, reset, deployment or performance campaign.
Kupua was stopped to free test ports; verify/restart the operator's normal configuration
before live comparison and rebind helpers after reload. Next use existing uploaded
images for a bounded speed-and-correctness check; retain R014 as comparator rather
than repeat unchanged Kahuna uploads. No measured speed improvement claimed yet.

### R015: Settled Saves, 19 November

Operator approved four explicit saves on existing image-811.jpg/image-812.jpg:
Credit, Byline and newer Credit on811; Credit on812. No uploads, arrows, reset or
restoration. Normal Kupua was reachable but its retained editor still used0ms
debounce. After checking the old recorder was stopped and all300 retained attempts
complete, reloaded and verified live600ms editor, exact loaded upload store against
the three-batch chooser, and local API/metadata/auth/loader destinations. Served
policy matched P-GUARDED. No product change or test-suite rerun.

The shortened driver submitted Credit then Byline270ms later, but stopped before
the third action because Credit was unavailable. Unlike the retained helper, it
omitted a bounded editable-control wait. This is incomplete timing evidence, not
a failed metadata save or a proven product defect; exact transient control state
was not retained. Both submitted receipts later acknowledged/observed, and independent
reads verified their values. Do not claim all four actions overlapped or reuse the
partial recorder as a complete latency result. No submitted mutation was replayed.

Only the two unsent Credit actions were then executed, with bounded readiness waits,
in a separate capture. Both controls were immediately ready. The812 action occurred
247ms after811 while811 was saving. Whole-value native input events plus blur were
used, NOT natural character-by-character typing. Timings are milliseconds from each
action; saving includes preparation, while command submission precedes prerequisite
singleton/owning reads and is not the PUT start.

| Target | Saving | Command submitted | Acknowledged | Canonically observed | Receipt finished |
|---|---:|---:|---:|---:|---:|
|811 newer Credit|14|344|494|1541|1589|
|812 Credit|248|275|371|914|1172|

Second segment:13 captured requests, all200: two metadata PUTs, four prerequisite
GETs and seven mgets (preparation plus observation, not seven identified retries).
PUT durations59/50ms. Both receipts finished within1.634s of segment start. No recorder
errors or pending captured requests; fetch/subscription cleanup passed. Foreground
at execution and final check, not continuous frame or responsiveness certification.

Independent full-singleton reads after both segments returned the two exact targets.
Both passed final expected Credit/Byline, description preservation, unrelated effective
metadata, original metadata, expected raw overrides, unrelated raw overrides and other
edit data. Only the expected edit lastModified changed. The initial extra raw-override
check used the wrong Argo projection; corrected checks unwrap both userMetadata and its
metadata resource, require concrete metadata fields, and compare captured full responses.
No raw identities, values or response bodies are retained here. Test values remain.

**Verdict:** preliminary settled-save speed and final correctness pass. Acknowledgements
0.494/0.371s are in the broad subsecond range of Kahuna R014's0.528/0.346/0.275s,
but R014 had upload overlap and differing recipients. This is NOT matched U2 parity,
a causal before/after benchmark, a completed rapid same-image-chain timing witness,
natural typing or bulk selection evidence. No material delay in the measured pair
justifies more tuning now; advance to existing-image selected-edit coverage, retaining
natural typing/no-auto/current-candidate upload overlap as separate gaps. Additional
mutation targets/actions still need operator approval. Browser retains stopped
__settledRun (partial), __settledCompletion (measured pair/final checks), and saved
upload helper source; no active recorder or pending save remains.

### R016: Selected-Label Add, 19 November

Operator approved adding one unique test label to existing images811-910 through
the selection editor, leaving it in place. Exact100 filenames/distinct IDs verified
against the retained completed batch. Selection setup used the existing DEV selection
store add method, not100 UI clicks, and was excluded from save timing. All100 metadata
bodies hydrated before action; Back to search retained the exact membership. The
rendered Details label editor was connected, ready and confirmed to own those100 IDs.
Fresh grouped baseline and final reads used matching projections. No upload, remove,
reset, product change, test-suite run or repeated Kahuna baseline.

The ordinary Add label control and Save button submitted one action. All100 commands
acknowledged at3.473s; all100 were canonically observed at5.031s. Last label response
arrived3.472s; first label request began0.145s. Maximum submitted commands3; no unknown,
rejected or blocked outcome. Capture ended5.103s after action.206 captured requests,
all200:100 prerequisite GETs,100 label POSTs,5mgets and1other POST. Label request median
56ms/max205ms; individual request duration is not whole-command or action latency.
No pending requests at stop; fetch/subscription cleanup passed; selection unchanged.

The initial per-image timing map mistakenly used item.id instead of item.imageId,
collapsing100 items into one entry. Its300ms all-ACK output is INVALID. Reported
3.473/5.031s derive from correctly captured aggregate receipt counts reaching100,
with ACK independently matching the last of100 target-associated label responses.
No repeated mutations were needed. Initial raw-label verification also required
unwrapping each Argo label resource, not just the list; corrected checks require
string values before comparing sets. These are recorder/verifier corrections, not
product failures or reasons to discard the valid request/progress capture.

Independent post-run mget returned exactly100 distinct approved IDs.100/100 each:
exact baseline label set plus the new label, new label present exactly once, unchanged
effective metadata, unchanged raw metadata and unchanged other edits except their
lastModified timestamp. This includes the earlier R015 values. Matching lean reads
do not independently prove full original metadata, which was not the label mutation
surface. Raw identities/responses stay in page memory; label remains on all100.

**Speed AND correctness verdict:** selected-label add passes bounded correctness
and is provisionally adequate to continue broad ballpark testing, not faster than
Kahuna or a final parity claim. R011 Kahuna add was2.15s ACK/2.70s observed; R016 is
about1.6x/1.9x those times, with different cohorts/local conditions. Historical Kupua
L-100/L-250 add was10.13/24.98s ACK and15.16/30.01s observed. Do not infer an isolated
causal effect from these cross-session variants. Retain current candidate and advance
to natural typing/other connected gaps before optimizing these few seconds. Label
removal and ordinary selected metadata (S2) were NOT exercised by R016. Stopped
__r016Run retains raw capture, corrected aggregate timing and independent checks.

### R017: Character Input Across Autosave, 19 November

Operator approved typing Credit on existing image-813.jpg, pausing for autosave,
then continuing and blurring. Fresh full-singleton baseline captured after R016;
its label and all unrelated edits were part of the preservation checks. Returned
to the retained Upload batch, bound the rendered connected editor and checked no
pending saves before input. No source change or test-suite rerun.

Used native browser insertText commands one character at a time, requested75ms
spacing, respecting focus/read-only state. This generated21trusted input events
for21characters, not whole-value replacement. Observed ordinary gaps78-97ms and
844ms between the first burst's final character and resumed input (requested700ms
pause followed the final character's75ms spacing). Resume occurred while first
autosave was saving, before its receipt finished. No insertion was refused; the
input contained the entire expected text before blur. This is scripted native
editing at a realistic cadence, not physical keyboard/IME/mobile coverage.

| Save / timing origin | Queued | Saving | Command submitted | Acknowledged | Observed | Receipt finished |
|---|---:|---:|---:|---:|---:|---:|
|First autosave / last character of first burst|602ms|605ms|850ms|1106ms|2132ms|2335ms|
|Final save / blur|1ms|2ms|34ms|131ms|1758ms|2008ms|

Final character preceded blur by78ms. Two receipts acknowledged and observed;
15captured requests all200:9mgets,4prerequisite GETs,2metadata PUTs. No pending
requests/capture errors at stop; fetch/subscription/input-listener cleanup passed.
Independent full-singleton read verified exact final effective/raw Credit, unchanged
unrelated effective metadata/raw overrides/originals and other edit data, including
the R016label. No values restored. Stopped __r017Run retains capture and checks.

**Speed AND correctness verdict:** representative resumed typing passes, with the
expected600ms autosave debounce and immediate blur submission. Final blur ACK0.131s
is within the existing subsecond manual-save evidence (Kahuna R014individual0.275s,
Kupua R0150.494/0.371s), not a matched typing comparison or causal speed claim.
First-burst elapsed time includes the intentional debounce; do not compare it
directly with Kahuna's explicit-save acknowledgement. Kahuna's known typing debounce
is750ms. Canonical visibility remains separate and slower than acknowledgement.
No material queue delay here justifies more tuning before ordinary selected metadata
and fresh no-auto coverage. Bulk metadata comparison requires its own approved
targets/actions; no broad policy or deployment claim follows.

### R018/R019: Settled 100-Image Credit Comparison, 19 November

Operator approved both actions together: overwrite Credit on Kupua selected811-910
and Kahuna settled current-upload1011-1110, with distinct test values left in place.
This fills the missing ordinary bulk-metadata comparison; R014's five/six recipients
during upload could not answer it. No fresh upload, removal/restoration or reset.

Kupua retained the exact100-image selection from R016. Fresh mget baseline captured
after R017, connected Details Credit editor checked against all100IDs, ordinary input
and Commit Credit used. Setup/selection hydration excluded. All100 acknowledged5.454s,
observed6.541s, receipt finished6.573s. Max3submitted; no rejected/unknown/blocked item.
306requests all200:200prerequisite GETs,100metadata PUTs,5mgets and1otherPOST. FirstPUT
began0.728s; lastresponse5.454s. PUTmedian55ms/max257ms. Cleanup passed/no pending.

Kahuna's retained current-upload editors were checked against exactly100 distinct
filenames1011-1110 and IDs;100enabled Credit inputs/arrows, allwithBatch, none saving.
API and all advertised metadata resources local. Fresh mget baseline captured before
input. Ordinary Credit input/blur committed the source, then its arrow fired113ms
later once the live controller held the value. All100 expected target acknowledgements
arrived3.277s afterarrow (3.391s afterinput). Native successful singleton responses
showed all100 expected Credits12.841s afterarrow (12.954s afterinput). These passive
read responses, not optimistic form values, define canonical observation.

Kahuna issued101metadata PUTs for100exact targets, all carrying expectedCredit:
source blur plus the100-target arrow.319requests all200:101PUTs,217image GETs,1otherGET.
Peak101active writes; PUTmedian1958ms/max3237ms. This describes in-browser outstanding
requests, not server execution parallelism. Fetch/XHR preflight and cleanup passed;
no request pending/capture error at stop. Canonical confirmation mechanisms differ:
Kupua grouped mget versus Kahuna's native singleton reads, so observation time includes
each client's scheduling, not a measurement of the instant Elasticsearch changed.

Independent matching-projection mgets returned100distinct approved targets per app.
Both100/100: expected effective/raw Credit, unchanged descriptions, unrelated effective
metadata/raw overrides and other edit data, including labels. Kahuna started with95
nonempty descriptions after R014's five losses and ended with95; no repair or new loss
is claimed. Kupua preserved the R016label and all then-current fields except the approved
Credit overwrite. Full original metadata was not independently assessed by lean mget.

**Speed AND correctness verdict:** retain P-GUARDED for broader testing. Both runs
preserved metadata; Kupua acknowledged later (5.454s versus3.277s) but all-target
canonical observation completed sooner (6.541s versus12.841s). Different cohorts,
sourceblur/arrow semantics,101versus100writes and uncontrolled local conditions prevent
a precise universal speed ratio. Do not copy Kahuna's101-outstanding-write behavior or
add a new scheduler merely to match ACKtime. These are sufficient bulk-metadata data
to move to no-auto uploads/current-candidate upload-overlap gaps, not another tuning
cycle. No product/backend changes, suite reruns or final deployment-policy decision.
Stopped __r018Run/__r019Run retain private capture, timings and independent checks.

### R020: Storage Complete, Ingestion Blocked by SQS, 19 November

Operator selected exactly100 approved captioned copies1111-1210,30,082,933bytes.
Prepared names/sizes guard passed; all100 actual upload status IDs match the private
prepared content hashes.100prepares and100local storage PUTs succeeded; last storage
acknowledgement19.017s. No manual edit driver or preset labels. All100 then remained
processing; read-only samples of first/middle/last loader status returned PREPARED.
No metadata follow-up/save started. Successful HTTPstatus reads are not ingestion.

Operator supplied Grid terminal traces of SQS receiveMessage failing after four SDK
attempts: initial504 then502, including ImageLoaderController's ingestion stream and
SqsViaSnsMessageConsumer. Read-only source inspection confirms the mechanism:
[ImageLoaderController](../../../../../../image-loader/app/controllers/ImageLoaderController.scala#L112)
calls getNextMessage outside its per-message recover; the failed stream's completion
handler throws, with no restart in this path.
[SqsViaSnsMessageConsumer](../../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/aws/SqsViaSnsMessageConsumer.scala#L26)
schedules once and lets a getNextMessage exception exit its loop. This explains why
HTTP endpoints remain responsive while ingestion stops. Underlying gateway/transport
failure cause is not established; no backend code was changed.

No browser401/419 observed. Local infrastructure containers remained up; bounded
image-loader/thrall log tails did not contain expired-token/access-denied/connection
errors (the operator's terminal trace supplied the missing consumer failure evidence).
LocalStack health subsequently reported sqs/sns/s3 running; that does not establish
the configured SDK/proxy route's health or restart a terminated consumer.

Recorder stopped at322.396s, after the application changed all100 attempts to uncertain.
Cleanup passed including fetch/listeners/subscriptions/prepared-file guard. Capture
has7049requests:100prepare200,100storage200,100queued-status400,6744status200,
4image-read200 and1other200; diagnostic status reads are included, so do not treat
the capture as an unperturbed load benchmark. No pending captured request at final
inspection, no capture error/overflow. Independent post-stop local mget returned0
of100 exact uploaded IDs. Stopping the recorder did not cancel or replay application
work; no metadata save or caption verification was possible.

**Decision/recovery:** R020 is infrastructure-blocked, not a frontend speed result
or deauthentication finding. Operator should restart Grid using the normal command,
without clean/reset, once queue connectivity is usable. Then inspect existing queued
uploads/statuses and use read-only recovery; do not upload the same files again or
silently label them fresh. Stored/queued content is now USED even though not indexed.
R021 remains unstarted and must wait for healthy ingestion. No service restart,
backend change, write replay, reset or restoration was performed by the agent.
Stopped page1 __uploadOverlap retains R020 and infrastructureBlock/finalCheck.

**Recovery:** after the operator's Grid restart, Activity Recheck recovered all100
without refreshing Kupua or resubmitting files. Independent read verified100exact
images/100captions; all follow-ups unchanged, no upload/metadata/label mutations.
Activity now reports100completed with no pending/attention. Bulk/automatic recovery
and unclear follow-up copy are deferred in the [Upload Followups](gradually-growing-teeth.upload-workplan.md#followups),
not selected for implementation. Do not treat interrupted time as performance or
expand the local failure investigation.

## Corpus and Epoch Register

### R042 Result: Preserve Existing Captions Without an Edit, 20 November

100 fresh same-source JPEGs (26,412,509 bytes), no presets, retained serial
filename-first transfer and one observer. First job complete at 2.458s,
first sampled ready lead at 3.646s, last storage acknowledgement at 22.657s,
all jobs complete and follow-ups settled at 28.048s to the recorder's precision.
Exact attempt hashes/filenames matched. Independent reads verified 100 captions,
preserved metadata and labels, and empty overrides. All 100 reported existing
description preserved; zero editor saves, owning-metadata GETs, and metadata
writes. No foreground loss or capture errors; recorder cleanup passed.

R038 first sampled ready lead/full/follow-ups were 4.417/35.077/35.405s with
100 owning-metadata GETs. R042 was 0.771s earlier at that lead witness and
7.029s earlier at full completion. Kahuna R031 first described image was
4.316s (a different UI witness), and full completion was 29.601s, 1.553s later
than R042. This is one local comparison: the work reduction is directly
verified, but do not attribute the full elapsed difference to it. Storage
finished 9.266s earlier than R038, and loader status GETs increased from 127
to 212 despite unchanged scheduling. No broad scale or deployment conclusion.

Operator saw no jump. The 80ms sampler saw older results before the new lead,
then no earlier batch row taking its place, no lead replacement, and zero
scroll. The real lead was present at rank zero at the end. This run did not
exercise overlapping preset follow-ups; it does not measure the effect of
deduplicated persistence on an active follow-up workload. No product edits or
new suite in this run.

### R041 Result: Two Due Upload Observers, 20 November

100 fresh same-source JPEGs (26,410,809 bytes). First job complete at 2.490s,
first sampled ready lead at 4.444s, last storage acknowledgement at 33.133s,
all jobs complete at 35.483s, follow-ups settled at 35.776s. Queued POSTs stayed
in filename order and storage PUTs were serial. Exact final hashes, captions,
metadata, labels and empty overrides verified on all 100; zero metadata writes,
no capture errors, no foreground loss, and cleanup passed.

Peak overlapping loader status GETs was two. Median and p90 queued response
to first status request fell from R040's 3.345s/3.651s to 0.043s/0.782s.
The trial made 178 loader status GETs versus 127 in R038; six status requests
for five distinct images remained after the last PUT, versus nine for nine
in R040. Time from last PUT to full completion was 2.350s, versus 2.331s in
R040 and 3.154s in R038. Full completion did not improve in this run. The last
PUT alone came 3.532s after Kahuna R031's full completion; tighter observation
cannot close that part of the measured gap. Do not infer causation for slow
storage or extrapolate from single runs. Withdraw the extra concurrency rather
than retain higher read pressure without an end-to-end gain.

Rank five appeared before rank one at zero scroll. After rank one reached
the top, it stayed there in the samples despite a brief readiness interruption.
Final lead published. The trial changed no layout. Its build and full units
(3,956/117) passed, and the 11 retained upload-store tests passed following
withdrawal. No new E2E; first-slot UX remains a separate decision.

### R040 Result: Serial Observer Readiness Witness, 20 November

100 fresh same-source JPEGs (26,410,409 bytes) on retained serial
filename-first code. First job complete at 2.459s, first sampled ready lead
at 4.615s, last storage acknowledgement at 31.802s, all jobs complete at
34.133s, follow-ups settled at 34.396s. Exact hashes matched and independent
reads verified all 100 captions, preserved metadata and labels, and empty
overrides. Zero metadata writes, no foreground loss, and cleanup passed.

Nine normal status checks remained after the last PUT. Median queued-response
to first normal status request was 3.345s (p90 3.651s). The one-second shadow
checks proved loader completion, exact singleton readability and scoped search
visibility for all three ranks: 90 at 29.303s, 95 at 31.036s, and 100 at 33.117s.
Normal status started 1.956s, 1.704s and 0.875s later, respectively. The last
file was proven usable 1.016s before the batch completed. Nine read-only probe
requests fired in total; the two-second repeats were skipped. This proves
client-side observation delay in the retained policy, not a 1.016s achievable
speedup or the cause of the entire 4.532s difference from R031. R040 is a
diagnostic run with additional traffic, not a substitute for the baseline.

Operator saw a top jump again. At zero scroll, rank seven was visible below the
batch header before rank one took the top slot at 4.615s; no later lead
replacement was sampled and the final lead was published. This supports a
separate first-slot reservation decision, not a scroll correction or hiding
ready later files. An observer trial could test at most two already-due checks
without shortening retries, changing writes, or relaxing visibility proof;
measure its effect on read pressure and leading-row behavior as well as time.
No code changed and no new suite ran.

### R039 Result: Bounded Notification Overlap, 20 November

100 fresh same-source JPEGs, 26,409,309 bytes. First job complete at 2.542s and
first ready lead frame at 4.458s. Last storage acknowledgement at 27.651s, all
jobs complete at 35.318s, follow-ups settled at 35.796s. Compared with R038 the
trial saved 4.272s at storage but did not improve full availability (0.241s
later, an immaterial difference in one paired observation). The gap versus
R031 remains. Exact attempt hashes matched and independent reads verified all
100 captions, preserved metadata and labels, and empty overrides. Zero metadata
writes; no foreground loss or recorder overflow, and cleanup passed.

Queued POSTs stayed in filename order (all 100 returned 400 as in R038); all
PUTs remained serial and waited for the preceding notification. Only 13
successor prepare requests overlapped a prior queued request, 0.228s summed
overlap. Faster storage is not evidence that this overlap caused all of the
storage difference. Withdraw the trial; keep R038's serial filename-first
behavior. Use a discriminating stage witness before another tuning change.

The operator saw one top position change. The row sampler saw filename rank
five above the batch area before rank one arrived; the intended lead never
changed position after it appeared in the 2,968-frame witness (scroll zero).
Its thumbnail was unready for 94ms at unchanged geometry. This confirms
out-of-order visibility before the lead, but does not establish a geometry
fault after it appears or explain R038's reported down-and-back jump.

Trial units: 30 focused tests passed; the first full run had five failures in
the startup file (3,953 passed), then that file passed all six tests alone.
After withdrawal, all 3,955 units across 117 files passed without retries.
The first failure's cause was not established. No new browser-suite run.

**Observer tail reconstruction:** joined the stopped capture by exact hash.
At the last PUT, 67 jobs were complete and 32 distinct images still had a
status GET ahead of them. Median wait from queued response to first status
request was 7.690s (p90 9.233s). Rank 100 waited 7.386s for its first status
GET; the batch completed 0.160s after that GET started. Each of ranks 91-100
had only one loader status GET. This demonstrates a serialized observer
backlog in the trial, not that the unchecked images were already ready or
that the retained serial policy exhibits the same backlog.

R040 is prepared on the retained serial policy. For ranks 90, 95 and 100,
check loader status about 1s and 2s after the queued response, skipping once
the normal observer starts or readiness is proven. Only a completed loader
status triggers exact singleton and scoped search count checks. Maximum 18
additional read-only requests total; no change to product state or cadence.
See R040 above for actual early-read evidence.

### R038 Result: Filename-First Upload, 20 November

100 fresh same-source JPEGs, 26,407,709 bytes. The first filename reached the
queued POST first (0.436s). First job complete at 2.641s, first sampled decoded
lead at 4.417s, last storage acknowledgement at 31.923s, all jobs complete at
35.077s and follow-ups settled at 35.405s. Kahuna R031 first described image at
4.316s (a different UI witness) and full completion at 29.601s. The full-batch
gap is still 5.476s. Exact attempt hashes matched; independent reads verified all
100 captions, preserved metadata and labels, and empty overrides. Zero metadata
writes, no foreground loss, and recorder cleanup passed.

No sampled top identity replacements after the real lead appeared; scroll and
the lead's offset from the visible region stayed at zero in those samples. The
operator saw the image briefly move down and return. At 25.728s the sampler saw
the same lead without a ready thumbnail, ready again 82ms later, with unchanged
sampled geometry. The 80ms sampler cannot rule out or explain a shorter movement.
No waiting strip was mounted. This is not evidence for reserving a blank row;
use a frame-level lead geometry and readiness witness on the next fresh run.

Serial submission window: 31.665s. Summed prepare, storage PUT and queued POST
request spans: 7.471s, 6.650s and 5.534s; gaps from one queued response to the
next prepare request summed to 6.761s (not attributable to hashing alone). All
100 queued POSTs returned 400 as in R031; preserve the status write and outcome
handling. Candidate experiment: overlap at most one queued notification with
the next distinct file's preparation, retaining serial PUTs and same-hash
ordering. Paired request durations expose about 4.2s of possible overlap under
unchanged durations, not a predicted speedup. No implementation or policy
selection yet.

### R037 Result: 100-File Lead and Transfer Order, 19 November

100 fresh same-source files (26,406,409 bytes; +16 comment bytes per file versus
R031). First complete 2.618s, last storage 32.054s, all complete 36.817s and
follow-ups settled 37.123s. All 100 captions, metadata, labels and empty overrides
verified; zero metadata writes. The 100 prepare/PUT/queued POST requests took
7.911s/5.802s/5.897s summed within each class; those totals are not a complete
wall-clock attribution. The R031 full-batch timing gap remains open.

The top row changed 32 times before the intended lead was first seen at 38.335s
and did not change afterward. Scroll stayed at zero. The lead was the last of
100 to reach the queued POST (32.071s): the attempt list sorted by filename, but
transfer order followed the picker. This was not a stuck final row. Follow-up
removed the separate waiting strip and sorted submissions before constructing
the attempts and queue. The regression failed first; 27 owning tests, full units
3,955/117 and production build passed. No post-change live upload or E2E. First
dispatch does not guarantee first ingestion; assess the remaining churn before
adding display-only blank row geometry.

20 November checkpoint: focused U4 mixed-upload browser case passed 1/1 in
11.3s, retries disabled, after strip removal and filename-first dispatch. No
post-change live upload yet. R038 is prepared and unstarted; see current worklog
for operator restart and exact picker handoff.

### R036 Result: Kupua 300-Image Arrow Contention, 19 November

Reopened R032 after a normal Vite stop/start and page reload. The retained tab
restored the 300-member batch and editable arrows without re-uploading. Exact
IDs match Kahuna R034. Saved and independently confirmed fresh source Credit
and Byline before timing; each Kupua arrow targeted 299 peers, while each
Kahuna arrow also included the source. Clicked Byline 403ms after Credit.
Five Credit commands were submitted at that point, still in their preparation
reads; Byline queued rather than launching competing replacements.

| From each arrow | Kupua Credit | Kupua Byline | Kahuna Credit | Kahuna Byline |
|---|---:|---:|---:|---:|
| All acknowledged | 11.018s | 21.557s | 19.864s | 30.539s |
| All observed by the app | 12.097s | 22.614s | 51.873s | 51.472s |

Byline left the queue 10.617s after its click, just after Credit's last
acknowledgement and before Credit confirmation completed. Peak five submitted,
598 peer PUTs, 1,822 local requests, no failed or pending requests, mismatched
targets, exclusions or foreground loss. Cleanup passed. Independent readback
verified both effective and override values, captions, labels and unrelated
metadata on all 300. Values retained. The same user actions overlapped, not the
wire schedules; Kupua grouped confirmation and Kahuna first-seen singleton
timing have different semantics. This is one same-target local comparison,
not an ingestion-overlap result or broad concurrency guarantee.

### R035 Result: Fresh 300-File Kahuna Uploads, 19 November

Exact guarded retry identities verified against disk: 300 fresh captioned files,
84,202,283 bytes, 22 comment bytes above R032 and otherwise matched on source
pixels and captions. Independent indexed reads verified all filenames, captions
and empty overrides, and confirmed none carried R034 test values. Zero metadata
writes. All 300 storage PUTs succeeded. 300 loader `QUEUED` POSTs returned 400;
no other HTTP or transport errors, foreground loss, or pending requests at stop.
Recorder and sampler cleaned up.

| Boundary from file selection | Kupua R032 | Kahuna R035 |
|---|---:|---:|
| First complete image | 2.621s | 4.291s |
| Last storage acknowledgement | 139.954s | 9.369s |
| All 300 upload jobs complete | 142.609s | 151.381s |

Kupua was 8.772s faster to batch completion despite slower storage completion.
Do not attribute that difference to a single cause: the runs were sequential,
local service load was uncontrolled, and Kupua had a leading-row display hole
after its jobs settled. No claim of all rows presented correctly at that boundary.
Kahuna recorded 656 active frame gaps over 100ms, maximum 3.662s; this shows
foreground stalls in this run, not measured input latency. R032's aggregate
includes an idle tail, so gap counts are not a matched comparison. Both apps
completed at 300; the 100-file gap remains open. No result at 500.

### R034 Result: Kahuna 300-Image Arrow Contention, 19 November

Used the settled R033 current-upload editors (exactly the 300 R032 image IDs).
Source Credit and Byline were saved and independently confirmed before timing.
Clicked the Credit arrow, then the Byline arrow 401ms later with all 300 Credit
writes still outstanding. Each arrow targeted all 300 distinct IDs, including
the source; peak 600 outstanding. All 600 PUTs returned 200. Last acknowledgement
was 19.864s from Credit and 30.539s from Byline. Every Byline payload also
carried the intended Credit; only the source's Credit payload carried Byline.

Native singleton reads had each shown Credit and Byline on all targets by
51.873s and 51.472s from their respective arrows; those are first-seen, not
stable-completion times. Independent matching-projection reads at 82.391s after
Byline verified all 300 effective and override values, captions, unrelated
metadata, overrides and labels. No observed loss in this workload. Local
transport, no foreground loss or recorder overflow, recorder deadline after
writes settled, cleanup passed. No restoration. This is not an ingestion-overlap
case or a matched Kupua two-arrow benchmark.

### R033 Result: Kahuna 300-File Re-upload, 19 November

300 jobs settled at 141.519s, first described image 3.434s, last storage
acknowledgement 8.083s. All captions, filenames and empty overrides independently
verified; zero metadata writes. Exact identity fingerprints match the already
indexed R032 Kupua files, not the reserved fresh Kahuna copies. Both folders had
identical names and sizes, so the picker guard could not distinguish them.
Keep this as a re-upload observation, not fresh-ingestion parity evidence. The
operator considers a one-second difference immaterial at this scale.

Kahuna's active sampler saw a maximum frame gap of 3.692s (604 gaps over 100ms);
this is a passive observation, not an input test or a matched responsiveness
comparison with the R032 aggregates. Recorder cleaned up. Retained 300 current
editors provide a separate opportunity to test arrow contention before reload.
Fresh retry folder prepared with a 22-byte comment-length guard on the first
file only; pixels, captions, dimensions and the other 299 files unchanged.

### R032 Result: 300-File Kupua Uploads and Stuck Lead, 19 November

300 files, 84,202,261 bytes, serial signed transfers. First complete 2.621s,
last storage acknowledgement 139.954s, all complete 142.609s, all follow-ups
settled 143.233s. 3,886 captured requests, no pending requests at stop and zero
metadata mutations. Independent reads verified all 300 captions, metadata and
labels, with empty overrides. Capture and passive samplers were stopped and
cleaned up. The matched Kahuna scale arm remains unstarted. Passive browser
timing aggregates include the idle tail after completion and are not a
workload-scoped responsiveness baseline.

Top-row sampling showed 132 identity/presence transitions at scroll zero,
including Other uploads before batch rows appeared. The sampler did not
capture the loading label itself. After completion, the operator saw
`Loading image-1511.jpg` and an empty lead slot. The lead was complete, first
in the 300-member filename scope and mapped to position zero, but the resident
position zero was `undefined`; the next rows were ranks 1–14. A fresh filename
page returned the lead first. The image had no edit timestamp, its unchanged
follow-up had confirmed, and its fresh page hit passed the existing fence.
Refreshing through the normal search path restored the lead and cleared the
placeholder, with scroll still zero and no buffer holes.

Source-supported hypothesis: a page issued before follow-up confirmation can
be rejected on publication, while the confirmation publisher only updates
resident image bodies, leaving neither body in that slot. The run did not
capture the original publication interleaving. Reproduce it in a focused test
before choosing a repair that recovers the body without bypassing freshness,
inserting fake results, or masking the placeholder. No product fix or new run.

Follow-up reproduced this interleaving deterministically: a filename page issued
before the no-op observation left the lead slot empty and its neighbor at rank
one. Search now performs one bounded by-ID read only when that page's known
leading hit is fenced out. The fresh body goes through normal admission; a
superseding search or seek cannot publish it to the old slot. Failing-first case,
existing stale-response regression, full units (3,955/117), and build passed.
No post-fix live upload or Playwright run; repeated top-row changes during
arrivals are a separate issue.

### R031 Result: Matched Kahuna No-Auto Uploads, 19 November

Kahuna signed mode, 100 files, 26,404,809 bytes, matched to R030 per file for
byte length, decoded pixels and embedded captions. Each arm used fresh content
identities; load, cache state and run order were not controlled. Kahuna reached
its first described image at 4.316s, last storage acknowledgement at 3.376s, and
all 100 described with its remaining counter at zero at 29.601s. Kupua R030 took
2.614s, 34.711s and 36.528s respectively by its corresponding boundaries.
Kupua was 1.702s faster to the first available image but 6.927s (23.4%) slower
to full availability. U0 parity remains open; neither exception applies.

Independent reads matched the exact 100 submitted hashes to the Kahuna job IDs
and verified all captions and filenames and empty overrides. Zero metadata
writes in either arm. Both returned 400 for 100 loader `QUEUED` POSTs but
completed through storage ingestion. Kahuna captured 1,204 local requests,
no transport errors, pending requests or foreground loss. Recorder cleanup passed.
Earlier singleton samples could include same-named files from R030; they were
not used to establish final membership or correctness.

### R030 Result: Immediate Upload Visibility Check, 19 November

100 fresh captioned copies, 26,404,809 bytes, serial transfers and observation.
First complete at 2.614s, last storage acknowledgement at 34.711s, all complete
at 36.528s and final follow-ups at 37.088s. All 100 captions, effective metadata,
empty overrides and labels independently verified; zero metadata mutations.
1,249 captured requests, no pending requests or non-abort transport errors,
no foreground loss, and recorder cleanup passed. Earlier R022 took 4.711s to
first complete and 39.457s to all complete, on different files. Historical
Kahuna R021 took 32.804s to all available. No causal or parity claim; the exact
size-matched Kahuna arm remains unused.

The operator again saw the top image change during upload. The recorder saw
no nonzero results scroll offset, but did not capture leading row identities.
The short leading-filename strip was verified previously with simulated state,
not with a fresh upload. It does not reserve a full image row or stabilize the
first ready image beneath it. Reopen leading-row UX verification separately
from scroll displacement; capture the pending filename, first visible batch and
other-upload row identities, and geometry before considering another fix.

### R029 Result: Repeated Upload Byline Arrow, 19 November

Settled local R024 batch, 100 images. Saved and independently confirmed a fresh
source Byline before timing. Clicked the same Upload arrow again 8ms after the
first click while the first save was active. The arrow remained enabled and the
UI showed the active batch save, but the identical pending intent reused its
receipt. One receipt, 99 distinct peer PUTs, no source PUT during the timed run,
peak five. All peers acknowledged at 3.141s and confirmed at 4.289s. All 302
captured requests were local; none failed or remained pending. Cleanup passed.

Independent readback verified all 100 effective and override Bylines and
preservation of descriptions, unrelated metadata, overrides and other edits.
This confirms the identical-repeat behavior and the common cap on a live Byline
arrow. It does not exercise a changed value, changed membership, or a repeat
after completion. No product change, upload, restoration, or Kahuna comparator.

### R028 Result: 200-Image Credit Commit, 19 November

One Search Details commit captured 200 distinct images: the 100 R027 targets
and 100 existing uploads from 611–710. All 200 were unmounted in the results pane
at submission. Peak five commands, zero exclusions, 200 PUTs and 612 local
requests with no failed or pending requests, foreground loss or capture mismatch.
Recorder cleanup passed. Timing from the commit:

| Chunk | First submitted | All acknowledged | All confirmed |
|---|---:|---:|---:|
| First 100 | 0.546s | 3.673s | 4.829s |
| Second 100 | 5.152s | 7.551s | 8.637s |

Receipt finished at 8.664s. Independent matching-projection read verified every
effective/override Credit, preserved descriptions, unrelated metadata and edits
including labels, and unchanged selection. This is a scale witness, not a matched
Kahuna comparison or proof of its reported large-selection limit. Values retained.

After R028, generalized the five-command cap by action shape, not field. Existing
101-target Byline fixture reproduced three starts before the change and passed
afterward, including chunking and a guarded distinct-field same-image successor.
Full units 3,954/117 and production build passed. No post-generalization live
mutation or Playwright run.

### R027 Result: Five Bulk Credit Commands, 19 November

Repeated R018's Search Details Credit commit on the exact same 100 Grid IDs,
using a fresh value. Selection hydration and baseline reads were outside timing.
Peak five submitted commands; all 100 acknowledged at 2.986s (matching the last
PUT), observed at 4.053s, and finished at 4.084s. 306 local requests, 100 metadata
PUTs, no failed or pending requests, target mismatch or foreground loss. Recorder
cleanup passed. Independent matching-projection read verified all 100 effective
and override Credits, preserved descriptions, unrelated effective and raw
metadata, and other edits including labels. Selection and test values retained.

Versus R018 at three commands, acknowledgement improved 2.468s and observation
2.488s. R019 Kahuna took 3.277s/12.841s after its Upload arrow; this is an
unmatched UI path and different cohort, not general metadata parity. Retain five
as the local bulk Credit candidate. Individual/co-admitted saves, other fields,
freshness, dispatch release and readback policy unchanged. The extended existing
101-target case failed first at three starts, then passed; full units 3,954/117
passed. No E2E for the candidate. A larger live selection is a separate witness.

### R026 Result: Eight Connected Label Commands, 19 November

Same 100 Grid IDs and Search Details label-add workflow as R016/R025, with a
fresh label and matching before/after canonical projections. Peak eight
commands; all acknowledged at 2.173s, all observed at 2.863s. 203 requests:
100 owning GETs, 100 label POSTs, three mgets. No HTTP or transport failures,
pending requests, target mismatches or foreground loss; recorder cleanup passed.
Every label set matched exactly, with the new label once per image and unrelated
metadata and edits unchanged. Selection unchanged; no restoration.

Versus R025, ACK improved 0.944s and observation 1.348s. Kahuna R011 remains
0.023s/0.163s faster respectively, with a different cohort and uncontrolled local
load. The first post-dispatch mget ran 2.175–2.591s and the last 2.676–2.861s.
Earlier next read could have saved at most about 85ms of scheduling wait in
this trace; no case here for additional routine polling. Median owning GET/POST
was 56/101ms versus 43/87ms in R025; do not extrapolate linear gains beyond eight.
Retain eight as the local candidate; no changes to readback, shared rollout,
metadata concurrency, or action limits. Full units 3,954/117 pass; no E2E for
this candidate.

### R025 Result: Five Connected Label Commands, 19 November

Repeated R016's 100-image Search Details label-add workflow on the exact same
Grid IDs, using a fresh label. Recovered the cohort by expected filenames and
the existing R016 label; selection hydration and the matching canonical baseline
were outside the timed action. Five commands were in flight at peak. All 100
acknowledged at 3.117s (matching the last POST); all were observed at 4.211s.
204 captured requests: 100 prerequisite GETs, 100 label POSTs and four mgets;
all local, no failed HTTP requests, no pending requests or foreground loss, and
recorder cleanup passed. Independent mget verified every exact label set, the
new label once per image, unchanged effective metadata and unchanged non-label
overrides/edits except the edit timestamp. Selection was unchanged.

R016 at three commands took 3.473s/5.031s; R025 was 0.356s/0.820s faster in
this single same-target repeat. Kahuna R011 took 2.15s/2.70s and remains faster.
Local load and elapsed session state were not controlled. The five-slot policy is
still a trial, not parity or a shared rollout decision. Do not remove owning GETs
or lower confirmation safeguards to close the remaining gap.

### R024 Result: Three Signed Submissions, 19 November

100 captioned copies, 26,404,809 bytes, with exactly size-matched Kahuna copies
reserved but not used. Three overlapping storage PUTs were observed. Last
storage acknowledgement was 10.926s, first image complete 8.685s, all complete
38.344s and final follow-ups 39.086s. Independent canonical reads verified all
100 captions, unrelated metadata and labels, with empty overrides and zero
metadata writes. No pending requests or collector errors at stop.

Against the earlier, different-cohort serial Kupua run R022, storage finished
21.717s sooner but full availability only 1.113s sooner, and first completion
3.974s later. These are observations, not a controlled causal comparison.
Full availability remains slower than historical Kahuna R021 (32.804s).
The operator saw repeated changes to the first filename-sorted image while the
pane stayed at the top. The store exposes only ready images, so an earlier
filename finishing later can replace the top row without scrolling. The
three-slot trial was withdrawn; the serial restoration is not a general
guarantee against out-of-order ingestion. Do not reintroduce parallel starts
without a way to keep the leading filename stable and retain early access to
other ready images.

### R023 Result: Guarded Concurrent Upload and Metadata, 19 November

Selected the exact 100 prepared copies (25,409,008 bytes). Credit and Byline
arrows ran at 6.770s and 7.240s with five peers each; the newer individual
Credit followed at 7.726s. Both arrows ran with transfers and automatic
description follow-ups still active. Action-to-acknowledgement was
2.066/2.985/4.407s and action-to-observation was 3.482/3.638/6.087s.
Last storage acknowledgement 46.257s, all uploads complete 55.036s, last
metadata acknowledgement 56.156s, final follow-ups 57.566s. Recorded 112
metadata PUTs, no pending requests at stop, no recorder errors or foreground loss.

Independent canonical read verified all 100 filename descriptions, intended
Credit and Byline (including the newer source Credit), and preservation of
unrelated effective metadata, unrelated overrides and labels. R014 acknowledged
the manual actions in 0.528/0.346/0.275s but lost five descriptions. R023 confirms
correctness under this overlap, not speed parity; actual arrow membership and
runtime conditions differ. R014's loss does not excuse the open U0 or S1 gaps.

The operator observed unrequested scrolling. The pane began at zero, first
moved after the scripted Credit arrow, and continued moving long after the
last scripted edit, ending at 72,273px. The hook regression reproduced a
zero-to-100px move on reflow without input. The fix preserves zero for Current
batch while retaining compensation off the top; focused and full unit checks
passed. No post-fix live upload or full E2E was run.

### R023 Preparation and Editability Repair, 19 November

Operator approved100fresh copies of R014's original1011-1110 sources, with automatic
filename descriptions, Credit/Byline arrows and a newer individual Credit. Existing
ExifTool added only a JPEG comment under ignored
`kupua/node_modules/.cache/overlap-r023/kupua-1011-1110/`.100files/25,409,008bytes versus
R01425,405,130bytes; all100decoded pixel signatures match, descriptions remain absent,
content hashes are distinct/new and originals unchanged. Browser lookup found0existing
prepared identities. Reuse R014 rather than repeat Kahuna's baseline.

Preflight caught R022 Form rows loaded but read-only. R022 completed normally, without
Recheck; this is not a Recheck-specific bug. Displayed enrichment had empty edit links,
while a fresh full response allowed editing. Reload restored all six mounted rows;
fresh full and mget responses both had edit links and no userMetadata.lastModified.
The client accepted timestamp-less canonical image data but then stripped authority
in acceptImageOverlay/resolveImageOverlay solely because its version was absent.

One regression in the existing useEnrichedImage suite reproduced the lost edit link
after an unchanged observation/publication, without Recheck. It failed first; the
two guards now retain authority from the exact accepted read, matching the existing
isLabelAuthorityCurrent rule. Existing permission-revocation coverage is unchanged.
Focused5cases pass; full3953units/117files pass132.42s; build/browser types pass with
existing warnings; source diagnostics clean. Full browser run with retries disabled
passed596/598 in11.5m, NOT clean. Crop dry-run reload readiness (ui-features.spec.ts:543)
and table explicit settled-traversed reload restoration (test declared:2259) timed out.
Both unchanged cases passed isolated with retries disabled (12.2s total). Preserved
artifacts: `kupua/node_modules/.cache/timestampless-authority-e2e/full-run/`. Their traces
contain530/538requests,0metadata writes each,4HTTP failures each and5/4no-status entries;
causes remain unestablished. Do not combine isolated passes into598/598 or label the
failures unrelated solely from zero mutation traffic. Normal Kupua was stopped for
this gate and has not been restarted; Grid was left running.
P-GUARDED-AUTH distinguishes this repair from earlier measurements.
No backend change or new pacing value. R023 has NOT started: stopped its empty recorder
before reload, no files selected/manual actions/mutations. Saved installers survive;
page1 raw captures were cleared by reload, their validated results remain here.
Rebind/revalidate and rearm only after the repair's adoption checks.

### R021/R022: No Automatic Metadata Writes, 19 November

R021 selected the exact100captioned copies1211-1310/26,526,163bytes, with no presets
or manual edits. First image uploaded4.805s, storage complete4.160s, all100uploaded/
described and native remaining counter zero32.804s.1414requests:100local storagePUT200,
1preparePOST200,100queued-statusPOST400,960statusGET200,250singletonGET200,
1image-readGET200 and2otherGET200; zero metadata/preset mutations. Last request43.026s,
recorder stopped89.224s; idle capture tail is not workflow latency. No pending request,
capture error/overflow or sampled foreground loss; all cleanup checks passed.

Independent mget verified100distinct exact images, expected embedded captions and
filenames, unchanged effective metadata/raw overrides/labels against captured initial
image baselines. Full originals were not compared across different projections.
R021 is valid U0 evidence, not yet a Kupua parity result;1211-1310 are now USED.
Stopped page2 __kahunaUploadTiming retains timingSummary/verificationSummary and
private independentVerification. Do not repeat this baseline for the new fixture idea.

R022 used fresh captioned Kupua1311-1410 copies from the ignored cache:100files/
27,742,885bytes, captions/dimensions/unique hashes verified, originals unchanged,
content absent before selection. Exact prepared names/sizes and all100 returned
content identities matched. No presets/manual edits. First image available4.711s,
storage complete32.643s, all100 images available39.457s, follow-ups complete40.662s,
Activity completed40.725s. All100 follow-up items were unchanged, not acknowledged
metadata writes. Independent mget verified100/100exact images, embedded captions,
filenames, preserved effective metadata/raw overrides/labels. No full-original
equality claim across different projections.

R022 captured1260requests:100preparePOST200,100local storagePUT200,
100queued-statusPOST400,130statusGET200,200singletonGET200,186mgetPOST200,
100owning-metadataGET200,278other image-readPOST200 and66aborted image reads.
Those aborts are not pending requests or HTTP failures. Mgets include preparation
and observation, not186identified confirmation retries. Zero metadata/preset
mutations, capture errors/overflow or sampled foreground loss. Last request40.509s;
recorder stopped108.740s with cleanup passed/no pending requests. Idle tail is not
workflow latency. Stopped page1 __uploadOverlap retains R022 timings/verification;
__r022Prepared private manifest and __r020Capture remain.1311-1410 is now USED.

**Speed AND correctness verdict:** both U0 runs pass bounded correctness with zero
metadata mutations. First-image times are comparable (4.711/4.805s); Kupua full-batch
availability39.457s is about20% slower than Kahuna32.804s, and its all-work40.662s
about24% slower. This is provisional ballpark evidence, NOT equal/faster or final
policy acceptance. Kupua storage completion32.643s versus Kahuna4.160s makes the
transfer/preparation path a concrete later tuning lead; the extra unchanged-follow-up
tail after all images are available is1.205s. These different-source, uncontrolled
local runs do not isolate a causal knob or prove reduced polling would close the gap.
Advance to current-candidate upload overlap before tuning one workflow repeatedly.
No product changes or suites. Future matched-source copies follow the approved plan;
do not repeat R021 merely to adopt that fixture refinement.

**Historical R021 preparation, completed:** operator selected resuming tests with
Kahuna1211-1310 first, then fresh Kupua1311-1410. Rechecked all100 prepared Kahuna
content IDs absent from local media-api. Reloaded Kahuna only, clearing the old
current-upload group; rebound its actual uploadManager, zero groups/presets and
enabled signed-upload picker. API root and loader/metadata/auth links verified local.
Saved recorder restored using a permitted inline script after CSP rejected eval;
no policy was changed and no capture/upload started in the rejected attempt.
Fetch and XHR root-read preflights passed, then records cleared. R021/U0 recorder
now waits for1211-1310 (100files/26,526,163bytes), manual driver disabled, armed=false,
zero events/requests/baselines/errors. Prepared-name/per-file-size guard accepts the
manifest and rejects a size mismatch before Upload receives a wrong selection.
Next operator action: native picker selects all100 copied files from
`kupua/node_modules/.cache/no-auto-20261119/kahuna-1211-1310/` with Kahuna foreground.
No file selected yet; do not reinstall the waiting recorder. Kupua's recovered
R020files must not be reused as a fresh-ingestion benchmark.

### Prepared U0 Cohorts, 19 November

**Preparation history below is superseded for R020 by the infrastructure-blocked
result above. Its files have been uploaded; do not select them again. R021 is not run.**

Operator approved preparing and uploading two100-image captioned copies to measure
fresh ingestion without automatic metadata mutations, a question existing-image edits
cannot answer. Neither original1111-1210 nor1211-1310 contained embedded descriptions.
Kahuna's existing upload-jobs path writes a filename when description is missing;
Kupua always submits an if-empty follow-up but returns unchanged without a PUT when
the effective description already exists. Preserve those normal paths, not fake success
or intercept writes. The existing Grid converter recognizes XMP dc:description.

Existing ExifTool created copies with one known XMP description under ignored cache:

| Reserved run | App | Copied range / directory below kupua/node_modules/.cache/no-auto-20261119/ | Files | Bytes |
|---|---|---|---:|---:|
| R020 | Kupua |1111-1210 / kupua-1111-1210/|100|30082933|
| R021 | Kahuna |1211-1310 / kahuna-1211-1310/|100|26526163|

All200 copies have the expected description and positive image dimensions; all content
hashes distinct. The200original source files' aggregate content fingerprint is unchanged.
No dependency installed, product/backend file changed or test suite run. Source corpus
remains untouched. Both generated content cohorts were hashed privately in page1 and
all200 were absent in one local media-api mget lookup before upload. Hashes/bodies stay
in page memory; generated fixtures are local ignored artifacts, not tracked evidence.

At preparation checkpoint, page1 is Kupua Upload with verified live stores/local
destinations and zero preset labels. Saved Upload installer reused for1111-1210;
manual driver disabled, R020/U0 identity/expected description/manifest attached.
Fetch preflight passed after briefly enabling recording (the installer intentionally
ignores pre-selection requests), then restored to armed=false/start=null/zero events,
requests, baselines, actions and errors. Native file input enabled. A capture-phase
selection guard checks all100 prepared names and sizes and blocks mismatches before
React's Upload handler; pure checks accept the manifest and reject a wrong size.
Ten-minute capture bound starts on native file selection. No new file selected yet.

Next: operator selects all100 files from kupua-1111-1210 via the native picker;
verify preparedSelectionMatches and normal capture progress, then zero metadata
mutations and100embedded descriptions independently. Separate ingestion/readability
from if-empty follow-up completion. Do not call unchanged-command checks writes or
silently compare a mistaken source-file selection as U0. Stop recording at settlement;
keep helpers/results. Only then prepare/validate Kahuna R021 with zero presets and
its copied cohort; its recorder is NOT armed. No resets or value restoration.

**Historical R013 preparation, superseded by its failed-driver result above:** operator selected R013 before changing
Kupua settings, so both speed and correctness have a relevant100-image concurrent
Kahuna comparator. Corpus911-1010 contains100 files/27,223,526bytes. Full sample-folder
hash comparison found one alias,944=1995; a bounded local catalogue read returned815
distinct images with none of911-1010 or1995 present. No reset performed.

Kahuna page2 was reloaded to remove old current-upload groups; preset count0,
signed upload and local API/loader/metadata/auth destinations checked. Existing
timing installer restored from sessionStorage; fetch/XHR root-read preflights passed
and their records were cleared before arming. The first preflight checked XHR before
the collector's loadend listener; both requests succeeded, cleanup passed, and the
corrected check waits for listener completion. No upload/edit was sent during setup.
The attached ordinary-control driver waits for at least four editable canonical
images while ingestion and automatic metadata remain active, then Credit arrow,
Byline arrow and newer individual source Credit, requesting200ms gaps. Readiness
is bounded to20s per step, whole capture10min from selection. Actual recipients may
grow between actions; Kahuna includes the source in each arrow. Retain these scope
differences rather than claiming exactly matched writes. No value restoration.
At preparation checkpoint armed=false/driver=waiting, zero actions/errors/requests.
Those checks missed the wrong heading-as-container selector; the corrected populated
membership/control preflight is recorded above. The completed recorder is now stopped.

Current source corpus: `/Volumes/Data/Downloads/Internet Downloads/sample-images-main/docs`,
2,000 JPEGs named `image-1.jpg` through `image-2000.jpg`. Before the latest runs, a
bounded catalogue scan found415 accessible images, including sample filenames1-410
plus1989/1990/1992. Content checks established518=1989,519=1990,591=1992;
filename absence is not proof of fresh bytes. Do not use511-610 as an all-fresh cohort.

411-510,611-710,711-810 and811-910 were checked against those413 present sample
contents and one another with no collisions. All four are now used;811-910 completed
in R012 after the planning checkpoint. No new reset epoch was executed
for this plan. Do not infer catalogue totals by summing submissions or overwrite this
inventory after reset without recording a new epoch.

For each future epoch append: ID/date, operator-authorized scope, reset/setup method,
verified starting-state checks, corpus version/fingerprint, app/backend build/config
identity, cache/seed assumptions and any residual uncertainty. No credentials or raw IDs.

## Per-Run Record Template

Append a record for each new experiment; use null for unmeasured values, never zero.
Small related add/remove actions can share a record only with separate action outcomes.
Use public synthetic cohort references; raw identities/values stay private.

```yaml
id: R023
question: Q2
case: S1
status: planned
app: kupua
variant: proposed-profile-id
authorization: {live_case_selected: false, reset_approved: false}
source: {commit: null, scoped_change_fingerprint: null, runtime_verified: false}
environment: {topology: local, build_flavour: null, backend_builds: null, reset_epoch: null, cache_state: null}
corpus: {version: null, aggregate_fingerprint: null, files: null, bytes: null, order_verified: null}
initial_state: null
comparison: {kind: null, control_run: null, arm_order: null, reset_between_arms: null}
changed_control: null
expected_result_and_falsifier: null
policy:
  write_concurrency: null
  start_spacing_ms: null
  target_limit: null
  queue_and_observation_group_limits: null
  request_and_dispatch_timeouts_ms: null
  read_interval_ms: null
  read_attempt_limit: null
  read_deadline_ms: null
  upload_concurrency: null
  upload_observation_concurrency: null
  upload_observation_interval_ms: null
  autosave_ms: null
  service_budgets_and_backoff: null
targets: {intended: null, actual: null, excluded: null, same_image_overlap: null}
clock: {start_event: null, transport_end_boundary: null}
action_sequence_and_per_action_results: null
timing_seconds: {first_usable: null, control_ready: null, queued: null, first_dispatch: null, last_storage_ack: null, last_write_ack: null, ingestion: null, canonical: null, usable_ui: null}
target_latency: {measure: null, p50_ms: null, p95_ms: null, sample_count: null}
traffic: {measurement_window: null, by_service_and_role: null, peak_in_flight: null, aborted: null, pending_at_cutoff: null}
outcomes: {acknowledged: null, rejected: null, unknown: null, canonically_correct: null, unrelated_preserved: null, input_preserved: null}
responsiveness: {input_or_navigation_blocking: null, position_changes: null, resource_measurements: null}
validity: {foreground: null, collector_errors: null, overflow: null, censored: null, limitations: null}
verification_method: null
verdict: null
next_decision: null
```

For an adopted policy, add a decision record: family/service scope, exact selected
values, supporting and contrary run IDs, correctness/response/resource reasoning,
deployment limits, required gates and rollback condition. Keep empirical values
separate from hypotheses. A blank future collection/delete row is an honest gap,
not evidence for copying today's metadata settings.

## Separate `byIdMax` Decision

### Prepare the Publisher Cohort (untimed)

Use a verified disposable local hosted Search tab with the startup relay.
Load `mixed-edit-guard.js`, `rights-tail-trace.js`, and `mixed-edit-recorder.js`
from `kupua/exploration/experiments/` as scripts in that order. In a fresh
document set `window.__prepareHostedRightsCohort = true`, then evaluate
`hosted-rights-tuning-local.js`. A ready result stages 125 editable targets
with no existing Rights override and two excluded controls; no write has run.
Call `await window.__runHostedRightsSetup()` once. The guarded app editor sets
the same publisher-photography override on all 125 (synthetic Creator A,
publication Daily), then runs the normal derived write. Require a valid result,
125 Rights ACKs and 125 derived ACKs, matching owning/full/indexed values and
preserved controls with restored guard. Do not replay a failed setup. In a
fresh document load the same scripts without the setup flag; the tuning helper
discovers the prepared cohort and returns an aggregate fingerprint. Require
that fingerprint across variants before starting any timed arm.

The cross-app matrix holds `byIdMax=50` fixed. It can identify which workloads
are worth tuning, but cannot select a setting. First obtain the missing
125-target, forward/reverse clean 50 baseline with a disjoint Description edit
triggered at the tenth Rights ACK and an untouched control. For a tuning
comparison, hold hosted source, cohort, backend and submission path constant;
compare 20/50/100 in matched arms varying only `byIdMax`. Record actual per-round sizes or routing,
by-ID GET counts and grouped requests/IDs, not just total batch size. Compare
bulk verification and competing Description latency. Recommend the smallest
setting with repeatable, material completion benefit and acceptable read work
and interactive latency. Retain 50 if the routes do not meaningfully differ
or the result is inconclusive. Apply no default change without operator approval.

| Limit / direction | Rights PUT ACK / derived ACK | App settlement / exact indexed check | Description dispatch / ACK / observed | By-ID GETs / mget calls / mget IDs | PUT / POST counts over 300 ms | Verdict / significant oddities |
| --- | --- | --- | --- | --- | --- | --- |
| 20 / forward, 125 targets | 4.147 / 4.636 s | 5.782 / 7.221 s; 127/127 | Dispatch not retained; 0.429 / 0.944 s | 257 / not retained / 332 | 0 / 0 | Exact; trigger 10; guard restored |
| 20 / reverse, 125 targets | 4.156 / 4.861 s | 5.455 / 6.606 s; 127/127 | Dispatch not retained; 0.560 / 1.076 s | 271 / not retained / 285 | 0 / 0 | Exact; trigger 10; guard restored |
| 50 / forward, 125 targets | 4.394 / 4.957 s | 5.503 / 6.641 s; 127/127 owning/full and indexed | Dispatch not retained; 0.423 / 0.958 s from Description submit | 319 / not retained / 226 | Not retained | Exact, 125 Rights + 125 derived + 1 Description; trigger 10; guard restored |
| 50 / reverse, 125 targets | 3.937 / 4.497 s | 5.054 / 6.187 s; 127/127 owning/full and indexed | Dispatch not retained; 0.329 / 0.851 s from Description submit | 326 / not retained / 226 | Not retained | Exact, 125 Rights + 125 derived + 1 Description; trigger 10; guard restored |
| 100 / forward, 125 targets | 4.877 / 5.503 s | 6.071 / 7.264 s; 127/127 | Dispatch not retained; 0.488 / 1.003 s | 391 / not retained / 126 | 1 / 1 | Exact; trigger 10; guard restored. Slow handlers 389/395 ms; not a clean timing arm. |
| 100 / reverse, 125 targets | 4.288 / 4.963 s | 5.513 / 7.226 s; 127/127 | Dispatch not retained; 0.428 / 0.965 s | 388 / not retained / 126 | 0 / 0 | Exact; trigger 10; guard restored |

Handler screening also found zero Rights PUT or derived POST handlers over
300 ms in both 50 arms (125 samples per route per arm). Each candidate sent
125 Rights PUTs, 125 derived POSTs and one competing Description. Keep 50:
it had the shortest independently verified bulk time in both directions;
100 traded fewer grouped IDs for more singleton GETs without a completion
gain. This was one forward/reverse pair per setting in 50/20/100 order,
not counterbalanced across settings. Per-round sizes and grouped call counts
were not retained, so do not generalize beyond this workload.

### Reverse-order repeat with round counts

For future diagnostics, build with `node kupua/exploration/experiments/build-hosted-rights-rounds.mjs 50`
(or 20/100). The script emits a fingerprinted hosted bundle to the ignored
Kupua cache and never installs it. At browser startup initialize both
`window.__confirmationRoundCounts` and `window.__directMetadataRoundCounts`
as `new Uint32Array(404)`. The runner resets and reports them separately:
the former covers the shared helper, the latter direct singleton and grouped
metadata observation that bypass it. They do not double-count delegated reads.
Bucket 201 means 201 or more. The historical repeat below counted only the
helper; do not infer missing round sizes from its HTTP totals.

Repeat order: 100, 20, 50. Each cutoff used the same build-only numeric round
counter at `readConfirmations` and the same cohort and competing Description
trigger. Round counts cover that shared helper, not every grouped API request;
request counts cover captured app reads and exclude independent verification.
Each arm verified 127/127 in both checks and restored its guard.

| Cutoff / direction | Exact bulk / competing Description observed | Singleton GETs / mget calls / IDs | Confirmation rounds | Rights PUT / derived POST handlers >300 ms |
| --- | --- | --- | --- | --- |
| 100 forward | 6.556 / 0.913 s | 389 / 3 / 126 | By-ID 1-100; one size-100 round | 0 / 1 (310 ms) |
| 100 reverse | 6.389 / 0.893 s | 391 / 3 / 126 | By-ID 1-100; one size-100 round | 0 / 0 |
| 20 forward | 6.298 / 0.966 s | 270 / 7 / 301 | By-ID 1-19; no grouped helper rounds | 0 / 0 |
| 20 reverse | 7.117 / 0.941 s | 119 / 16 / 607 | By-ID 1-10; ten grouped rounds at 21-45 | 0 / 0 |
| 50 forward | 6.639 / 1.032 s | 305 / 4 / 226 | By-ID 1-25; no grouped helper rounds | 0 / 0 |
| 50 reverse | 6.667 / 0.900 s | 296 / 4 / 226 | By-ID 1-25; no grouped helper rounds | 0 / 6 (max 389 ms) |

**Decision: retain 50; no repeatable alternative winner.** The repeat order
split the fastest directions between 20 and 100, unlike the first sweep. The
clean 100 reverse beat the repeat 50 reverse but not the original clean 50
reverse. A larger cohort was not selected: the current workload already
produced >20 grouped rounds and size-100 by-ID rounds. Neither the read-work
trade-off nor the competing edit supports changing the default. This is not
a universal optimum. The instrumented entries were `index-DnLh_OXp.js` (100),
`index-HXM6v0cJ.js` (20), and `index-C2-4cj-K.js` (50). For future local swaps,
use checksum sync and compare the full directory before reload: a quick sync
left the previous HTML when file size and timestamp agreed. If a candidate
does not mount after a verified swap, restore the baseline before retrying.

The cutoff is on images due in one confirmation round, not on selection size.
The initial scan found no eligible publisher overrides. The untimed setup
then verified 125 Rights ACKs, 125 derived ACKs, and 127/127 including both
controls. A fresh hosted document rediscovered the 125 targets and controls
with fingerprint `d06fdf5e3e3426b2`; the mounted `index-BudiwhIy.js` supplied
the two 50 arms. Build and identify the remaining hosted cutoff variants;
the runner's `cap` argument labels the arm and does not change the app cutoff.

Isolated candidates were built under `kupua/node_modules/.cache/rights-cutoff/`
using hosted mode and a build-only transform of the single `byIdMax` value.
Neither the source default nor the local served bundle was changed.

| Cutoff | Candidate entry | Entry SHA-256 | Mounted |
| ---: | --- | --- | --- |
| 20 | `assets/index-C58hgUkt.js` | `e9bc12e8385e3ee16a4fa3facdaa9dc028338549c8647d918a2b295b9efdeaa0` | Verified |
| 100 | `assets/index-CL-13Xky.js` | `1fc9c7e05827ce11409427ee4ebca79e6379b85a7e06ee34dc8aef690b8afc12` | Verified |

The operator approved temporary local swaps. Both served hashes, mounted
entries and cohort fingerprints matched. The exact original bundle was
restored, its served hash rechecked, and the browser reloaded on the original
entry with no active guard. Source default remains 50.
If the candidates route nearly identically, find a workload with informative
round sizes before adding cutoff values. Keep the same competing Description
trigger and report per-round route and size beside the aggregate read counts.
