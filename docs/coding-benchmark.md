# Coding benchmark results

21–22 December 2026 · Codex Router 1.1.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

**11 of 13 attempts verified.** Each verified solution passed all eight hidden checks. The first routed pagination turn and its replacement both lacked sufficient evidence. The suite still has only one verified routed pagination result, so there is no overall savings estimate. Both CSV and deployment status completed all four turns. In each of those tasks, both routed turns had lower estimated Standard credit usage and longer elapsed times than either direct turn.

[Per-participant measurements](coding-benchmark.jsonl) · [Task definitions](../tests/coding.ts) · [Benchmark procedure](evaluation.md#coding-benchmark)

## Measurements

| Turn | Task                           | Approach |     Checks | Seconds | Est. Standard credits |
| ---: | ------------------------------ | -------- | ---------: | ------: | --------------------: |
|    1 | Pagination                     | Direct   |        8/8 |  25.538 |                 3.369 |
|    2 | Pagination                     | Routed   | Unverified |       — |                     — |
|    3 | Pagination                     | Routed   |        8/8 |  58.653 |                 2.344 |
|    4 | Pagination                     | Direct   |        8/8 |  16.944 |                 2.672 |
|    5 | CSV import                     | Direct   |        8/8 |  25.424 |                 3.293 |
|    6 | CSV import                     | Routed   |        8/8 |  65.472 |                 2.404 |
|    7 | CSV import                     | Routed   |        8/8 |  47.621 |                 2.071 |
|    8 | CSV import                     | Direct   |        8/8 |  28.129 |                 3.266 |
|    9 | Deployment status              | Direct   |        8/8 |  21.509 |                 2.914 |
|   10 | Deployment status              | Routed   |        8/8 |  40.257 |                 2.000 |
|   11 | Deployment status              | Routed   |        8/8 |  53.494 |                 2.172 |
|   12 | Deployment status              | Direct   |        8/8 |  27.390 |                 3.315 |
|   13 | Pagination (replacement for 2) | Routed   | Unverified |       — |                     — |

Direct turns used Astra High. Each verified routed turn used a Sol Low coordinator and a Sol Medium worker. No verified turn needed a stronger worker. Times include tool use, waiting and the final reply. They exclude server startup and grading. Credits include coordinator requests and use the [frozen Standard rates](subscription-pilot.md#how-to-reproduce-the-estimate). Actual subscription quota and billing were not measured.

## Missing evidence

Turn 2 stopped the initial run during verification. The runner removed the temporary project and retained no score or usage row for that turn. The exact cause is unknown.

Turns 3–12 continued from the next scheduled position using a temporary copy of the runner with diagnostic counters and individual turn selection. The prompts, profiles, checks, grading and evidence requirements stayed the same. The original run ended on 21 December with 11 verified results.

On 22 December, the runner rechecked the frozen cases and the 11 saved rows before attempting only the missing routed pagination measurement. Turn 13 used the same fixed route and checks. The runner saw a Sol Medium worker start and nine distinct model request records. The coordinator's 64,856 input tokens (51,402 cached) and 365 output tokens matched the independent root counters. When the coordinator turn ended, the runner had seen no corresponding worker completion event. The available evidence cannot establish whether the worker finished.

An offline simulation varied the order of the completion events. The [runner](../tests/outcomes.ts) used for this run accepted the worker event before coordinator completion and stopped reading at coordinator completion. A worker event placed later in the stream produced the same verification failure as an absent event. The simulation could not establish which case occurred live. The [updated completion checks](evaluation.md#verifying-worker-completion) were tested offline after this run. They do not recover the two unverified attempts.

The run stopped at 13 attempts. The [measurement file](coding-benchmark.jsonl) retains the original 11 verified rows in execution order. Neither unverified attempt counts as a zero-cost turn or a failed answer. The [replay command](evaluation.md#coding-benchmark) rejects this incomplete set because a comparison requires two verified turns per approach on each task.

## Separate live validation after the fix

On 22 December 2026, a standalone routed pagination turn passed **8 of 8 checks in 32.441 seconds** with no retry. It used the same development checkout, client version and fixed Sol Low → Sol Medium route. The runner verified both profiles, matched the worker's completion to its start and reconciled the coordinator's token counts. The eight distinct model requests comprised four coordinator and four worker requests. Together they reported 104,000 input tokens (76,830 cached) and 1,187 output tokens (8 reasoning).

The first coordinator wait listed no recipient and left the worker pending. The worker's completion event arrived about four seconds before the coordinator finished. A second wait also listed no recipient. The live run therefore verified the lifecycle path. It did not exercise the two-second grace period or a wait that explicitly confirmed a named worker.

An [offline regression test](../tests/router.test.ts) reproduces the two waits with synthetic identifiers. Omitting the worker completion event left the turn unverified. A separate offline timing check reconstructed the observed event order with synthetic messages, the reference pagination solution and the measured token totals. The runner accepted a 1.5-second delay without adding it to turn time and rejected a 2.3-second delay.

This validation is separate from the original 13 attempts and does not change the historical measurements or establish overall savings.

## Limits

The original grader compared JSON representations, which can hide non-finite numbers and some input changes. The runner discarded the submitted functions, so these results cannot be reassessed with the [stricter checks](evaluation.md#coding-benchmark).

The 88 passing checks repeat 24 distinct cases. Each task used a small read-only JavaScript project and a replacement function graded in a separate JavaScriptCore process. The results cover these functions and do not establish reliability on larger changes. The worker selection was fixed in advance. No Decisions request was made, so the measurements exclude live classification time, API charges and routing errors.
