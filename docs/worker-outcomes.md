# Worker outcome pilot

19 December 2026 · Codex CLI 0.179.0 · ChatGPT sign-in

All six turns returned every required numeric value correctly. Each profile ran once per task. The fastest observed turn on each task used the lowest effort tested for that task. These two examples do not establish which profile is generally preferable.

## Measurements

| Task        | Profile     | Checks | Turn (s) | Successful commands |  Input | Cached input | Output | Reasoning output |
| ----------- | ----------- | -----: | -------: | ------------------: | -----: | -----------: | -----: | ---------------: |
| Tuning      | Sol Medium  |    5/5 |   35.932 |                   4 | 73,359 |       60,030 |  1,097 |                0 |
| Tuning      | Sol Xhigh   |    5/5 |   39.680 |                   3 | 50,009 |       36,245 |  1,554 |              219 |
| Convergence | Astra High  |    6/6 |   23.152 |                   2 | 30,580 |       19,883 |    653 |                0 |
| Convergence | Astra Xhigh |    6/6 |   27.798 |                   2 | 31,001 |       20,006 |    930 |               69 |
| Convergence | Astra Max   |    6/6 |   35.880 |                   3 | 41,351 |       30,075 |  1,162 |              244 |
| Convergence | Sol Max     |    6/6 |   74.477 |                   3 | 52,692 |       37,420 |  3,273 |            2,256 |

Turn time starts immediately before requesting the turn and ends on the completed turn event. It includes tool execution and excludes server startup. Cached input is part of input, and reasoning output is part of output. Zero reported reasoning tokens can occur even with a confirmed effort setting. Token totals include the context used by successive model requests. They do not measure the subscription quota consumed.

## What was scored

The [runner](../tests/outcomes.ts) uses fixed tasks and numeric answer keys defined before the trial. A second calculation independently confirmed all 11 expected values. The scorer compares the structured answer in memory. Scores cover the requested values, without evaluating code quality or the reasoning behind them.

- **Tuning.** Sol Medium and Sol Xhigh independently ranked 16 configurations on three workloads from five observations per workload. The checks covered the number meeting both service constraints, the winning configuration, its worst and summed median throughput, and the runner-up. Medium finished 3.748 seconds sooner. This exercise used recorded observations. An adaptive tuning exercise would also have to decide which measurements to repeat.
- **Convergence.** Astra High, Xhigh and Max and Sol Max audited a bounded replica merge over 5,832 ordered triples. The checks covered total cases, both fold error counts, nonassociativity, the first counterexample index and order sensitivity. Astra High finished 12.728 seconds sooner than Astra Max. The specification was provided, so this exercise does not establish how the profiles would perform when independently deriving a reference model.

## Execution evidence and limits

Each run used a separate disposable Git directory and temporary Codex home linked to the existing ChatGPT sign-in. The app server started an ephemeral, read-only session with shell network access disabled. The runner used the model, effort and instructions from the generated worker definition. It checked the negotiated provider, model and reasoning effort, monitored reroutes, and required a successful shell command, reported token usage and completion for the same turn. These observations verify the client settings and work performed. They cannot establish internal service reasoning depth.

These are direct worker-profile trials. They bypass the router and coordinator, so no Decisions requests were made. See [delegation verification](delegation.md) for separate end-to-end handoff tests. Timing reflects one sequential run per profile in the order shown. Machine load, caching, network variability and model sampling can affect comparisons.

## Routing implications

The [previous classification evaluation](live-evaluation-continuity.md) matched both targets on 18 of 26 Xhigh or Max cases. That remains the last measured classification baseline. The revised guidance distinguishes adaptive investigations from fixed checks, and exhaustive independent reconciliation from volume alone. It distinguishes supplied checking tools from designing the check itself. The outcome pilot does not measure agreement under the revised guidance.

Before increasing default effort, compare repeated trials on previously unseen tasks that require a worker to adapt to a failed experiment or develop its own independent check. Keep grading criteria fixed and compare success before latency.
