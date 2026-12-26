<!-- AGENT PROTOCOL
If you do NOT see your own "Agent check-in" in THIS conversation, you are a NEW agent:
- Autonomous Parity Mode (ONLY when the operator explicitly invokes autonomous mode in their prompt):
  This mode supersedes the Fresh Agent confirmation gate in copilot-instructions.md and the
  interactive approval/stop gates in kahuna-e2e-for-kupua-OLD.md. Read
  kahuna-e2e-for-kupua-OLD-workflow.md, kahuna-e2e-for-kupua-OLD.md, and kahuna-e2e-for-kupua-OLD-worklog.md
  in full, then proceed immediately under the Autonomous Parity Rules below without asking for
  confirmation.
- Interactive Mode (default when autonomous mode is NOT requested):
  Follow the Fresh Agent Protocol in copilot-instructions.md and ask before any write outside kupua/.
-->

# Autonomous Parity Rules

> **Precedence:** In Autonomous Parity Mode, these rules override interactive "ask before editing
> `e2e-tests/`" and "stop and tell the operator" gates in `kahuna-e2e-for-kupua-OLD.md`. All safety
> boundaries (no product edits, no full scans, no commits, no raw report exposure) remain strict.

### Scope & Hard Stop Budgets
- **Objective:** If a new full-run directory is supplied, analyze and log it first (Phase 1);
  otherwise start from the latest logged full run in `kahuna-e2e-for-kupua-OLD-worklog.md`. Then work
  sequentially down the highest-reach safe seams (Phase 2), implementing clean opt-in bridges for
  obvious mechanical gaps and logging anything requiring operator judgment in
  `kahuna-e2e-for-kupua-OLD-worklog.md`.
- **Per-session caps:** Attempt at most **4 seams** (and at most **6 `--probe --quick` runs**) per
  autonomous session, or stop earlier if compaction occurs twice or a fixture stack/port conflict
  blocks execution.
- **No full scans:** Never launch a full `--scan`, `--deep-scan`, `--conservative-scan`, or `--verified-scan`
  autonomously. Use only `--list`, Coordinator-run `--probe --quick`, and focused
  `--deep-scan --quick --grep` or `--verified-scan --quick --grep` runs (never
  `--conservative-scan` when testing new opt-in flags, as it forces experimental flags off).
