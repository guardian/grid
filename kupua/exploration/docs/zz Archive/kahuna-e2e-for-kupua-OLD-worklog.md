# Kahuna–Kupua E2E Parity Worklog

> **Playbook & Rules:** [kahuna-e2e-for-kupua-OLD-workflow.md](kahuna-e2e-for-kupua-OLD-workflow.md) | **Canonical Guide:** [kahuna-e2e-for-kupua-OLD.md](kahuna-e2e-for-kupua-OLD.md)
> Sanitized ledger only: never paste raw reports, URLs, credentials, tokens, or browser state. Exceptions are constructed Kahuna Features UI links and constructed local launcher links described in the workflow; never copy URLs from private reports.
> Private run directories live under `~/code/grid-kupua-e2e/`.

## Autonomous Progress (Since Latest Full Scan: `run-4JL55O`)
- **Autonomous sessions completed:** 1
- **Retained hooks / env flags since this scan:** `GRID_E2E_CORE_TEXT_EDITOR` (conservative-OFF; not in verified defaults). Earlier hooks remain in Section 2; upload entry remains unpromoted by explicit exception because no focused run passed all controls.
- **Estimated failure reach addressed since this scan:** Credit and Copyright save/readback and Byline cancellation passed in the final focused run; Byline save and other text-editor outcomes remain unverified.
- **Open decisions (Section 3) / Accepted unbridged diffs:** 0 open / 5 unbridged (`kahuna-e2e-for-kupua-OLD-accepted-diffs.md`)
- **Provisional bugs (Section 4):** 2 `KUP-PROV`, 0 `KAH-e2e-PROV`.

## 1. Full E2E Run History (Feature Breakdown)

| Run ID | Profile & Date | Total | Pass | Fail | Skip | XFail | Not-Run | Notes / Top Blockers |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `run-sGQXSE` | `--scan --quick` (baseline 1) | 716 | 13 | 700 | 0 | 3 | 0 | Predates skips/config bridge; 169 saved-session failures, 237 image-readiness |
| `run-S8zTFR` | `--deep-scan --quick` (baseline 2, ~114m) | 716 | 42 | 671 | 0 | 3 | 0 | Predates skips/config bridge; 5 setup pass; top cohorts: 43 Upload, 44 Usages, 16 Add'l Metadata |
| `run-i3XkqO` | `--conservative-scan --quick` (2026-12-24, ~96m) | 716 | 50 | 546 | 118 | 2 | 0 | 5/5 setup passed; 117 ordinary skips and one expected-failure-project skip; 9 prior failures now pass, 116 now skip; one prior pass is now an intentional Photo Sales skip |

### Latest Full Run — Breakdown by Feature Area (`run-i3XkqO`)
The 716 scan cases are 713 ordinary feature cases plus three expected-failure cases; the five setup checks are reported separately. Feature-area grouping uses the matched generated test paths and original Gherkin feature names.

| Feature Area | Cases | Pass | Fail | Skip | XFail | Notes / Focused Evidence |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Search | 198 | 28 | 138 | 32 | 0 | Search-link readiness remains deliberately off; compare focused pilot below |
| Single-image metadata / remaining | 180 | 0 | 154 | 26 | 0 | Includes supported workflows and skip-classified cases; do not infer every skip is correct |
| Additional Metadata | 21 | 8 | 13 | 0 | 0 | Toggle and ordinary Source click are on; copy/native-link differences remain |
| Upload | 44 | 0 | 42 | 2 | 0 | Upload setup is on; pill locators are deliberately off |
| Usages | 47 | 0 | 36 | 11 | 0 | Subsection opening is on; group/row locators are deliberately off; see KUP-073 |
| Labels / Keywords | 73 | 1 | 70 | 2 | 0 | Pill locators are deliberately off despite focused evidence |
| Collections | 29 | 0 | 23 | 6 | 0 | |
| Domain Metadata | 36 | 0 | 0 | 36 | 0 | Explicitly out of scope |
| Other surfaces | 70 | 0 | 68 | 2 | 0 | |
| Kahuna / Quotas | 15 | 13 | 2 | 0 | 0 | 2 Kahuna/general + 11 Quotas passes; 13 unchanged from baseline, not parity evidence |
| Expected-failures project | 3 | 0 | 0 | 1 | 2 | Two expected failures and one classifier skip |

### Latest Verified-Adapters Diagnostic (`run-4JL55O`, 2026-12-26)

- `--verified-scan --quick`: 716 cases; 138 pass, 452 fail, 124 skip and 2 expected failures. All five setup checks passed; all 721 reported tests match progress, with no global errors, flaky tests, duplicates or uncompleted tests. Cleanup and stop markers were observed.
- Versus prior verified diagnostic `run-a0mc9R`: 721 exact joins, no fallback or unmatched cases; 26 failures became passes, six failures became classifier skips, 452 failures remained failures and all 112 prior passes remained passes. Six continued failures reached a later Gherkin step, 328 remained at the same step and 118 were unclassifiable. Same-step comparison does not establish within-step progress.
- The profile changed: syndication read, lease save/delete, rights editor and upload permissions are now enabled; upload entry and search-link readiness remain deliberately OFF. The six new skips are advanced-search-help scenarios newly classified unsupported, not fixes. Only representative skips have been runtime-verified. The 13 unchanged Kahuna/Quotas service passes are not frontend parity evidence.
- Focused overlays: syndication `run-mhEQdL` (4/4), lease save `run-XucpX2` (3/3), rights `run-BOXzmn` (4/4) and lease delete `run-6t0c6P` (3/3) matched current passes. Upload permissions `run-ekSZaq` matched three passes and one failure. Upload entry `run-CUfM4N` had one pass-to-fail because this full profile disables the entry adapter; its separate upload control changed fail-to-pass for an unestablished reason. Profile differences limit direct comparison.
- Feature totals (pass/fail/skip): Search 31/129/38; single-image metadata/remaining 51/103/26; Additional Metadata 9/12/0; Upload 7/35/2; Usages 14/22/11; Labels/Keywords 13/58/2; Collections 0/23/6; Domain Metadata 0/0/36; other 0/68/2; Kahuna/Quotas 13/2/0. The expected-failures project adds one skip and two expected failures.

