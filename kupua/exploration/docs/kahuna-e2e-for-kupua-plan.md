# Running Kahuna's scenarios on Kupua: plan and loop

> Written 26 December 2026. Supersedes Options 2 and 3 of the [review](zz%20Archive/kahuna-e2e-for-kupua-OLD-REVIEW.md).
> Part 1 is the design. Part 2 is a one-off migration. Part 3 is the loop to repeat afterwards.
> Every phase needs the operator's go-ahead. Nothing here authorises a commit.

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

| Order | Batch | Choose first |
| ---: | --- | --- |
| 1 | Metadata, title and description, special instructions | Saves, multi-image overwrite, denied edits |
| 2 | Keywords, labels, photoshoot | Add, remove, apply to all, failed save |
| 3 | Upload | File to searchable image, bad file, batch apply |
| 4 | Collections, usages | Add, remove, permission, download recorded |
| 5 | Search | Only result correctness: date bounds, chips, counts |

After batch 1, also write the **first Kupua-only feature**: one file, 3–5 scenarios. It sets the pattern.

- Describe behaviour a future React Kahuna should keep, in product language. Do not name Kupua components.
- Reuse Kahuna's step wording wherever it fits.
- Do not copy the native suite into Gherkin. That suite is faster and stays the home for interface detail.

### Phase 4. Tidy up (one session)

- Move lasting product facts to `deviations.md` or `bug-backlog.md`.
- Delete the old guide, workflow, worklog, accepted differences and review. The archive branch keeps them.
- Move Part 3 into `e2e-from-kahuna/README.md`, delete this plan, and add one link in `kupua/AGENTS.md`.

---

## Part 3. The loop

**One session, one batch, 10–20 scenarios from one or two feature files.** Use one Terra agent. A script,
not a subagent, summarises results. Use one claude-5.6-sonnet review at the end. No other subagents.

Permission to run the disposable stack includes its normal generated outputs and caches, including the
Kahuna dependency install and bundle, sbt staging and target directories, temporary config, and private
run reports. These may be outside `kupua/`; no separate permission is needed for those routine writes.
This does not permit editing application or upstream test source, changing safeguards, or committing.

1. **Check.** Run `check`. Deal with stale steps first. New Kahuna scenarios simply join the untried list.
2. **Choose.** Prefer scenarios that save something, involve permissions, or cover several images. Skip pure
   appearance. Show the operator the list and wait for a yes.
3. **Write everything before booting.** Read the Kahuna steps and Kupua's components, then write all the
   overlays and tagged steps for the batch.
4. **Run the batch once, then fix.** At most **three** stack runs. Two failed attempts at the same step means
   leave the scenario untried, add a one-line note and move on.
5. **Sort each remaining failure:**

   | Cause | Action |
   | --- | --- |
   | Our locator or gesture is wrong | Fix it |
   | The product differs on purpose | Mark `different`, with a reason |
   | Kupua looks broken | Reproduce once by hand or in a probe, then add it to the bug backlog. Do not fix it here |
   | Kahuna's test looks wrong | Note it for the Grid team. Do not work around it |

6. **Protect.** Run the gate once: every `works` scenario plus the new ones.
7. **Review.** One cold review asking only: *could any of these pass while Kupua is broken?* One fix pass, then stop.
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
> You may run the disposable Grid stack up to four times: three for the batch and one for the gate, including
> its normal generated outputs and caches outside `kupua/`. Do not edit `e2e-tests/` or `kupua/src/`, and
> do not commit. Finish with the ten-line report.
