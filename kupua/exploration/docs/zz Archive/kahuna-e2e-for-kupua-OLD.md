# Kahuna–Kupua E2E Parity

> **Superseded 26 December 2026** by [e2e-from-kahuna/README.md](../../e2e-from-kahuna/README.md). The hooks, profiles and commands below no longer exist. Kept until the plan's Phase 4.

> Get the most unchanged scenarios to meaningful checks with the least code. Keep edits under `e2e-tests/` especially small: Kahuna's tests are actively developed, and interleaved app-specific branches make merging `main` harder. Put Kupua-specific behavior under `kupua/e2e-from-kahuna/`, also keeping it as small as practical. Prefer one opt-in connection point and one Kupua implementation per shared behavior. Mirror Kahuna's paths when there's a clear counterpart, not at the cost of duplication. Preserve Kahuna's defaults and the original assertions. Measure the reach before extending the bridge.

**No product changes in parity sessions:** do not modify Kupua or Kahuna application code or production configuration to make these tests work. Report product differences or defects to the operator; any product fix is a separate, explicitly authorized task. Test-only harness and fixture changes remain subject to scope and approval rules.

---

## 1. Purpose & Architectural Shape

The parity harness runs Grid's unchanged Gherkin `.feature` scenarios against hosted Kupua on a disposable local Grid stack—reusing Grid's Docker services, OIDC sign-in, seeded fixtures, and `media-api` readback while keeping Kahuna's scenarios and CI untouched.

### The "Trunk vs. Bush" Trade-off

Experience across the 716-scenario inventory shows a sharp structural divide:

- **Shared trunk infrastructure scales broadly:** Adapting login/session renewal, boot configuration, the CQL search box, grid selection, single-image readiness, and upload batch submission unblocks hundreds of scenarios with a handful of narrow hooks.
- **Leaf UI steps flatten into feature-specific DOM couplings:** Kupua implements editing and metadata display through a few shared React primitives (`MetadataTextEditor`, `MetadataPillEditor`, `ValueLink`, `SearchPill`), whereas `e2e-tests/` splits UI steps across ~40 per-feature modules tightly coupled to Kahuna's AngularJS markup, ARIA region names, icon elements, and exact button copy. Bridging leaf editors requires per-feature opt-in hooks and hits natural diminishing returns where UX intentionally diverges.

Accordingly, this suite is a **diagnostic and regression lens**, not a mandate to force every Angular-shaped browser step green. When UX diverges intentionally, shared backend/outcome checks or compact Kupua-native pilots (`parity-pilots.spec.ts` or `kupua/e2e/`) are cleaner than invasive branches in `e2e-tests/`.

### Documentation Map

- **`kahuna-e2e-for-kupua-OLD.md` (this guide):** Architecture, scope boundaries, adapter & profile reference, assertion-integrity rules, setup/safety, and distilled domain findings.
- **[kahuna-e2e-for-kupua-OLD-workflow.md](kahuna-e2e-for-kupua-OLD-workflow.md):** Operational playbook and guardrails when the operator invokes **Autonomous Parity Mode** (which supersedes interactive stop/approval gates for bounded opt-in hooks with mandatory cold diff review).
- **[kahuna-e2e-for-kupua-OLD-worklog.md](kahuna-e2e-for-kupua-OLD-worklog.md):** Sanitized rolling ledger of full-scan baselines, autonomous hooks, open operator decisions, and provisional bug reports.
- **[kahuna-e2e-for-kupua-OLD-accepted-diffs.md](kahuna-e2e-for-kupua-OLD-accepted-diffs.md):** Lookup list of operator-confirmed tiny UI/assertion differences intentionally left unbridged to avoid `e2e-tests/` merge churn.

---

## 2. Scope & Scenario Classification

### Out of Scope / Not Supported

