# Editing Performance: At a Glance

**Assessment: 18 December 2026. Kupua versus Kahuna, the legacy Grid frontend.**
There is no overall parity verdict. Rights is the clearest recent bulk laggard;
small automatic-Description uploads have a narrower repeated gap. Library at
100 targets favors Kupua. Lifecycle improved after the old comparisons. Several
families still lack matched timings. Correctness failures are not speed wins.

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
    B --> R[100 Rights: largest recent gap\nNo safe timing change selected]
    B --> U[10-15 captionless uploads\nInvestigate post-status wait first]
    C --> L[100 Library: much faster\nLifecycle: bounded overlap improved]
    C --> V[Large uploads and overlapping edits\nKeep correctness ahead of counters]
    D --> M[Metadata variants and label removal]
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

**Next:** look for equivalent fresh evidence already available on the actual
completion tail. The later grant-attributed shadows found no final-eight
opportunity. Spending a retry early delayed misses; retaining it can add read
work. No additional polling or candidate timing bracket is justified by those
samples alone. [Counterfactuals and local follow-up](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#rights-read-opportunity-controlled-counterfactuals-18-december).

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

**Next:** separate image/edit-grant readiness, follow-up scheduling, prerequisite
reads and service time. Status completion alone does not make editing safe.

## Comparison Map

Times below are **Kupua / Kahuna**, in seconds. ACK = final relevant HTTP
acknowledgement; app = each client's own signal, not an equivalent guarantee.
Independent checks are described in the sources; none of these rows proves
production capacity, every field's preservation or universal correctness.

| Workflow / volume | Best useful evidence | Assessment |
| --- | --- | --- |
| [Description overwrite / 1](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#settled-singleton-description-13-december) | ACK 0.212 / 0.140; app 1.361 / 0.697. Distinct targets, one pair. | Small-edit lead, not a proven removable poll delay. Later attribution found matching-body publication about 1 ms. |
| [Credit / 100](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#r018r019-settled-100-image-credit-comparison-19-november) | ACK 5.454 / 3.277; later observation 6.541 / 12.841. Recipients/signals differ. | Historical source shape; not today's parity verdict. |
| [Label add / 1, 10](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#small-label-add-ten-target-pilot-13-december) | App 0.748 / 0.716 at 1. Ten-target pilot 2.319 / 0.852; first sampled correct 2.145 / 1.198. | Singleton near; ten-target gap needs its prerequisite/write/index phases, not generic retiming. |
| [Label add / 100, 300, 500, 1,000](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#label-add-scale-1162-image-corpus-12-december) | ACK at 100: 2.611 / 2.667; at 500: 10.704 / 8.397. App at 1,000: 21.317 / 24.386. | Mixed by endpoint/volume. Not a universal Kupua win or deficit. |
| [Label add / 1,500](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#label-add-1500-targets-12-december) | ACK 34.266 / 34.309; app 35.503 / 50.528. | Useful large-action result; different corpus from the smaller series. |
| [Library add and remove / 10, 100](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#library-add-and-remove-1510-image-corpus) | App at 10: add 1.939 / 0.954, remove 1.517 / 1.135. At 100: add 4.443 / 30.437, remove 4.465 / 30.702. | Protect large-action gain. Kahuna selection-wide refresh amplification is a measured contributor, not proof of a faster shared scheduler. |
| [Delete and Undelete / 5, 10, 100, 500](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#delete-and-undelete-same-cohort-scale-13-december) | Original larger Kupua results used the serial lifecycle path. | Superseded baseline, not a current laggard. Small pairs also predate the overlap change. |
| [Lifecycle / later 500 repeat](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#shipped-source-shape-repeat-500-lifecycle-targets-14-december) | Kupua overlap receipt: Delete 14.901, Undelete 23.009; historical Kahuna completion 18.442, 22.431. | Improvement supported by 101/201 controls. Not a new matched pair: historical cohort identity and observers differ. |
| [Captionless JPEG upload / 2-100](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#hosted-upload-comparison-1718-december) | Repeated 2/5/10/15/20/40/60; single 100. At 100, Description ACK 31.495 / 36.796. | Investigate 10-15; preserve larger-workflow behavior. App completion contracts differ. |
| [Mixed-format upload / 7, 17](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#seven-large-mixed-format-files) | Seven-file filename ACK 23.245 / 24.155. Older correct [17-file bracket](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#upload-parity-local-bracket-12-december): about 106.4 / 98.8 at status-or-filename ACK. | Seven is one pair; 17 is a different workload/source shape. Transfer lead alone did not explain later processing completion. |
| [Mixed-format upload / 34](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#mixed-upload-34-files-12-december) | Kupua 34/34; Kahuna abandoned 14 late jobs and lacked 13 follow-up Descriptions. | Kahuna's earlier stop is not correct completion. |
| [500 uploads with Credit edit](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#500-files-with-an-overlapping-credit-edit) | Kupua preserved 500 Descriptions and Credit. Valid fresh Kahuna arm lost the edited target's Description (KAH-003). | Real failed outcome, not a speed win. Separate guard-aborted Kahuna arm is invalid instrumentation. |
| [No-auto-edit upload / 100, 300](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#r042-result-preserve-existing-captions-without-an-edit-20-november) | Historical 100: 28.048 / 29.601, zero metadata writes; earlier Kupua result was slower. | Current-build comparison gap, not an outstanding 20% regression by assumption. |
| [Independent Description during 100 Rights edits](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#description-during-100-rights-edits-disposable-local-grid) | First PUT idle 70-90 ms, overlap 493-502 ms. All intended values checked. | Slower prerequisite reads, not a demonstrated admission hold. Keep admission. |

## Coverage Still Needed

This is a comprehensive **family map**, not comprehensive measured coverage.
Reuse a representative command path; split materially different semantics, not
every field/count permutation. "Missing" means no adequate matched timing was
identified in this excavation, not that the feature is unimplemented.

| Family | Paired timing volumes available | Other evidence / next coverage gap |
| --- | --- | --- |
| Ordinary text overwrite | 1 Description; older 100 Credit and 300 arrows | Shared command evidence; refresh only where source changes affect the question. |
| Description append/prepend/if-empty | No equivalent current pair | Ordering/merge fixtures and upload if-empty witnesses; mixed baselines differ from overwrite. |
| Date, Location | No equivalent current pair | Distinct merge/matching rules; compare representative set/clear with current eligible inputs. |
| Keywords, People, Subjects | No equivalent current pair | List/order and partial membership paths; source-to-peer arrow waits for observed source. |
| Label add | 1, 10, 100, 300, 500, 1,000, 1,500 | Kupua-only 3,910 live; 5,000 synthetic. Neither establishes Kahuna capacity at that scale. |
| Label removal/list replacement | Historical selection evidence, no current matched pair | Removal and partial multi-step results need their own representative witness. |
| Rights and derived metadata | 100, with earlier smaller attribution | Other category/clear behavior; missed/unknown derived step; preserve current-grant check. |
| Library | 10 and 100, both directions | No requirement to repeat the known 100-target mechanism. |
| Photoshoot | No matched timing | Set/clear and old/new shoot sibling rights effects are a correctness priority. |
| Collection membership | No matched Kahuna timing | Local add/remove/cross-client reads; older 100/200 pressure includes an unknown outcome. |
| Leases | No matched timing | Cross-client replacement/removal; add versus replace/clear have different hazards. |
| Delete/Undelete | 5, 10, 100, 500 on older path | Kupua serial/overlap 101/201 and later 500; retain protected-target and restore/archive checks. |
| Manual crop / Full frame | No matched timing | Local cross-client saves, refusal and fixture discovery study; no justified small-batch discovery optimization. |
| Collection tree administration | No matched timing | Create/delete witness; distinct from membership, never image deletion. |
| Upload | No-auto 100/300 historical; JPEG and mixed volumes above | Current no-auto, presets, duplicates and failure/recovery are distinct workloads, not one curve. |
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

Update the affected comparison/coverage row when a decision changes; label
source shape, endpoint, correctness and confidence explicitly. Future studies
should add a short dated result under Study Records: question, compared variants,
measurements, correctness, limitations and disposition. Keep setup recipes in
the playbook, defects in the backlog and implementation mechanics in architecture.
Do not grow another chronological agent diary here.

## Study Records

No new experiment ran for this consolidation. The linked archive contains the
original measurements; this overview changes their routing, not their values.
