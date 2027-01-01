# Kahuna–Kupua E2E Parity: Strategic Review

> Read-only assessment, 26 December 2026. The [workflow](kahuna-e2e-for-kupua-OLD-workflow.md) was treated as the system under audit, not as binding rules. No tests or stacks were run. Evidence: the private report for `run-4JL55O`, repository source, `git` history, and locally recorded session usage.

> **Partly superseded, 26 December 2026.** This review rated Option 2 too low. It assumed shared helpers could only be changed inside `e2e-tests/` or copied step by step. A later trial replaced whole helper modules from `kupua/` with no upstream edits. Follow the [plan](kahuna-e2e-for-kupua-plan.md) instead of Sections 3.2, 4 and 5. The failure analysis and workflow diagnosis still stand.

## Verdict

**Stop bridging. Keep the disposable stack. Write about 40 Kupua-native, service-backed tests against it, then remove almost all of the `e2e-tests/` diff.** This is Option 3, with Option 4's clean-up as its closing step.

Four facts drive this:

1. **Almost no first failure shows a Kupua bug.** Of 452, about 5 cannot be explained by a selector, a label, Kahuna's request format or a known product difference.
2. **The value is behind those failures.** About 108 of the 452 scenarios write something through a real service. That is where the bugs already found mostly came from, and bridging reaches those writes very slowly.
3. **Bridging has a poor exchange rate.** Nine autonomous sessions between the two verified scans turned 26 failures into passes: about 3 per session. At that rate the remaining 452 would take about 150 sessions.
4. **The better tool already exists.** [parity-pilots.spec.ts](../../e2e-from-kahuna/local/parity-pilots.spec.ts) is 141 lines, covers 10 of the 452 failing scenarios with real readback, and needs no step-file hooks.

Token cost is not the main problem. The 13 autonomous sessions used roughly 1,700 AI units, about $17 if a unit is $0.01. The scarcer resources are your attention, the pace of discovery, and a 32-file diff you would not enjoy defending.

---

## 1. Where the 452 failures sit

Each scenario is counted once, by its **first** blocker. The total is exact. Category boundaries come from rules applied to the failing step and locator, so treat individual rows as accurate to within a few cases.

| Category | Count | Writes behind it* | What it means |
| --- | ---: | ---: | --- |
| **(a)** Existing adapter flag is off | 61 | 0 | 57 search-link, 4 upload-entry |
| **(a′)** Kahuna request matcher, no adapter exists | 17 | 1 | Tests wait for a request Kupua never sends |
| **(b)** `<button>` where the test wants a link | 61 | 19 | About 20 need only the element change; see 3.3 |
| **(c)** Different widget, landmark, label or copy | 290 | 85 | Mostly noise in front of useful workflows |
| **(d)** Out of scope, missed by the classifier | 18 | 2 | 13 AI search, 5 past uploads |
| **(e)** Not explained by the above | 5 | 1 | Needs a look; not confirmed bugs |
| **Total** | **452** | **108** | |

\* Scenarios, outside Search, whose steps save, add, remove, apply or upload. This is a wording-based estimate and includes some prompts and progress states.

**Breakdown of (c):**

