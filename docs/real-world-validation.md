# Live development session

19 December 2026 · Codex Router 0.1.0 · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

Five consecutive submissions each produced one live Decisions classification and one completed worker. The resolved model and effort matched the recorded selection on all five. Both follow-up edits reached the intended code, including a handoff from Astra Medium to Astra High. The [calibrated policy](final-calibration.md) stayed fixed.

## Observations

| Work                                          | Verified worker | API (ms) | Hook (ms) | Whole turn (s) | API input tokens |
| --------------------------------------------- | --------------- | -------: | --------: | -------------: | ---------------: |
| Add a limit to recent history                 | Sol Medium      |      490 |       592 |          54.52 |              713 |
| Raise the limit without repeating the target  | Sol Medium      |      489 |       646 |          46.39 |              767 |
| Review the cache under simultaneous saves     | Astra Medium    |      256 |       422 |          31.33 |              800 |
| Fix the eviction bug and add regression tests | Astra High      |      592 |       765 |          66.92 |              806 |
| Change one error message and verify the diff  | Sol Medium      |      320 |       500 |          18.30 |              773 |

The five hooks took 2.925 seconds of 217.46 seconds of active turn time. The median hook took 592 ms. Whole turns include the hook, coordinator, worker, tools and verification, excluding startup and pauses between requests. The last edit took 18.3 seconds including a 0.5 second hook. A direct un-routed baseline would be needed to isolate delegation overhead.

Decisions reported 3,859 input tokens. At the [standard short-input price](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability), estimated API spend was $0.0003859. Actual billing was not checked. The coordinator and workers used ChatGPT sign-in. These figures exclude subscription usage.

## Independent checks

- The history edits passed checks against 53 records for default and explicit limits, newest-first order, preserved totals and retries, and invalid input with no database. The follow-up changed the upper bound from 25 to 50. The history exercises left no permanent test file in the fixture. The workers' temporary tests could not be independently inspected.
- The review left the project diff unchanged. A separate reproduction showed that saving 65 distinct chats at the same millisecond dropped the 65th hint. We checked the behavior directly and did not retain the worker's explanation.
- The follow-up repair passed five worker-written tests with 77 assertions when rerun independently. Additional checks covered refreshing an existing chat, rejecting a late write, the 64-entry limit and expiration at 30 minutes. The history changes still passed.
- A byte comparison against the original project module confirmed just the requested message changed.
- Status still recognized all ten profiles. Removal deleted the generated hook, instructions and coordinator config. Checksums confirmed preservation of the edited settings, both SQLite databases and all source and test files.

Only the confirmed cache fix was implemented in the development repository. The other edits were exercises. The original eviction query sorted by start time alone. The [fix](../src/followups.ts) uses SQLite row order to break equal timestamps, giving accepted updates a fresh position. A rejected stale update cannot refresh a chat. A [regression test](../tests/router.test.ts) failed before the fix and passed afterward. A separate deterministic comparison against an in-memory reference matched across 500 saves and 2,425 reads.

## Execution evidence and limits

A disposable Git project contained a snapshot of five real TypeScript modules and a local copy of Zod. The compiled CLI installed the project hook and agents. Only history and follow-up hints were enabled. The five task descriptions were synthetic, with no configured notes. No project files were attached to Decisions.

Two preliminary submissions with a temporary macOS home stopped at the hook. Neither produced a history row or started a worker. The second reported a missing key. Restoring the normal HOME while keeping CODEX_HOME isolated allowed the existing Keychain entry to work. No credential was changed. When troubleshooting a similar setup, check which user and home run the hook before replacing a saved key.

The local app server ran one ephemeral Sol Low conversation with workspace writes allowed, shell networking disabled and approvals disabled. Only the generated project hook and four diagnostic hooks were trusted in the isolated configuration. The observer filtered events to model, role, status and tool metadata. It did not retain conversations, commands or raw responses.

For each turn, compare the SQLite route with the start activity's resolved model and effort, the worker role at start and stop, and completed child model requests. All five spawns used a fresh context. Workers ran shell tools and made the patches on the four edit turns. Each coordinator turn waited for completion. Two included a coordinator shell call after the worker stopped. The observer did not retain command text, so those calls cannot be independently classified. No recursive spawns, reroutes or retries were observed.

This was a small development exercise in one project. It verifies execution and handoffs on the tested client. The one-line change used Medium, though Low appeared sufficient. The cache repair succeeded on Astra High. This session cannot establish whether Sol High would have been equally effective, whether a follow-up hint caused a selection, or how often delegation succeeds in longer sessions. Live escalation remains untested. See the [earlier controlled escalation checks](delegation.md).
