# Coding benchmark with strict JavaScript checks

22 December 2026 · Codex Router 1.1.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

**The runner verified all 12 turns. Each solution passed all eight checks.** Routing used 28.2% fewer estimated Standard credits per turn and took 35.1 seconds longer on average. Both routed turns on each task used fewer estimated credits and took longer than either direct turn on that task.

## Results

Each task ran twice per approach in direct, routed, routed, direct order. The direct approach used Astra High. The routed approach used a Sol Low coordinator and a Sol Medium worker. No turn escalated. The table shows means per turn.

| Task              | Direct credits | Routed credits | Estimated reduction | Direct seconds | Routed seconds |
| ----------------- | -------------: | -------------: | ------------------: | -------------: | -------------: |
| Pagination        |          3.219 |          2.497 |               22.4% |          25.79 |          64.21 |
| CSV import        |          3.907 |          2.435 |               37.7% |          35.47 |          65.40 |
| Deployment status |          2.955 |          2.311 |               21.8% |          20.42 |          57.47 |
| **All tasks**     |      **3.360** |      **2.414** |           **28.2%** |      **27.23** |      **62.36** |

Direct turns used 21 model requests. Routed turns used 30 coordinator and 36 worker requests. The coordinator accounted for 39.2% of the routed credit estimate. Estimates apply the [frozen Standard rates](subscription-pilot.md#how-to-reproduce-the-estimate) to each participant's reported token counts. The overall reduction compares the two means across six turns per approach. We didn't measure subscription quota or billing.

Times include tools, waiting and the final reply. They exclude project setup, server startup and grading. The route was fixed in advance. No Decisions requests were made, so the results exclude classification errors, latency and API charges.

## What the grader verified

The [three JavaScript tasks](../tests/coding.ts) each had eight hidden cases. The [checker](../tests/coding-check.js) froze the input and nested objects and compared returned values and own properties directly in a fresh JavaScriptCore process per case. The reference implementations passed all 24 cases offline. The original implementations passed 2, 0 and 3 cases respectively.

Each approach passed 48 checks across the same 24 cases. This small sample tests replacement functions in read-only projects. It cannot establish how the approaches compare on larger edits, test writing or maintainability.

The [previous complete run](coding-benchmark-rerun.md) and [incomplete run](coding-benchmark.md) used the original grader and remain separate. The earlier functions were discarded. Grading occurs after timing ends, so the change in grader doesn't explain the difference in turn times.

## Reproduce the comparison offline

From the repository root, replay the [12 measurements](coding-benchmark-strict.jsonl) without starting workers or calling Decisions.

```sh
bun --no-env-file tests/benchmark.ts --replay coding < docs/coding-benchmark-strict.jsonl
```

Replay reproduced the live summary exactly. A separate calculation confirmed the check totals, mean times and credit estimates from the saved measurements. Replay cannot grade discarded solutions again. See the [benchmark procedure](evaluation.md#coding-benchmark) for execution and verification details.