| Group | Count |
| --- | ---: |
| Field copy and controls: leases, rights, photoshoot, labels, special instructions and similar | 94 |
| Section landmarks (`region` versus Kupua's Details panel) | 76 |
| Search filters, date range and sort widgets | 44 |
| Upload prompt, dropzone and job landmarks | 26 |
| Usages presentation, already recorded as [KUP-073](bug-backlog.md#kup-073) | 19 |
| Collection picker versus pill editor | 17 |
| Chip suggestions and query spelling | 11 |
| Navigation and results ticker | 3 |

**The five in (e):** three label-suggestion scenarios where the expected option never appeared, one missing "Picdar URN" additional metadata field, and one failed lease deletion with no matching alert. The last may be a deliberate difference in error presentation.

### What this changes

- **Turning on the flags will not help much.** The earlier 51-case search-link trial passed only 5 scenarios; the other 46 moved on to another blocker. Expect a handful of passes from (a), not 61.
- **The search-link diagnosis was incomplete.** Kahuna's `isSearchRun` looks for `GET /images?length=1&countAll=true`. Kupua sends `POST /images/window` or `/images/search-after`. The matcher can never match, and 72 failures stop on it. If bridging continued, a strict Kupua matcher would be better than the current readiness flag, because request-count checks would then mean something.
- **Failing tests make full scans slow.** Failures used about 69 of the 87 minutes; all 138 passes used about 4.
- **Thirteen of the 138 passes are Kahuna or Quotas service checks.** The frontend figure is 125.

### Overlap with Kupua's own tests

The native suite declares about 400 tests, which expand at runtime. The last recorded full run had about 606, so "~620" is fair. It uses a local fixture Elasticsearch and simulated service responses.

| Kahuna cohort | Failures | Native coverage | Worth running on the real stack? |
| --- | ---: | --- | --- |
| Search URL, sort, focus, clear, typing, filters | ~115 | Strong for history, sort, focus and CQL | Rarely |
| Search result correctness: chips, date bounds, new-image count | ~14 | Partial | Yes, a few; pilots already cover 7 |
| Metadata, keywords, labels, photoshoot | ~175 | Strong for UI state; writes are simulated | Yes, for writes and readback |
| Leases, rights, syndication | ~53 | Thin | **Yes, the best gap to fill** |
| Collections | 23 | UI and simulated failures | Yes, 3–4 |
| Usages | 22 | Thin, mostly display | One or two: download recording |
| Upload | 35 | Strong UI; simulated pipeline | Yes, 5–6 |
| Additional metadata and other | ~15 | Mixed | Rarely |

The native tests cannot establish these behaviours:

- Real permission grants from `media-api`, including the uploader's rights over their own image.
- Thrall applying a write, and indexed results lagging behind by-ID reads.
- `metadata-editor` merging overrides with original metadata.
- The upload path from file to searchable image.

---

## 2. Workflow diagnosis

### Measured cost

| Measure | Value |
| --- | ---: |
| Autonomous sessions | 13 |
| Median session length | 18 min (two ran for 3–4.5 h, including waits for you) |
| Estimated usage, 13 sessions | ~1,700 units |
| Share used by all subagents | ~13% |
| Runs with a saved report, 22–26 December | 117 |
| Median focused run | ~3 min, for 4–5 scenarios |
| Kupua fixes from the whole effort | 6 |
| Of those, found in autonomous mode | 2, plus `GRID-042` and two open UX reports |

The coordinator's own usage is not priced in the local records. I estimated it from Terra's recorded subagent rates, so your provider's bill may differ. The earlier interactive session that built the harness is excluded and was larger than any of these.

### Earning its keep

- **Disposable stack, seeding and sign-in.** This is the real asset.
- **Walk-ahead probes.** They skip the selector problem and go straight to the outcome. The lease-deletion race was pinned down this way.
- **Readback and control scenarios.** They stop a green tick from meaning nothing.
- **Guards on absence checks.** Checking that something is missing is worthless with the wrong selector.
- **One cold review.** Reviews caught real false positives in the rights and special-instructions bridges.
- **Safety rules** on ports, privacy, product edits and Kahuna's own bugs.

### Causing drag

| Practice | Problem | Change |
| --- | --- | --- |
| Unit of work is a "seam" | Optimises for unblocking a step, not learning about a workflow | Make it a user workflow |
| One flag per seam | 23 `GRID_E2E_*` names; promotion needs another session and another edit | One Kupua mode |
| Conservative and verified profiles | Two baselines, constant explanation, no added bug-finding | Drop the conservative profile |
| Pausing for each label difference | `Commit` versus `Save` is not a decision worth your time | Approve strict equivalents once, as a list |
| Retain/revert accounting | Failed trials generate as much paperwork as successful ones | Delete the trial; keep one line if useful |
| Small runs | Startup dominates a 3-minute run with 4–5 tests | Batch 10–15 workflows |
| Repeated re-reviews | One harness session was mostly "address, re-review" until you said stop | One review, one fix pass |
| Three required documents (~112 KB) | Read by every session before any work | One page of rules |

Two of the suspected culprits are smaller than they look. **Cold reviews are not the token problem:** Terra subagents used about 8% of estimated usage. **Stack boots are not the time problem** either; the agent work around each small run is.

---

## 3. Team PR and `playwright-bdd` reality

### 3.1 The upstream diff

| | Files | Added | Removed |
| --- | ---: | ---: | ---: |
| Setup, steps and helpers | 32 | 350 | 115 |
| Your separate container-image changes | 2 | 9 | 0 |
| **Total** | **34** | **359** | **115** |

Roughly 100 of the added lines came from autonomous sessions; the rest came earlier.

**Merge risk is moderate and continuous.** The hooked files collectively had 129 file-level changes in the last 30 days. Nine open PRs touch `e2e-tests/`; two currently overlap a hooked file.

**Likely reaction: the team would reasonably decline it.** Each hook is polite, but together they put a second product's selectors, flags and lazy imports from `kupua/` inside a suite others maintain. A few hooks also change expected values, such as `TEXTAREA` instead of `INPUT`. The harness is good engineering; this is the wrong place for the integration.

**None of this is in Git.** About 2,600 lines of harness and the 32-file diff exist only in your working tree. That is the most urgent practical risk in this review.

### 3.2 Can Kupua shadow Kahuna's steps?

**Yes, more cleanly than expected. It still does not solve the main problem.**

In the installed version, 9.2.0:

- Two untagged definitions matching the same step stop generation with "Multiple definitions matched".
- A matching **tagged** definition wins over untagged ones. Whole Kahuna step files do not need excluding or copying.
- Tags can come from an `@`-prefixed folder, for both features and steps. A `@kupua` symlink to Kahuna's features folder tags every scenario without editing a `.feature` file.

I checked this against the library's own feature loader and step finder in a temporary folder: the tagged scenario chose the Kupua step. I did **not** run full `bddgen`, so generated paths, IDs and report comparisons still need a short trial.

**The catch is where to override.** Current hooks sit in about 80 shared helpers, which feed up to 540 of the 1,032 step definitions. Shadowing works one step at a time:

- **Good fit:** a few leaf steps, such as "save the lease".
- **Bad fit:** search box, selection and page-readiness helpers. One helper hook could become dozens of copied steps.
- **Hidden risk:** if Kahuna rewords a step, the Kupua version silently stops matching.

The 452 failures stop on 273 different step patterns. The 30 most common cover only 152 of them. There is no small set of overrides that turns the suite green.

### 3.3 Native links

This is a good product change, but a weak reason to continue the parity work.

- **Size:** about 5–6 production files. The shared pieces are `ValueLink`, `SearchPill` and `MultiSearchPill`, plus link-building and auto-sort helpers. Result-card pills are a separate implementation in `ResultPillStrip`.
- **Risk:** low to moderate for Details; higher for result cards.
- **Watch for:**
  - The click handler calls `preventDefault()` unconditionally, which would block Cmd/Ctrl-click.
  - Shift and Alt must keep refining and excluding.
  - Links have no `disabled` state and are draggable by default.
  - Result cards have selection-mode guards, and building links for every visible card may affect scrolling performance.
- **Effect here:** about 20 of the 61 link failures need only the element change. The others also expect Kahuna's section names or link names such as "Search images by London city". Roughly a dozen of the 20 are write scenarios, and most of those have already saved before the link check fails.

Do Details links for users who want to open a search in a new tab. Leave result cards for a separate, performance-checked step.

---

## 4. Four strategies

Times are for an agent doing the work, scaled from the sessions and runs measured above. They exclude your review time and any product fixes. Costs use the same unit estimate.

| | 1. Whole-feature bridging | 2. Step shadowing | 3. Curated suite | 4. Sunset |
| --- | --- | --- | --- | --- |
| **Sessions** | 8–12, plus 1–2 for links | 2–4 before new coverage | **3–5** | 1 |
| **Agent time** | 6–12 h | 2–4 h | **2–4 h** | ~30 min |
| **Usage** | 1,500–3,000 units | 500–1,000 | **600–1,200** | ~150 |
| **Likely result** | Perhaps 100–170 more passes | Same passes, cleaner location | **35–45 meaningful tests** | Six fixes banked |
| **Bug-finding value** | Medium, diluted | None by itself | **High** | None |
| **Upstream diff** | Grows beyond 32 files | A few files plus trunk hooks | **3–4 files, ~20 lines** | None |
| **Upkeep** | High | Medium–high | **Low** | None |
| **Would I show the team?** | No | As a technique, perhaps | **Yes** | Yes |

### Option 1: Whole-feature bridging

Much better than the current workflow and probably three to five times faster. It is still a faster route to the wrong end state: most effort goes on date pickers, landmarks and copy, and success makes the upstream diff larger. Choose it only if "Kahuna's scenarios pass on Kupua" is itself something the team has asked for.

### Option 2: Step shadowing

Technically viable, and worth remembering if the Grid team wants shared scenarios for its own rewrite. Doing the migration now spends several sessions moving code without testing anything new.

### Option 3: Curated full-stack suite

Each test follows one pattern: seed an image, act through Kupua, read back from the service, reload, and check the UI. It uses Kupua's real controls, so there is nothing to bridge.

The weakness is independence. Kahuna's scenarios catch things you forgot; tests written for Kupua may repeat its assumptions. Reduce that by deriving each test from a named Kahuna scenario and preserving its **outcome**, even when the controls differ.

| Workflow | Tests | Derive from |
| --- | ---: | --- |
| Leases: add, clauses, delete, multi-image, upload apply-all | 7 | `leases`, `leases-surfaces` |
| Rights: category fields, restrictions, mixed selection | 5 | `rights-and-restrictions` and surfaces |
| Permissions: non-editor, uploader's own image, mixed ownership | 6 | permission scenarios across features |
| Text metadata: save, multi-image overwrite, date taken | 5 | `image-metadata`, `image-title-and-description` |
| Keywords, people, labels: add, remove, partial apply-all | 6 | the matching feature and surface files |
| Photoshoot: set, replace, clear, denied save | 4 | `photoshoot` and surfaces |
| Upload: file to searchable image, presets, batch apply, bad file | 5 | `upload` |
| Collections: add, remove, without edit permission | 3 | `collections` |
| Search truth: date bounds, download recorded as a usage | 2 | `search-date-range`, `image-usages` |
| **Total** | **43** | Existing pilots are additional |

### Option 4: Sunset

Respectable, and the right fallback if you want to be finished today. Stopping completely would leave leases, rights and permissions without real-service coverage just as you have built the means to test them cheaply.

---

## 5. Recommendation

**Adopt Option 3, time-boxed to five sessions, then do Option 4's clean-up.** Treat native links as separate product work.

### First three actions

1. **Save, then freeze.** With your approval, commit the harness and hooks to a local archive branch, excluding your devcontainer and container-image files and checking for secrets first. Stop autonomous seam sessions and full scans.
2. **Run one breadth batch.** In one session, write 12–15 Kupua-native tests covering leases, rights and permissions. Run them together in one stack. Do not edit `e2e-tests/` or product code. Record real failures; correct test mistakes; allow one review and one fix pass.
3. **Decide from the result.**
   - **At least one real defect or unknown behaviour:** continue with metadata, photoshoot, upload and collections, up to five sessions.
   - **Nothing found:** keep those tests as a regression suite and stop there.

### Then clean up

- Remove the hooks from step and helper files. Keep only what the stack needs: private paths, the fresh-stack guard, the `/kupua/on` sign-in and possibly the config bridge. That is about 18 added lines in four files.
- Retire the seam workflow, micro-flags, profiles, scorecard and unused adapters.
- Replace the four parity documents with one page: purpose, how to run, how to add a test, and known product differences.

### Replacement rules, in full

1. A test covers a user workflow that crosses a real service.
2. It checks the service result **and** what the user sees after reload.
3. It uses Kupua's real controls and names the Kahuna scenario it came from.
4. Pure UI behaviour belongs in Kupua's native suite.
5. Batch at least ten new tests per stack run where possible.
6. One cold review per batch, one fix pass, then stop.
7. No Kupua-specific edits to `e2e-tests/` beyond the agreed setup lines.

### What would change my mind

- The Grid team says it wants the same `.feature` files to validate both frontends. Then trial Option 2 with them, starting with one feature.
- The first breadth batch finds nothing **and** Kahuna scenarios keep finding things the new tests miss.

### What you can tell the team

> We ran your scenarios against Kupua on your disposable stack. That exposed six real problems, now fixed, and one backend contract gap. Most other failures were expected interface differences, so we turned the valuable workflows into a small Kupua-owned suite that reuses your fixtures and leaves your tests almost untouched.

---

## Evidence limits

- **First blockers only.** A category says why a test stopped, not whether its later assertions would pass.
- **The 108 write scenarios are a wording-based estimate.** Only a minority check the service directly; many confirm the result through the UI.
- **Native overlap is a judgement by area,** not a one-to-one map. The approximate rows do not form an exact total.
- **Step fan-out is an upper estimate** from static analysis.
- **Pass forecasts and session estimates are projections,** not results.
- **Subagents:** the failure-classification and overlap reports were incomplete, so I recomputed the failure table, run costs and tag behaviour directly. The architecture report's main claims were checked in source.
