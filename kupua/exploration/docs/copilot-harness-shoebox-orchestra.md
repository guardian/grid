# Copilot Harness: Shoebox Orchestra

**Goal:** Use a small team of contactable agents to get better results, not just more activity. The coordinator owns the outcome and the budget.

## Who does what

| Role | Default assignment |
| --- | --- |
| Coordinator | Own scope, judgment, integration, user communication, and the decision to keep, revise, or abandon a change. Handle small lookups directly. |
| GPT-6.1 Terra | Routine execution from an established recipe: measurements, log correlation, inventories, and mechanical verification. |
| GPT-6 Luna | Light, well-specified edits and mechanical tasks. |
| GPT-6.2 Sol | Substantial implementation, tricky diagnosis, and independent cold review of substantial product changes. |
| Claude Sonnet 5.6 | An occasional independent challenge when a decision could change. Give it the evidence and one question, not a general audit. |
| Claude Opus 5.6 | Exceptional rubber-ducking only, when the stakes or uncertainty justify the cost. |

These are preferences, not staffing requirements. One good agent is often enough. Don't delegate work that is quicker to do than to explain.

## Assign and coordinate

1. **Write a short assignment.** Include the question, current state, exact starting files or run card, allowed writes, how to verify success, stop conditions, and what to return. Say whether the agent should investigate, implement, or review. Link to evidence rather than replaying the whole conversation.
2. **Choose contactable background agents for work likely to need follow-up.** Keep their handles. Reuse the same agent for the same task while its context saves work. Use a fresh agent for unrelated work or a long mechanical phase, with a compact handoff. Don't assume inactivity itself costs money or that the harness can compact or change a running agent's model on demand.
3. **Parallelise only independent work.** One writer per area and one operator per shared environment. Don't overlap timed measurements with tests, builds, or heavy diagnostics. Use waiting time for independent work; consume completion notifications rather than polling.
4. **Give bounded discretion.** Allow small tooling or fixture repairs when they unblock the assignment without weakening a safeguard or changing what is measured. Let agents resolve ordinary snags. Escalate decisions that materially change behaviour, risk, scope, or cost—not every intermediate result.
5. **Keep findings separate from decisions.** For substantial changes, get one cold reviewer who didn't write them. The coordinator judges the findings, then sends bounded fixes to the original implementer or a fresh agent if that is cheaper. Don't ask multiple agents to review the same thing by default.

## Measurement and tooling

- **Transfer expertise, not transcripts.** If an expert has qualified a workflow, ask for an executable run card: entry points, exact setup, one verified example, common failure modes, result shape, and cleanup. Give the routine runs to a cheaper agent; bring the expert back only for a specific blocker.
- **Reuse before writing.** Prefer the maintained runner and the simplest supported loading route. A workaround for one tool environment is not a new default. Fold genuinely reusable improvements into the owning guide or tool; don't accumulate competing drivers or depend on ignored scratch files.
- **Verify the actual environment.** After a restart, check the running app/build, routes, permissions, and that installed instrumentation sees real app traffic. A self-check or an old tab isn't proof. Reuse a dedicated browser and its passive tools; reset experiment-specific state and counters, not everything.
- **Keep measurements comparable.** Agree on the user-visible outcome, resource budget, and correctness checks before running. Use matched workloads and balanced order where helpful, record competing load and backend timing separately, and keep the raw results, including slow ones. Automate the observation cutoff rather than letting operator polling set it.
- **Know what stops a run.** Stop for genuine scope, authorization, guard, correctness, or uncertain-write failures. Never replay uncertain writes. Keep diagnostic state where safe. Document an unavailable optional metric rather than blocking a valid run; distinguish actual contention from a coarse load number or an ambiguous status display.

## Spend and finish deliberately

- Start with existing evidence, then the smallest check that could change the decision. Run focused verification during iteration; save broad suites and campaigns for agreed gates. Stop an optimisation that moves cost elsewhere or adds more complexity than the gain warrants.
- Keep one concise handoff or worklog for work in progress. Put durable procedures and decisions in their owning docs. Don't make each new agent search a long chat or read every guide.
- Close with what changed, what was verified, what remains uncertain, and the next decision. Check the actual staging scope and respect the operator's commit and publication permissions. Stop once the agreed objective is met.