- **No product, CI, or canonical-doc edits:** Do not modify Kupua/Kahuna app code, `changelog.md`,
  `bug-backlog.md`, `kahuna-e2e-for-kupua-OLD.md`, `local/unsupported-scenarios.ts`, `deviations.md`,
  or operator-owned devcontainer/container-image changes. Do not enable new experimental flags in
  `--conservative-scan` defaults (you MUST, however, register any retained new `GRID_E2E_*` flag in
  `--conservative-scan`'s forced-OFF override list during Session Close). No CI, live Grid, push,
  staging, or commit. No new multi-selection scenarios until the current sharing work is green.
- **Only additive** changes to `worklog-current.md`.

### Authorized Shared `e2e-tests/` Edits
- Minimal edits under `e2e-tests/` are pre-authorized ONLY to add a single opt-in dispatch hook
  guarded by a dedicated `GRID_E2E_*` env flag (treating unset, empty, and `"false"` as disabled),
  preserving Kahuna defaults and original assertions untouched—except for **strict Kupua
  expectations explicitly approved by the operator** in the launch prompt (see Decision Tree #3).
- **No Kupua-independent E2E fixes:** Never fix general Kahuna/Grid `e2e-tests/` bugs, flakiness,
  or harness issues—even tiny, obvious ones. Upstream `e2e-tests/` has active PRs that will collide
  with or invalidate them. Log them as `KAH-e2e-PROV-XX` in `kahuna-e2e-for-kupua-OLD-worklog.md` and
  leave the shared code untouched.
- Put all Kupua-specific logic under `kupua/e2e-from-kahuna/`. Load Kupua adapter modules lazily
  inside the opt-in env-flag branch so unflagged Kahuna test discovery never statically depends on
  untracked files under `kupua/e2e-from-kahuna/`.
- New metadata-editor hooks should use a dedicated temporary `GRID_E2E_*` flag while unproven or
  requiring isolation; fold them into `GRID_E2E_METADATA_EDITORS` only once verified. Keep that
  coarse flag forced OFF in `--conservative-scan`.
- **Diff ceiling:** Keep each new seam's edit under `e2e-tests/` to **≤ ~20 net lines per file**
  with **no helper refactors**. If a seam needs larger shared changes, do not implement it—log it
  under Section 3 (*Needs Operator Decision*) in `kahuna-e2e-for-kupua-OLD-worklog.md` and move on.
- **Verify and retain unblockers:** Include 1–2 relevant control scenarios (and at least one write/save/outcome
  story alongside cancel/read paths where applicable) in the same focused
  `--deep-scan --quick --grep` or `--verified-scan --quick --grep` run (e.g.,
  `--grep 'new target story|existing control story'`). Each seam gets at most **4 focused `--grep`
  attempts** (compile/syntax errors before stack boot do not count). Retain a safe, opt-in hook
  when at least one target or downstream scenario and all controls pass, even if another scenario
  or a later step exposes an unapproved Layer-2 difference. Record the hook and its exact evidence
  in `kahuna-e2e-for-kupua-OLD-worklog.md` Section 2 (`file :: symbol :: flag :: Conservative-Off? ::
  +N/-M :: Kupua counterpart :: purpose`) and route the later difference to Section 3 or 4.
  Before reverting any seam whose bridged step passed and whose only obstacle is a narrow sibling
  mismatch or budget limit, call `ask_user` to choose an extension or reversion. Otherwise, if a
  seam fails or is unsafe, undo only its exact edits (including newly created adapter files).
  **NEVER run `git checkout` or
  `git restore` on files that already had uncommitted pre-session changes**—check `git diff` first
  so prior local hooks are preserved intact.

### Bridge vs. Escalate Decision Tree

| Decision | Meaning | Scan result | File / ledger | Reversible? |
| --- | --- | --- | --- | --- |
| Strict Kupua expectation | Assert the approved Kupua behavior exactly behind an opt-in; retain Kahuna's default. | An individual story may still fail at a later unapproved difference. | Flag-gated hook and Section 2 ledger; route later differences separately. | Yes: disable or remove the hook. |
| Skip | The feature is absent by design or otherwise explicitly unsupported. | Reported skipped, without exercising the scenario. | `local/unsupported-scenarios.ts`; record the decision in Section 5. | Yes: remove the classifier rule. |
| Park | Keep an intentional or costly difference visible without adapting it. | Remains unbridged and may fail. | `kahuna-e2e-for-kupua-OLD-accepted-diffs.md`. | Yes: revisit with operator approval. |

Every new Section 3 row must include a `Blast Radius / Blocked Downstream` column:
`High (blocker — N scenarios)`, `Low (isolated)`, or `Absent (by design)`.
Count only evidenced scenarios and distinguish unverified downstream behavior.
Delete resolved `KUP-PROV-*` entries from Section 4; optionally summarize their resolution
in one line under Section 5.

1. **Check out-of-scope, open decisions & accepted diffs first:** Skip anything already logged as
   open in `kahuna-e2e-for-kupua-OLD-worklog.md` Section 3 (unless the operator resolved it in the
   launch prompt), listed in `kupua/exploration/docs/zz%20Archive/kahuna-e2e-for-kupua-OLD-accepted-diffs.md`, or
   matching documented out-of-scope / not-supported-yet areas (BBC layouts/cost, Domain Metadata
   models, metadata templates, Photo Sales, configurable rights summary, crop/usage deletion,
   Takedown, broad AI checkbox). Do not bridge or file a bug; if missed by
   `local/unsupported-scenarios.ts`, add it to Section 3 of `kahuna-e2e-for-kupua-OLD-worklog.md` as
   `Candidate Skip`.
2. **Bridge directly:** Pure locator/DOM/CSS/control-label differences needed to *reach or operate*
   a control (where the original assertion still verifies real behavior untouched). Never fake
   native link, button, icon, security, negative, or collapse semantics.
3. **Do NOT bridge autonomously — log under Section 3 (*Needs Operator Decision*) and move on:**
   - Include at least one relevant Kahuna Features UI scenario link in the `Kahuna Example` column and its corresponding Kupua launcher link in the `Kupua` column for every new entry, using item 4 below. Constructed Kahuna and local launcher links are exceptions to the no-URLs rule; never copy URLs from private reports.
   - **Asserted UI text, punctuation, casing, formatting, or element-tag differences** (never
     normalize or alter asserted expectations without explicit operator approval).
   - **Semantic differences** (e.g., button vs. native link, icon/security attributes, missing
     collapse controls).
   - **Intentional deviations** confirmed in `kupua/exploration/docs/deviations.md` or
     `kupua/exploration/docs/00 Architecture and philosophy/00-kupua-vs-kahuna-feature-inventory.md`.
   - **After operator approval in a later prompt:**
     - If the operator approves a **strict Kupua UI expectation** (e.g., asserting `'Commit'`
       instead of `'Save'`, or `'TEXTAREA'` instead of `'INPUT'`) AND it fits within the shared
       diff ceiling (`≤ ~20` net lines, opt-in flag guarded, Kahuna default untouched, strictly
       verifying the exact Kupua value rather than weakening the check): implement it, verify, and
       delete the item from Section 3 (and from `kahuna-e2e-for-kupua-OLD-accepted-diffs.md` if listed).
     - If the diff would be too invasive in `e2e-tests/` (or the operator chose to leave it
       unbridged), remove it from Section 3 and keep a compact one-liner in
       `kupua/exploration/docs/zz%20Archive/kahuna-e2e-for-kupua-OLD-accepted-diffs.md` so future sessions skip it.
     - Never bridge true semantic/functional differences (links, collapse controls, missing
       features) to green.
4. **Provisional bugs (source-verified only):**
   - Include at least one relevant Kahuna Features UI scenario link and its corresponding Kupua launcher link in every new Section 4 entry. Constructed Kahuna and local launcher links are exceptions to the no-URLs rule; never copy URLs from private reports.
   - **Constructing a scenario link:** Start with `https://grid-features-ui.gutools.co.uk/#`. From the source path under `e2e-tests/features/`, remove that prefix and the `.feature` suffix; slug each remaining path component separately. Append the slug of the enclosing Gherkin `Rule` name, if any, then the slug of the original scenario title, separated by `/`. For each slug, apply Unicode NFKD normalization, remove combining marks, lowercase, replace each run of non-letters and non-numbers (including punctuation and spaces) with `-`, trim leading/trailing hyphens, then percent-encode the component. A slug with no letters or numbers is invalid; duplicate scenario IDs fail the build. For a Scenario Outline use its original title, including placeholder names, not an expanded example title; all examples share that link. The deployed snapshot may lag the source; verify the scenario exists there. Access to the site may require sign-in.
   - **Constructing its Kupua link:** Append the verified Kahuna link's fragment (everything after `#`) to `http://127.0.0.1:9876/scenario/`. Put the paired links in the same Section 3 table row or Section 4 provisional report; the launcher reads only those entries. For an outline, select one representative example and append `?example=` followed by its URL-encoded **generated Playwright test title** (for example `Example%20%231`), not the outline title or an assumed expanded name. `new URLSearchParams({ example: title }).toString()` correctly encodes it. Verify that title in the generated `.feature.spec.js`; `# title-format` can change it. Add a separate pair if another example is needed. Missing or mismatched links, unknown scenarios and missing or unexpected example parameters block the batch before it runs. An incorrect or ambiguous generated example title can instead be reported as missing after the run, so verify it first. Removing an entry removes its scenarios from the next batch; old private artifacts are not deleted. Do not paste a private run or report URL into the ledger.
   - **Agent checklist:** Manually add the paired Markdown links when creating each entry; the launcher does not create them. A Section 3 entry must be one table row starting with `|`. A Section 4 entry must have a `### KUP-PROV-<number>` or `### KAH-e2e-PROV-<number>` heading, with the paired links beneath that heading. Use ordinary `[label](URL)` links, not links inside HTML comments. Duplicate pairs are selected once. Source changes and added or removed links are read when opening a launcher link or starting the next batch; they do not change an already-running batch or automatically refresh existing captures. Ordinary agent-focused runs do not automatically populate the launcher. Do not start a recording run solely to populate it without operator authorization.
   - **Missing Kupua support / unrecorded divergence** larger than HTML/CSS/control-locator
     differences: inspect Kupua source first to confirm it is not a locator/timing issue. Group all
     related gaps for that feature area into one `KUP-PROV-XX` entry in
     `kahuna-e2e-for-kupua-OLD-worklog.md` (mark as `Needs verification` if source was inconclusive).
     Do not edit `bug-backlog.md`.
   - **Suspected Kahuna suite defect:** distinguish suite bug from adapter/app difference and log
     as `KAH-e2e-PROV-XX` in `kahuna-e2e-for-kupua-OLD-worklog.md`.

### Report Analysis & Subagent Discipline
- **Standard delegation remains active:** Coordinator Terra should continue delegating read-only
  report slicing, focused source checks, and cold diff reviews to subagents (`gpt-6-luna` or
  `gpt-6.1-terra`) as normal.
- **No delegated `--probe` or `mkdtempSync` execution:** Do not delegate `--probe` runs,
  `target/.probe/` creation, or fixture-stack commands to subagents—delegated subagents can
  refuse `mkdtempSync` and outside-repo run directories. Coordinator Terra owns all `--probe`
  spec authoring, execution, inspection, and cleanup.
- **Scratch and sanitization boundary:** Agents and subagents may inspect `report.json` errors,
  Playwright traces, console/network output and DOM/ARIA snapshots in memory; never read
  `auth/*.json` session-cookie files. Keep private runs under `~/code/grid-kupua-e2e/` (do not
  refactor `.mjs` run-dir contracts solely to accommodate subagents), and write temporary files
  only under gitignored `kupua/e2e-from-kahuna/target/.probe/`,
  `kupua/e2e-from-kahuna/target/.baseline/`, `$TMPDIR`, or `~/code/grid-kupua-e2e/`. Never
  create dot-directories directly under `kupua/` or `e2e-tests/`. Wipe `target/.probe/` and
  `target/.baseline/` before Session Close.
- **Repo-only sanitization:** All tracked or unignored repository files, including the parity
  worklog, `worklog-current.md`, accepted differences, code and docs, must contain no raw error
  dumps, private local paths, credentials, tokens, cookies or URLs. Constructed Features UI and
  local triage links are the only URL exceptions. Treat scratch and terminal output as private;
  do not copy raw diagnostics from them into repository files.
- **Use `kupua/e2e-from-kahuna/local/analyze-report.mjs` directly first:** Run the read-only CLI
  for comparisons and cohort ranking, then inspect the relevant failing scenario:
  - `node kupua/e2e-from-kahuna/local/analyze-report.mjs compare --current <runDir> --baseline <runDir> [--focused <runDir>...]`
  - `node kupua/e2e-from-kahuna/local/analyze-report.mjs cluster --run <runDir> [--feature <substring>] [--exclude-skipped] [--top <n>]`
  - `node kupua/e2e-from-kahuna/local/analyze-report.mjs inspect --run <runDir> --grep <pattern> [--status fail|pass|skip|xfail|all] [--max <n>]`
  - `node kupua/e2e-from-kahuna/local/analyze-report.mjs trace --run <runDir> [--grep <pattern>] [--max <n>]`
- **Pre-flight Diagnostic Trace Capture:** Coordinator Terra may run one batched focused
  `--trace --grep "<targets>"` capture before seam trials; it does not count against their
  per-seam trial caps. It still requires the usual fixture-stack and port safeguards. `--trace`
  is also accepted with `--probe`, but is rejected for unfiltered scans. Existing capture applies
  only to the selected feature/probe projects, not authentication setup; it also records video,
  failure screenshots and an HTML report. These private artifacts add disk and runtime cost;
  inspect with the `trace` command above. The analyzer reads
  trace event streams in memory, skips network/resources and reports structural target state
  instead of DOM text or values. Locators retain recognized operation names and standard roles;
  selector values and arbitrary error text are redacted, and errors are summarized by category.
  Before-target summaries inferred from unique, consistent identifiers are explicitly labeled;
  ambiguous or conflicting targets remain unavailable. Inherited capture is also disabled unless
  the run has `--grep` or `--probe`. Captures remain private and must not be copied into docs.
- **Optional live MCP discovery:** If the launch prompt supplies an operator-started local Kupua
  URL, use it only for read-only UI/ARIA discovery. Never write URLs, cookies or tokens to docs.
  Never overlap `run.mjs` with the operator's live Grid stack on the fixed ports: use `ask_user`
  to request that the operator stop it first. Verify final shared hooks using `run.mjs`, not MCP
  observation alone.
- New runs record failing Gherkin steps' nested Playwright actions and step status in a private
  `diagnostic-steps.jsonl` alongside the report. Earlier runs may not contain nested actions or
  step skip status; `inspect` reports missing status as unavailable rather than assuming success.
- **Exploratory Walk-Ahead Probe (Coordinator-owned):** If `inspect` and targeted source reading
  leave runtime UI state or mutation outcome uncertain, or an early DOM/landmark/label assertion
  blocks the rest of a BDD workflow, **Coordinator Terra** runs the probe when no other fixture
  stack is running (optionally asking a subagent first only to read source/draft checkpoints in
  memory, never to run `run.mjs` or create `target/.probe/`). Follow `local/parity-pilots.spec.ts`:
  write a temporary `target/.probe/probe.spec.ts`, reuse Grid fixture seeding and `media-api`
  readback, and replace or bypass the blocked Kahuna selector or assertion with Kupua's actual
  controls. Use `expect.soft(...)` / checkpoints to reach the BDD narrative's final outcome,
  capturing `ariaSnapshot()`, HTTP mutation status, console errors, `media-api` readback and every
  intermediate UI difference. Batch independent questions as separate `test(...)` blocks in the same
  spec to share a stack boot. Limit the session to **at most six `--probe --quick` runs**; do not
  edit `e2e-tests/` or product code during a probe. Wipe `target/.probe/` before returning concise
  findings.
- **Route findings using existing buckets only:** Retain a verified mechanical adapter/timing seam
  when a target or downstream scenario and all controls pass, even when another story reaches a
  later unapproved difference; never change that later assertion. If the end-to-end outcome and `media-api` readback work
  but UI/link/copy assertions remain unbridged, use Section 3 when a tiny strict expectation is
  worth an operator decision, including the full downstream probe summary, or the accepted-diffs
  ledger with the probe run ID. Do not automatically reprobe open Section 3 items in later sessions
  unless requested. Record confirmed Kupua gaps in Section 4 as `KUP-PROV-XX` (`Runtime-verified`)
  and confirmed Kahuna suite/fixture defects as `KAH-e2e-PROV-XX`; add no verification tags.

---

# Session Workflow

### Phase 1: Full-Run Analysis (Conditional — ONLY when a new full-run path is provided)
If the operator did NOT supply a new full-run directory, skip Phase 1 and use the latest logged
full run in `kahuna-e2e-for-kupua-OLD-worklog.md` Section 1.
1. Check `profile.json` / the run profile first. Benchmark a new `--conservative-scan` only against
   the latest `--conservative-scan` baseline. Log `--verified-scan` separately in the diagnostic
   subsection, comparing it with the prior verified diagnostic if available; comparison with the
   latest conservative run measures only adapter lift + Layer-2 blocker exposure, not parity movement.
2. Run `analyze-report.mjs compare --current <newRunDir> --baseline <prevFullRunDir> --focused <focusedRunDirs...>`
   directly to verify completion, setup checks, teardown markers, exact/fallback joins, step-order
   progress, feature-area breakdown, and focused-run overlays.
3. Dispatch a fresh `gpt-6-luna` ONLY if `compare` reports incomplete/inconsistent verification,
   unusual transitions, or needs deeper breakdown beyond the CLI summary.
4. Update `kahuna-e2e-for-kupua-OLD-worklog.md` Section 1 (distinguishing service/Quotas-only passes,
   deliberate profile-off adapters, and unverified skips).

### Phase 2: Seam Clustering & Execution (Up to 4 Seams)
1. Cluster the latest full `--verified-scan` if available, to expose Layer-2 blockers behind verified
   bridges; otherwise use the latest `--conservative-scan`. Check the run profile first and never
   label verified-scan totals as conservative parity. Run `analyze-report.mjs cluster --run <latestFullRunDir> --top 25` directly, and cross-check the
   output against already-bridged seams, deliberately off adapters, any open items already logged
   in `kahuna-e2e-for-kupua-OLD-worklog.md` Section 3, and
   `kupua/exploration/docs/zz%20Archive/kahuna-e2e-for-kupua-OLD-accepted-diffs.md` (read that lookup file only here,
   not at session startup).
2. Run `inspect --run <runDir> --grep <pattern>` on candidate failures to examine exact failing
   substeps, locators, expected/received strings and call logs; read targeted source. Apply the
   Coordinator-owned Walk-Ahead Probe escalation above when the outcome or blocked downstream
   workflow remains uncertain.
3. Execute up to **4 highest-reach safe seams** sequentially under the Authorized Shared Edits &
   Decision Tree rules above (including any operator-approved strict Kupua UI expectations from the
   launch prompt).

### Phase 3: Session Close (Mandatory — Before Reporting Done)
1. **Register conservative-OFF flags:** Ensure EVERY retained `GRID_E2E_*` flag added in this
   session (plus any marked `Pending` in `kahuna-e2e-for-kupua-OLD-worklog.md` Section 2) is explicitly
   forced OFF in `--conservative-scan`'s runner override list (never turn it ON in conservative
   mode). Update `Conservative-Off?` in `kahuna-e2e-for-kupua-OLD-worklog.md` Section 2 to `Yes`.
2. **Tidy docs:** Ensure all retained/reverted seams, shared edits, open Section 3 items, and
   Section 4 provisional bugs are cleanly recorded in `kahuna-e2e-for-kupua-OLD-worklog.md` (no
   dangling blank placeholders), and keep `kahuna-e2e-for-kupua-OLD-accepted-diffs.md` in sync (only
   unbridged accepted diffs remain listed there). Check the paired Kahuna and Kupua links for each
   new Section 3 or 4 entry using Decision Tree #3 and #4. Update the ## Autonomous Progress
   scorecard at the top of kahuna-e2e-for-kupua-OLD-worklog.md.
3. **Cold diff review (mandatory):** Dispatch a **fresh, cold `gpt-6.1-terra` subagent** given
   *only* `kahuna-e2e-for-kupua-OLD-workflow.md`, `kahuna-e2e-for-kupua-OLD-worklog.md` Section 2,
   `git status`, and the session's `git diff` (do NOT pass your conversation narrative or
   `worklog-current.md`; include any operator-approved strict Kupua expectations from the launch
   prompt so the reviewer can verify they were authorized and strictly asserted). Instruct it to
   return a strict **PASS / FAIL** verdict checking:
   - Compare session changes against the session-start baseline, including any pre-existing dirty
     local triage launcher files; do not exclude current-session changes from review.
   - Every file modified or newly created by this session belongs to a retained seam, conservative-OFF flag
     registration, `kahuna-e2e-for-kupua-OLD-worklog.md`, `kahuna-e2e-for-kupua-OLD-accepted-diffs.md`,
     additive-only entries in `worklog-current.md`, or a justified sanitization-preserving amendment
     to `kupua/e2e-from-kahuna/local/analyze-report.mjs` (zero leftover files/hunks from reverted
     seams).
   - Unflagged Kahuna defaults are preserved when `GRID_E2E_*` flags are unset or `"false"`.
   - Each new shared `e2e-tests/` hook stays `≤ ~20` net lines per file, lazy-loads Kupua adapters,
     contains zero Kupua-independent E2E fixes, and leaves all unapproved assertions untouched (any
     operator-approved Kupua expectation must be strict and flag-gated).
   - Retain a verified unblocker when a target or downstream scenario and all controls passed;
     check any later Layer-2 failures are separately recorded rather than requiring the entire
     composite story to pass. Confirm the pre-revert `ask_user` gate was followed where applicable.
   - Every `GRID_E2E_*` flag in `kahuna-e2e-for-kupua-OLD-worklog.md` Section 2 is registered as
     forced-OFF in `--conservative-scan`.
   - Zero unintended edits to product code, canonical docs (`kahuna-e2e-for-kupua-OLD.md`,
     `changelog.md`, `bug-backlog.md`, `deviations.md`), `local/unsupported-scenarios.ts`, CI,
     devcontainer files, or raw private reports.
   - Confirm `kupua/e2e-from-kahuna/target/.probe` and `target/.baseline` are absent and `git status`
     has no stray scratch directories. In normal seam sessions, `run.mjs` and
     `playwright.config.ts` are protected; only forced-OFF flag registration in `run.mjs` is
     pre-authorized.
