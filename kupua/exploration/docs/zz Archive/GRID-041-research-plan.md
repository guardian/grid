# GRID-041: Can Grid return the same images faster?

**Archived 21 December 2026. Closed after R1 without a candidate.** See the
[closing backlog entry](../bug-backlog.md#grid-041) and the
[R1 follow-up decision](#r1-follow-up-decision). The later stages below are
retained as historical planning, not active work.

Would an editor using today's Kahuna see a search fill sooner, or wait less for
the next unloaded range, if media-api did less work constructing exactly the
same response? Establish the answer on the shared path on `main`. The case for
changing it must stand without Kupua. A well-supported decision to leave it
alone is a successful outcome.

This is a plan, not permission to edit shared code, install dependencies, start
services, run campaigns, access real systems, deploy, commit or open a PR.
Commission stages separately. Follow the checkout's instructions, including
the [Scala guidance](../03%20Ce%20n%27est%20pas%20une%20pipe%20dream/media-api-work/media-api-91-instructions-for-agents.md)
before backend work. Agree paths for temporary work and cleanup first. Never
switch a valued local stack to TEST to run this study ([GRID-021](../bug-backlog.md#grid-021)).

## Evidence to reuse

| Observation | What remains unknown |
| --- | --- |
| [December phase probe](../editing-gap-closure-evidence.md#label-startup-trace): three local 100-ID Kupua `mget` reads after restart took 402.1-481.9 ms building entities, 30.9-64.6 ms through resolved visible hits and about 6-13 ms assembling the outer response. | The entity timer includes permissions and wrapping. No internal split, steady-state estimate or Kahuna timing. |
| [D3 F5](../03%20Ce%20n%27est%20pas%20une%20pipe%20dream/media-api-work/d3-search-after-04-performance.md#L222) and [reverted prototype](media-api-work/phase-3-d3-searchafter-perf-review.md#L78): warm local JVM, TEST tunnel, 200 hits, about 129 ms building entities and 8 ms serialising. A different writer took 68-81 ms but omitted links. | Neither the 42% headline nor the estimated split measures an equivalent rewrite. Check the original variant before claiming what it signed. Never count omitted work as savings. |
| [ES gzip study](media-api-work/phase-3-d3-searchafter-perf-deep-dive-F1-measurements.md#L545): the apparent 38% one-hit gain disappeared with matched warm-up (69 vs 68 ms). | Tunnel savings do not predict deployed latency. Reuse the pinned-query and server-log method; improve request matching and warm-up checks. |
| [Kupua responsiveness history](../../../e2e-perf/results/perceived-log.js): at `f23f53404`, short PP8 visual settlement was 733 ms direct vs 1,289 and 1,284 ms local API, four runs per entry. | Different queries, projections, transports and client work can contribute. The difference is neither builder time nor a recoverable budget. |

The first two observations imply about 4.0-4.8 vs 0.65 ms per hit. Treat this
as a question about comparability, **not a sixfold regression**. Check revision,
timer boundaries, JVM state, signing and input shape before chasing it. Leave
historical causes unresolved if the inputs cannot be reconstructed. This is
[GRID-041](../bug-backlog.md#grid-041), independent of local Kinesis write stalls
and of Kupua's edit preflight policy.

## R0. Read-only investigation

**Terra 6.1: one bounded source and evidence pass.** Use tracked source, local
Git refs and existing results only. No builds, probes, live reads or file changes.
Return the following in chat, with revision and file:line for each finding.
Record missing evidence, including stale refs; do not assume `main` is deployed.

1. Make a caller table for ordinary Search, AI Search, singleton and branch-only
   `mget`/window/cursor. Trace [Kahuna initialisation and loadRange](../../../../kahuna/public/js/search/results.js#L344),
   [lazy range sizing](../../../../kahuna/public/js/components/gu-lazy-table/gu-lazy-table.js#L79),
   [GET parameters](../../../../kahuna/public/js/services/api/media-api.js#L41),
   [ordinary search](../../../../media-api/app/controllers/MediaApi.scala#L681),
   [detail](../../../../media-api/app/controllers/MediaApi.scala#L920) and
   [branch wrapper](../../../../media-api/app/controllers/ImageQueryController.scala#L258).
   Compare to a pinned main revision. Mark what is absent upstream. Distinguish
   counted one-hit boundary, variable `countAll=false` ranges capped at 200,
   zero-hit polling and AI. The client default of 50 is not a traffic mix.
2. Follow each hit from [ES request and resolution](../../../../media-api/app/lib/elasticsearch/ElasticSearch.scala#L383)
   through source filtering, model reads, wrapper fields, permissions,
   [create](../../../../media-api/app/lib/ImageResponse.scala#L58), Argo and final
   bytes. Tabulate once-per-request vs per-hit vs conditional work. Check actual
   model types, not just field names. Ordinary Search can write embeddings;
   a mapping or writer flag does not prove vector presence. Check the deployed
   configuration *rules* for [signing](../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/aws/S3.scala#L75)
   and [permissions](../../../../rest-lib/src/main/scala/com/gu/mediaservice/lib/guardian/auth/PermissionsAuthorisationProvider.scala#L22).
   Do not infer a network round trip per check or an always-allow local provider.
3. Map existing assertions starting with [ImageResponseTest](../../../../media-api/test/lib/ImageResponseTest.scala),
   controller and ES tests to the R2 contract below. Identify untested branches,
   existing reusable fixtures and exact test commands from the current build/CI.
   Locate existing timing boundaries, especially what server `duration` ends at.
4. Reconcile the evidence above against original reports. For each plausible
   cost give one discriminating observation and one reason it may be small.
   Stop after the tables and at most three open questions that affect R1.
   No general audit, new benchmark framework or speculative rewrite.

**Sol 6.2: only for unresolved technical questions.** Check pinned Play JSON
sources if available: what do root updates, nested updates, deep merges and
identity branches actually copy or share? Check evaluation order, codecs,
error paths and whether a smaller equivalent change is possible. Fourteen
transform stages do not establish fourteen full-tree copies. Inspect history
only where it can distinguish a real change in work. Reject any hypothesis
contradicted by source. Finish with the smallest experiment that can change
the decision; do not commission a second broad read.

**Reading stops here.** It can establish required behaviour, structural waste,
conditional call counts and credible experiments. It cannot rank CPU costs,
show allocations surviving JIT optimisation, recover a missing live population,
or prove a speedup. Stop entirely if the supposed common path is not shared or
the only proposed saving changes the contract.

## R1. Find the cost locally

**Sol designs the probe; Terra repeats the fixed procedure.** Start with one
small local pilot on an identified main build and disposable local data. Verify
the endpoints are local, not tunnels. No measured Kupua campaign is needed.

1. In unchanged Kahuna submit an ordinary search and scroll into an unloaded
   range. Record actual request sequence, effective filters, counts, offset,
   viewport, returned hits and body sizes. Separate startup duplicates and polls
   ([GRID-017](../bug-backlog.md#grid-017)). Pin `until`, order and scope, and verify
   the same ordered inputs and relevant content in memory across repeats. A date
   bound does not freeze edits. Include a second ordinary query with a different
   image mix. Use the observed range size as primary; 25 and 200 bracket it.
2. Record build, JVM/version/options, heap, collector, host load, cache state,
   effective provider and principal class, uploader mix, thumbnail CDN, PNG and
   imgproxy settings, actual signature counts, vector presence/dimensions,
   field expansions, metadata, usages, leases, collections and exports. Record
   distributions, not records. Note which production characteristics are unknown.
3. Compare cold and warm requests separately. Establish uninstrumented handler
   and browser timings first. Use sparse aggregate timers around resolved hits,
   permission decisions, builder and outer response, with an observer-off control.
   Avoid logging or timing every transformation. ES `took`, client elapsed,
   scheduling, hit decoding and HTTP transfer are different intervals. Do not
   assign an unexplained remainder to JSON.
4. Reuse about 200 representative resolved wrappers in memory. Outside the
   timed loop prepare inputs; inside, run the real builder and consume results.
   Measure final byte serialisation separately. Sample CPU and allocations with
   JFR or an approved equivalent; inspect GC and waits. Compare with the actual
   request profile. Avoid counting nested samples twice. If sampling misses a
   short operation, repeat the batch, not the network request.

| Competing explanation | Cheapest local discriminator |
| --- | --- |
| Signing or URL construction | Compare real signing with a deterministic same-shape stand-in, keeping links. Count source, optional PNG and thumbnail separately. Detail can also request signed optimised sizes. |
| Base writer, vectors or final encoding | Compare otherwise matched fixtures with and without vectors. Measure resolution, model-to-JSON and JSON-to-bytes separately. |
| Transform allocations or metadata/rights round trips | Attribute stacks to JSON updates, `Edits` decoding/re-encoding, rights parsing and nested writes. Check allocation volume as well as CPU. |
| Permission wrapper or business logic | Compare wrapper and builder on identical hits and grants; separate uploader shortcuts, provider calls, validity, quotas, persistence, aliases, links and actions. |

These are attribution controls only. Never ship a stub, omit data or benchmark a
weakened candidate. If useful, repeat the December `mget` shape cold and warm
on the branch, with matched inputs. Do not compare one revision's `mget` to
another's GET as a treatment effect.

**Gate:** report elapsed ms/request, CPU and allocated bytes/hit (mark sampling
estimates), variance, unassigned time and one candidate or stop. For sequential
work, estimate possible handler savings as the measured fraction of handler
elapsed time in the target times the fraction plausibly removable. Do not mix
CPU sample shares with elapsed time. No fixed 30% component threshold. Stop if
even the optimistic saving is immaterial, only appears cold or on atypical data,
or requires a business-rule change. If evidence is inconclusive, name the one
missing comparison before expanding the study.

### R1 results

**21 December 2026, initial local pilot. Decision: inconclusive for a candidate; do not
start R2.** Entity construction dominates these ordinary GETs. Its whole
elapsed time is not a savings budget. The samples separate signing from other
builder work but do not price a particular equivalent change.

**Build and inputs.** Pinned `fe16218011a8557dc65e42adf683aeab9e519021`
(`mk-grid-041`, separate checkout). Browser discovery used unchanged Kahuna with
its development bundle at 1440 x 900. Counted startup requested one hit;
the initial uncounted range requested 40; window scroll to 5,700 px requested
50 at offset 75. The free-only view had 125 matches; `nonFree=true` removed
the default free filter and exposed 5,911. Reused the existing local ES and
LocalStack without seeding or uploads. No TEST, tunnels or deployed instances.

HTTP attribution used `sbt 'media-api/Universal/stage'` and the staged jars'
Play production entry point on loopback, bypassing the launcher defaults for
deployed config paths. Corretto 25.0.5.1, G1, 512 MiB initial/2 GiB max heap;
host 10 logical CPUs, 32 GiB RAM, load average about 7/10/11 at one check.
Local test user, Internal tier, existing permissions provider reading local
S3; no authorization bypass. Local metrics retries and changing JVM/host
conditions are potential noise, not assigned to a specific phase.

Replay ordinary GET at offset 75, descending upload time, `countAll=false`, no
explicit metadata expansion, pinned `until=2026-12-21T16:02:39.000Z`. Use both
free-only and all-visible at 25/50, and all-visible at 200. Validate ordered
IDs on every repeat and compare the original 250 distinct ES documents before
and after each timed block, in memory. The documents had one uploader, no
vectors, optimized PNGs, nonempty leases, usages, collections or exports in the
sample. Returned URLs witnessed one source and one thumbnail signature per
hit, no CDN thumbnail bypass, no PNG or detail imgproxy signatures. These are
local workload characteristics, not production estimates. Decoded bodies
were about 196-204 KB at 25, 392-408 KB at 50, and 1.55 MB at 200.

**Uninstrumented HTTP.** Separate request-handler log duration from local
HTTP elapsed through body consumption. The first workload request on the
fresh staged JVM was 692/929 ms (handler/HTTP, all-visible 50; ES was already
running). Subsequent phases on that JVM are not fresh cold starts. The first
three 46-request blocks each used one lead request, four five-cell warm-up
rounds and five observations per cell. Warm-up medians across cells were
333/212/192/183 ms in block 1, 200/168/290/124 with JFR, and 126/121/112/133
with JFR off again. The profiled block did not settle by the proposed warm-up
rule; use its samples for attribution only, not an observer-overhead estimate.

| Ordinary GET | First warm handler, median [range] ms | Later JFR-off handler, median [range] ms | Later JFR-off HTTP, median ms |
| --- | ---: | ---: | ---: |
| All-visible 25 | 101 [94-130] | 70 [61-73] | 75.3 |
| Free-only 25 | 97 [95-127] | 64 [57-72] | 70.4 |
| All-visible 50 | 181 [155-203] | 145 [131-153] | 153.6 |
| Free-only 50 | 169 [127-208] | 137 [122-165] | 145.0 |
| All-visible 200 | 623 [577-644] | 463 [418-475] | 480.4 |

**Phase probe.** Another 46 requests on a fresh staged probe JVM: 15 warm-ups,
30 interleaved timer-off/on requests (three pairs per cell), and one separate
batch request not used as HTTP latency. Timers measured ES through resolved
hits, three per-hit permission decisions, real `create`, remaining entity
wrapping, and outer Argo plus eager byte encoding. Join the ES client log and
resolution timer by request ID; ES `took` is not elapsed client time. The
probe used file logging only; compare off/on within that JVM, not its absolute
times against the first staged launch. For all-visible 50, paired on-minus-off
server differences were +22/+3/-35 ms; at 200, -29/+73/+99 ms. Observer overhead
is unresolved, particularly at 200. Do not treat these as treatment effects.

| Cell | Handler off/on ms | ES took / client / resolve ms (nested) | `create` ms [range] | Permissions / wrap / outer ms |
| --- | ---: | ---: | ---: | ---: |
| All-visible 25 | 77 / 78 | 3 / 11 / 1.56 | 64.1 [57.6-71.5] | 0.07 / 0.09 / 1.05 |
| Free-only 25 | 83 / 80 | 3 / 12 / 2.01 | 67.8 [63.8-78.6] | 0.08 / 0.09 / 1.07 |
| All-visible 50 | 140 / 158 | 4 / 14 / 3.13 | 137.6 [87.3-145.0] | 0.34 / 0.18 / 1.38 |
| Free-only 50 | 145 / 139 | 4 / 14 / 3.74 | 120.2 [107.8-141.8] | 0.34 / 0.19 / 2.01 |
| All-visible 200 | 505 / 578 | 8 / 31 / 11.77 | 527.8 [497.6-552.6] | 0.60 / 0.75 / 7.71 |

The last table shows component-wise medians, not additive tuples. About
0.7-1.7 ms per measured all-visible 50 handler remained outside the explicit
phases. The ES-through-resolved timer was 14.7-16.2 ms for those three calls;
client and resolve spans can overlap or sit outside one another's log
boundaries, so do not subtract their medians to manufacture an ES remainder.

**In-memory cross-check.** Reused the 200 all-visible resolved wrappers and
their prepared grants; two warm-up and five measured batches on one request
thread. The real builder returned the complete tuple for each hit. The outer
probe separately consumed the eager Play body from prebuilt entities, including
Argo assembly. Builder median **487.2 ms elapsed / 225.5 ms thread CPU /
1,072,392 allocated bytes per hit** (elapsed range 439.8-508.7 ms, CPU range
215.2-234.3 ms; CPU median **1.13 ms/hit**). Outer median **4.27 ms elapsed /
4.26 ms CPU / 41,527 bytes per hit**. Allocation figures are JVM per-thread
counters, not retained heap; timings and thread CPU are per 200-hit batch.
The wall/CPU gap is unassigned; the pilot did not establish how much was
scheduling versus waits or GC.

**What the sampling says.** The 20-second profile recorded 475 CPU samples
and 3,448 weighted allocation samples; selected JFR method timing emitted no
events. Exclusive CPU groups: 115 in signing, 198 in other `create` work,
18 in hit resolution, 14 in outer JSON/bytes, 3 in permissions, 12 in other
ES client stacks and 115 elsewhere. Within the 198 non-signing builder
samples, first matching attribution included 58 deep merges, 35 base writer,
27 edit wrapping, 18 links/actions and 56 unattributed; remaining samples
were other smaller groups. Weighted allocation estimates are consistent with
substantial writer and deep-merge allocations, not a measurement of how much
an equivalent rewrite can remove. There were 13 young GC events, about 41 ms
combined pauses (8 ms max) in the whole capture. Neither samples nor allocation
weights are interchangeable with handler wall time.

**Gate and handoff.** Do not optimize permissions or final serialization on
this evidence. Keep signing, links and required data. On the broad 50-hit
phase sample, `create` was about 87% of handler elapsed; a 10% handler target
would need roughly 12% removable *builder elapsed* before considering variance.
The profile does not show that fraction is removable. The one missing
comparison is a stable, same-input 50-hit elapsed split of the non-signing
JSON enrichment block versus the intact builder, with a representative richer
cohort and an observer-off control. Establish that budget before proposing an
equivalent change. No timed browser-settlement claim, full cold-pair series,
vector/PNG cost, parity result or R2 work. 184 timed-procedure GETs including
warm-ups and the batch, plus bounded browser discovery; no candidate or new
benchmark framework retained. Temporary source probes, script and raw JFR
recording were removed; the staged build was refreshed from restored source.

### R1 follow-up decision

**21 December 2026: stop without a candidate. R2 remains closed.** The
[builder's contiguous enrichment block](../../../../media-api/app/lib/ImageResponse.scala#L110)
is real CPU work, but even a 10% handler target would require removing most
of that block. Its current measurements and semantics do not support that
degree of avoidable work. Allocation pressure is worth noting, not grounds
for an upstream latency change on its own.

Based on Astra's challenge, reused the two 50-hit cohorts from the initial
pilot (same pinned main, cutoff/order/scope and staged loopback runtime, real
builder and signer, 512 MiB/2 GiB G1). The two cohorts contained 100 distinct
documents; their IDs, order and source documents remained unchanged. Six
unobserved warm-up batches per cohort passed the exploratory 20% stability
gate across successive two-batch means. Then eight balanced off/on pairs per
cohort, 32 measured in-memory batches. Three setup GETs, two sample-loading
GETs and six ordinary HTTP off/on pairs (17 total). The in-memory results
exclude ES, permissions and encoding; the HTTP cross-check keeps all three.
Coarse counters were placed around the existing phases, not individual JSON
operations. Native thread CPU and allocated-byte deltas are not CPU or
allocation samples. Ranges below are observed, not confidence intervals.

| 50 hits | Whole builder off, elapsed / CPU ms | URL block elapsed / CPU ms | Enrichment elapsed / CPU ms | Enrichment allocated bytes/hit |
| --- | ---: | ---: | ---: | ---: |
| All-visible | 146.2 [134.0-182.7] / 71.4 | 113.2 [106.0-125.3] / 43.2 | 19.1 [17.9-19.7] / 19.0 | 501,394 |
| Free-only | 135.3 [95.4-154.6] / 65.9 | 103.1 [80.2-121.8] / 37.4 | 18.9 [17.0-22.1] / 18.1 | 535,569 |

Whole-builder allocations with timers off were 1.08/1.12 MB per hit;
enrichment accounts for roughly half. Observed base writing was 3.9/3.5 ms,
rule preparation 4.1/3.4 ms, and links/actions 2.5/2.0 ms (all-visible/free-only
medians). Explicit phases left 0.27/0.24 ms of builder wall time unassigned.
The large wall-minus-thread-CPU gap was concentrated in the existing opaque
URL construction block, not in enrichment. This does not establish the
cause of the gap or that any URL work can be removed.

Paired whole-builder timer-on minus timer-off medians were -1.7/-4.4 ms
(ranges -39.0 to +15.5 and -24.6 to +28.9). On HTTP, server medians were
171 ms off and 139.5 ms on; every timing request in its pair happened to be
faster. That is residual variation, not evidence that timers improve the
handler. HTTP enrichment itself was 17.4 ms median [16.2-24.1], independently
placing it in the same range as the in-memory probe. There is no measured
end-to-end Kahuna benefit and no firm observer-overhead estimate.

At the earlier 145 ms uninstrumented handler median, 14.5 ms would be needed
for an illustrative 10% gain, about 76% of the measured 19.1 ms enrichment
block. Even removing the entire block would be an unattainable ceiling of
about 13%. Required URL placement, `Edits` resource writing, validity, cost,
persistence, rights translation and wrapper behavior remain in that ceiling.
Inspection of the staged Play JSON 3.0.6 bytecode (`JsPath.json.update`,
`PathReads.jsUpdate`, `JsObject.deepMerge`) confirmed recursion for overlapping
object values, not a blanket full-tree copy for every update. A root update
can still revisit overlapping objects. Neither this nor the earlier hot
merge stacks identifies a specific equivalent change that recovers 14.5 ms.

Both existing cohorts gave essentially the same enrichment budget. Do not
construct an artificially rich corpus just to reopen the gate. Revisit only
with evidence of a materially different ordinary workload or a specific
contract-preserving operation with a credible recoverable budget. No response
or policy changes were retained, no production parity was claimed, and no R2
candidate was selected.

## R2. Prove equivalent behaviour before timing a candidate

**Sol 6.2, after candidate approval.** Keep a pinned unmodified baseline as the
oracle. First compare baseline with itself to expose nondeterminism. Verify the
comparator rejects a missing capability and changed nested value. Then run both
implementations with the same resolved hits, wrapper fields, configuration,
principal, quota state and clock. Compare the complete tuple and final Argo/HTTP
response, not a projection of what Kahuna displays.

- Compare exact values, null vs absent, numeric representation, array order,
  URI, links and actions including order, methods and templates. Check wire bytes
  with deterministic inputs; investigate even key-order differences. No blanket
  sorting, ignored subtrees or silent acceptance of changed failure behaviour.
- Exercise internal and restricted tiers, uploader and non-uploader, independent
  grants and denials, deletion eligibility, visibility, download restrictions,
  validity and reasons, persistence, aliases and syndication. Test sensitive
  branches only in isolated fixtures. Preserve each route's existing semantics;
  unrelated policy findings require separate private review.
- Check legacy and custom rights together, override precedence, missing edits,
  newline handling, file metadata expansion, embedding variants and wrapper
   field collisions. [Cost](../../../../media-api/app/lib/ImageResponse.scala#L216)
   uses original plus override rights before [display translations](../../../../media-api/app/lib/ImageResponse.scala#L350).
   Preserve nested resources and [capabilities](../bug-backlog.md#kup-044).
- Compare signer inputs, counts and exact placement using deterministic outputs.
  Independently exercise real local signing, checking correct asset, disposition,
  expiry and usable URL including CDN/PNG/detail variants. Never strip signatures
  and call that equality. Control time-dependent decisions or report a blocker.
- Reuse representative fixtures for distinct paths and compare thousands of
  varied local inputs when available. State unique coverage and gaps; repetitions
  are not new cases. Cover ordinary and AI collections, singleton, empty, missing
  and failure outcomes, plus branch consumers separately. Keep focused durable
  regressions, not a second production writer or a permanent copy of the old one.

Change one measured cost only. If transforms warrant it, consolidate enrichment
inside the existing builder, retaining base writer, rules, signing and links.
If another cost wins, reassess its ownership and risk first. No field removal,
parallel builder, cross-request caching, query changes or permission shortcuts.
Run focused tests then the relevant full Scala and Kahuna gates from R0. Check
the branch integration separately. **Any unexplained difference blocks promotion.**

## R3. Demonstrate a local gain

**Sol fixes the protocol; Terra executes it unchanged.** Before comparing,
declare the primary Kahuna range/query mix, meaningful absolute and relative
gain, tolerable regression bounds and sample budget. A provisional target is
about 10% lower typical multi-hit handler latency, not an agreed threshold.
Use a baseline-vs-baseline pilot to estimate noise and choose independent blocks
and repetitions. If the budget cannot distinguish the target, report that.

1. Compare baseline A and candidate B on identical isolated batches, then clean
   uninstrumented HTTP builds differing only by the patch. Balance AB and BA
   fresh-JVM pairs. Use identical warm-up rules based on stability, cap warm-up,
   and report cold results separately. Fix connections, hardware and cache policy.
2. Repeat observed ranges and representative sizes (25/50/100/200 as useful),
   counted one-hit startup, zero-hit control and detail. Test bounded concurrent
   local browsing at equal offered load; count completions, failures, queueing,
   CPU, allocation and GC. Confirm a separate matched branch `mget` benefit
   under the backlog gate; it cannot substitute for Kahuna.
3. Report each workload's samples, p50/p95, absolute and percentage differences
   and 95% intervals from independent paired blocks, not individual hits. Keep
   failures, slow runs, exclusions and reasons. Do not claim tail safety from
   sparse observations or equivalence from a non-significant result. Confirm
   the chosen candidate on held-out queries after exploratory tuning.

**Gate:** require a repeatable material ordinary GET gain beyond noise, a
credible mechanism, parity, no meaningful regressions within declared bounds
and a small maintainable patch. No TEST deployment for a microbenchmark alone.

## R4. Confirm on TEST and decide

**Operator-controlled, separately authorised.** Agree deployment owner, build
IDs, observation window, read rate, total request cap, health stop conditions
and rollback first. No PROD experiments, shared load test or non-local writes.

- Compare pinned main and main plus only the candidate. Prefer matched isolated
  deployments with interleaved reads; otherwise use baseline/candidate/baseline
  and repeat if authorised. Verify serving versions, instance mix, configuration,
  stable warm-up and background load. One deployment per arm cannot rule out
  time effects. Roll back on errors, drift or operational concern.
- Replay authenticated, bounded Kahuna-shaped GETs and join requests uniquely
  to server logs. Exclude unrelated polls by identity, not just time window.
  Check result order and content drift. Report handler timings separately from
  network and browser timings. Use the same unchanged Kahuna build and viewport.
- In Kahuna measure submit to first correct visible result, full visible range
  and scroll to newly populated rows. Distinguish real identities from placeholders
  and thumbnail readiness from metadata arrival. Match cache state, distance and
  achieved position. Do not claim a visible win from a server metric alone.
- Optional [Kupua campaigns](../../../e2e-perf/README.md) are operator-run only.
  `--use-deployed-media-api` requires a compatible branch deployment, not plain
  main. Keep local API, deployed TEST and direct ES separate. Skip a new direct
  comparison unless it answers a specific remaining question.

**Decision:** recommend an upstream proposal only with measured Kahuna benefit,
correctness evidence, bounded regressions and a reviewable single implementation.
CPU/GC savings support the case; a CPU-only case needs separate exceptional
operational justification. If uncertain, report uncertainty and stop. No PR,
deployment or backlog closure follows automatically.

## Handoff between stages

Return one compact record: decision (stop / inconclusive / proceed), revision
and topology, reproducible procedure and limits, workloads and sample counts,
before/after metrics with uncertainty, parity results, exclusions, cleanup and
the next unresolved question. Retain only safe aggregates and synthetic fixture
recipes. Keep private data in memory; never save response bodies, credentials,
signed URLs or raw sensitive profiles in the repo. Remove temporary probes and
verify the final measured build. Keep exploratory results out of canonical logs.

Use Terra 6.1 for bounded lookups, repeatable runs and tabulation; Sol 6.2 for
technical interpretation, harnesses, changes and test design. Reserve Astra 6.3
or Opus 5.5 for disputed scope, high-risk trade-offs or the final upstream case.
Pass the compact record forward rather than repeating the entire investigation.