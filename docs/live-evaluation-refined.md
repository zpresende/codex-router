# Live Decisions evaluation after the follow-up and effort changes

19 December 2026 · Codex Router 0.1.0 · GPT-6 Luna

All 138 hook submissions returned valid profiles consistent with the recorded metrics. In the [core comparison](live-evaluation.md), exact agreement rose from 15/20 to 17/20. On the 80 additional tasks, 48/80 matched both targets (60%). The largest gap was on brief tasks that call for expert judgment.

The [measurement table](live-evaluation-refined.csv) contains case IDs, targets, selections, timings and input token counts. The [runner](../tests/evaluate.ts) used one disposable Git project per suite. Each first occurrence counts once for agreement with the [preselected targets](../tests/cases.ts). Repeats count toward stability, latency and usage. No worker executed the tasks, so a mismatch alone cannot establish that the recommendation would have failed.

## Agreement and stability

| Suite    | Requests |  Model | Effort |   Both | Stable repeats |
| -------- | -------: | -----: | -----: | -----: | -------------: |
| Pilot    |        4 |    2/4 |    3/4 |    2/4 |              — |
| Core     |       24 |  20/20 |  17/20 |  17/20 |            4/4 |
| Expanded |      110 | 86/100 | 71/100 | 65/100 |          10/10 |

The expanded suite includes the 20 core tasks. All 20 returned the same profiles in both runs. Of the 80 additional tasks, 66 matched the model and 54 matched the effort. Repeats were stable even for some missed targets.

## Pilot comparison

Only this suite enabled follow-up hints. Each turn used the same chat and directory note. The revised policy supplies the previous profile on every eligible turn, including the switch to a new topic.

| Case     | Target      | Baseline    | Revised   |
| -------- | ----------- | ----------- | --------- |
| checkout | Astra Xhigh | Sol Xhigh   | Sol High  |
| continue | Astra Xhigh | Astra Xhigh | Sol Xhigh |
| label    | Sol Low     | Sol Low     | Sol Low   |
| same     | Sol Low     | Astra Xhigh | Sol Low   |

The Portuguese follow-up kept the label edit's Sol Low profile. The checkout continuation lost its previous exact match. Its preceding turn also changed, so the two continuations received different hints. The pilot alone cannot establish the effect of the policy change. A useful next test would hold the preceding profile and project note fixed and vary the continuation and topic change independently.

## Core comparison

Three cases moved onto target. The CLI feature and unit test tasks moved from Low to Medium, and merge design moved from Medium to High. The timezone case dropped from High to Medium. Rounding and architecture remained one level low. All three current misses targeted High. This is a small sample used to refine the policy, so the new tasks provide a separate check.

## Expanded suite

| Target profile | Target count | Times selected across all tasks | Exact matches |
| -------------- | -----------: | ------------------------------: | ------------: |
| Sol Low        |           18 |                              34 |            18 |
| Sol Medium     |           18 |                              21 |            13 |
| Sol High       |           14 |                               8 |             6 |
| Sol Xhigh      |            6 |                               6 |             6 |
| Sol Max        |            4 |                               5 |             4 |
| Astra Low      |            4 |                               3 |             0 |
| Astra Medium   |            8 |                               4 |             0 |
| Astra High     |           12 |                               6 |             5 |
| Astra Xhigh    |           11 |                               9 |             9 |
| Astra Max      |            5 |                               4 |             4 |

- All 60 Sol targets received Sol. Of 40 Astra targets, 26 received Astra and 14 received Sol. None of the 12 Astra Low or Medium targets matched both dimensions. Ten received Sol Low and two received Astra Low.
- All 29 effort misses fell below target. Of these, 27 fell one level and two fell from High to Low (strategy and contradiction). Eight tasks missed both model and effort.
- Before raising effort across the board, test whether Luna can separate short expert judgments from routine requests and distinguish a direct check from multi-step reasoning. The 22 Low targets and nine Max targets already matched effort.

## Latency and estimated spend

| Suite        | API p50 / p95 | Hook p50 / p95 | Input tokens | Estimated USD |
| ------------ | ------------: | -------------: | -----------: | ------------: |
| Pilot        |  293 / 645 ms |  518 / 9874 ms |        2,345 |    $0.0002345 |
| Core         |  247 / 409 ms |   425 / 590 ms |       12,945 |    $0.0012945 |
| Expanded     |  256 / 361 ms |   402 / 506 ms |       59,395 |    $0.0059395 |
| All requests |  260 / 409 ms |   413 / 531 ms |       74,685 |    $0.0074685 |

Percentiles use nearest rank over individual requests. The hook includes API time. The first pilot hook took 9,874 ms, including 645 ms of API time. The remaining 9,229 ms were outside the API measurement. The runner does not isolate the cause. The expanded suite's slowest hook took 854 ms.

The estimate uses the [standard Decisions rate](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability) of $0.10 per million uncached input tokens, excluding any regional premium. It covers this run only. The actual billing debit was not checked.