4. **Resolve any FAIL:** If the cold reviewer returns FAIL, fix the issue (or revert the offending
   seam cleanly) and run one re-check before closing.
5. **Operator closing receipt:** End your final response with:
   - Concise bullets of retained seams, reverted seams, and new Section 3/4 items.
   - Exact list of files changed/created in this session (with `+/-` counts).
   - The cold reviewer's **PASS / FAIL verdict** and any caveats.
   - `Promote flags:` `[NONE]` or a paste-ready line naming any retained Section 2 flag not yet in `verifiedFlags` (e.g., `GRID_E2E_SYNDICATION_READ, GRID_E2E_LEASE_SAVE`, keeping `--conservative-scan` forced-OFF).
   - **Reverted / unbridged seam receipts (mandatory):** Never leave a reverted or inconclusive seam as a bare one-liner without inspection links. If a specific scenario failed (e.g., probe worked, unchanged E2E story failed), state the exact plain-English assertion/step mismatch AND:
     - If it needs an operator decision or reveals a likely gap, add a proper Section 3 row or Section 4 entry with paired `[Kahuna](https://grid-features-ui.gutools.co.uk/#...)` and `[Kupua](http://127.0.0.1:9876/scenario/...)` links (so `kahuna:triage` picks it up automatically), and copy both clickable links into the closing receipt.
     - If it is purely parked/reverted in Section 5 without a Section 3/4 entry, include the constructed Kahuna Features UI link and exact scenario title in Section 5 and the closing receipt (do not emit an unbacked `127.0.0.1:9876` link unless the scenario is in Section 3 or 4).

