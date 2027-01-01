# Running Kahuna's scenarios on Kupua: plan and loop

> Written 26 December 2026. Supersedes Options 2 and 3 of the [review](zz%20Archive/kahuna-e2e-for-kupua-OLD-REVIEW.md).
> Part 1 is the design. Part 2 is a one-off migration. Part 3 is the loop to repeat afterwards.
> Every phase needs the operator's go-ahead. Nothing here authorises a commit.

## Resume here

**Paused after Phase 3, batch 4 (28 December 2026).** The registry is the source of truth;
the `untried` labels in batches 1-4 below describe their original shortlists, not current status.
The retained final gate `run-dZVCHB` passed 196 scenarios, plus four sign-in checks and one
check that Kupua was served, in about 12 minutes. Batch 4 added six gate scenarios: upload
editability, preset labels, and four label changes across Upload and Search. See the
[batch evidence](bug-reproduction-evidence.md#kahuna-upload-and-label-batch-28-december-2026)
for earlier failures and what the passing runs actually checked. Private reports stay outside Git.

**Do not rerun the four open batch-4 cases as a group.** The unsupported GIF needs a product
fix ([KUP-079](bug-backlog.md#kup-079)); the oversized file needs proof it never became an image,
not just a warning; label removal needs proof the peer kept its label until Apply; and the five-field
upload case needs a stable reproduction of the peer Image type remaining blank. Keep their notes
until those gaps are resolved. A diagnostic test of a smaller slice is not a pass for the five-field case.

On resumption, run `check` and use the current registry to exclude existing `works` entries.
Start with the search results batch below, or take the narrower collections batch if the operator
prefers write and permission coverage. Neither is approved to run by this checkpoint. Batch 3 found
[KUP-078](bug-backlog.md#kup-078); batch 4 found KUP-079. The two-batch stop rule did not trigger.

## Part 1. Design

**Kahuna's feature files and step code run unmodified. Kupua supplies its own way of finding and
operating the controls, from inside `kupua/`.** The diff to `e2e-tests/` becomes zero.

| Piece | What it does | When to use it |
| --- | --- | --- |
| **Overlay module** | Replaces a Kahuna helper file, such as `steps/leases/helpers.ts`, when Kahuna's own steps import it | First choice. One replacement serves every step using that helper |
| **Tagged step** | A Kupua definition with the same wording, tagged `@kupua`. It beats Kahuna's untagged one | When the locator is written inside the step itself |
| **Kupua feature** | A `.feature` file for Kupua-only behaviour, using the same steps | Behaviour Kahuna does not have |
| **Scenario status** | One JSON file: `works`, `different` or `unsupported`, with a reason. Not listed means not tried | Always. It is the regression gate and the progress figure |

### What was checked

A trial against a clean copy of `e2e-tests/` at `HEAD`, without booting Grid:

- An untouched Kahuna step, called from a Kupua-only feature, used the Kupua locator and passed. With
  the overlay removed, the same test failed on Kahuna's locator.
- All 702 distinct scenarios in the last full run generated and matched by file and title.
- Setup files can be overlaid too: Playwright's global setup saw a replaced log directory.
- A **negative** tag (`not @x`) does not take priority and stops generation. The tag must be a positive `@kupua`.

**Not checked:** a run against the real stack, or porting any existing adapter. Phase 1 does both.

The working trial is in `kupua/e2e-from-kahuna/target/spike/` (untracked, so it can be deleted).
The whole mechanism is this hook, imported first by the Playwright config:

```ts
// overlay.ts: overlay/<path> replaces e2e-tests/<path>, except when the overlay itself imports it
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const upstream = fileURLToPath(new URL('../../e2e-tests/', import.meta.url));
const overlay = fileURLToPath(new URL('./overlay/', import.meta.url));

registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    if (!found.url?.startsWith('file:') || context.parentURL?.startsWith(pathToFileURL(overlay).href)) return found;
    const file = fileURLToPath(found.url.split('?')[0]);
    if (!file.startsWith(upstream)) return found;
    const replacement = join(overlay, relative(upstream, file));
    return existsSync(replacement) ? { ...found, url: pathToFileURL(replacement).href, shortCircuit: true } : found;
  },
});
```

An overlay file re-exports the original and redefines only what differs:

```ts
export * from '<original helpers.ts>';
export const leasesRegion = (page: Page) => /* Kupua's locator */;
```

### Size of the job

From static analysis plus the last full run, `run-4JL55O`. Treat these as good estimates.

| | Count |
| --- | ---: |
| Scenarios in scope, excluding unsupported ones and Quotas/service checks | ~575 |
| Of those, passing now | 125 |
| Step definitions they use | 837 |
| Already passed at least once on Kupua | 342 |
| Remaining, reached through shared helpers or needing no locator | 321 |
| Remaining, with a locator inside the step | 174 |
| Shared helper functions containing locators | 139, in 19 files |

So full coverage needs at most about 139 helper replacements plus 174 steps. It does not need 1,032
rewritten steps. Coverage gets steadily more expensive: about 60% of scenarios need at most 126 of the
remaining definitions, and 80% need 288. **Stopping partway is a normal outcome.**

### Traps

1. **Calls inside a helper file are not redirected.** If Kahuna's `openAddLeaseForm` calls its own
   `addLeaseButton`, replacing the button alone does nothing. Replace the calling function too.
2. **Static imports load before the hook.** The Playwright config must import setup constants from
   `./overlay/setup/constants.ts`, not from `e2e-tests/`.
3. **Private functions in `.steps.ts` files cannot be overlaid.** Rights is the main case
   (`categorySelect`, `saveButton`, `setProperty`). Use tagged steps for the steps that call them.
4. **A stale tagged step fails quietly.** If Kahuna rewords a step, the Kupua version stops matching.
   The `check` command below must report it.

### Rules for honest replacements

1. Change how a control is found or operated. Never change what must be true afterwards.
2. Different wording is allowed only for pairs the operator has approved, such as `Save` and `Commit`.
   Keep the pairs in one table.
3. If the product deliberately behaves differently, mark the scenario `different`. Do not adapt it.
4. A check that something is absent needs proof that the locator can find it when present.
5. Replace a Kahuna request matcher with a strict Kupua one, never with a no-op.
6. No edits under `e2e-tests/`. No feature flags. No changes to Kahuna feature text.

---

## Part 2. Migration

Session counts are estimates based on earlier sessions. Phases 0 and 1 suit Sonnet. Phase 2 onwards suits Terra.

### Phase 0. Save the current state (part of one session)

**Done:** archived on the local branch `archive/kahuna-e2e-hooks`.

The harness and hooks were archived without switching branch or touching the working tree.

1. List the files: modified files under `e2e-tests/setup` and `e2e-tests/steps`, plus all changed and
   untracked files under `kupua/`. **Exclude** `worklog-current.md`, `.DS_Store`, `target/`, everything in
   `.devcontainer/` and everything in `e2e-tests/container-images/`.
2. Scan them for secrets, cookies, signed URLs, email addresses and internal hostnames. Stop if any are found.
3. Show the operator the list and ask for approval to create the archive commit. It includes `e2e-tests/` files, so say so.
4. Use a temporary index: `GIT_INDEX_FILE=<temp>` with `git read-tree HEAD`, `git add <files>`,
   `git write-tree`, `git commit-tree -p HEAD -F <message file>`, then `git branch archive/kahuna-e2e-hooks <sha>`.
5. Check that `git status` is unchanged and that every listed file matches its archived copy. Do not push.

### Phase 1. Replace hooks with overlays (2–3 sessions)

**Goal:** the same passes, one mode, zero upstream diff. No new coverage.

1. Build the target layout:

   ```text
   kupua/e2e-from-kahuna/
     README.md             how to run, how to add, rules, approved wording
     run.mjs               one mode
     playwright.config.ts
     overlay.ts
     overlay/setup/...     private paths, refuse an already running stack
     overlay/steps/...     replaced helpers, same paths as e2e-tests/steps
     steps/*.steps.ts      @kupua tagged steps
     features/*.feature    Kupua-only behaviour
     scenarios.json        status of each scenario
     check.mjs             static check, no stack
   ```

2. The runner links both feature folders under an untracked `target/.features/@kupua/`. The folder name supplies the tag.
3. Port the 32 changed files, then `git restore e2e-tests/setup e2e-tests/steps`. Do this **only after**
   Phase 0 is confirmed. Never restore `e2e-tests/container-images/`.

   | Current hooks | Become |
   | --- | --- |
   | 11 feature `helpers.ts` files | Overlay modules |
   | `utils/auth`, `search-selection`, `single-image`, `test-config` | Overlay modules |
   | `setup/constants`, `setup/shared-stack` | Overlay modules |
   | 15 `.steps.ts` files | Tagged steps, or no change once the helper is overlaid |

4. Remove every `GRID_E2E_*` behaviour flag, profile and scan mode. Keep only private path variables.
   Keep one `--quick` and one `--trace` option.
5. Commands:
   - `test:e2e:kahuna`: every scenario marked `works`. This is the gate.
   - `test:e2e:kahuna -- --grep "<title>"`: **any** scenario, whatever its status.
   - `test:e2e:kahuna -- --all`: everything in scope. Rarely needed.
   - `test:e2e:kahuna:check`: no stack, seconds. Reports new, removed and reworded Kahuna scenarios;
     tagged steps that match nothing; overlay exports that no longer exist upstream; and totals.
     Start from `target/spike/analyze.mjs`, but note that its paths are for a temporary copy.
6. Seed `scenarios.json` from `run-4JL55O`: passes are `works`; the skip classifier gives `unsupported`;
   the [accepted differences](zz%20Archive/kahuna-e2e-for-kupua-OLD-accepted-diffs.md) are `different`. Store a hash of each
   scenario's steps so rewording can be detected.

**Done when:**

- `git diff HEAD -- e2e-tests/setup e2e-tests/steps e2e-tests/features` is empty.
- All 138 scenarios that passed in `run-4JL55O` still pass in one run. Explain any exception; never hide it.
- Removing one overlay file makes its scenarios fail. This proves the overlay is really in use.
- `kupua/src/` is untouched, and one cold review plus one fix pass is complete.

**Stop and ask** if the hook fails on the real stack, or if more than 10 of the 138 regress after one fix pass.

### Phase 2. First batch: leases, rights, permissions (1–2 sessions)

These have the thinnest native coverage. Run the Part 3 loop on exactly these 18:

- **`leases`:** Saving a use lease adds it to the image · Allow syndication clauses are prepended to the
  lease notes · A user without edit permission can edit their own leases · A user without edit permission
  sees leases read-only · The Leases section is hidden from a user without edit permission when there are
  no leases · A failed save tells the user to try again · A failed delete tells the user to try again
- **`leases-surfaces`:** Adding a lease from the search info panel · Adding a lease to several selected
  images adds it to each one · Adding a syndication lease to several images warns about overwriting ·
  Applying one upload's leases to all current uploads · Confirming remove all clears the leases on every upload
- **`rights-and-restrictions`:** Cancelling the rights editor leaves the rights unchanged
- **`rights-and-restrictions-surfaces`:** Viewing and changing rights in the search results panel · The edit
  button is shown when two images uploaded by me are selected · The edit button is not shown when an image
  uploaded by me, then an image uploaded by someone else are selected · Selected images can't be edited
  without permission · Saving rights for a mixed selection applies them to every image

Start with the shared step `I see a(n) {string} region`. It covers part of the 76-failure landmark group,
so other scenarios may start passing too.

**Decide afterwards:**

| Result | Next |
| --- | --- |
| At least one real Kupua defect, or 12 or more now pass | Continue to Phase 3 |
| Neither | Stop. Keep the gate and go to Phase 4 |

### Phase 3. More batches, chosen one at a time

**Proposal, 27 December 2026:** this is an ordered queue, not permission to run a batch. Choose and
obtain approval for one batch at a time under Part 3; reorder or stop as results warrant. A status of
`untried` below means no status is recorded in [scenarios.json](../../e2e-from-kahuna/scenarios.json),
not that the scenario will pass. Paths below are relative to `e2e-tests/features/`. The names are exact
scenario or generated example titles; a shared path applies to every title beneath it.

#### 1. Core metadata and ownership (10)

Real-service value: date and people edits exercise indexed metadata; multi-image changes test each
target, while own-upload and mixed-ownership cases test authorization affordances. The ownership tests
assert controls, not a successful or rejected write. The [single-image feature](../../../e2e-tests/features/single-image/image-metadata.feature),
[surface feature](../../../e2e-tests/features/surfaces/image-metadata-surfaces.feature),
[editing steps](../../../e2e-tests/steps/image-metadata/editing.steps.ts) and
[selection steps](../../../e2e-tests/steps/image-metadata/selection.steps.ts) show the assertions;
`expectStoredMetadata` polls media-api after indexing, not an independent metadata-editor readback
([helper](../../../e2e-tests/steps/image-metadata/helpers.ts)).

`single-image/image-metadata.feature`:
- An editor changes the date taken — `untried`
- An editor changes the byline — `untried`
- An editor adds a person to the image — `untried`
- An editor removes a person from the image — `untried`

`surfaces/image-metadata-surfaces.feature`:
- My own upload can be edited in the single image view — `untried`
- My own upload can be edited in the search results panel — `untried`
- A selection that includes someone else's upload can't be edited without permission — `untried`
- Editing a differing value overwrites it on every selected image — `untried`
- An editor applies a person tagged on some selected images to all of them — `untried`
- A viewer cannot apply a partially tagged person to all selected images — `untried`

#### 2. Keywords across images and uploads (13)

Real-service value: addition, deduplication and removal must preserve other values; partial selection
and upload apply-all must affect the right images. The read-only case tests permissions. The
[single-image](../../../e2e-tests/features/single-image/keywords.feature) and
[surface](../../../e2e-tests/features/surfaces/keywords-surfaces.feature) scenarios specify these
outcomes; [keyword readback](../../../e2e-tests/steps/keywords/helpers.ts) polls indexed media-api
values. These cases have not been tried as this batch.

`single-image/keywords.feature`:
- An image's keywords are shown read-only to a user who cannot edit — `untried`
- Adding a keyword keeps the image's existing keywords — `untried`
- Adding comma-separated keywords adds each one, trimmed — `untried`
- Adding a keyword the image already has does not duplicate it — `untried`
- An editor removes a keyword — `untried`

`surfaces/keywords-surfaces.feature`:
- An editor applies a keyword used on some selected images to all of them — `untried`
- Adding a keyword to several selected images keeps each image's own keywords — `untried`
- Removing a keyword shared by the selected images removes it from all of them — `untried`
- Adding comma-separated keywords to an upload adds each one, trimmed — `untried`
- Removing a keyword from an upload — `untried`
- Applying one upload's keywords to all current uploads adds them to each — `untried`
- Keywords removed from the source upload are removed from the others when applied — `untried`
- Confirming removes every keyword from every current upload — `untried`

#### 3. Photoshoots across images and uploads (10)

Real-service value: set, replace and clear cross a separate metadata-editor path; selected-image and
upload apply-all operations must reach each target. The [features](../../../e2e-tests/features/single-image/photoshoot.feature)
and [surfaces](../../../e2e-tests/features/surfaces/photoshoot-surfaces.feature) specify the outcomes;
[photoshoot helpers](../../../e2e-tests/steps/photoshoot/helpers.ts) check both metadata-editor storage
and media-api readback. Do not include the `@known-defect` scenarios expecting legacy editable-but-denied
controls or unsaved apply-all behavior merely because their current status is `untried`.

`single-image/photoshoot.feature`:
- Saving a new photoshoot updates the image — `untried`
- Changing an existing photoshoot replaces it — `untried`
- Saving a blank photoshoot removes it — `untried`

`surfaces/photoshoot-surfaces.feature`:
- Setting a photoshoot from the search info panel — `untried`
- Saving a photoshoot for several selected images sets it on each one — `untried`
- Saving a blank photoshoot for several selected images removes it from each one — `untried`
- Setting a photoshoot on an upload — `untried`
- Clearing the photoshoot on an upload removes it — `untried`
- Applying one upload's photoshoot to all current uploads — `untried`
- Applying a cleared photoshoot to all current uploads removes it from every upload — `untried`

#### 4. Upload and label propagation (10)

Real-service value: upload completion, bad/oversized files, preset and batch operations cover different
failure and propagation paths; label changes check stored and indexed values per image
([label helper](../../../e2e-tests/steps/labels/helpers.ts)). The generic upload scenarios mostly
assert UI state, not file-to-searchable-image or persisted values: see the
[upload feature](../../../e2e-tests/features/upload.feature), [upload steps](../../../e2e-tests/steps/upload/upload.steps.ts),
[current-upload steps](../../../e2e-tests/steps/upload/current-uploads.steps.ts) and
[batch assertion](../../../e2e-tests/steps/upload/metadata-editor.steps.ts). They must not be reported
as stronger readback coverage. Label scenarios are in [labels surfaces](../../../e2e-tests/features/surfaces/labels-surfaces.feature).

`upload.feature`:
- A completed upload becomes an editable image — `untried`
- An unsupported file type gives a helpful error — `untried`
- Files above the size limit are skipped with a warning — `untried`
- Preset labels are applied to all uploads — `untried`
- Applying a field value to all current uploads in a batch — `untried`

`surfaces/labels-surfaces.feature`:
- Adding a label to an upload — `untried`
- Applying one upload's labels to all current uploads — `untried`
- Labels removed from the first upload are also removed from the others when applied — `untried`
- Confirming removes every label from all current uploads — `untried`
- Removing a shared label removes it from every selected image — `untried`

#### Candidate: Collections writes and permissions (4, or 5 with approval)

These exercise add/remove and the distinction between collection and metadata-edit permissions against
real services ([single-image](../../../e2e-tests/features/single-image/collections.feature),
[surfaces](../../../e2e-tests/features/surfaces/collections-surfaces.feature)). Ask for a small-batch
exception rather than padding it with picker presentation. For each write, preserve the existing
saved-membership check; showing a pill alone is not enough.

`single-image/collections.feature`:
- Removing an image from a collection takes it out of that collection — `untried`
- A user without edit metadata permission can remove an image from a collection — `untried`

`surfaces/collections-surfaces.feature`:
- Adding the selected image to a collection from the info panel — `untried`
- Removing the selected image from a collection from the info panel — `untried`

**Optional fifth case:** `A user without edit metadata permission can add an image to a collection`
is currently `different` because Kupua uses a pill editor. The upstream test has no picker-close
assertion; it checks that a user without metadata edit permission adds someone else's image and
that the membership appears and is saved. Ask whether to treat the picker as a gesture and test
that outcome. Leave `Choosing a collection adds the image to it` out: it explicitly asserts that
the picker closes and its ordinary add outcome overlaps with the info-panel case.

#### Recommended next: Search result membership (10)

These examples compare actual result membership, not chip appearance or URL shape. Pair the three
date examples with all seven rows of `Chip searches return only the matching fixtures` in
[search-chips-results.feature](../../../e2e-tests/features/search/search-chips-results.feature). No
chip-result example is currently gated. The exact generated titles come from the table in that feature;
preview the ten selected cases (plus five setup checks) before booting:

```sh
npm --prefix kupua run test:e2e:kahuna -- --grep 'Only images with a .* date within the custom range are shown| within .* returns ' --list
```

Historical pilot passes are not gate coverage.
Preserve exact expected membership and prove the outside-range fixture was visible before filtering;
the date cases are not exact-boundary tests. If a query or fixture is unsupported, record that evidence
rather than replacing it with a UI-only check.

`search/search-date-range.feature`:
- Only images with a "Upload time" date within the custom range are shown — `untried`
- Only images with a "Date taken" date within the custom range are shown — `untried`
- Only images with a "Last modified" date within the custom range are shown — `untried`

#### Already covered and remaining gaps

- The current `works` registry includes multi-image label add and partial apply-all; their
   [feature](../../../e2e-tests/features/surfaces/labels-surfaces.feature) calls the
   [stored-and-indexed helper](../../../e2e-tests/steps/labels/helpers.ts). It also includes multi-image
   lease addition, whose [step](../../../e2e-tests/steps/leases/search-panel.steps.ts) polls each image,
   and mixed-selection rights, whose [step](../../../e2e-tests/steps/rights-and-restrictions/right-and-restrictions.steps.ts)
   checks each selected image. These scenarios were included in the passing gate above.
- The `works` lease scenario named `A user without edit permission can edit their own leases` only checks
   that an add button appears, not a successful edit; the rights mixed-ownership scenarios check button
   visibility, not a denied backend write ([lease feature](../../../e2e-tests/features/single-image/leases.feature),
   [rights feature](../../../e2e-tests/features/surfaces/rights-and-restrictions-surfaces.feature)).
   An actual own-upload write and unauthorized write rejection remain gaps; no suitable existing scenario
   establishing either was identified in these permission cases.
- `Editing required metadata for an uploaded image` is `works`, but its
   [save assertion](../../../e2e-tests/steps/upload/metadata-editor.steps.ts) only checks an OK response,
   not the saved values. The `untried` `My past uploads are listed` scenario uploads a file and polls
   the uploader search in its [setup step](../../../e2e-tests/steps/upload/recent-uploads.steps.ts), but
   then requires Kahuna's past-uploads UI, which Kupua's `different` authorized-upload scenario says is
   absent. It is not a ready standalone file-to-searchable-image and metadata-readback scenario.
   The `untried` usage-refresh scenario
   ([feature](../../../e2e-tests/features/single-image/image-usages.feature)) injects a download usage
   in its [step](../../../e2e-tests/steps/image-usages/image-usages.steps.ts); it does not prove the
   real download recorded a usage. The step says the usage service and thrall are not in that stack.
- The old review's seven chip-result and credit/location pilot passes are historical evidence, not
   current gate coverage: its referenced pilot file is no longer in the current harness. The
   [archived record](zz%20Archive/kahuna-e2e-for-kupua-OLD.md) describes their scope. Reconsider
   the proposed search result membership batch above without treating chip UI checks as result correctness.
- The first Kupua-only feature now exists: [metadata drafts](../../e2e-from-kahuna/features/metadata-drafts.feature).
   Its three `works` entries cover draft preservation and description modes and passed in `run-ddZZfg`
   after the review repairs. Future
   Kupua-only features should use product language, reuse Kahuna's wording where appropriate, and leave
   interface detail to the faster native suite.

### Phase 4. Tidy up (one session)

- Move lasting product facts to `deviations.md` or `bug-backlog.md`.
- Delete the old guide, workflow, worklog, accepted differences and review. The archive branch keeps them.
- Move Part 3 into `e2e-from-kahuna/README.md`, delete this plan, and add one link in `kupua/AGENTS.md`.

---

## Part 3. The loop

**One session, one batch, 10–20 scenarios from one or two feature files.** Use one Terra agent. A script,
not a subagent, summarises results. Use one gpt-6.2-sol review before the final gate. No other subagents.

Permission to run the disposable stack includes its normal generated outputs and caches, including the
Kahuna dependency install and bundle, sbt staging and target directories, temporary config, and private
run reports. These may be outside `kupua/`; no separate permission is needed for those routine writes.
This does not permit editing application or upstream test source, changing safeguards, or committing.

**Previously noted scenarios:** When review of scenarios noted in an earlier batch needs a fresh run
(for example, after a blocker is resolved), the agent identifies them from the existing notes and
reads their referenced evidence before proposing them for operator approval. Explain in plain language
what the scenarios cover, what happened or remains uncertain, why another run is needed, the recommended
action and its run/gate cost. Ask for a concrete approval, not an unexplained technical choice; if the
evidence is missing, say so. The operator may approve one additional dedicated `--grep` run for those
scenarios. Prepare the needed adapters first; run it before the new batch's test run. It
does not use the batch's three runs, count as a new batch or add a gate. Review its results and change
notes/statuses by hand only when justified; retain unresolved notes. Adapter or locator changes from
revalidation still go through the normal cold review and `check` before the single final gate, which
includes any newly promoted scenarios. Promoting a previously noted scenario is not by itself a real
product defect for the two-batch stop rule. If no fresh run is needed, do not run one; ask before any
additional revalidation run.

1. **Check.** Run `check`. Deal with stale steps first. New Kahuna scenarios simply join the untried list.
2. **Choose.** Prefer scenarios that save something, involve permissions, or cover several images. Skip pure
   appearance. Show the operator the list and wait for a yes.
3. **Write everything before booting.** Read the Kahuna steps and Kupua's components, then write all the
   overlays and tagged steps for the batch.
4. **Run the batch once, then fix.** At most **three** stack runs. For an untried scenario, two failed attempts
   at the same step means leave it untried, add a one-line note and move on. The note must say what blocked
   or limited the result, what needs review or revalidation, and reference the relevant issue or retained run.
   Put details too long for the note in the owning backlog/evidence document, not only the session worklog;
   never put private data in either place.
5. **Sort each remaining failure:**

   | Cause | Action |
   | --- | --- |
   | Our locator or gesture is wrong | Fix it |
   | The product differs on purpose | Mark `different`, with a reason |
   | Kupua looks broken | Reproduce once by hand or in a probe, then add it to the bug backlog. Do not fix it here |
   | Kahuna's test looks wrong | Record or update a `KAH-E2E-NNN` issue in the [bug backlog](bug-backlog.md#kahuna-e2e-suite-issues); do not work around it |

   For an upstream test issue, document expected and observed behavior, reproduction, affected scenarios,
   evidence and uncertainty. Leave affected scenarios untried with a note referencing the issue unless a
   different status is justified; do not edit upstream tests in this loop.

6. **Review.** After establishing the batch passes and sorting remaining failures, get one cold review asking only:
   *could any of these pass while Kupua is broken?* Make one fix pass, then run `check`. Any additional batch run
   needed to validate the fixes counts toward the three-run batch limit; ask before exceeding it.
7. **Protect.** Run the final full gate once: every `works` scenario plus the new ones. Do not silently edit code
   after this gate. If a subsequent fix changes code, report it and obtain permission for another full gate; the
   earlier gate does not validate the changed code.

   If a scenario already marked `works` before this batch fails in the gate, preserve the original result and
   inspect its retained failure trace, including network events and DOM snapshots, before rerunning. Report any
   unavailable trace evidence. Inspect the failing step and changed dependencies; do not assume either a regression
   or a flake. One extra disposable-stack `--grep` rerun is pre-authorized for the failing existing `works`
   scenario or scenarios, in a single run. It is diagnostic, not an automatic retry: do not weaken assertions,
   increase timeouts or change statuses to conceal the failure. Report the original gate failure and diagnostic
   result separately. A passing diagnostic suggests intermittency but does not make the full gate pass or prove
   the change unrelated. Ask before any further stack run.
8. **Report** in ten lines: new passes, real bugs, differences needing a decision, totals, and whether another batch is worth it.

**Stop doing batches** when two in a row find no real defect. After that, run `check` when merging `main`, and
the gate before significant Kupua releases.

### What may be claimed

- **Yes:** "All of your scenarios load on Kupua without a single change to your suite. N pass, M differ on
  purpose, and the rest have not been adapted yet."
- **No:** "Every applicable scenario works", until the untried count is zero.

---

## Prompts to paste

**Phases 0 and 1 (Sonnet)**

> Read `kupua/exploration/docs/kahuna-e2e-for-kupua-plan.md` in full. Do Phase 0, then Phase 1. This message
> confirms the task, so skip the fresh-agent questions. Phase 0's archive commit still needs my explicit yes
> after you show me the file list. Do not read the old workflow or worklog documents. You may run the
> disposable Grid stack, including its normal generated outputs and caches outside `kupua/`. Do not change
> `kupua/src/`. Follow the stop conditions.

**Phase 2, and every later batch (Terra)**

> Read Parts 1 and 3 of `kupua/exploration/docs/kahuna-e2e-for-kupua-plan.md`, then the Phase 2 list [or:
> Phase 3, batch N]. This message confirms the task, so skip the fresh-agent questions. Run the loop once.
> You may run the disposable Grid stack up to five times: three for the batch, one for the final gate and, only
> if an existing `works` scenario fails that gate, one diagnostic `--grep` rerun after inspecting the retained
> trace. When needed, identify previously noted scenarios needing revalidation and read their referenced evidence.
> For my approval, explain what they cover, what happened or is uncertain, why rerun them, your recommendation
> and the run/gate cost in plain language; ask for a concrete decision and say if evidence is missing.
> You may then run one dedicated revalidation `--grep` after preparation and before the batch run. It does not
> use the batch's three runs or add another gate. Include revalidation adapter/locator changes in the normal cold
> review and `check`, and any justified promotions in the single final gate. A promotion alone is not a real
> product defect for the two-batch stop rule. This makes at most six runs, not six by default.
> This includes normal generated outputs and caches outside `kupua/`. Do not edit `e2e-tests/` or `kupua/src/`,
> and do not commit. Finish with the ten-line report.