### Previous Verified-Adapters Diagnostic (`run-a0mc9R`, 2026-12-25)

- `--verified-scan --quick`: 716 cases; 112 pass, 484 fail, 118 skip and 2 expected failures. All five setup checks passed; all 721 reported tests have matching progress, with no global errors, flaky tests, duplicates or uncompleted tests. Cleanup and stop markers were observed.
- Profile enables the verified adapters, including metadata editors, labels, upload pills, usage reads and parity locators; search-link readiness remains deliberately OFF. The 13 unchanged Kahuna/Quotas service passes are not frontend parity evidence. Skips remain only partially runtime-verified.
- Versus conservative `run-i3XkqO`: 721 exact joins, no fallback or unmatched cases; 63 failures became passes, one pass became a failure, 483 failures remained failures, 49 passes remained passes, and skips/expected failures were unchanged. This cross-profile comparison measures adapter lift and downstream blocker exposure, not conservative parity movement; the older baseline has no profile marker.
- The pass-to-fail case checks that a selected result card's label is plain text, not a link. In `run-a0mc9R` the added no-search-pill check found one pill; the earlier profile did not run that check. Source renders result labels as buttons and guards their search action in selection mode, so the earlier native-link absence alone did not establish plain-text semantics. The later add-control assertion was not reached; actual click behavior was not tested.
- Compared failures reached a later Gherkin step in 42 cases, the same step in 311 and were unclassifiable in 131; same-step does not establish within-step progress. Prior focused target/control samples `run-KG4a8H`, `run-aejGDc`, `run-tv165d` and `run-eUeV3P` matched 13/13 current passes.
- Feature totals (pass/fail/skip): Search 28/138/32; single-image metadata/remaining 29/125/26; Additional Metadata 9/12/0; Upload 6/36/2; Usages 14/22/11; Labels/Keywords 13/58/2; Collections 0/23/6; Domain Metadata 0/0/36; other 0/68/2; Kahuna/Quotas 13/2/0. The expected-failures project adds one skip and two expected failures.

### Conservative Baseline Comparison (`run-i3XkqO`)

### Completion, joins and interpretation
- `progress.jsonl` contains all 721 expected rows: auth 4, gate 1, features 713 and expected-failures 3. All five setup checks passed. The report has zero global errors, zero flaky tests, and ~96.2 minutes duration. Stack logs contain cleanup-complete and stopped markers. The report metadata does not independently label the conservative profile; that designation comes from the supplied run context.
- Joined by `(project, test ID)`: 721/721 exact matches to `run-S8zTFR`; no fallback join was needed. Of the 671 previously failing ordinary cases, 9 now pass, 116 now skip and 546 remain failed. Of 42 previously passing ordinary cases, 41 remain passed and one is now skipped by the explicit Photo Sales exclusion in `search-chips`; this is an intentional out-of-scope skip, not a product regression, but that assertion was not rerun. The expected-failures project changed from three failures to two failures plus one skip.
- Source-order check confirms 55 current ordinary failures reached a later Gherkin step and 343 remain at the same Gherkin step as the prior run. Another 148 failures are not order-classifiable from the available progress/source match (147 lack a unique scenario-title match; one step string did not map). Progress records the Gherkin failure/last-started step, not progress within a step; same-step counts therefore do not prove an unchanged internal action or blocker.
- The 117 ordinary skips and one expected-failure skip are excluded before their scenario assertions. Only seven representative skips have prior runtime checks; do not treat all 118 as conclusively validated or as covered negative assertions. The two operator-excluded `@todo` stories are absent from discovery, not skips or not-run cases.
- The 169 expired saved-session failures belong to the older `run-sGQXSE`; they are not evidence about `run-S8zTFR` or this run. The 13 unchanged service/Quotas passes are infrastructure/service outcomes, not parity.

### Focused-run overlay
- `run-gxt7cj`: 15/15 label/keyword stories passed with the then-current focused locators; all 15 IDs fail in this full run with those locators forced off. That earlier trial preceded the native-link assertion guard and is not evidence that current link assertions pass with the flags on: two such controls failed in `run-PLRRfs`.
- `run-MSIy91` and `run-KBAU8m`: 17 Usages group examples (6 pass, 11 fail) and 11 row examples (9 pass, 2 fail). All 28 matching IDs fail here because the read locators are forced off. Preserve the recorded KUP-073 behavior differences.
- `run-BTnZDI` + `run-Dg6EEI`: 51 search-link cases (5 pass, 39 later step, 7 later within the same step); 10 request-sensitive cases were excluded from that focused evidence. The full-profile adapter is off: 42 matching cases fail and 9 are classifier-skipped, including five cases that passed in the focused pilot. This is profile-controlled, not a regression.
- `run-8DCNqE`: 9 Additional Metadata cases (5 pass, 4 fail); the same IDs are 7 pass and 2 fail here. `run-hLqMCM` covers config and representative skips. `run-P642PT` remains a 12-scenario calibration sample (4 pass, 3 fail, 5 skip, plus 5 setup passes), not a full-run baseline.

### Candidate seams, ranked by eligible reach and cost
1. **Search-link readiness — 42 currently eligible cases from a 51-case earlier trial; low trial cost.** The earlier evidence shows five unchanged passes and advancement in the other 46 before the classifier skipped nine of those IDs; ten request-sensitive cases remain excluded. The conservative full profile intentionally forces the existing adapter off, so this is not a new seam or a regression.
2. **Upload editor/action readiness — up to 42 current eligible failures; medium/high cost and uncertain genericity.** Upload setup already runs. The five focused setup stories cleared setup but stopped at their first editor action; the full run's Gherkin-step comparison shows only three later-step advances and 39 same-step failures, with within-step progress unresolved. A focused sample would need to distinguish readiness from field/editor semantics before proposing a shared hook.
3. **Do not broaden Usages, Labels/Keywords or Additional Metadata locators generically.** Their focused passes are useful controls, but the profile deliberately leaves these locators off; Usages includes documented semantic differences (KUP-073), while the remaining metadata failures include asserted copy and native-link behavior that must not be normalized.