- **BBC-only / deployment-specific features:** Kahuna's alternate search layouts and cost-filter label, Domain Metadata models, metadata templates (may be built later; out of scope now), Photo Sales, and the configurable rights summary. General search-field aliases remain in scope. Do not count unsupported stories as missing parity.
- **Not supported yet:** Deleting crops, deleting usages, and Takedown actions. Skip only stories that exercise those operations—not ordinary crop, usage, or taken-down-usage viewing workflows.
- **Deferred interaction models:**
  - **AI search:** Kupua's search-box widget and interaction model differ substantially from Kahuna's checkbox, though search outcomes correspond and More Like This has parity. Defer broad AI test bridging; a missing checkbox does not mean AI search is unsupported. See [AI Search](<00 Architecture and philosophy/08-ai-search.md>).
  - **Native metadata links:** Kupua currently renders clickable metadata search values and pills as `<button>` controls rather than `<a href>` links (conversion planned separately in [convert-app-to-use-links-in-UI-workplan.md](convert-app-to-use-links-in-UI-workplan.md)). Ordinary click-to-search actions may target Kupua's button, while assertions checking link roles, `href`, `target`, or modifier-click navigation stay untouched on native links.

### Pre-Background Skip Classifier

The [parity runner](../../e2e-from-kahuna/) classifies unsupported stories via [unsupported-scenarios.ts](../../e2e-from-kahuna/local/unsupported-scenarios.ts) before their Gherkin `Background` runs and reports them as **skipped** with an explicit reason, leaving Kahuna's original `.feature` files and tags untouched.

- Full discovery finds **716 scenarios** (`713` ordinary + `3` in `expected-failures`) plus `4` auth sign-ins and `1` hosted frontend gate, retaining Kahuna's exclusion of two `@todo` stories by operator choice.
- Static classification matches **118 of 716** cases; seven representative skips (including one expected-failure case) have been runtime-checked. Do not treat static classification as proof that every BBC-only scenario is caught; review `unsupported-scenarios.ts` when upstream features change.

---

## 3. Harness Architecture, Profiles & Guardrails

### Two-Layer Adapter Boundary

1. **Kupua-only harness (`kupua/e2e-from-kahuna/`):**
   - `local/` holds runner orchestration ([run.mjs](../../e2e-from-kahuna/local/run.mjs)), skip classification ([unsupported-scenarios.ts](../../e2e-from-kahuna/local/unsupported-scenarios.ts)), boot-config translation ([test-client-config.ts](../../e2e-from-kahuna/local/test-client-config.ts)), frontend gate and session renewal ([gate.setup.ts](../../e2e-from-kahuna/local/gate.setup.ts), [fixture-session.ts](../../e2e-from-kahuna/local/fixture-session.ts)), incremental progress and profile stamping ([progress.ts](../../e2e-from-kahuna/local/progress.ts)), sanitized report analysis ([analyze-report.mjs](../../e2e-from-kahuna/local/analyze-report.mjs)), visual triage ([triage-launcher.mjs](../../e2e-from-kahuna/local/triage-launcher.mjs)), and Kupua-native pilots ([parity-pilots.spec.ts](../../e2e-from-kahuna/local/parity-pilots.spec.ts)).
   - `steps/` mirrors `e2e-tests/steps/` with small Kupua locator and action modules, sharing reusable Kupua primitives under `steps/utils/` (e.g., [search-pills.ts](../../e2e-from-kahuna/steps/utils/search-pills.ts)).
2. **Minimal opt-in hooks in `e2e-tests/` (uncommitted, local-only):**
   - Guarded by `GRID_E2E_KUPUA === 'true'` and capability-specific `GRID_E2E_*` flags (treating unset, empty, and `"false"` as disabled).
   - Kupua modules are loaded via lazy `await import(...)` inside the opt-in branch so unflagged Kahuna runs have zero static dependency on untracked Kupua files.
   - **Never fix Kupua-independent `e2e-tests/` bugs or flakiness in shared files**—upstream `e2e-tests/` is under active PR development. Report suite defects separately as `KAH-e2e-XXX`.

