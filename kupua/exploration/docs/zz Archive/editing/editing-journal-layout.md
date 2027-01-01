# Editing journal layout (KUP-058): design

Status: BUILT 29 November 2026 (KUP-058; see "As built" at the end). Design decisions below are as settled; both operator decisions are locked. Replaces the whole-record rewrite in `src/lib/work-journal.ts`. Prototype with no users: records in the old format are discarded, never migrated (bump `METADATA_JOURNAL_VERSION`). A cold review by a second model happened after the build; its findings and the fixes are listed in "As built". The Activity document amendments are still the document owner's job.

## Problem and evidence

One record per action is re-serialised and written on every item event, so a 5,000-image save writes about 9G characters (measured in the real browser: `setItem` 35 s plus `stringify` 23 s inside a 185 s save, 500 frames over 100 ms). Numbers, method and limits: [editing-performance-evidence.md](2026-12-consolidation/editing-performance-evidence.md#editing-baseline-m1-m5-and-new-cases-29-november). The journal's job is unchanged: after a reload nothing is sent twice, and anything uncertain restores toward `unknown`, never `unsent`.

## How the design was reached

A research agent (GPT-6.2 Sol) proposed a header plus pages of eight rows with staged detail keys. A challenge review (Claude Opus 5.5) replaced it: the pages keep the cost that matters (large per-item values) and add many tear points. Two of its findings changed the plan and are verified in code: both restore paths treat a missing item as unsent (`restoreJournalItems`, `metadata-edit-execution.ts`; `resumeFullFrame`, `image-action-store.ts`), which is the unsafe direction and is safe today only because every id is written at open; and `before` is a whole normalised-metadata JSON string stored per Rights item (`metadataWriteFingerprint`, `grid-commands.ts`). One of its claims was wrong: the `metadataWitness` is already removed before a receipt reaches the journal (`execute`, `metadata-edit-execution.ts`), so it costs nothing there. Measured here: a string `setItem` of 5,000 to 20,000 characters has a median under 0.1 ms in the real browser, about 0.25 to 0.85 s over 20,000 events.

## Layout (metadata kind)

| Key | Content | Written |
| --- | --- | --- |
| `kupua:workJournal:<id>:h` | `{ v: 3, id, kind, createdAt, payload }`; `payload.intent.targetIds` is the only id list (the old `items` map repeats every id) | Once, at open |
| `kupua:workJournal:<id>:s` | `<t36>\|` then one character per target ordinal. The time is the last write; per-item `at` is replaced by this upper bound (retry windows and crop locks then err late, never early) | At open, then on every state change, no coalescing (a 5 KB write is cheap and every mark stays durable) |
| `kupua:workJournal:<id>:d<n>` | Detail for ordinals 64n to 64n+63, only for items that need more than a character | Before the state character that depends on it |

State characters encode what `restoreJournalItems` needs: `u` unsent, `s` sending, `r` Rights acknowledged (derived pending), `d` derived dispatched, `a` acknowledged awaiting observation, terminal codes for observed, unchanged, rejected, partial, stopped or not sent, deadline and superseded, and `k` unknown. The exact table is part of the build; the rule is that every pair of `MetadataEditItem.state` and `observation` that restore must reproduce has a code.

Detail holds only what a character cannot: the hash (16 characters, base 36) of `before` for `r`; `result.expected` for `a` (the merged values to observe against, which cannot be re-derived from the intent for add or merge actions); status and `errorKey` for rejected; `labelSteps` and `expected` for partial; reassert markers. Terminal items carry no detail (`final` receipts and `result.expected` for observed items are display-only and are dropped), and a page is rewritten without terminal items whenever it is rewritten, so detail is sparse and proportional to items in flight. `before` is only a presence check today (`createRightsReadback` in `metadata-operation.ts` stores it but compares only the Rights fingerprint and grant), so a hash is enough and keeps a future guard possible.

Full frame (at most 50 images) keeps the single JSON record; it gets the same restore hardening and the same fail-closed and abandon rules. Two layouts in one module are acceptable because the Full frame record is about 10 KB.

## Safety rules

1. A missing, short, unrecognised or unreadable state or detail restores as `k` (unknown, watch, never resend). Missing header or another version discards the record and counts it as unknown. Restore never produces `u` from an absence.
2. `sending` (`s`), `d` (derived dispatched) and the Full frame mark are written synchronously and are the only marks that must precede a dispatch; a false return vetoes the send (already built, commit `kupua: journal fails closed`). The reassert consumed marker is committed in the same detail write that hands off the child, before the child is sent. `a`, `r`, terminal codes may be lost without a resend: they fall back to `s` and restore as unknown.
3. Detail is staged before the state character that refers to it; a state that needs detail and finds none restores as `k`.
4. Close removes the header first, then the rest; leftovers are orphans and are swept at restore. A header-less set is never resumed.
5. **Decision locked (operator, 29 November): pagehide.** After a non-persisted `pagehide` the journal keeps accepting `s` and `d` and now also genuine acknowledgements (`a`, `r`); it still drops transitions to not-sent or stopped, which aborted reads produce. This changes today's behaviour (acknowledgements are dropped during unload) and needs a test (the existing test "keeps the record as it was when the page unloads, except for writes still being sent" asserts the old rule and is rewritten, not weakened).
6. **Decision locked (operator, 29 November): quota at open.** A failed state write abandons the record (committed behaviour); `set` reports false only when a stored record could not be removed. If the header or first state cannot be written at open the save proceeds unrecorded and non-resumable, exactly as today (nothing can be resent because no record exists), and the abandonment is reported through `onAbandon` so the Activity work (A12) can make it visible. Refusing to start the save is NOT adopted.

## Tear points

| Between | Storage holds | Restore | Why safe |
| --- | --- | --- | --- |
| Header written, state not | header | all `k` | dispatch waits for the state key |
| State written, first `s` not | all `u` | all continue | nothing sent |
| Detail staged, state not changed | item still `s` | `k` | the `s` mark preceded the send |
| `r` written, `d` not | `r` + hash | derived write may continue once | the derived send requires `d` first |
| Reassert sent, consumed marker not committed | detail still carries it | would resend | marker commit comes before the child send |
| Close: header removed | orphan state and detail | swept | close only after all terminal |

## Sizes at 5,000 targets (characters, UTF-16 bytes are double)

Header about 215K (40-character ids), state 5K, detail 0 to about 110K, so labels and Description about 0.44 MB and Rights about 0.66 MB per action; three concurrent saves about 2 MB plus about 0.5 MB of other keys. Today one record peaks at 1.31M characters. Writes per event are 5 KB for the state plus a detail page for the few items that need one (about 7.5 MB over a 5,000-image Rights save).

## Interface for the Activity build

Needed by slices 0 and 3 of [editing-activity-ui-and-journal.md](2026-12-consolidation/editing-activity-ui-and-journal.md): `inspectRecordedWork(kind)` returning decoded unclaimed views; `classify(view)` returning counts and bounded ids for safe, not applied, may have landed and unknown (section 12.2 of that document), a single pass over the state string; `discardRecordedWork(reason)` that classifies then deletes, replacing the bare `forgetRecordedWork` and version-guard deletes; `openJournal(..., { onAbandon(info) })` with `{ id, kind, count, lastCheckpointAt }` for A12; and the time upper bound for `sentAt`. Activity must not copy: per-item writes, stored fingerprints, per-id key schemes or prefix scans. The owner of that document must update sections 3.1 (key and record rows, unload row, missing item restores as unknown), 5 and slice 0 (`at` becomes an upper bound) and 10.1 (the `write()` row).

## Build stages (each leaves the tree green)

1. Failing-first tests, then hardening: a missing id restores as unknown with no execute call, for metadata and for Full frame.
2. Pagehide rule (rule 5) with its test.
3. New metadata layout behind unchanged `openJournal`/`readJournals` shapes that return a complete decoded items map; hash `before`; drop `final` and terminal detail; version 3; update the existing journal tests that assert the old record or key prefix (`work-journal.test.ts`, `metadata-edit-execution.test.ts`, `image-action-store.test.ts`); add the crash-injection test (freeze a Map-backed storage after the k-th successful `setItem` or `removeItem` for every k across a three-image Rights plus derived plus reassert save, drop memory, restore against a mutation spy: no command is dispatched twice and no item dispatched before the crash restores as `u`) and a write-volume bound test.
4. Interface for Activity (`onAbandon`, `classify`, `discardRecordedWork`) if the Activity executor has not started; otherwise hand it over with this document.
5. Validation: full unit and e2e suites; repeat the real-browser label save at 1,000, 2,000 and 5,000 images and compare with the table in the evidence ledger (expected journal cost well under 1 s at 5,000).

## Decisions delegated to the executor (decide with evidence, record in the changelog)

- **Terminal code table.** Enumerate from the code every `(state, observation)` pair that `record()` in `createItemJournal` can emit for a terminal item and that `restoreJournalItems` must reproduce for display (`metadataSaveStatus`, the selection indicator, retry needs read `state`, `observation`, `reloadRequired` and parts of `result`: `labelSteps`, `metadataFromRights`, `status`, `errorKey`, `reason`). Give each combination one state character; put `result` fragments that a character cannot carry (rejected status and `errorKey`, partial `labelSteps` and `expected`, derived outcome, `reloadRequired`) in a detail page. If a combination cannot be restored faithfully from a character plus small detail, restore it as `k` and say so; never invent a terminal state.
- **`a` and `expected`.** Keep `result.expected` in detail for acknowledged-awaiting-visibility items unless you can show from `createMetadataEditExecution` that observation can use the intent-derived value for that field family (scalar overwrite, label add or remove). Anything that merges or adds needs the stored value. Default: store it.
- **Full frame.** Keep its single JSON record (50 images) unless you find a reason in the code; harden its restore the same way (missing id is unknown).

If you find the design wrong on reading the code, stop and say so with file and line; do not improvise a different layout.

## As built

**Terminal code table** (derived from `record()` in `createItemJournal` and `restoreJournalItems`). Each terminal character pairs an item state with its observation. The plain form has no detail; the second form (from the characters not used by the state codes) always has a detail page entry, so a missing or unreadable page restores as unknown. Detail holds `r` (result fragments: `metadataFromRights`, status, `errorKey`, partial `labelSteps` and `expected`, blocked reason; `outcome` is implied by the state), `x` (item-level `reloadRequired`), `h` (Rights hash) and `ra` (re-assert markers).

| State | observed | deadline | unavailable | superseded |
| --- | --- | --- | --- | --- |
| accepted-awaiting-visibility | `A` / `b` | `B` / `c` | `C` / `e` | `D` / `f` |
| unchanged | `E` / `g` | `F` / `h` | `G` / `i` | `H` / `j` |
| partial | `I` / `l` | `J` / `m` | `K` / `n` | `L` / `o` |
| rejected | `M` / `p` | `N` / `q` | `O` / `t` | `P` / `v` |
| unknown | `Q` / `w` | `R` / `x` | `S` / `y` | `T` / `z` |

Without an observation: not-started `U` / `0`, stopped `V` / `1`. Stopped, superseded: `W` / `2`. Not-started with deadline, unavailable or superseded: `X` / `3`, `Y` / `4`, `Z` / `5`; stopped with deadline or unavailable: `!` / `6`, `#` / `7`. Non-terminal: `u` unsent, `s` sending, `k` sent with a result but not confirmed (detail `r`), `r` Rights acknowledged (detail `h`), `d` derived dispatched, `a` acknowledged awaiting observation (detail `r`). A result whose outcome the state does not imply, or a state and observation pair not in the table, restores as `k`; absent, short, unreadable or unrecognised restores as sent with no known answer (never unsent).

**Deviations and decisions.** `a` keeps the result minus the witness; for label actions the merged `expected` list is dropped (label observation compares the intent, `matches` in `metadata-operation.ts`), and terminal items drop `expected` and `expectedLeases`. The metadata `at` is gone: the state string's time prefix is the upper bound. `before` is stored as a 16-character hash (a presence check; the derived write passes it through unchanged). The header omits `ids` when `payload.intent.targetIds` is the id list. Full frame keeps its single JSON record with `onAbandon`, hardened restore (a command without an entry restores as uncertain and locked) and a resumed record counts as stored. The reassert marker is now cleared before the follow-up is submitted (a crash then loses a re-assert, never repeats one) and a marker that cannot be cleared vetoes the follow-up; the earlier order (child first) could repeat it.

**Interface for Activity (journal side, built):** `onAbandon` on `openJournal`/`resumeJournal`, `inspectRecordedWork(kind?)`, `classify(record)` (counts exact, at most 500 ids per class), `discardRecordedWork(reason)` (classifies, deletes, counts unreadable records; replaces `forgetRecordedWork`). The store's version-guard `journal.close()` was not changed.

**Cold review (GPT-6.2 Sol, after the build).** Fixed: a resumed Full frame journal did not treat its stored record as stored, so a failed rewrite and removal did not veto the send (S1); a failed marker clear did not veto the reassert follow-up and the follow-up preceded the clear (S1); not-started and stopped items that settle with an observation had no code (S2); `classify` missed Full frame commands with no entry and a Rights item with lost detail (S2); label `expected` lists dominated detail volume (S2). Tests: the new resumed Full frame, marker veto and codec cases; the crash test now also asserts a sent Rights item is never `unsent`, and the volume test sends marks. Not changed: a second Rights save on the same image after a reload can lose the final Byline re-assert (S2, residual); orphan groups are swept without being counted as unreadable; the remaining quadratic term is the state string join (about 5,000 characters per state change; about 57M characters in a real 5,000-image save).
