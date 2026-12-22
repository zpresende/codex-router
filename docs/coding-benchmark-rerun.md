# Coding benchmark after the completion tracking fix

22 December 2026 · Codex Router 1.1.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

**All 12 turns verified and passed all eight checks each under the original grader.** Routing used 47.0% fewer estimated Standard credits per turn and took 17.2 seconds longer on average. The same trade-off appeared on each task. No routed turn escalated.

The original grader compared JSON representations, which can hide non-finite numbers and some input changes. The runner discarded the submitted functions, so replay can reproduce the measurements but cannot apply the [stricter checks](evaluation.md#coding-benchmark) retroactively.

## Results

Each row compares mean values per turn. Direct used Astra High. Routed used a Sol Low coordinator and a Sol Medium worker. Both ran twice on each task, in direct, routed, routed, direct order.

| Task              | Direct credits | Routed credits | Estimated reduction | Direct seconds | Routed seconds |
| ----------------- | -------------: | -------------: | ------------------: | -------------: | -------------: |
| Pagination        |          3.349 |          1.658 |               50.5% |          27.37 |          46.24 |
| CSV import        |          4.121 |          2.299 |               44.2% |          39.32 |          56.73 |
| Deployment status |          3.188 |          1.693 |               46.9% |          24.14 |          39.38 |
| **All tasks**     |      **3.553** |      **1.883** |           **47.0%** |      **30.28** |      **47.45** |

The six direct turns used 23 model requests. The six routed turns used 32 coordinator and 28 worker requests. The coordinator accounted for 41.6% of the routed credit estimate. The calculation applies the [frozen Standard rates](subscription-pilot.md#how-to-reproduce-the-estimate) to each participant's reported token counts. It estimates usage without measuring subscription quota or billing.

Times include tool use, waiting and the final reply. They exclude project setup, server startup and grading. The models differed between approaches, so the 56.7% increase in mean duration cannot be attributed entirely to coordination.

## Completion evidence

Both routed pagination turns verified in this fresh run. The [earlier run](coding-benchmark.md) remains incomplete and contributes no measurements here. A temporary copy of the runner recorded event types and pending status and prevented duplicate attempts. The task order, profiles, grader and verification rules were unchanged.

On all six routed turns, at least one coordinator wait ended with the worker still pending. Each worker's own completion event cleared that state before the coordinator finished. No turn needed the two-second grace period or relied on a wait to confirm completion. Those paths remain covered by [offline tests](../tests/router.test.ts). This run cannot establish why the earlier two attempts lacked evidence.

## Reproduce the comparison offline

From the repository root, replay the [12 per-turn measurements](coding-benchmark-rerun.jsonl) without starting workers or calling Decisions.

```sh
bun --no-env-file tests/benchmark.ts --replay coding < docs/coding-benchmark-rerun.jsonl
```

Replay reproduced the live summary exactly. A separate calculation from the participant counts confirmed the credit estimates and timing means.

The 96 checks repeat [24 distinct cases](../tests/coding.ts) across three small, read-only JavaScript projects. Two trials per approach per task give limited evidence about variability or larger edits. The [benchmark](evaluation.md#coding-benchmark) fixed the route in advance and made no Decisions requests. The comparison excludes classification accuracy, latency and API charges.
