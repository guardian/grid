# Editing Performance: At a Glance

**Assessment: 19 December 2026. Kupua versus Kahuna, the legacy Grid frontend.**
Eligible singleton saves now confirm by ID. The hosted contention crossover
saved 1,489 and 526 ms on Description, with no repeatable bulk slowdown; it
does not establish a capacity gain. The earlier Rights experimental default was
48; the current branch uses bounded 100 per Rights group, while unrelated edits
remain at 48. Hosted testing at 100 improved on old Kupua, not Kahuna. The older
small-upload Description gap was not reproduced in
later Vite diagnostics.
Ordinary small edits repeatedly start sending later; Location at 500 targets
favors Kupua on final ACK with independently verified values. There is no overall
parity verdict, bulk cutoff, or change to polling cadence.

This is a synthesis of recorded evidence, **not a fresh benchmark of the current
checkout**. Most observations are disposable-local; source shape, cohorts and
completion signals vary. The [full studies](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md)
retain every observation and qualification through this assessment.

## Where to Act

```mermaid
flowchart TB
    A[Editing comparison] --> B[Measured slower]
    A --> C[Protect demonstrated gains]
    A --> D[Fill comparison gaps]
    B --> R[100 Rights: candidate advanced ACK\nAssess interaction and service cost]
    B --> U[Small edits: later first send\nUpload gap not reproduced in Vite]
    C --> L[100 Library and 500 City\nVerified local advantages]
    C --> V[Large uploads and overlapping edits\nKeep correctness ahead of counters]
    D --> M[Date, People, Subjects and list replacement]
    D --> O[Photoshoot, leases, collections, crops]
    classDef gap fill:#fff0ed,stroke:#b74230,color:#522319;
    classDef gain fill:#e5f5ed,stroke:#23734d,color:#16472f;
    classDef unknown fill:#edf3fa,stroke:#466a92,color:#233f60;
    class R,U gap;
    class L,V gain;
    class M,O unknown;
```

The [work plan](editing-performance-plan.md) orders investigations. Operating
rules and reusable recorders belong in the [comparison playbook](browser-playbook/editing-comparisons.md);
execution contracts belong in the [mutation architecture](00%20Architecture%20and%20philosophy/mutation-architecture.md).
The larger Rights window is wired on the current branch; the evidence does not
establish Kahuna parity or justify faster polling. Existing gains are behavioral/performance
requirements, not a requirement to retain their implementation.

The [by-ID crossover](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-hosted-by-id-contention-2026-12-19)
supports faster confirmation when the individual image is current before Search.
It does not shorten the write, speed Search visibility, or change bulk routing.
Per-save Activity counts now preserve already-confirmed work across overlapping
chunks. The header still summarizes whichever operations are active.

## Largest Recent Gaps

### Rights: 100 Images

Seconds from Save to **last derived-metadata acknowledgement**, lower is better.
Actual bracket order is Kahuna / hosted Kupua / hosted Kupua / Kahuna.

```mermaid
%%{init: {"themeVariables": {"xyChart": {"plotColorPalette": "#27758a"}}}}%%
xychart-beta horizontal
    title "100 Rights changes: final derived write ACK"
  x-axis ["Kahuna K1: 4.761", "Kupua H1: 9.064", "Kupua H2: 6.825", "Kahuna K2: 5.258"]
    y-axis "Seconds" 0 --> 10
    bar [4.761, 9.064, 6.825, 5.258]
```

Kupua's final-eight targets spent about **3.38 s** between Rights ACK and
matching Rights/grant evidence, versus about **0.57-0.64 s** in Kahuna.
Derived dispatch followed Kupua's match in about 1 ms: that is not the main wait.
Both apps perform confirmation; they use different read paths.

