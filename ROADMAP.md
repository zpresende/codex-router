# Codex Router roadmap

Our goal is to choose the least costly subagent that can reliably complete each task while keeping wait times short.

The versions below are tentative. **Candidates** are proposed changes. **Research** identifies questions we need to answer before committing to a feature. See the [changelog](CHANGELOG.md) for shipped work.

## Ongoing v1.x · Reliability and performance

**Candidates**

- Expand [compatibility checks](docs/desktop.md) across Codex versions and linked worktrees. Report desktop interface tests separately from checks of the bundled engine.
- Measure [handoff time](docs/coordinator-latency.md) in both Personal and Team mode. Track the full turn so a faster start only counts as a speedup when the user gets the answer sooner.
- Extend the [coding benchmarks](docs/evaluation.md) to cover follow-ups that change scope, switch profiles or require a retry.

## v2.0 · Intelligent Orchestration

**The manager always delegates routed tasks.** The main chat coordinates work, checks evidence and reports results. Subagents execute the tasks.

The proposed release focuses on intelligent delegation, user control and transparency. P0 covers the core work, P1 builds on it and P2 covers longer-term options. Priorities guide investigation and do not guarantee a release date.

### Research sequence for v2.0

| Step | Experiment                                                                     | Evidence to collect                                                                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 10   | [Subagent reuse and reliable handovers](#p0--subagent-lifecycle-and-handovers) | Compare resuming the original worker with a fresh handover. Include interrupted and interleaved tasks, changed files, profile changes and unavailable workers. Check for lost constraints and repeated work. |
| 11   | [Alternative coordinator and worker models](#p0--expanded-model-support)       | Change one role at a time against the current baseline. Verify actual model and effort, correctness, time to first worker, full turn time and estimated credits including retries.                           |
| 12   | [Longer sessions with real edits](#p0--longer-development-sessions)            | Compare complete working trees, tests and usage across multiple tasks and follow-ups.                                                                                                                        |

### P0 · Longer development sessions

**Research** · Run matched direct and routed sessions in separate disposable writable clones of the same starting commit. Include a multi-file change, an unrelated interruption, a bug report, a return to the original task and a review that requires a correction. Cover both Personal and Team mode. Preserve unrelated edits and check the final diff and regression suite against criteria fixed before the run.

Repeat with the order reversed. Report task failures, retries, missing evidence, handover quality and time to a verified result. Count coordinator and worker usage together and report Decisions cost separately. Keep the existing read-only benchmarks as independent baselines. Agree on a live trial budget and confirm credits before starting.

### P0 · Subagent lifecycle and handovers

**Candidate** · Give the manager an overview of who worked on what in the current chat and checkout. Track each subagent's assignment, confirmed model and effort, last known status, verified progress and open questions. Mark missing evidence as unknown. A route selection alone cannot establish that a subagent ran.

Each automatically routed prompt gets a fresh decision. The manager uses the overview to find the relevant assignment, even if another subagent handled the most recent turn.

| Situation                                              | Manager's action                                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Same task and profile                                  | Resume the original subagent only if Codex confirms availability and the context and permissions still apply. |
| Independent task                                       | Start a fresh subagent with only the context needed for that task.                                            |
| Profile changed or resumption is unsafe or unavailable | Give a fresh subagent with the selected profile a structured handover.                                        |

**Handover** · Identify the previous and new owners and explain the switch. Include the objective, relevant files, constraints, completed work, check results and open issues. Flag anything that needs rechecking. Keep the overview and handovers within the session. Do not save transcripts or send this material to Decisions.

For example, after one subagent implements token refresh and another updates the docs, “add a test for concurrent refreshes” belongs with the implementation. If the new route calls for a stronger profile, pass along the changed files, passing tests and untested race condition.

**Research** · [Today each routed turn requests a fresh subagent](docs/reference.md#what-happens-on-a-turn). Test whether Codex can reliably resume the right subagent in both Personal and Team mode. Compare resumption with fresh handovers on interleaved tasks and changed files. Test profile switches and unavailable subagents separately.

Verify that work stays in the right chat and checkout, completed steps are preserved and required checks still pass. Keep the limit of one stronger attempt for unresolved complexity. Never use a handover to bypass a refusal, missing permission or missing information.

### P0 · Expanded model support

**Research** · Today, Luna selects a Sol or Astra profile through Decisions. We want to test Luna and Terra as subagents and evaluate Luna separately as a coordinator.

In the [six-turn v1.2.0 development benchmark](docs/session-benchmark.md), routing and direct Astra High both passed all 73 checks. Routing used 12.3% fewer estimated Standard credits but took 47.6 seconds longer per turn on average. Sol High handled every routed task, and coordination accounted for a third of the routed credit estimate.

| Experiment          | Question                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Luna as subagent    | Can it match Sol Low on small edits and repetitive tasks with less time or fewer credits?                               |
| Terra as subagent   | Can the router identify suitable UI tasks without sending screenshots to Decisions, and can Terra verify them reliably? |
| Luna as coordinator | With the same subagent, can it match Sol Low at preserving context, checking results and handling retries?              |

#### How we'll evaluate model changes

1. Verify which models and reasoning levels Codex can actually run for each role. Explore how to offer only available profiles and report access failures without silently switching models.
2. Compare each candidate with the current approach on identical tasks with checks defined in advance. Verify the model, reasoning level and completion of each run. Test escalation separately, keeping the limit of one stronger attempt for unresolved complexity.
3. Measure correctness, retry frequency, full turn time and estimated Standard credits, including coordination and retries. Report Decisions API costs separately. These estimates cannot establish personal subscription savings.

**Adopt a change only where repeated comparisons preserve task quality and improve time or estimated credit use.** Publish the trade-offs by task type. Each role can qualify independently.

### P0 · Routing strategies

**Candidate** · Let each project choose what the router should optimize. Every strategy must respect permissions, project limits and the task's acceptance criteria.

| Strategy           | Goal                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------ |
| Economy            | Minimize estimated credits across the full turn, including coordination and retries. |
| Balanced (default) | Weigh correctness, time to completion and estimated credit use together.             |
| Speed              | Minimize time until the user gets a verified result.                                 |
| Quality            | Prioritize correctness and independent checks when mistakes would be costly.         |

Compare all four strategies on the same tasks. Report where each improves results and what it costs in time or credits.

### P0 · Intelligent parallel delegation

**Research** · Let the manager split independent work across subagents when the expected time saved justifies the extra usage. Assign each task an owner, identify dependencies and cap concurrent work. Run conflicting edits in sequence. Only the manager can delegate.

For example, once an API contract is agreed, separate subagents could implement the backend and frontend in parallel. A reviewer can check the integration after both finish. Compare this with one subagent on the same feature, including coordination, integration checks and retries. Test cancellation, partial failure and overlapping edits. Keep the single complexity retry limit across the entire routed turn.

### P1 · Project routing policies

**Candidate** · Let projects set a strategy, allowed models, maximum reasoning effort, concurrency limit and whether escalation is allowed. Show the effective limits before setup completes. Apply them to every assignment, handover and retry. If no eligible profile can handle the task, explain the constraint and stop.

### P1 · Context-aware handovers

**Research** · Determine whether Codex exposes a reliable warning before a subagent runs out of context. Test transferring work at that point using the structured handover above. Confirm the new owner can continue without losing decisions, repeating edits or relying on stale checks. Explore how the manager could retain the same overview when its own context fills up.

### P1 · Explainable routing

**Candidate** · Offer an optional short explanation with the strategy, selected profile and a reason from a fixed set of task categories. For example, “Balanced selected Astra High for debugging across multiple files.” Report a resumed subagent or handover only when confirmed. Respect `showRoute` and the requested output format. Omit prompt excerpts and private reasoning.

### P1 · Session dashboard

**Research** · Give users a view of the manager's assignments, profiles, dependencies and status counts for this chat. Use short task labels and mark unconfirmed states as unknown. Require direct session evidence for ownership and completion. The [activity command](docs/reference.md#watch-routing-activity) shows selections and observations separately, and matching timestamps cannot link them.

### P1 · Independent verification

**Candidate** · For high-impact changes such as migrations, have a separate subagent check the implementation against the original requirements. The manager reconciles the evidence and reports unresolved disagreements. Measure additional defects caught, false alarms, review time and estimated credits.

### P1 · Make the first routed prompt easier to verify

**Candidates**

- Test whether newcomers can distinguish installed subagent profiles from running workers in the dashboard and verification guide.
- Make it clear at each step what the router has verified locally, what still needs approval in Codex and how to confirm which subagent completed the task.
- Give a specific recovery step when setup finds conflicting hooks or when Codex may be loading a hook from a different checkout.

### P2 · Local routing feedback

**Candidate** · Let users rate a specific selection as appropriate, too slow, too expensive or insufficiently capable. Keep feedback local and opt-in. Compare strategies using these ratings without retaining prompts or automatically changing future routing.

### P2 · Trusted per-prompt model selection

**Research** · Test a [profile picker](docs/overrides.md) that binds one confirmed model and effort to the exact draft, chat, checkout and turn. Reset to automatic routing after use or cancellation. Keep project limits in force and skip Decisions and automatic escalation for a fixed choice. Ignore model labels in pasted text. If the client cannot verify the intended submission, stop and explain why.

## Backlog

- Let users compare candidate routing policies in the offline playground.
- Show which hook the active Codex session loaded and from which checkout. Leave approval with the user.