### Scan Profiles & Uncommitted Shared Hooks

Each profile builds on the same 716-scenario inventory and overrides inherited shell flags for deterministic runs, stamping `profile.json` into its private output directory:

| Layer / Capability | Env Flag(s) | Shared `e2e-tests/` Connection Points | `--scan` | `--deep-scan` | `--conservative-scan` | `--verified-scan` |
| --- | --- | --- | :---: | :---: | :---: | :---: |
| Core stack, private paths, `/kupua/on` auth & guarded Clear search | `GRID_E2E_KUPUA`, `GRID_E2E_LOG_DIR`, `GRID_E2E_AUTH_DIR` | [constants.ts](../../../e2e-tests/setup/constants.ts), [shared-stack.ts](../../../e2e-tests/setup/shared-stack.ts), [auth.ts](../../../e2e-tests/steps/utils/auth.ts), [search-clear-button.steps.ts](../../../e2e-tests/steps/search/search-clear-button.steps.ts) | ON | ON | ON | ON |
| CQL search box & result selection | `GRID_E2E_SEARCH_READINESS`, `GRID_E2E_SELECTION_BRIDGE` | [search/helpers.ts](../../../e2e-tests/steps/search/helpers.ts), [search-selection.ts](../../../e2e-tests/steps/utils/search-selection.ts) | ON | ON | ON | ON |
| Single-image panel readiness | `GRID_E2E_IMAGE_READINESS` | [single-image.ts](../../../e2e-tests/steps/utils/single-image.ts) | — | ON | ON | ON |
| Client-config bridge, Upload batch setup, Add'l Metadata & Usages open | `GRID_E2E_TEST_CONFIG`, `GRID_E2E_UPLOAD_SETUP`, `GRID_E2E_ADDITIONAL_METADATA`, `GRID_E2E_USAGES` | [test-config.ts](../../../e2e-tests/steps/utils/test-config.ts), [upload/helpers.ts](../../../e2e-tests/steps/upload/helpers.ts), [additional-metadata/helpers.ts](../../../e2e-tests/steps/additional-metadata/helpers.ts) & [steps](../../../e2e-tests/steps/additional-metadata/additional-metadata.steps.ts), [image-usages.steps.ts](../../../e2e-tests/steps/image-usages/image-usages.steps.ts) | — | — | ON | ON |
| Generic metadata-value & result-count locators | `GRID_E2E_PARITY_LOCATORS` | [image-metadata/helpers.ts](../../../e2e-tests/steps/image-metadata/helpers.ts), [search-results-count.steps.ts](../../../e2e-tests/steps/search/search-results-count.steps.ts) | — | — | Forced OFF | ON |
| Details & Upload label/keyword pills and batch arrows | `GRID_E2E_LABEL_ENTRY`, `GRID_E2E_UPLOAD_PILLS` | [labels/helpers.ts](../../../e2e-tests/steps/labels/helpers.ts), [labels.steps.ts](../../../e2e-tests/steps/labels/labels.steps.ts), [search-panel.steps.ts](../../../e2e-tests/steps/labels/search-panel.steps.ts), [labels/uploads.steps.ts](../../../e2e-tests/steps/labels/uploads.steps.ts), [keywords/helpers.ts](../../../e2e-tests/steps/keywords/helpers.ts), [keywords/uploads.steps.ts](../../../e2e-tests/steps/keywords/uploads.steps.ts) | — | — | Forced OFF | ON |
| Usages read-only group headings, rows & links | `GRID_E2E_USAGES_READ` | [image-usages/helpers.ts](../../../e2e-tests/steps/image-usages/helpers.ts), [image-usages.steps.ts](../../../e2e-tests/steps/image-usages/image-usages.steps.ts) | — | — | Forced OFF | ON |
| Consolidated metadata editors (Upload Credit, Leases, Title/Desc, Special Instr.) | `GRID_E2E_METADATA_EDITORS` | [upload/helpers.ts](../../../e2e-tests/steps/upload/helpers.ts), [metadata-editor.steps.ts](../../../e2e-tests/steps/upload/metadata-editor.steps.ts), [leases/helpers.ts](../../../e2e-tests/steps/leases/helpers.ts), [image-title-and-description.steps.ts](../../../e2e-tests/steps/image-title-and-description/image-title-and-description.steps.ts), [special-instructions/helpers.ts](../../../e2e-tests/steps/special-instructions/helpers.ts) & [steps](../../../e2e-tests/steps/special-instructions/special-instructions.steps.ts) | — | — | Forced OFF | ON |
| Search-link visual result settle (focused runs only) | `GRID_E2E_SEARCH_LINK_READINESS` | [search/helpers.ts](../../../e2e-tests/steps/search/helpers.ts) | — | — | Forced OFF | Forced OFF |