Final checked values matched, but one Kahuna arm's immediate independent read
found four old Bylines; a later read and another arm were correct. The served
hosted bundle matched its local artifact, not independently proven build ancestry.
This chart is an ACK comparison, not an all-correct visibility timestamp.
[18 December bracket](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#rights-confirmation-path-local-bracket-18-december).

**19 December attribution:** two correct 100-target Vite actions now identify
same-target scheduler and readback boundaries. In the second, gate readiness was
at 2 ms and preflight took 259 ms. The final eight spent 4.100-4.561 s in the
observed scheduler wait; snapshots showed unfinished-command and shared-permit
bounds. Their read-budget waits were 0-0.1 ms, and match-to-derived dispatch
was 1-6 ms. Earlier sampled responses had the current grant but stale Rights.
The other action included two tail targets requiring a third poll at about
3.46 s after their own ACK.

These instrumented local observations do not establish recoverable seconds,
earliest backend visibility or the cause of the earlier hosted bracket. They
do narrow the next experiment: isolate the unfinished-command bound while
holding write/read concurrency fixed. More write permits or faster polling are
not the default response; other control-tail targets later showed substantial
post-match permit waits.
[Completion-tail attribution](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-completion-tail-2026-12-18).

**Counterfactual:** a current Vite [100-target ABBA](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-unfinished-counterfactual-2026-12-19)
held write/read budgets fixed and raised only the per-action unfinished window.
For matching Creator transitions, final derived ACKs advanced by 1.224 and
2.666 s, while requested mget IDs increased by 73 and 43. All 102 checks passed
per arm. Two reversed overlap pairs also showed later unrelated Description
PUTs under the candidate, with substantial variation. A
[provisional offline log match](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-offline-log-check-2026-12-19)
places most of the worse PUT interval outside the application-handler span;
browser/server arm correlation and transport attribution remain incomplete.
The acceptable interactive/service budget also remains open; this is a diagnostic
lead, not an adopted policy or production-capacity result.

A subsequent [lean reversed-order comparison](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-lean-fairness-2026-12-19)
found candidate Description PUT/ACK delays of 24-44 / 43-87 ms across matched
transitions. A 1.9 s receipt delay appeared in one pair but not the other;
its cause remains unknown. Matched local handlers took 49-80 ms. Bulk derived
ACKs advanced 1.05-1.65 s while app mget IDs rose by 40-45. This remains a
local diagnostic, not an adopted setting.

A [later disjoint-cohort confirmation trace](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-description-confirmation-2026-12-19)
found stale bodies in both arms and a longer candidate matching-read interval;
slot and post-match waits were short. Network/server attribution and causality
remain unresolved.

Separate, instrumented same-target control and candidate traces both sampled
current-grant/stale-Rights before a joint match. The candidate's actual final
target also reached a recorded publication call and return after its derived
ACK; neither trace establishes earliest index visibility or paint. Five other
control-tail targets waited approximately 143-194 ms to reacquire a permit,
so post-match wait is not always negligible. These traces are not the matched
timing bracket.

### Rights: 10 Images

**Hosted follow-up (12 images):** replacing an isolated early Rights poll
with a by-ID read did not give a repeatable speedup. Across matched Creator
transitions, final derived ACK moved 127 ms earlier and 686 ms later; app
settlement moved 704 ms earlier and 719 ms later. All targets and controls
passed independent checks. The candidate was removed; the 48-command window
and existing polls are unchanged. [Hosted crossover](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-hosted-rights-isolated-by-id-retry-2026-12-19).

One local publisher-Creator pair, final derived ACK in seconds:

```mermaid
xychart-beta horizontal
  title "10 Rights changes: final derived write ACK"
  x-axis ["Kahuna: 1.224", "Vite Kupua: 3.935"]
  y-axis "Seconds" 0 --> 4
  bar [1.224, 3.935]
```

Both passed all target/control checks. Recipients were disjoint with equal
starting Rights; store versus form submission, response boundaries and other
starting metadata were not matched. This is a preliminary local gap, not a
balanced curve or an explanation of the tail.
[Ten-target study](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-vite-ten-2026-12-19).

At one target, a [same-target pair](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-window-boundary-2026-12-19)
had derived ACKs of 1.279 s Vite and 1.777 s Kahuna; both passed 3/3 checks.
Kahuna's Rights ACK alone took 1.136 s, so the single pair does not establish a
client advantage.

At 48/49 targets, [same-cohort pairs](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-window-boundary-2026-12-19)
had final derived ACKs of 2.939/2.828 s Vite and 2.608/2.376 s Kahuna, with
all checked values preserved. Reconditioning runs varied; no threshold or
stable ordering follows from these sequential samples.

At 500, one [same-cohort creator pair](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-500-2026-12-19)
finished its derived ACKs at 23.710 s Vite and 25.748 s Kahuna, with 502/502
checks passing in each. This single sequential local pair is not a production
capacity result or a general speed ranking.

At 101, a [same-cohort pair](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-group-rollover-2026-12-19)
finished derived ACKs at 6.214 s Vite and 4.293 s Kahuna, with 103/103 checks
passing in each. Its neighboring 100-target pair was 6.936 / 5.191 s, with
102/102 checks. Different Creator transitions and sequential setup mean these
observations do not establish a rollover penalty or its cause.

### Small Uploads: Automatic Filename Description

Ten captionless JPEGs, 2,253,844 bytes per app. Seconds from file-input change
to **last filename Description ACK**. Bars group observations by app, not run order.

```mermaid
%%{init: {"themeVariables": {"xyChart": {"plotColorPalette": "#27758a"}}}}%%
xychart-beta horizontal
    title "10 uploads: final automatic Description ACK"
  x-axis ["Kahuna 1: 3.664", "Kahuna 2: 3.825", "Kupua 1: 5.532", "Kupua 2: 5.835"]
    y-axis "Seconds" 0 --> 7
    bar [3.664, 3.825, 5.532, 5.835]
```

Last observed COMPLETED statuses were close: **3.305-3.554 s Kahuna** versus
**3.552-3.606 s Kupua**. Final Description ACKs were not. All ten effective
Descriptions matched independently. At 15 files both Kupua ACKs were also
later. At 20, each corresponding Kupua run was later, although ranges overlap;
40 was mixed and 60 favored Kupua. Do not invent a size cutoff or pool these
points into a universal upload curve.
[17-18 December series and limits](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#hosted-upload-comparison-1718-december).

**Disposition:** retain the older hosted deficit, but do not assume it is a
current reproducible client delay. In the later
[same-target Vite 1/10 diagnostic](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-tail-local-2026-12-18),
COMPLETED-to-Description dispatch was 495 / 253 ms. Build, files and corpus
differed; headers did not establish decoded readiness or admission, and one
batch mget failed for an unknown reason. These samples neither explain nor
refute the older gap. A same-build hosted discriminator is conditional work,
not another upload-size campaign or a reason to retime retries.

## What the New Evidence Changes

| Finding | Engineering consequence |
| --- | --- |
| Rights tail snapshots reach unfinished-command and shared-permit bounds; some continuation waits are substantial. The unfinished-window candidate advanced both matched local transitions but requested more IDs. | Investigate the interactive and service trade-off before adoption; do not infer capacity or optimize polling from sampled misses. |
| Ten-target Description sends at 172-189 ms versus Kahuna 6-9 ms; label removal at 144 versus 1 ms; City at 184 versus 4 ms. | A repeated small-edit startup cost deserves source-level review. Freshness/merge protection must have an equivalent replacement before removing reads; fewer requests alone do not prove lower service cost. |
| Location ACK leads reverse on repeat at 100/101; Kupua leads both 500-target pairs with checked preservation. | No size threshold or rollover penalty is established. Do not add a small/large policy split from these points. |
| Keywords source/peer actions preserve peer-only values at 1/10/100 peers, using synthetic Form membership against local Grid. | Useful correctness/workflow coverage, not a fresh-upload curve or a matched Kahuna speed comparison: Kahuna Upload has no equivalent Keywords arrow. |
| The mixed/inherited Location guard blocks Kahuna's extra Country payload before transport; Kupua preserves the inherited field. | KAH-004 is a real outgoing-payload finding with a source-supported override consequence, not an observed persisted loss or a successful Kahuna timing. |

The current Rights study tracks remaining comparison and correctness gaps in
its finite manifest. The controlled current-versus-candidate comparison supports
a local lead, not adoption: neither a saturated bound nor a later successful
read establishes earliest visibility or an acceptable service cost.

## Comparison Map

Times below are **Kupua / Kahuna**, in seconds. ACK = final relevant HTTP
acknowledgement; app = each client's own signal, not an equivalent guarantee.
Independent checks are described in the sources; none of these rows proves
production capacity, every field's preservation or universal correctness.

| Workflow / volume | Best useful evidence | Assessment |
| --- | --- | --- |
| [Description overwrite / 1](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#settled-singleton-description-13-december) | ACK 0.212 / 0.140; app 1.361 / 0.697. Distinct targets, one pair. | Small-edit lead, not a proven removable poll delay. Later attribution found matching-body publication about 1 ms. |
| [Description append and overwrite / 10](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-description-batch-2026-12-18) | Append ACK 0.402 / 0.564; overwrite 0.422 / 0.260. App signals 1.476 / 1.158 and 1.453 / 0.829. | Correct mixed-caption operations; Kupua's prerequisite reads precede dispatch, while Kahuna performs more image reads. One local bracket, not a selected optimization. |
| [Label removal / 1, 10](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-label-removal-matched-2026-12-18) | ACK at 1: 0.126 / 0.215; at 10: 0.321 / 0.245. Both apps first sampled correct at the same nominal 1.1 s offset. | Kupua sends later; ACK leads differ by volume. App signals differ and coarse sampling cannot establish equal visibility times. |
| [Location City / 1, 2, 10, 100, 101, 500](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-location-city-only-2026-12-18) | At 100/101 ACK leads reversed on repeat. At 500, Kupua ACK 14.838-15.651 / Kahuna 15.888-16.941. | Correct matched pairs at 1/10/100/101/500; the two-image inherited Kahuna payload was blocked. No stable cutoff established. |
| [Credit / 100](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#r018r019-settled-100-image-credit-comparison-19-november) | ACK 5.454 / 3.277; later observation 6.541 / 12.841. Recipients/signals differ. | Historical source shape; not today's parity verdict. |
| [Label add / 1, 10](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#small-label-add-ten-target-pilot-13-december) | App 0.748 / 0.716 at 1. Ten-target pilot 2.319 / 0.852; first sampled correct 2.145 / 1.198. | Singleton near; ten-target gap needs its prerequisite/write/index phases, not generic retiming. |
| [Label add / 100, 300, 500, 1,000](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#label-add-scale-1162-image-corpus-12-december) | ACK at 100: 2.611 / 2.667; at 500: 10.704 / 8.397. App at 1,000: 21.317 / 24.386. | Mixed by endpoint/volume. Not a universal Kupua win or deficit. |
| [Label add / 1,500](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#label-add-1500-targets-12-december) | ACK 34.266 / 34.309; app 35.503 / 50.528. | Useful large-action result; different corpus from the smaller series. |
| [Library add and remove / 10, 100](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#library-add-and-remove-1510-image-corpus) | App at 10: add 1.939 / 0.954, remove 1.517 / 1.135. At 100: add 4.443 / 30.437, remove 4.465 / 30.702. | Protect large-action gain. Kahuna selection-wide refresh amplification is a measured contributor, not proof of a faster shared scheduler. |
| [Delete and Undelete / 5, 10, 100, 500](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#delete-and-undelete-same-cohort-scale-13-december) | Original larger Kupua results used the serial lifecycle path. | Superseded baseline, not a current laggard. Small pairs also predate the overlap change. |
| [Lifecycle / later 500 repeat](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#shipped-source-shape-repeat-500-lifecycle-targets-14-december) | Kupua overlap receipt: Delete 14.901, Undelete 23.009; historical Kahuna completion 18.442, 22.431. | Improvement supported by 101/201 controls. Not a new matched pair: historical cohort identity and observers differ. |
| [Captionless JPEG upload / 2-100](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#hosted-upload-comparison-1718-december) | Repeated 2/5/10/15/20/40/60; single 100. At 100, Description ACK 31.495 / 36.796. | Historical 10-15 deficit is not reproduced by the newer, different Vite diagnostic. App completion contracts differ. |
| [Mixed-format upload / 7, 17](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#seven-large-mixed-format-files) | Seven-file filename ACK 23.245 / 24.155. Older correct [17-file bracket](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#upload-parity-local-bracket-12-december): about 106.4 / 98.8 at status-or-filename ACK. | Seven is one pair; 17 is a different workload/source shape. Transfer lead alone did not explain later processing completion. |
| [Mixed-format upload / 34](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#mixed-upload-34-files-12-december) | Kupua 34/34; Kahuna abandoned 14 late jobs and lacked 13 follow-up Descriptions. | Kahuna's earlier stop is not correct completion. |
| [500 uploads with Credit edit](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#500-files-with-an-overlapping-credit-edit) | Kupua preserved 500 Descriptions and Credit. Valid fresh Kahuna arm lost the edited target's Description (KAH-003). | Real failed outcome, not a speed win. |
| [No-auto-edit upload / 100, 300](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#r042-result-preserve-existing-captions-without-an-edit-20-november) | Historical 100: 28.048 / 29.601, zero metadata writes; earlier Kupua result was slower. | Current-build comparison gap, not an outstanding 20% regression by assumption. |
| [Independent Description during 100 Rights edits](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#description-during-100-rights-edits-disposable-local-grid) | First PUT idle 70-90 ms, overlap 493-502 ms. All intended values checked. | Slower prerequisite reads, not a demonstrated admission hold in this bracket. |
| [Rights Upload source/peer](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-form-source-peer-2026-12-19) | Kupua ten-peer Form action verified all derived fields; Kahuna's fresh two-file arrow sent no derived POST and left peer fields empty. | Different cohorts and recipient counts; the incomplete Kahuna outcome is not a speed win ([KAH-005](bug-backlog.md#kah-005)). |
| [Rights in Detail](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-detail-2026-12-19) | One Vite form save: derived ACK 1.358 s, next edit ready 3.019 s; 3/3 checks. | Actual Detail UI, not a matched Kahuna Detail timing. |
| [Five concurrent Rights actions](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-competing-actions-2026-12-19) | 250 targets, 252/252 checked; live observer max 96 waiters / 34 IDs per poll. | The 200-ID boundary was exercised only by a separately controlled 201-waiter fixture, not by this live action. |

## Coverage Still Needed

This is a comprehensive **family map**, not comprehensive measured coverage.
Reuse a representative command path; split materially different semantics, not
every field/count permutation. "Missing" means no adequate matched timing was
identified in this excavation, not that the feature is unimplemented.

| Family | Paired timing volumes available | Other evidence / next coverage gap |
| --- | --- | --- |
| Ordinary text overwrite | 1 and [10 Description](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-description-batch-2026-12-18); older 100 Credit and 300 arrows | Shared command evidence; refresh only where source changes affect the question. |
| Description append/prepend/if-empty | [10 Description append](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-description-batch-2026-12-18) | Prepend and upload-origin if-empty are distinct paths; mixed baselines differ from overwrite. |
| Date, Location | Location: verified 1, 10, 100, 101 and 500-target local pairs; mixed/inherited Kupua witness | [Location City-only preservation](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-location-city-only-2026-12-18) includes a 100/101 boundary and two 500-target pairs; these do not establish a crossover. Kahuna's inherited-Country payload was blocked; Date remains open. |
| Keywords, People, Subjects | Keywords: Kupua-only 1, 10 and 100 peers | [Keywords source-to-peer](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-keywords-source-to-peer-2026-12-18) preserves peer-only values; Kahuna Upload has no equivalent Keywords arrow. People and ordered Subjects remain open. |
| Label add | 1, 10, 100, 300, 500, 1,000, 1,500 | Kupua-only 3,910 live; 5,000 synthetic. Neither establishes Kahuna capacity at that scale. |
| Label removal/list replacement | [1 and 10 label removals](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-label-removal-matched-2026-12-18) | Multi-step replacement, partial outcomes and larger matched removals remain open. Collection-pressure trials are not label evidence. |
| Rights and derived metadata | [1, 48/49](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-window-boundary-2026-12-19), [10](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-vite-ten-2026-12-19), [100/101](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-group-rollover-2026-12-19) and [500](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-500-2026-12-19), with [same-target tail diagnostics](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-completion-tail-2026-12-18) | [Same-target category/clear](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-category-clear-2026-12-19) passed in both; nonempty inheritance remains open. The [manifest](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-rights-coverage-manifest-2026-12-19) tracks other gaps. New pairs are not balanced and use different submission boundaries. |
| Library | 10 and 100, both directions | No requirement to repeat the known 100-target mechanism. |
| Photoshoot | No matched timing | Set/clear and old/new shoot sibling rights effects are a correctness priority. |
| Collection membership | No matched Kahuna timing | [Local cross-client read witness](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#collections-local-membership-and-tree-witness-12-december); [100/200 pressure](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#local-collection-membership-pressure-24-november) includes an unknown outcome. |
| Leases | No matched timing | [Cross-client replacement/removal witness](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#leases-cross-client-replacement-witness-12-december); add versus replace/clear have different hazards. |
| Delete/Undelete | 5, 10, 100, 500 on older path | Kupua serial/overlap 101/201 and later 500; retain protected-target and restore/archive checks. |
| Manual crop / Full frame | No matched timing | Local cross-client saves, refusal and fixture discovery study; no justified small-batch discovery optimization. |
| Collection tree administration | No matched timing | Create/delete witness; distinct from membership, never image deletion. |
| Upload | No-auto 100/300 historical; JPEG and mixed volumes above | [Vite 1/10 same-target tail](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#study-upload-tail-local-2026-12-18) adds partial phase attribution, not a Kahuna pair. Current no-auto, presets, duplicates and failure/recovery remain distinct workloads. |
| Download / Share | No matched current interactive timing | Adjacent workflows, not metadata writes; include partial ZIP and URL-limit outcomes where relevant. |

Cross-family sources: [12 December coverage](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#investigation-coverage-12-december),
[legacy capability inventory](01%20Research/01-kahuna-editing-inventory.md),
[current visual coverage](mutation-ui-visual-ledger.md#integrated-current-inventory).

## Correctness and Historical Corrections

- **KUP-060 is closed, not an open scheduling mandate.** The operator closed it
  on 18 December after demonstrated ordering repairs and a controlled hosted
  99/99 witness. The original 17/19 exclusions were real and remain unattributed.
  [Owning disposition](bug-backlog.md#kup-060).
- **Progress coalescing was a prototype, not today's source policy.** The
  historical "Default enablement" section describes an experimental state;
  current [dispatch](../../src/lib/metadata-edit-execution.ts#L495) and
  [store publication](../../src/stores/metadata-editor-store.ts#L1189) are
  immediate. The [later live 3,910-target bracket](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#full-corpus-label-progress-without-concurrent-verification-15-december)
  did not establish repeatable completion or browsing benefit. Do not revive it
  from its synthetic speedup alone.
- **Known server hazards remain separate.** Whole-map replacement across clients
  ([GRID-020](bug-backlog.md#grid-020)), collection removal
  ([GRID-011](bug-backlog.md#grid-011)), lease replacement
  ([GRID-027](bug-backlog.md#grid-027)) and Photoshoot side effects
  ([GRID-029](bug-backlog.md#grid-029)) limit guarantees. Frontend timing changes
  must not worsen them; this task authorizes no backend repair.
- Earlier journal costs, long manual queue waits and serial lifecycle results
  predate targeted fixes. Their measurements remain evidence of those versions,
  not active acceptance gates. UI issues and still-unverified observations stay
  in the [visual ledger](mutation-ui-visual-ledger.md#appendix-findings-and-gaps),
  rather than being rediscovered as performance tasks.

## Maintaining This Overview

This file is the short assessment, graph and coverage index, not the detailed
run ledger. Put full dated records and tables in
[Full Studies](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md),
group related arms by question, preserve study IDs and link the affected rows
here directly to those records. Keep source shape, endpoints, correctness and
confidence explicit; do not duplicate setup or experiment narratives here.
Recipes belong in the playbook, defects in the backlog and as-is mechanics in
architecture. Update the work plan when the recommended next question changes.
