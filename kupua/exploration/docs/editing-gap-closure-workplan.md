# Editing Gap Closure: Workplan

Preserve correctness, not a particular queue or read strategy. A replacement
must keep exact recipients, current authority, safe merges and unrelated data,
honest partial outcomes, and no replay of uncertain writes. A faster incorrect
save is not a win.

Close avoidable gaps in Kupua's editing startup and bulk completion without
changing who gets edited, what survives, or when the user can safely take the
next action. Use Search label add as a diagnostic, not as a constraint on the
solution. Preserve Upload Form behavior, overlapping edits, session and
permission checks, and uncertainty handling. Measure first write, last ACK,
settlement and independent correctness separately.

Current scope (21 December): client only. Existing local services and logs may
be used for diagnosis; do not change server code or settings. Any future backend
proposal requires separate approval and exceptional evidence. Distinguish
branch-only Kupua code from shared Grid code used by Kahuna. No commit or
deployment authorized.

## Next Steps

**Resume with a client-only prerequisite screen.** At the boundary between
the scheduler and command executor, identify work that could finish before a
write slot is taken without putting a decoded owning snapshot in a queue.
Check whether it is material in a warm save: discovery and session reads are
already shared, so moving those calls is not a throughput candidate without
evidence of a real wait. If a candidate only helps another edit family, state
that explicitly rather than crediting it against the label gap.

Use the [offline research suite](../experiments/editing-gap-closure.test.ts)
first (`npm --prefix kupua run test:editing-gap-closure` from the repo root).
Compare against the current path with the same write ceiling. Require unchanged
recipients, no-ops, authority, same-image ordering, Stop/session behavior and
uncertain outcomes. Preserve the final owning read and its dependent decision
together. Reject a candidate that needs an extra read on the usual path just
to recreate the baseline, or that moves no meaningful work. If no candidate
passes, record the blocker and stop, rather than commissioning another sweep.
Only a viable offline candidate earns a bounded local performance comparison,
including added read work and latency of an unrelated edit.

**Do not rerun the baseline.** In the [500-label reverse pair](editing-kupua-kahuna-comparisons.md#search-labels-at-500),
0.589 s of the 2.607 s last-ACK gap was present at first dispatch; 2.018 s
accumulated afterward. The [hosted permit trace](editing-gap-closure-evidence.md#hosted-500-label-permit-lifetime)
found owning reads occupied 42% of held slot time, not 42% recoverable time.
The [offline gate](editing-gap-closure-evidence.md#separate-read-capacity-offline-correctness-gate)
rejects unchecked owning-snapshot reuse. The [label-only read](editing-gap-closure-evidence.md#existing-label-only-read-read-only-screen)
showed no sequential latency lead or equivalent missing-record behavior.
The [Vite network join](editing-gap-closure-evidence.md#vite-read-burst-browser-send-timing)
is diagnostic only: don't tune around local HTTP/1.1, infer hosted attribution,
or reopen [GRID-035](bug-backlog.md#grid-035).

**Parked:** the [server response candidate](editing-gap-closure-evidence.md#shadow-evidence-qualification)
passed only mocked wire-to-client controls. No new route or shared builder work
in the client-only scope; shared optimization stays under
[GRID-041](bug-backlog.md#grid-041). Do not revisit TTL, cached or in-flight
reuse, plain by-ID substitution, or speculative owning reads without new
evidence. Keep the group fence and `byIdMax=50`. No production candidate is
selected.

## Evidence to Start From

- [Campaign, startup trace](editing-gap-closure-evidence.md#label-startup-trace): first POST at 65/160 ms for natural ten-image runs and 417 ms at 500; first 100-ID grouped read took 337 ms in the latter. The owning read was causally on the path in a bounded hold test.
- [Dashboard](editing-kupua-kahuna-chart.html): First write dispatch is distinct from last ACK and exact readback. Kahuna's faster start is real; the evidence does not attribute its unrelated errors to that speed.
- Confirm by ID: `284bf4b8f7c5cdeed013489da1f68eea035c9057`, `8b4cfe77cf2ab9be4397042eb5989dc11f878ef1`, `59d8ced3b58006f35704c4a962c0c90f01cbabfa`. The existing helper is used for confirmation and a stale reread, not the initial grouped check. By-ID image and owning-label reads answer different questions.
- The campaign and its linked evidence ledger own the earlier run history. No more volume runs are needed for this question. Use MCP only for any separately authorized browser work; do not open the VS Code embedded browser.

[Offline fixtures, diagnosis and reviewer notes](editing-gap-closure-evidence.md).