`--conservative-scan` is the strict baseline profile (keeping broader locators off so unadapted expectations fail honestly). `--verified-scan` is an exploratory Layer-2 diagnostic that activates verified opt-in adapters to expose downstream blockers; never report `--verified-scan` totals as conservative parity.

### Assertion-Integrity Guardrails

- **Preserve original assertions:** Never weaken copy, formatting, element-tag, icon, security-attribute (`rel`), or collapse-control assertions to turn tests green. Strict Kupua-specific expectations (such as Title rendering a `TEXTAREA` rather than `INPUT`) require explicit operator approval and stay exact.
- **Guard every negative / absence assertion:** An absence check (`toHaveCount(0)` or `toBeHidden()`) against an unadapted selector passes vacuously even when the page hasn't loaded or Kupua renders the control under another name:
  - *Clear search* first proves Kupua's search toolbar is visible before checking button absence.
  - *Usages no-reference-link* first requires a visible usage row and a seeded URI-less reference before checking link absence.
  - *Upload singleton batch-arrow absence* waits for the submitted one-image batch and an enabled Add control before asserting no batch arrow is rendered, and recognizes empty-field clear controls so differently named batch arrows cannot slip past.
  - *Edit-button hidden checks* target Kupua's real edit button with `includeHidden: true` so a wrong locator cannot pass spuriously.
- **Why `GRID_E2E_SEARCH_LINK_READINESS` stays off in full scans:** Waiting for rendered results instead of Kahuna's search-request matcher works cleanly for navigation setup (51/51 eligible focused stories advanced), but enabling it globally could let negative request-count scenarios pass vacuously when Kupua's requests do not match Kahuna's recorder.
- **Do not bridge desktop "open search filters" wholesale:** The 71 failures at that helper span three distinct workflows—38 Pikaday date-range cases (Kupua uses native date inputs), 30 URL/preferences cases, and 3 sort/permissions-layout cases. Bridge narrow, shared controls (such as `Free to use only`) rather than impersonating Kahuna's dropdown.

---

## 4. Running, Inspecting & Safety

### One-Shot Commands & Local Tools

Run from the repository root. Every Playwright command except `--list` starts and tears down its own disposable fixture stack.

