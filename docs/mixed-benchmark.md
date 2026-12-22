# Mixed development workloads and worker efficiency

22 December 2026 · Codex Router 1.4.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

**Keep the current worker instructions.** All three approaches passed 51/51 checks. Asking workers to group independent reads and checks reduced observed shell commands, but workers made more model requests overall. The grouped version finished later on five of six tasks.

## What users would trade for lower estimated usage

Direct Astra High finished first on every task. Current routing used **30.0% fewer estimated Standard credits** overall and took **31.4 seconds longer per turn** on average after accounting for classification. Its estimated credits were lower on five tasks. The pluralization follow-up was slightly cheaper directly.

| Approach          | Checks | Observed mean | Mean including matched Decisions time | Estimated Standard credits per turn |
| ----------------- | -----: | ------------: | ------------------------------------: | ----------------------------------: |
| Direct Astra High |  51/51 |       16.51 s |                               16.51 s |                               2.232 |
| Current routing   |  51/51 |       47.64 s |                               47.89 s |                               1.563 |
| Grouped checks    |  51/51 |       69.57 s |                               70.36 s |                               1.745 |

Each routed approach used three live selections and three replays. The adjusted mean adds the matching live Decisions duration only to each replay. Both variants ran real workers on every turn. We applied the [frozen Standard rates](subscription-pilot.md#how-to-reproduce-the-estimate) to coordinator and worker usage. We did not measure personal quota or billing.

The six live Decisions requests took 6.195 seconds combined and reported 4,590 input tokens, an estimated $0.000459 at the project's uncached rate. This API estimate is separate from the subscription comparison.

## Worker efficiency

| Across six turns                            | Current routing | Grouped checks |
| ------------------------------------------- | --------------: | -------------: |
| Worker model requests                       |              29 |             35 |
| Worker input tokens, including cached input |         397,389 |        499,318 |
| Worker output tokens                        |           9,002 |         15,247 |
| Estimated worker credits                    |           6.286 |          7.373 |
| Coordinator model requests                  |              22 |             21 |
| Estimated coordinator credits               |           3.094 |          3.100 |
| Total estimated credits                     |           9.381 |         10.473 |

Direct Astra High made 17 model requests and used an estimated 13.393 credits. The Sol Low coordinator accounted for 33.0% of the current routing estimate. The workers accounted for nearly all the additional credits with grouping.

- **Commands.** On the five pairs with visible shell events on both sides, the runner observed 21 successful worker commands under current instructions and 12 with grouping. The grouped worker made the same number of model requests on three tasks and more on the other three. Commands can combine multiple operations. We did not retain command text or measure individual tool durations.
- **Timing.** Dispatch averaged 5.75 seconds with current instructions and 5.67 with grouping. All 12 routed turns had a submission boundary. Four pairs had complete worker timing on both sides. In those pairs, the mean worker window rose from 42.29 to 68.32 seconds. This window includes overlapping coordinator work. Late completion evidence left timing unavailable for grouped pluralization and both performance analysis turns.
- **Execution.** Each worker matched the selected profile and completed without a retry. The upload follow-up moved from Sol Medium to Sol High. Both pagination turns used Sol High. All four routed follow-ups received their respective previous profile.

## Matched tasks

Times are observed seconds. The live column identifies which approach called Decisions. The other routed approach reused the profile through the submission hook. The last two columns give worker counts in **current / grouped** order. A dash means the runner lacked evidence.

| Task                 | Profile    | Live    |  API | Direct | Current | Grouped | Model requests | Shell commands |
| -------------------- | ---------- | ------- | ---: | -----: | ------: | ------: | -------------: | -------------: |
| Upload label         | Sol Medium | Current | 1.71 |   6.37 |   32.30 |   57.54 |          6 / 6 |          5 / 3 |
| Pluralization        | Sol High   | Current | 1.73 |  15.39 |   42.29 |   51.33 |          5 / 5 |          7 / — |
| CSV parsing          | Sol High   | Grouped | 0.90 |  25.44 |   73.02 |   72.69 |          5 / 5 |          7 / 2 |
| Pagination           | Sol High   | Grouped | 0.38 |  18.26 |   45.98 |   99.26 |          5 / 8 |          3 / 3 |
| Archive filter       | Sol High   | Grouped | 0.21 |  18.68 |   57.00 |   89.31 |          4 / 6 |          3 / 1 |
| Performance analysis | Sol Medium | Current | 1.25 |  14.92 |   35.27 |   47.31 |          4 / 5 |          3 / 3 |

## Scope and reproducibility

The [protocol](evaluation.md#mixed-workloads-and-worker-efficiency) used 18 subscription turns in 12 disposable read-only projects. Five turns per approach returned JavaScript function bodies for a separate JavaScriptCore grader. The sixth ranked configurations from a synthetic performance dataset against five fixed answers. The 51 checks include regressions repeated on follow-ups. No answers, prompts, command lines or session identifiers appear in the [saved measurements](mixed-benchmark.jsonl).

This is one run per task and approach in Team mode. The coordinator could also see the extra worker guidance. Service load, caching and model variability can affect each pair. The mix excludes file edits, larger repositories and long sessions. The results support keeping the current instructions for now. They cannot establish typical savings or show that grouping itself caused the slowdown.

Recompute the summary offline with the [runner](../tests/mixed.ts).

```sh
bun --no-env-file tests/mixed.ts --replay < docs/mixed-benchmark.jsonl
```
