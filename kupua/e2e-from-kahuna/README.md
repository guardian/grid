# Kahuna's scenarios on Kupua

Kahuna's feature files and step code under `e2e-tests/` run **unmodified** against Kupua. This
folder supplies Kupua's way of finding and operating the controls. Design and roadmap:
[kahuna-e2e-for-kupua-plan.md](../exploration/docs/kahuna-e2e-for-kupua-plan.md).

## Running

Run from the repository root. Runs other than `check`, `--list` and `report` boot the disposable
Grid E2E stack. It refuses to reuse one that is already running, and it serves the hosted bundle in
`kahuna/public/kupua/`, so build that first (`npm --prefix kupua run build:hosted`).

| Command | What it does |
| --- | --- |
| `npm --prefix kupua run test:e2e:kahuna` | The gate: every scenario marked `works` |
| `... -- --grep "<title>"` | Any scenario, whatever its status |
| `... -- --all` | Every scenario not marked `unsupported` |
| `... -- --quick` / `--trace` / `--video` / `--list` | Short timeouts / keep all traces / record videos / list without booting |
| `npm --prefix kupua run test:e2e:kahuna:check` | Static check, no stack |
| `npm --prefix kupua run test:e2e:kahuna:unit` | Harness regression checks, no stack |
| `npm --prefix kupua run test:e2e:kahuna:report` | Open the latest available HTML report, no stack |

To run the full gate with videos and traces, then open its report:

```bash
npm --prefix kupua run test:e2e:kahuna -- --trace --video
npm --prefix kupua run test:e2e:kahuna:report
```

To record just one scenario, replace the first command with, for example:

```bash
npm --prefix kupua run test:e2e:kahuna -- --grep "A user without edit permission sees leases read-only" --trace --video
```

The report lists the scenarios in that run; choose one to see its available trace or video. The report
command opens the latest run that produced a report, including a failed or filtered run. It warns if a
newer run did not produce one. If no browser opens automatically, open the local URL printed in the
terminal. Press Ctrl+C to stop the report server.

By default, unexpected failures retain a trace and screenshot; passing tests do not. `--trace` keeps
traces for every test, including setup and expected failures. `--video` records every test, including
setup. Video adds recording time and disk usage. Logs, saved sessions, reports, traces and videos are
kept in private run folders under `~/code/grid-kupua-e2e/`; do not share or commit them. Existing runs
without HTML reports cannot be opened by the report command.

## After merging `main`

1. Run `npm --prefix kupua run test:e2e:kahuna:check` (no stack). New scenarios join the untried list automatically.
2. Reconcile any flagged removed/reworded scenarios, unmatched `@kupua` steps, or changed upstream helpers under `overlay/`.
3. Accept the reviewed upstream changes with `npm --prefix kupua run test:e2e:kahuna:check -- --update`.
4. Rebuild if Kupua changed (`npm --prefix kupua run build:hosted`), then run the gate (`npm --prefix kupua run test:e2e:kahuna`).

## Statuses

| Status in `scenarios.json` | Meaning | Gate | `--all` |
| --- | --- | :---: | :---: |
| `works` | Passes, and a pass means something about Kupua | yes | yes |
| `different` | Kupua deliberately behaves differently | no | yes |
| `unsupported` | Kupua lacks the feature, **including planned ones**, or the scenario tests only Kahuna | no | no |
| none | Not tried yet | no | yes |