| Command | What it does |
| --- | --- |
| `npm --prefix kupua run test:e2e:kahuna -- --pilots --headed` | Run the Kupua-native chip search, credit reselection, and location save/cancel pilots in visible Chromium. |
| `npm --prefix kupua run test:e2e:kahuna -- --probe --quick` | Run ephemeral walk-ahead specs under `kupua/e2e-from-kahuna/target/.probe/`; remove them afterward. |
| `npm --prefix kupua run test:e2e:kahuna -- --smoke` | Run the four account sign-ins and hosted frontend gate only. |
| `npm --prefix kupua run test:e2e:kahuna -- --list` | Discover all 716 unchanged Kahuna scenarios without starting Grid (combine with any scan flag and `--grep`). |
| `npm --prefix kupua run test:e2e:kahuna -- --sample --headed --quick` | Diagnose the known Kahuna search-box locator mismatch in one unchanged scenario. |
| `npm --prefix kupua run test:e2e:kahuna -- --bridge --headed` | Run three metadata, label, and collection stories with the search-and-selection bridge. |
| `npm --prefix kupua run test:e2e:kahuna -- --calibrate --quick --headed` | Run 14 search, metadata, labels, collections, and upload stories with search and selection setup. |
| `npm --prefix kupua run test:e2e:kahuna -- --image-sample --quick --headed` | Run 12 stories across six feature areas with single-image readiness enabled. |
| `npm --prefix kupua run test:e2e:kahuna -- --image-metadata --quick` | Run core single-image metadata stories (including expected failures) with single-image readiness. |
| `npm --prefix kupua run test:e2e:kahuna -- --scan --quick` | Full 716-scenario baseline scan with search/selection adapters and pre-Background skips. |
| `npm --prefix kupua run test:e2e:kahuna -- --deep-scan --quick` | Full scan adding single-image readiness; append `--grep '...'` with `GRID_E2E_*=true` for focused seam trials. |
| `npm --prefix kupua run test:e2e:kahuna -- --conservative-scan --quick` | Full conservative baseline: enables config bridge, Upload setup, Add'l Metadata, and Usages open; forces broader locators off. |
| `npm --prefix kupua run test:e2e:kahuna -- --verified-scan --quick` | Full exploratory Layer-2 diagnostic with verified opt-in adapters enabled (distinct from conservative baseline). |
| `npm --prefix kupua run kahuna:triage` | Start the local visual triage launcher (`http://127.0.0.1:9876`) for open Section 4/5 items in the parity worklog. |
| `node kupua/e2e-from-kahuna/local/analyze-report.mjs compare ... \| cluster ...` | Read-only sanitized CLI for run verification, cross-profile warnings, baseline joins, and failure clustering. |

`--quick` gives ordinary scenarios 20s per test, 5s per assertion, and 8s per action while keeping normal timeouts for the four sign-ins and gate (roughly 85–115 minutes for a full scan with one worker and no retries).

### Interactive Playwright Console (`--ui`)

```bash
npm --prefix kupua run test:e2e:kahuna -- --ui
```

Add `--headed` to watch Chromium alongside the console, or `--pilots --ui` for Kupua-native pilots only. Search-box, selection, and single-image readiness adapters are enabled automatically.

1. Wait for the test list (**Loading…** is normal for a few minutes while the disposable Grid stack boots).
2. Filter projects to **auth** and run all four sign-ins, then filter to **gate** and run it. Once the gate passes, select **features** (or **expected-failures** / **pilots**) and click **▶** on a scenario. Rerun `auth` and `gate` if test-account preferences change.
3. Select a finished test and click rows under **Actions** to inspect it. **Do not click the circular Reload button:** it tears down the fixture stack and restarts setup. If reload triggers a port error, close the console and wait for teardown to finish.
4. Close the console or press `Ctrl-C` to stop the stack. Keep the console open across test-code edits; restart it only after rebuilding hosted assets or server code.

### Visual Comparison for Decisions