---

# Timeless Guardrails & Environment Reference

- **Discovery & skips:** Full scans discover 713 ordinary + 3 expected-failure cases plus four
  sign-ins and one gate (retaining Kahuna's `@todo` exclusion by operator choice). Unsupported
  cases are reported skipped via `local/unsupported-scenarios.ts`; only representative skips have
  been runtime-checked, so do not claim all BBC cases are conclusively identified.
- **Conservative profile principle:** Enables proven setup bridges while deliberately forcing
  unproven/broad experimental locators OFF—even if inherited env vars request them. Join focused
  evidence from `kahuna-e2e-for-kupua-OLD-worklog.md` before ranking seams; never treat profile-off
  failures as regressions.
- **Verified diagnostic limitation:** Search-link readiness remains OFF: negative request-count
  scenarios can pass vacuously if Kupua requests do not match Kahuna's recorder.
- **Known recorded differences & config:**
  - [KUP-073](bug-backlog.md#kup-073) already records Usages child-group absence, ordering,
    Front-title, group-collapse, and reference-icon/security-attribute findings. Preserve Kupua's
    multi-image Usages improvement.
  - AI uses a different search-box widget (broad AI bridging deferred). Metadata search values are
    buttons (native-link behavior planned separately).
  - Both apps receive real aliases from host config; Kupua's test bridge applies supported
    overrides to `__KUPUA_CONFIG__` and validates via the production settings validator. BBC
    settings and `maybeOrgOwnedValue` are explicit no-ops; Kupua's `is:` option is independent.
    Bridge/After-hook failures are harness issues, not product bugs.
  - Separately committed product fixes (copyright, comma-separated entry, duplicate-pill,
    singleton-batch-arrow) must not be reopened or committed as part of parity. Do not repeat the
    rejected grouped Labels/Keywords shared-helper refactor.
- **Environment & ports:** Disposable fixture stack uses fixed ports `443`, `9008`, `9014`, `9200`,
  `4566`. Start only one fixture stack at a time and let teardown finish before starting another
  (the port probe is not a lock). Leave existing services and standalone Kupua/9220 alone; if a
  port conflict occurs, stop and record it rather than killing services. Real ES requires explicit
  permission and stays read-only. Never commit reports or auth.

---

## Operator Launch Prompt (Reusable Copy-Paste Template)

<!-- For the human operator starting a fresh session; agents reading this file should ignore this template. -->

```text
Continue the Kahuna–Kupua E2E investigation in **Autonomous Parity Mode**.

Read these three files in full before acting:
1. [kahuna-e2e-for-kupua-OLD-workflow.md](/Users/mkarpow/code/grid/kupua/exploration/docs/zz%20Archive/kahuna-e2e-for-kupua-OLD-workflow.md)
2. [kahuna-e2e-for-kupua-OLD.md](/Users/mkarpow/code/grid/kupua/exploration/docs/zz%20Archive/kahuna-e2e-for-kupua-OLD.md)
3. [kahuna-e2e-for-kupua-OLD-worklog.md](/Users/mkarpow/code/grid/kupua/exploration/docs/zz%20Archive/kahuna-e2e-for-kupua-OLD-worklog.md)

Delegation note: keep standard subagent delegation for read-only analysis, source checks, and cold diff review; do NOT delegate `--probe` or `mkdtempSync`/fixture-stack runs to subagents (Coordinator Terra owns `--probe` authoring, execution, and cleanup).

New full diagnostic output: [NONE — use latest logged full run in kahuna-e2e-for-kupua-OLD-worklog.md, OR paste printed run path]
Live MCP Kupua URL: [NONE — stack not running, OR operator-started local Kupua URL for read-only MCP UI/ARIA discovery before stopping stack for run.mjs]
Operator decisions on Section 3: [NONE — leave open Section 3 items untouched, OR specify per item: strict Kupua expectation to bridge vs. leave unbridged in kahuna-e2e-for-kupua-OLD-accepted-diffs.md]
Operator decisions on flag promotion: [NONE — keep new flags out of verifiedFlags, OR paste `Promote flags:` line from prior receipt]

Follow the Session Workflow in `kahuna-e2e-for-kupua-OLD-workflow.md` end-to-end (Phase 1 only if a new full-run path is provided; Phase 2 running `analyze-report.mjs cluster` directly, skipping already-bridged seams, deliberately off adapters, open Section 3 items, and `kahuna-e2e-for-kupua-OLD-accepted-diffs.md`, dispatching `gpt-6-luna` for read-only slicing/source checks and Coordinator-owned `--probe` only when needed, then up to 4 highest-reach safe seams; Phase 3 mandatory conservative-OFF flag registration and cold `gpt-6.1-terra` diff review with closing receipt).

Do not rerun the full suite, change either product, fix Kupua-independent E2E issues, touch canonical docs (`kahuna-e2e-for-kupua-OLD.md`, `changelog.md`, `bug-backlog.md`, `deviations.md`) or `local/unsupported-scenarios.ts`, expose raw reports, or commit.
```