Every status with a reason says why. Write "yet" in the reason when the feature is planned, so it
can be found again. When it is built, run it with `--grep` and change the status by hand:
`--record` never changes `different`, `unsupported`, or entries with a `note`. An untried entry may
have a `note` explaining what blocked or limited it, what needs review or revalidation, and the relevant
issue or retained run. Put longer explanations in the owning backlog/evidence document, not only the
session worklog; never include private data. Review the note and referenced evidence, then change it by
hand when resolved. The [batch loop](../exploration/docs/kahuna-e2e-for-kupua-plan.md#part-3-the-loop)
explains how to present any decision to the operator.

## Layout

| Path | Contents |
| --- | --- |
| `overlay.ts` | `overlay/<path>` replaces `e2e-tests/<path>` when anything else imports it |
| `overlay/setup/`, `overlay/steps/` | Replaced helpers, at the same paths as upstream |
| `steps/` | `@kupua`-tagged steps: same wording as Kahuna's, and they win |
| `lib/` | Kupua locators and actions shared by the above |
| `setup/` | Sign-in with Kupua opted in, and a gate proving Kupua is what's served |
| `features/` | Kupua-only feature files, including metadata drafts |
| `scenarios.json` | Status of each scenario (above) |
| `check.mjs`, `run.mjs` | Static check and runner |

## Adding or fixing a replacement

1. **Locator in an exported helper:** add an overlay file that does `export * from` the original and
   redefines the export. Code **inside** the original file still calls the original, so redefine its
   callers too. Overlay imports are not redirected: import other replaced modules from `overlay/`.
2. **Locator private to a `.steps.ts` file:** add a tagged step with exactly the same wording, using
   `Given`/`When`/`Then` from `lib/bdd.ts`, for every step that reaches it.
3. Run `check`, then the scenario with `--grep`. Before marking it `works`, verify the test would
   fail if the action did nothing, changed the wrong image, or changed a peer too early, as applicable.

Promote reviewed batch entries by hand before the final gate. `--record` is a bulk operation, not a
review: use it only when every result in a normal-fixture run has been reviewed and warrants the
status it would assign. Reports do not prove fixture provenance. Never bulk-record a temporary or
experimental run. Noted scenarios are listed for manual review and are not changed by `--record`.

`check` reports new, removed, reworded and retagged scenarios, tagged steps that match nothing,
overlay exports that no longer exist, and upstream files that changed under a replacement. After
reviewing them, accept with `check -- --update`; recording a run does not accept them.

For seeded edits, check that the intended starting values agree with the original metadata and
owning overrides, not just the indexed display. A matching readback can predate a no-op action;
where a save was dispatched, establish that it settled before relying on that readback. Do not
require a write for a genuine no-op or silently rewrite an upstream fixture to make a test pass.
The [fixture investigation](../exploration/docs/bug-backlog.md#kah-e2e-001) records the scope and
limits of this distinction.

## Rules for honest replacements

1. Change how a control is found or operated. Never change what must be true afterwards.
2. Different wording is allowed only for the pairs below, approved by the operator.
3. If Kupua deliberately behaves differently, mark the scenario `different`. Do not adapt it.
4. A check that something is absent needs proof that the locator can find it when present.
5. Replace a Kahuna request matcher with a strict Kupua one, never with a no-op.
6. No edits under `e2e-tests/`, no feature flags, no changes to Kahuna feature text.

### Wording in use

| Kahuna | Kupua |
| --- | --- |
| `✎` | `Edit <field heading>`, e.g. `Edit By` |
| `Edit byline`, `Edit date taken` etc. | `Edit <field heading>` |
| `Add people to image` | `Add person` |
| `Save` / `Remove person` / `Apply person to all` in list editors | `Commit new person` / `Remove <value>` / `Apply <value> to all selected images` (same controls for pill fields) |
| `Save` / `Cancel` in field editors | `Commit <field>` / `Cancel <field>` |
| `Save new label` / `keyword`, `Close` | `Commit new …` / `Cancel new …` (upload pills) |
| `Add label to image`, `Add keywords to image` | `Add label`, `Add keyword` |
| `Add lease to image`, `Save new lease`, `Close` | `Add lease`, `Save lease`, `Cancel` |
| `Call Agency` | `Call agency` |
| `Apply these leases to all current uploads` | `Replace leases on the 1 other image` |
| `Remove ALL leases in job?` | `Remove ALL leases from the 1 other image?` |
| `Remove ALL <field> in job?` on Upload | `Remove ALL <field> from the <N> other image(s)?` when the source is already empty and the other images are the rest of the job |
| `Updating...` on the add lease control | `Activity: saving` |
| `Updating...` on the other upload | `Applying leases to 1 other image` on the source upload |
| `Something when wrong when deleting, please try again!` | Activity: `Leases`, `Not confirmed on 1`, `Retry` |
| `One or more of the selected images have syndication leases. These will be overwritten. Do you wish to proceed?` | `Replace existing syndication leases on 1 image?` |
| `Save usage rights` | `Save` |
| `multiple categories` | `Multiple categories` |
| `Show`/`Hide additional metadata section` | `Show`/`Hide additional metadata` |
| Search links on values and pills | Buttons and search pills |

Expectation differences carried over from the earlier adapters: the title editor is a textarea, not
an input, and the upload prompt names "the Grid".

## Not ported

`GRID_E2E_SEARCH_LINK_READINESS` waited for rendered results instead of Kahuna's search request.
Enabling it everywhere could let "no search was run" checks pass vacuously, so it stays in the
`archive/kahuna-e2e-hooks` branch.

### Upstream test issues

Record suspected or confirmed Kahuna suite and fixture issues in the
[bug backlog](../exploration/docs/bug-backlog.md#kahuna-e2e-suite-issues) as `KAH-E2E-NNN`.
Check for an existing entry first; include expected and observed behavior, reproduction, affected
scenarios, evidence, and what remains unverified. Leave affected scenarios untried with a note
referencing the issue unless their status is otherwise justified. Do not work around a suspected
test defect or edit upstream tests as part of this loop. The keyword fixture issue is
[KAH-E2E-001](../exploration/docs/bug-backlog.md#kah-e2e-001).