## 2. Shared `e2e-tests/` Edit Ledger (New Autonomous Hooks)
<!-- Pre-existing local hooks are listed in kahuna-e2e-for-kupua-OLD.md; log only hooks added/modified in autonomous runs here. -->

| File | Symbol / Hook | Env Flag | Conservative-Off? | Diff (+/-) | Kupua Counterpart | Purpose & Status |
| --- | --- | --- | --- | --- | --- | --- |
| `e2e-tests/steps/upload/helpers.ts` | `metadataFields` / `uploadPage` | `GRID_E2E_METADATA_EDITORS` | Yes | +6/-5 | `steps/upload/helpers.ts` | Scope metadata to the submitted Kupua row and locate Credit's editable combobox; focused target and controls passed. |
| `e2e-tests/steps/upload/metadata-editor.steps.ts` | `uploadAndOpenEditor` | `GRID_E2E_METADATA_EDITORS` | Yes | +5/-1 | existing `uploadKupuaImages` | Reuse the real upload setup for single-image metadata scenarios; Kahuna default remains unchanged. |
| `e2e-tests/steps/leases/helpers.ts` | lease entry locators | `GRID_E2E_METADATA_EDITORS` | Yes | +9/-7 | `steps/leases/helpers.ts` | Map the lease editor, add button, access select and cancel action without changing assertions. |
| `e2e-tests/steps/image-title-and-description/image-title-and-description.steps.ts` | field/editor locators | `GRID_E2E_METADATA_EDITORS` | Yes | +7/-5 | `steps/image-title-and-description/helpers.ts` | Map field and editor entry without changing element-type, button-label or outcome assertions. |
| `e2e-tests/steps/image-title-and-description/image-title-and-description.steps.ts` | title editor tag assertion | `GRID_E2E_METADATA_EDITORS` | Yes | +2/-1 | — | Strictly assert Kupua's `TEXTAREA` when opted in; otherwise retain Kahuna's `INPUT` expectation. |
| `e2e-tests/steps/special-instructions/helpers.ts` | field, edit-button and action locators | `GRID_E2E_METADATA_EDITORS` | Yes | +9/-4 | `steps/special-instructions/helpers.ts` | Locate the real Kupua edit button, including when hidden; keep Kahuna's Save/Cancel assertion locators unchanged. |
| `e2e-tests/steps/special-instructions/special-instructions.steps.ts` | save/cancel action calls | `GRID_E2E_METADATA_EDITORS` | Yes | +5/-3 | `steps/special-instructions/helpers.ts` | Use alternate action locators only for saving and cancelling. |
| `e2e-tests/steps/syndication-rights/helpers.ts` | `syndicationRightsRegion` | `GRID_E2E_SYNDICATION_READ` | Yes | +5/-2 | `steps/syndication-rights/helpers.ts` | Locate the existing Kupua section for unchanged read-only text assertions; focused outcomes passed. |
| `e2e-tests/steps/leases/helpers.ts` | `saveLeaseButton` | `GRID_E2E_LEASE_SAVE` | Yes | +2/-1 | `steps/leases/helpers.ts` | Locate the real save action without changing assertions; deny-syndication save and readback passed. |
| `e2e-tests/steps/upload/upload.steps.ts` | upload entry and prompt system name | `GRID_E2E_UPLOAD_ENTRY` | Yes | +7/-1 | `steps/upload/view.ts` | Strict dropzone readiness and operator-approved exact `the Grid` prompt passed. Retained by explicit exception: each post-change run had a failing independent control; do not promote yet. |
| `e2e-tests/steps/rights-and-restrictions/helpers.ts` | single-image open, section and edit button | `GRID_E2E_RIGHTS_EDITOR` | Yes | +8/-2 | `steps/rights-editor.ts` | Locate the Kupua section and real edit button, and reuse image readiness for the single-image surface. |
| `e2e-tests/steps/rights-and-restrictions/right-and-restrictions.steps.ts` | form, category, Supplier, save and opening assertion | `GRID_E2E_RIGHTS_EDITOR` | Yes | +18/-2 | `steps/rights-editor.ts` | Assert the editor is visible and the recorded prior category is not visibly displayed outside it; real controls, outcome assertions and added media-api category readback passed. |
| `e2e-tests/steps/upload/metadata-editor.steps.ts` | `the metadata fields should be disabled` | `GRID_E2E_UPLOAD_PERMISSIONS` | Yes | +4/-0 | `steps/upload/permissions.ts` | Strictly assert four visible read-only text controls and a disabled Image type; the permission scenario and both controls passed. |
| `e2e-tests/steps/leases/leases.steps.ts` | `I delete the lease and confirm` | `GRID_E2E_LEASE_DELETE` | Yes | +4/-0 | `steps/leases/delete.ts`, `steps/utils/confirm-twice.ts` | Real two-click action and unchanged outcome passed three consecutive focused runs with save/readback and cancel/no-write controls; verified-profile enabled. Depends on metadata-editor locators for downstream checks. |
| `e2e-tests/steps/image-metadata/helpers.ts` | `startEditing` | `GRID_E2E_CORE_TEXT_EDITOR` | Yes | +5/-0 | `steps/image-metadata/text-editor.ts` | Locate single-image Byline, Credit and Copyright edit actions. `run-ifhzBn` passed Credit and Copyright save/readback, Byline cancel/no-write and description Escape and Control+Enter controls; all setup and cleanup passed. |
| `e2e-tests/steps/image-metadata/editing.steps.ts` | `save`, `I cancel the edit` | `GRID_E2E_CORE_TEXT_EDITOR` | Yes | +4/-2 | `steps/image-metadata/text-editor.ts` | Select the real Commit/Cancel actions without altering exported assertion locators; `run-ifhzBn` passed all three targets and both controls. |

## 3. Needs Operator Decision (Open Only)
<!-- After operator decision: bridge strictly if approved & tiny, move to kahuna-e2e-for-kupua-OLD-accepted-diffs.md if left unbridged, or delete once bridged/skipped. -->