Open decisions and provisional bugs in [kahuna-e2e-for-kupua-OLD-worklog.md](kahuna-e2e-for-kupua-OLD-worklog.md#4-needs-operator-decision-open-only) pair a deployed Kahuna Features UI link (`https://grid-features-ui.gutools.co.uk/#...`) with a local Kupua triage launcher link (`http://127.0.0.1:9876/scenario/...`). `kahuna:triage` reads those paired links dynamically and runs the selected scenarios in one confirmed fixture batch, recording private Playwright traces and videos outside the repo. Captures are point-in-time snapshots and may stop at an earlier setup blocker before reaching the target assertion.

### Setup, Ports & Privacy Safety

- **Builds:** Follow the [Grid E2E setup guide](../../../e2e-tests/README.md). After Kupua product edits, run `npm --prefix kupua run build:hosted` before starting a stack. Build the `grid-e2e-ci` toolchain image if missing; nothing is deployed.
- **Ports & concurrency:** The disposable fixture stack uses fixed ports `443`, `9008`, `9014`, `9200`, and `4566` and refuses to attach to an already-running Grid stack or TEST Elasticsearch tunnel. Stop conflicting Grid stacks/tunnels first; standalone Kupua on `3000` and its fixture Elasticsearch on `9220` can stay up. Run **only one fixture stack at a time** and wait for teardown to finish—the port probe is not a lock.
- **Auth & config overrides:** Sign-in enables hosted Kupua (`/kupua/on`), editing, uploads, and **Click to open** only in test browsers. If the saved full-access session expires mid-scan, a separate browser context renews sign-in and refreshes the private session snapshot without touching product expiry defaults. `test-client-config.ts` translates supported Kahuna `_testClientConfig` overrides into hosted `__KUPUA_CONFIG__` boot settings and validates them through Kupua's production settings validator; BBC-only settings and `maybeOrgOwnedValue` are reported as explicit no-ops.
- **Private artifacts:** Browser sessions, raw `report.json` files, traces, and videos live outside the repo (`../grid-kupua-e2e/`). Never commit or paste raw reports, URLs, credentials, or session state; rely on sanitized `progress.jsonl`, `profile.json`, and `analyze-report.mjs`.
- **Reporting differences:** In interactive sessions, tell the operator before editing `e2e-tests/` or recording `KUP-XXX` / `KAH-e2e-XXX` entries in [bug-backlog.md](bug-backlog.md), stating clearly what is observed vs. unverified. In Autonomous Parity Mode, follow [kahuna-e2e-for-kupua-OLD-workflow.md](kahuna-e2e-for-kupua-OLD-workflow.md).

---

## 5. Distilled Findings & Outcomes

### Product Defects Uncovered and Fixed

Running unchanged Grid scenarios and parity pilots against hosted Kupua has already surfaced four concrete Kupua edge cases (each committed separately as an authorized product fix):

1. **Cleared Upload Copyright across virtual scrolling:** Clearing an existing Copyright value in the Upload Form now keeps the input available for the remainder of the session, including across virtual-scroll unmount/remount cycles.
2. **Comma-separated Keywords/People & suggestion caret:** Keywords and People now accept comma-separated additions (`\,` for literal commas) across Details and Upload, and accepting an exact suggestion restores the caret immediately so typing `,` starts the next entry cleanly.
3. **Reapplying existing metadata pills:** Explicit additions of already-present Labels, Keywords, People, and Subjects (including Upload batch arrows) now issue the write so `lastModified` reflects the edit, while collection filing still avoids duplicate membership requests.
4. **Singleton Upload batch arrows:** Single-image uploads now omit peer batch-apply arrows, matching Kahuna while retaining `Retry` feedback on unconfirmed saves.

### Domain-by-Domain Parity Notes

- **Kupua-native pilots (`parity-pilots.spec.ts`):** All seven examples from Kahuna's [chip search outline](../../../e2e-tests/features/search/search-chips-results.feature) pass (verifying exact result counts and identities while allowing Kupua's query shorthand expansion), alongside credit reselection (waiting for backend readback and editor close before deselecting) and the two [location stories](../../../e2e-tests/features/single-image/image-metadata.feature) (city save leaves Country inherited out of overrides per [KAH-004](bug-backlog.md#kah-004); fixtures must seed original and indexed location metadata consistently).
- **Search & CQL:** Mapping Kupua's CQL input unblocked all 36 empty-search failures (23 passed unchanged; remaining cases hit chip-suggestion UI, exact query spelling, or Kahuna request-count matchers). Plain result-count and all four Clear-search stories pass with `GRID_E2E_PARITY_LOCATORS`.
- **Metadata reads, Additional Metadata & leaf editors:** Six of nine unchanged single-image metadata reads pass (remaining failures are date/upload-time comma formatting and Kahuna's empty Copyright hint text). Additional Metadata collapse, ordinary Source click-to-search, and configured alias overrides via `GRID_E2E_TEST_CONFIG` work across single-image (and Kupua's reconciled multi-select improvement), while `Suppliers reference` differs in heading casing (`Suppliers Reference` in Kahuna) and populated metadata values remain buttons pending native-link migration. Focused opt-ins under `GRID_E2E_METADATA_EDITORS` verify Upload required-metadata Credit combobox setup, Lease form entry/cancel, Title (`TEXTAREA`) and Description save/cancel, and Special Instructions save/cancel/visibility.
- **Labels, Keywords & Upload:** Hosted Kupua sends the same label/keyword mutation payloads as Kahuna (no transport adapter needed). Focused runs pass single-image, Search Details (display, partial, apply-to-all, add/remove with per-image readback), and Upload Form entry, removal, singleton arrow absence, and multi-upload batch propagation. Note that Kahuna's empty-keyword submit test expects a clickable Save button, whereas Kupua disables Save when empty. Upload unsupported-file errors (and expected oversized-file warnings) surface in Kupua's Activity UI rather than Kahuna's upload-job row; keep those workflows in scope without weakening assertions.
- **Usages ([KUP-073](bug-backlog.md#kup-073)):** Kupua renders Usages in a collapsible Details subsection rather than a tab. Opening that subsection and enabling read-only group/row locators (`GRID_E2E_USAGES_READ`) passes group counts, five status headings, newest-first ordering, print/digital/download titles, relative time + exact tooltip, `href` matching, and URI-less link absence. Documented divergences in `KUP-073`: different status-group ordering, filtered `derivative`/`replaced` child platforms, `No title found.` on the seeded Front fixture, lack of per-status collapse toggles, and inline SVG + `rel="noopener noreferrer"` instead of Kahuna's custom icon and exact `rel="noopener"`. Preserve Kupua's multi-image Usages summary improvement.

---

## 6. Questions for the Grid Team

The team's rewrite targets full parity with current Kahuna. Kupua targets near-parity, with some deliberately different interactions and a small number of omitted features that may be revisited. Full product parity does not necessarily mean reusing every existing browser step unchanged.

Start with the [feature inventory](<00 Architecture and philosophy/00-kupua-vs-kahuna-feature-inventory.md>) and [documented deviations](deviations.md) rather than building a duplicate inventory. For example, a Kahuna test expecting Collections to disappear for a multi-selection contradicts [Kupua's documented behavior](deviations.md#empty-collections-in-details), and the inventory already records [integrated help](<00 Architecture and philosophy/00-kupua-vs-kahuna-feature-inventory.md#86-help-and-deployment-specific-workflows>) and [More Like This](<00 Architecture and philosophy/00-kupua-vs-kahuna-feature-inventory.md#84-more-like-this>).

1. **What decision should Kupua parity testing help us make?** Find forgotten behavior, catch regressions during rollout, inform the team's rewrite, or something else—and which matters first?
2. **Which documented differences need a decision?** Which omissions matter for rollout, and which different interactions warrant a shared outcome check rather than identical UI steps?
3. **How does the team's rewrite plan to keep the existing tests working?** Will it preserve Angular-era ARIA/UI hooks, adapt step definitions to the new UI, or extract reusable domain actions that Kupua could also share without reverting its UX?
4. **Where does sharing pay off?** Beyond stack, sign-in, and fixtures, which stable actions or backend readback checks are worth sharing across both frontends, and where are separate frontend tests cheaper to maintain?
5. **What makes a local trial worth continuing?** Which workflows should it cover, how much app-specific adapter code is acceptable, who maintains it, and should it stay local rather than adding to CI runtime?
6. **How should Kupua-only behavior inform the team?** Would worked examples of virtualized scrolling, focus modality, and position preservation be more useful than sharing UI step code?