For Kupua links, first run `set -o pipefail; npm --prefix kupua run kahuna:triage 2>&1 | tee "$TMPDIR/kupua-test-output.txt"` from the repository root and leave that terminal open. Open a link and select **Run batch and open report**: one focused run covers the scenarios linked in the open Section 3 rows and Section 4 provisional reports with one fixture stack. Afterward each link opens its scenario in that report. Added or removed links affect the next batch; previously captured private files remain. Captures may become stale after changes; to replace the snapshot, use [rerun batch](http://127.0.0.1:9876/batch). Traces and videos for scenarios that reach browser capture remain in the private run directory; recording adds unmeasured runtime and disk overhead. The launcher serializes its own runs, but cannot lock out other agents; never overlap another fixture run, and remember a port check is not a lock. Report links remain available only for the current launcher session, although private files persist after restart. Stop the launcher after its run and teardown finish.

Agents must add the paired links manually for each new entry, following the [workflow](kahuna-e2e-for-kupua-OLD-workflow.md#bridge-vs-escalate-decision-tree). Ordinary focused agent runs do not automatically populate the launcher.

| Feature Area | Category | Reference Doc / Evidence | Kahuna Example | Kupua | Why Blocked / Decision Needed | Blast Radius / Blocked Downstream |
| --- | --- | --- | --- | --- | --- | --- |

No open decisions.
<!-- Categories: Intentional Deviation | Asserted Copy/Format | Semantic Diff | Exceeds Diff Cap | Candidate Skip -->

[Stop the Kupua launcher](http://127.0.0.1:9876/stop), then confirm on the page. It cannot stop while a run is active. Stopping closes report links, but leaves the private files on disk.

## 4. Provisional Bug Reports (Review Before Moving to `bug-backlog.md`)

### KUP-PROV-03: Explain why uploaded-image metadata is read-only
- **Status:** Source-verified; the warning's absence has not been independently runtime-verified.
- **Kahuna / Kupua:** [Metadata editing without permission](https://grid-features-ui.gutools.co.uk/#upload/metadata-editing-is-disabled-without-edit-permission) / [Run / report](http://127.0.0.1:9876/scenario/upload/metadata-editing-is-disabled-without-edit-permission).
- **Evidence:** Kahuna displays: “WARNING: This image is already in the Grid. Since you're not the original uploader, you are not allowed to edit its metadata.” Kupua's upload form shows “Already in Grid” but its inspected source does not explain the denied metadata edit. `run-lKDsTy` found text fields read-only and Image type disabled. The add-lease grant remains unverified.
- **Requested behavior:** Show a similar, less wordy explanation. Read-only fields are acceptable and preferable for selecting visible text; disabling them is not required.
- **Lease capability:** In `run-nbXSZD` media-api withheld `add-lease` for the same restricted re-upload, and the Kupua button was absent. The source gates lease actions on write permission; this is not evidence of a missing granted action.
- **Source:** `kahuna/public/js/edits/image-editor.html`; `kupua/src/components/ImageMetadata.tsx`; `kupua/src/components/MetadataTextEditor.tsx`.

### KUP-PROV-01: Upload prompt and denial affordances
- **Status:** Runtime-verified (view and prompt affordances only).
- **Kahuna examples:** [Upload denial](https://grid-features-ui.gutools.co.uk/#upload/an-unauthorised-user-is-told-they-cannot-upload) and [example-label prompt](https://grid-features-ui.gutools.co.uk/#upload/the-prompt-suggests-an-example-label-when-no-labels-are-applied).
- **Kupua:** [Upload denial](http://127.0.0.1:9876/scenario/upload/an-unauthorised-user-is-told-they-cannot-upload) and [example-label prompt](http://127.0.0.1:9876/scenario/upload/the-prompt-suggests-an-example-label-when-no-labels-are-applied); start the launcher as described above.
- **Affected scenarios / evidence:** The unauthorized-upload and example-label prompt scenarios in `run-i3XkqO` stopped at upload-page entry, before their original assertions; their outcomes are not established by that run.
- **Walk-ahead:** In `run-NREaI8`, an account verified without upload permission saw the denial message, no matching support link, no file-upload prompt and no dropzone. An authorized account saw the upload prompt and preset-label input, but no suggested example label in the prompt. This checks the rendered affordances, not email delivery or uploading files.
- **Retest:** In `run-0jvfk6`, the authorized prompt's accessibility snapshot again included a preset-label input and no example-label suggestion. Denial and email behavior were not retested.
- **Kupua source evidence:** The inspected denial view in `kupua/src/routes/search.tsx` has no support-email link; the upload prompt in `kupua/src/components/UploadActivity.tsx` has a preset-label input rather than the asserted example-label suggestion. Verify rendered behavior before treating either as a defect.
- **Doc check:** Source review found no relevant entry for these two affordances in `deviations.md` or the feature inventory. The separate past-uploads presentation is a documented deviation and is not included here.

<!-- Template: Kupua provisional bug (group related gaps for one feature area)
### KUP-PROV-01: <Feature Area — Grouped Summary>
- **Status:** Source-verified / Needs verification
- **Kahuna example / Kupua:** <paired scenario links; see workflow>
- **Affected scenarios / run IDs:** ...
- **Observed E2E evidence:** ...
- **Kupua source evidence:** `path/to/file.tsx` (what is missing or diverges)
- **Doc check:** Checked `deviations.md` and `00-kupua-vs-kahuna-feature-inventory.md` — not listed as intentional.
-->

<!-- Template: Kahuna E2E suite provisional bug
### KAH-e2e-PROV-01: <Suite Issue Summary>
- **Kahuna example / Kupua:** <paired scenario links; see workflow>
- **Affected scenarios / run IDs:** ...
- **Why this is a suite bug (not adapter/Kupua):** ...
-->

## 5. Autonomous Seam Log

### 2026-12-26: Single-image core text editor
- `run-AFGdaB` passed Copyright save and media-api readback, Byline cancel/no-write, both description controls and all five setup checks; cleanup passed. Retained the single-image opt-in locator/action hook. The original assertions remain unchanged; the hook also depends on the existing parity read locators. This does not establish all text-editor outcomes.
- **Credit observation:** In [An editor changes a text field](https://grid-features-ui.gutools.co.uk/#single-image/image-metadata/an-editor-changes-a-text-field), generated example **An editor changes the credit**, the real Commit action returned in `run-AFGdaB` but the original editor-close check timed out; display and stored-metadata assertions were not reached. The constructed Features UI link could not be verified against the deployed snapshot because sign-in was required. A separate probe `run-erFy5t` received HTTP 200, saw the editor close and read the new Credit from media-api. The later unchanged story passed in `run-ifhzBn`; neither success establishes the earlier failure's cause. Nine probe console errors were counted, not classified.
- Probe `run-J7IN4u` used an incorrectly scoped hover locator and did not reach either mutation. Corrected `run-erFy5t` reached the Credit outcome above; its Byline checkpoint used an incorrect input role and stopped before saving. Both probes completed setup and cleanup. No product defect is inferred from either probe limitation.
- Discovery `run-YF4MzS` forced the inherited text-editor flag off in conservative mode; `run-yNbIK9` honored explicit false in focused verified mode. Discovery did not execute scenarios. The triage/analyzer suite passed 12/12.
- Cold review requested exact control evidence in Section 2 and narrower action dispatch. Moved the save/cancel branches from exported shared locators to the single-image action steps. `run-ifhzBn` then passed Credit and Copyright save/readback, Byline cancel/no-write, both description controls, all setup checks and cleanup.
- The other high-ranked clusters were profile-off adapters, previously bridged or parked differences, named-landmark semantics, or date/AI workflows. No additional safe seam was established in this session.

### 2026-12-25: Lease deletion verification
- **KUP-PROV-04 resolved for this focused path:** After the detail handoff fix, traced BDD runs `run-ZwtrTL`, `run-DikGBj` and `run-6t0c6P` each passed the unchanged delete outcome, lease save/readback and cancel/no-write controls, all five setup checks and cleanup. Promoted `GRID_E2E_LEASE_DELETE` to the verified profile; conservative mode still forces it off. These samples do not establish the cause of the historical intermittent failures or guarantee absence of all races.
- Stack-free discovery `run-gpWnte` recorded lease deletion enabled in the verified profile; `run-U6i4cj` forced it off in conservative mode despite inherited true, and focused `run-4QTY6Q` respected explicit false. Unfiltered verified discovery `run-L5zbJ2` enabled it despite explicit false; source also resets it in probe mode. Upload entry stayed off in the first three. The triage/analyzer Node suite passed 12/12; discovery did not execute scenarios. The cold review failed on the unfiltered/probe false-override limitation; the operator chose to retain promotion with that limitation documented.

### 2026-12-25: Stack-free harness upgrade
- Promoted `GRID_E2E_RIGHTS_EDITOR` and `GRID_E2E_UPLOAD_PERMISSIONS` to the verified profile using the focused evidence below. `GRID_E2E_UPLOAD_ENTRY` and `GRID_E2E_LEASE_DELETE` remain unpromoted; all four stay conservative-OFF.
- Stack-free discovery `run-GVT7h1` recorded the promoted flags on and the two unpromoted flags off. Conservative discovery `run-MZKDmJ` forced all four off despite inherited true values. Focused verified discovery `run-KOwfoR` respected explicit false for all four and enabled capture; probe discovery `run-MB6sdK` respected false for both promoted flags and enabled capture. Discovery executed no scenarios or fixture stack. An earlier probe discovery failed because its temporary spec imported the wrong Playwright installation; that spec was corrected and removed.
- Cold-review follow-up bounded inherited capture to focused runs; `run-ajzAGs` confirmed inherited capture remains enabled for focused discovery. Before-target summaries may now be inferred from a unique identifier across snapshots, with the inference labeled; ambiguous targets remain unavailable. Safe locator roles remain visible while selector values are redacted. The private historical trace was checked without printing its contents; its failing actions yielded no inferred before-target matches.
- Re-review follow-up requires all matching before-target identifiers to resolve uniquely to the same element across recorded phases; conflicting matches remain unavailable. The static role allowlist now matches the installed Playwright roles, without exposing selector values.

### 2026-12-25: Recovery and unblocker retention
- Upload-entry trial `run-emkIQa` passed the approved readiness step in two scenarios; both controls and five setup checks passed and cleanup completed. The authorised-tools story then failed its intentional past-50 presentation assertion (parked); [The prompt explains how to upload](https://grid-features-ui.gutools.co.uk/#upload/the-prompt-explains-how-to-upload) reached its original step but failed because Kupua has no `window._clientConfig`. Neither target story passed end-to-end in that trial. The denial and in-progress entry paths remain unverified.
- Following cold review, the operator approved a strict opt-in `the Grid` expectation matching Kupua's fixed prompt. The prompt scenario passed in `run-1EnZUl`, `run-1VvLAL`, `run-VE3wSF` and operator-extended `run-CUfM4N`; all setup/cleanup passed. No run had all controls pass: lease save display failed in the first, description API readback in the second, and the embedded-metadata upload row in the latter two. The embedded-metadata control passed in the first two; the cancellation control passed in the latter two. The operator explicitly chose to retain the hook as an exception, with no promotion until control evidence is satisfactory.
- A subsequent cold recheck flagged that visible form alone did not prove the old category display was hidden. The rights bridge now records the prior visible category and checks it is absent outside the form. Negative probe `run-beRuyy` verified that visibly retained text fails even in a `display: contents` / `aria-hidden` wrapper, while text within the editor is allowed. The final focused `run-qP8MZp` passed the opening and save/readback stories, both controls, all setup checks and cleanup. `run-2BnO74` was a probe matcher error, not application evidence. The review's separate budget objection contradicted the operator's explicit requested six-probe/four-focused defaults.
- A narrower review found the check should cover the entire rights section, not just its `<dd>`. A stack-free browser regression verified visible prior text outside the `<dd>` fails, while text inside the form is allowed. Focused `run-BOXzmn` then passed opening, save/media-api readback, both controls, setup and cleanup.
- Rights trial `run-qyJUOE` passed opening, Agency/Supplier save and the added media-api category readback, plus both controls, five setup checks and cleanup. Kupua's Supplier is a combobox whose accessible name is used directly; no separate Supplier gap was observed in this path.
- Upload-permissions trial `run-ekSZaq` passed the complete metadata-permission scenario and both controls. The separate upload-lease scenario passed the new field checks but failed its unchanged Add lease assertion; its Kahuna region/name differ from Kupua and the server grant remains to be checked. Setup and cleanup passed.
- Coordinator probe `run-nbXSZD` passed both checkpoints and all setup checks with cleanup: the restricted upload had no `edits` link or `add-lease` action in the actual media-api response and no visible Kupua Add lease button; `ImageResponse.scala` ties both to write permission. The separate lease probe scrolled before the first click, confirmed via two real clicks, observed DELETE 202, and read zero leases from storage and media-api. Nine browser console errors were counted but not classified; one focusout and one child-list mutation were observed without establishing their timing or cause. The Kahuna legacy upload-lease assertion is parked rather than bypassing server authorization.
- Lease focused trials `run-XQTGfG`, `run-zfMN0m` and `run-DLr6Ay` did not pass: respectively the first control detached, confirmation did not appear after the first click, and the first control disappeared during click actionability. The save control also failed its display check in `run-zfMN0m`; other controls and all teardown checks passed. Coordinator probe `run-jNkK7B` reused the BDD fixture and write observer with the same helper: both real clicks completed, DELETE 202 was recorded and storage/media-api readback was empty. Its captured event order showed the confirmation label before the second click, and focusout after deletion; this successful probe does not establish the failed trials' causes.
- Focused `run-omDW4R` passed the unchanged deletion outcome and both controls with trace capture, but uninstrumented BDD-fixture probe `run-9qoKoT` failed all three repetitions at first click, confirmation visibility and second click respectively. Instrumented `run-mZ2guX` passed one repetition and failed another before the first click: its lease row disappeared and both storage and media-api still held one lease. All setup and cleanup checks passed. This mixed evidence does not establish a reliable bridge or the cause of row disappearance.
- `run-fCgGSe` was invalid because the probe mistakenly parsed a frontend HTML response as JSON. Corrected probe `run-YY77CZ` passed one repetition and failed one before any pointer event: the metadata panel and lease-editor remained mounted while the listitem disappeared; the observed image API response, lease storage and media-api readback all contained one lease. Source shows the detail panel can prefer a search-window image over a standalone image and renders cards from its raw lease array, but does not establish that this source swap caused the observation. The action hook remains conservative-OFF and experimental; see KUP-PROV-04.
- The triage launcher tests passed (7/7). Conservative discovery `run-nNow2N` forced all four new and three existing ledger flags off despite inherited true values; verified-profile discoveries `run-y1o2Gn` and `run-O64whR` respected explicit false for all four new flags. These were discovery checks, not Kahuna runtime tests.

### 2026-12-25: Operator decisions on semantic differences
- The operator classified integrated advanced search help as absent by design; `run-3J3R2J` verified the selected help scenario is skipped. Single-image collection picker and selected result-card label differences are parked in the accepted-diffs ledger; no equivalent-outcome test was added.
- Upload-view trial `run-3J3R2J` passed strict dropzone readiness and the original upload-prompt assertion, then failed the unchanged past-50-uploads assertion (an intentional presentation difference). Both controls, five setup checks and cleanup passed. Reverted the view hook, adapter and flag because the target story did not pass; the later drag/drop assertion was not reached.
- Lease-delete action trial `run-4k40bk` failed before its first click because the expected Kupua Delete lease button did not appear; save/readback and cancel/no-write controls, five setup checks and cleanup passed. The cause and deletion outcome are unknown. Reverted the trial hook, adapter and flag; the earlier second-click failure is distinct.
- Upload-permission trial `run-UCCa2J` passed the approved non-editable Description check but stopped at Byline, which was also read-only rather than disabled. The separate add-lease scenario stopped during upload setup before any permission checks. The embedded-metadata control, five setup checks and cleanup passed; the intended keyboard control was not selected. Reverted the Description-only trial and flag; other fields and add-lease remain unverified.
- Two operator-authorized probes, `run-rWSnxo` and `run-lKDsTy`, completed setup and cleanup but neither completed both checkpoints. The first lease probe clicked confirmation but its response matcher timed out before readback; the second saw confirmation after the first click, but it disappeared before the confirming click and no DELETE response was recorded. Neither establishes a deletion outcome; nine console errors in the second probe were not classified. The first upload probe stopped during upload setup. In the second, the restricted account was verified to lack edit permission; Description, Byline, Credit and Special instructions were read-only and Image type was disabled. No Add lease button was found in the selected row; whether the server granted that action was not checked, and one console error was not classified.
- Rights opening passed in `run-H2mICd` and `run-XcGMjn`; both controls and setup/cleanup passed. The first save story stopped at the Kahuna readiness landmark. After opt-in Kupua readiness, the second selected the category but failed to find the required Supplier control before saving; no downstream readback ran. The earlier `run-0jvfk6` probe did save and read back the Agency category. Reverted the entire rights trial and flag after the two focused attempts.
- The triage launcher tests passed (7/7). Conservative discovery `run-ZeUD2Y` forced the inherited metadata-editor, syndication-read and lease-save flags off; discovery did not execute a scenario. No new seam flags remain.

### 2026-12-25: Persisted-suggestion retest and lease deletion routing
- **KUP-PROV-02 resolved:** With `useReaper` explicitly enabled and verified, coordinator probe `run-GI00Zj` selected all three persisted values from the original outline and checked each resulting chip value; the `fileType:tiff` control also passed. All five setup checks and cleanup passed. The probe used the original suggestion and chip assertions, but the unchanged Gherkin scenario itself was not rerun; no separate assertion difference was observed or ruled out beyond those checks. This does not establish persisted search results.
- **Lease deletion:** The previously reverted `run-wC5Pj0` trial failed in `When I delete the lease and confirm` on its second click, after the first click and confirmation visibility check; the control became invisible or detached. The original UI and backend absence assertions did not run, and that run's deletion outcome is unknown. A separate probe, `run-WDKRbl`, obtained DELETE HTTP 202 and zero leases in both storage and media-api. The operator verified the deployed scenario link; the unresolved trial is routed to Section 3 without claiming its cause.
- No additional seam or flag was introduced. The existing syndication and lease-save flags remain verified-profile enabled and conservative-OFF.

### 2026-12-25: Lease flag promotion and candidate review
- Promoted the previously verified lease-save hook into the verified profile; conservative mode still forces it off. The focused discovery checks are recorded below.
- No new seam was attempted. Search-panel metadata checks assert a named region, whereas Kupua renders a complementary landmark; substituting the locator would conceal that difference. Search-chip cases stop at the deliberately unbridged request matcher, and the existing Kupua-native pilot checks their outcomes.
- Integrated search help is documented as absent and its scenarios are not classified as unsupported. A Candidate Skip needs review, but its deployed example could not be verified because Features UI required sign-in; no Section 3 entry was added without the required verified link.

### 2026-12-25: Lease deletion probe
- The verified diagnostic stopped at Kahuna's delete-button locator; Kupua source shows a real two-click lease-delete control with a different accessible name. No shared hook was attempted in the initial probe session.
- `run-lQ0NlY` passed all five setup checks but did not find the expected confirmation after the first click. In `run-HcWOs9`, the confirmation appeared and the lease was still stored before the confirming click; the probe's response matcher then timed out, so mutation status and post-click readback were not established. Both runs cleaned up successfully. These observations do not establish a product defect or successful deletion.
- Follow-up `run-WDKRbl` passed all setup and probe checks: the confirming click produced a lease DELETE HTTP 202, and both lease storage and media-api showed zero leases. Nine browser console errors were counted but not classified. In `run-UWyKPx`, a separate simulated-rejection probe timed out waiting for its response before it could check post-click state; rejection behavior remains unverified. Both runs cleaned up. `run-JCFwEW` hit a probe-authoring error before the intended new checks, and also cleaned up.
- A narrow opt-in locator was trialled with the original scenarios in `run-wC5Pj0`. Setup, first-click confirmation, lease save and cancel passed; the deletion target timed out during its second click when the control became invisible or detached, before the original readback. Cleanup passed. The complete trial was reverted and its three files matched their pre-trial contents; no retry or mutation outcome is inferred.
- A separate source check found that usage-instructions display is a sibling of Special instructions in Kupua, and an empty-editor hint has different asserted copy. Do not widen that locator as an automatic parity bridge.

### 2026-12-25: Search and upload permissions review
- With the reaper explicitly enabled and its test configuration verified, `run-UWyKPx` rendered a `persisted` chip but no value-suggestion popup; an independent `fileType:tiff` suggestion and selection control passed. This is logged as KUP-PROV-02, not adapted.
- The verified diagnostic's upload permission checks reach a read-only Description textarea where Kahuna asserts disabled. Remaining fields and the add-lease capability were not reached; logged for a semantic decision, without substituting assertions.
- The deployed Features UI was accessible in the existing browser, so the previously unverified advanced-help example is now linked as a Candidate Skip in Section 3.

### 2026-12-25: Lease save action
- **Eligible reach:** The verified diagnostic stopped at the save action in the deny-syndication save/readback story; other lease outcomes and surfaces remain unverified.
- **Action taken:** Retained an isolated opt-in save-button locator, dependent on the existing metadata-editor bridge and forced off in conservative mode. The original visibility and media-api readback assertions remain unchanged.
- **Focused evidence:** `run-XucpX2` passed the deny-syndication save/readback target, lease cancellation/no-write and description keyboard-save controls; all five setup checks and teardown passed. Conservative discovery `run-SgI4XY` forced the inherited flag off; verified discovery `run-cpQJIk` loaded the target with both lease and metadata flags false. Discovery is not a runtime test. This does not establish use-lease, overwrite-confirmation, or other surface parity.
- **Verified profile promotion:** The operator authorized adding `GRID_E2E_LEASE_SAVE` to the verified profile. Discovery `run-vTN0CI` recorded it enabled; conservative discovery `run-kZbPbX` recorded it forced off despite an inherited true value; focused verified discovery `run-V1DhBk` respected an explicit false override. Discovery did not execute a scenario; focused outcome evidence remains `run-XucpX2`.
- **Remaining candidates:** Higher-ranked cohorts include intentionally disabled search readiness, open semantic decisions, native-link assertions, and date-picker semantics. Source and diagnostic slicing did not establish another safe mechanical seam in the inspected metadata and upload cohorts; no additional bridge or probe was attempted.

### 2026-12-25: Syndication rights read locator
- **Eligible reach:** Six verified-diagnostic failures across acquired and not-acquired outcomes, plus the no-information case; the search-panel path and remaining examples remain unverified.
- **Action taken:** Retained one opt-in section locator; original text assertions and Kahuna default are unchanged. Conservative discovery `run-tHXCdU` forced the inherited flag off.
- **Focused evidence:** `run-gADz5f` passed only the no-information case because the anchored grep excluded the intended examples. The second and final trial, `run-mhEQdL`, passed no-information, one acquired, mixed acquired/unacquired, and one unacquired case; all five setup checks and cleanup passed. This read-only seam has no save path.
- **Verified profile promotion:** The operator authorized adding `GRID_E2E_SYNDICATION_READ` to the verified profile. Discovery `run-mSBoky` recorded it enabled; conservative discovery `run-Bd293g` recorded it forced off despite an inherited true value. Neither discovery executed a scenario; the search-panel path was not verified in `run-mhEQdL`.

### 2026-12-25: Single-image text metadata editor
- **Eligible reach:** Four verified-diagnostic failures: Byline, Credit and Copyright save/readback plus Byline cancellation.
- **Action taken:** Reverted the complete temporary hook and runner changes after the focused sample failed; pre-trial file contents were verified. No retry was justified by the available evidence.
- **Focused evidence:** `run-NF6eHB` passed Credit and Copyright save/readback, Byline cancel/no-write, and both established description controls. Byline save timed out waiting for its already-clicked Commit button to become hidden; all five setup checks and cleanup passed. The report does not distinguish a pending, rejected or unconfirmed mutation; this is not evidence of a locator mismatch or confirmed product defect.

### 2026-12-25: Single-image Location editor
- **Eligible reach:** Two verified-diagnostic failures: Location save/readback and cancel/no-write.
- **Action taken:** Reverted the complete temporary hook and runner changes after the focused sample failed; pre-trial file contents were verified. No retry was justified by the available evidence.
- **Focused evidence:** `run-5ZVNgH` passed Location cancel/no-write and both established description controls; all five setup checks and cleanup passed. Save reached the original display assertion, which expected the changed city and country but saw only the city. The subsequent stored-metadata assertion did not run; this does not establish whether the country was lost or only omitted from display.

### 2026-12-25: Batched walk-ahead probe
- **Evidence:** `run-NREaI8` passed all five setup checks and both upload-view probes; teardown completed. The Byline probe used the wrong edit-button name and did not save. Both Location variants saved and reached the changed city in `media-api`, but a probe locator failed before reporting the country, stored overrides or mutation status. The rights category was available and selected, but the required Supplier combobox was mistaken for a text input; save and readback did not run. These are probe limitations, not product failures; no second probe was authorized.
- **Selected-card label:** Source and diagnostic inspection identify a retained button where the added assertion requires plain text; source guards its search callback during selection. The native-link-only conservative pass was insufficient to establish the full assertion. No action or assertion was changed.

### 2026-12-25: Section 3 retest
- `run-0jvfk6` passed all five setup checks and three exploratory probes; teardown completed. These probes walked past existing semantic differences, not the unchanged Kahuna assertions.
- A follow-up upload-only run was interrupted during setup after the operator requested a single probe; no checks ran and teardown completed. The initial upload probe verified file selection and batch addressing, but its generic row check could match pre-existing images, so upload completion and per-image readback remain unverified.

### 2026-12-24: Upload metadata-editor setup
- **Eligible reach:** Up to eight failures at the shared single-upload editor entry; later assertions differ.
- **Action taken:** Bridged; first attempt reverted and corrected before the second attempt.
- **Focused evidence:** `run-PLRRfs`: all five setup checks passed; metadata reached its original Credit-value assertion, where Kupua's Credit control has combobox rather than textbox role. Both label controls required native links, whereas Kupua renders buttons; their earlier passes predated the native-link guard, so they were unsuitable controls, not evidence of a new regression. A second attempt uses controls without link assertions.
- **Verified:** `run-KG4a8H`: the original embedded-metadata value scenario and both unchanged controls passed, as did all five setup checks. Other editor scenarios and permission states remain unverified.

### 2026-12-24: Lease editor entry
- **Eligible reach:** Six single-image failures share the entry step; downstream wording, options and date controls differ and remain unverified.
- **Action taken:** Bridged the form-entry and cancellation locators only.
- **Focused evidence:** `run-aejGDc`: cancellation and unchanged stored-lease absence passed, as did both controls and all five setup checks. This does not establish lease-creation parity.

### 2026-12-24: Photoshoot editor entry
- **Eligible reach:** Six single-image failures share editor entry; downstream link, copy and save checks are distinct.
- **Action taken:** Reverted. The first trial mapped save/cancel locators and changed what the original button-label checks established; the narrower second trial did not pass.
- **Focused evidence:** `run-n0irXm` is not evidence for the original button-label assertions. In `run-QTvKhi`, the suggestion target reached its original suggestion assertion but failed; the description and lease controls passed. The failure does not establish whether suggestions are unavailable or a different locator is needed.

### 2026-12-24: Title and description editor entry
- **Eligible reach:** Up to ten first failures at editor entry, including distinct later assertions.
- **Action taken:** Bridged the field, edit action and editor locators without changing asserted element types or labels.
- **Focused evidence:** `run-avXI5d` reached the original title `INPUT` assertion and failed because Kupua renders a `TEXTAREA`; both controls passed. `run-Jipwsk` passed the original description Escape/cancel scenario and lease control; its photoshoot control used the subsequently rejected label mapping. The description and lease scenarios passed again in `run-QTvKhi`.

### 2026-12-24: Strict title editor expectation
- **Action taken:** Retained the explicitly approved opt-in `TEXTAREA` assertion; Kahuna still strictly expects `INPUT`. The new flag is forced off in conservative scans.
- **Focused evidence:** `run-tv165d`: title-editor target, description Escape/cancel control and description Control+Enter save/readback control all passed; all five setup checks passed and cleanup completed. `run-fJXm5L` discovered the title scenario with both title flags false; discovery does not test Kahuna runtime behavior.
- **Photoshoot decision:** Source shows the icon buttons' exact accessible names include the field, `Commit Photoshoot` and `Cancel Photoshoot`, rather than the requested exact `Commit` and `Cancel`. Leave the accepted difference unbridged rather than weaken the exact expectation.

### 2026-12-24: Special instructions editor actions
- **Eligible reach:** Six full-run single-image failures shared editor entry; this trial verifies the selected save and cancel paths, not the remaining keyboard or copy checks.
- **Action taken:** Retained opt-in field, real edit-button and save/cancel action locators. Kahuna's Save/Cancel assertion locators and all assertions remain unchanged; the edit-button locator includes hidden elements to avoid matching the wrong control. Cold review identified and corrected an initial false-positive risk in the edit-button hidden assertion. The flag is forced off in conservative scans.
- **Focused evidence:** `run-nXAY1p` passed save/reload, cancel and the title control. After the review fix, `run-eUeV3P` passed those three plus the original uploader edit-button-visible check; all setup checks passed and cleanup completed in both runs. The editor-open hidden-button check was not reached separately because its earlier Save-label assertion remains unadapted. `run-DxbxS5` discovered both scenarios with the new flags false; discovery does not test Kahuna runtime behavior.

### 2026-12-24: Strict Photoshoot editor expectations
- **Action taken:** Reverted the opt-in entry hook and conservative-OFF flag after the required Photoshoot save/outcome scenario failed. The operator approved the exact Kupua accessible names `Commit Photoshoot` and `Cancel Photoshoot`, but the bridge was not retained.
- **Focused evidence:** `run-NqIJYK` passed the original current-title editor scenario, including both exact names, and description Escape/cancel and Control+Enter save controls. In `run-86bSjn`, these three passed again, but saving a new Photoshoot failed at the original shown-as assertion before backend readback. All five setup checks and cleanup passed in both runs. `run-NvmMzw` discovered the target with the flag false, which is discovery rather than Kahuna runtime evidence. The earlier suggestions failure remains unverified.
- **Source check:** The shown-as assertion requires a native link. Kupua renders a populated Photoshoot search value as a button; the already documented metadata-search link difference is not evidence of a missing saved value. No link semantics were substituted.
