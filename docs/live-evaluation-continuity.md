# Live routing and follow-up evaluation

19 December 2026 · Codex Router 0.1.0 · GPT-6 Luna

The compiled hook completed all 122 requests in three disposable Git projects. Each route agreed with its recorded profile. [Per-request measurements](live-evaluation-continuity.csv) include case IDs, model and effort selections, timings and input tokens. Only the controlled suite has a seeded profile. The pilot uses the preceding turn's actual recommendation.

## Results

| Suite                 | Requests | Model matches | Effort matches |   Both | Stable repeats |
| --------------------- | -------: | ------------: | -------------: | -----: | -------------: |
| Pilot                 |        4 |           2/4 |            2/4 |    2/4 |              — |
| Controlled follow-ups |        8 |           7/8 |            8/8 |    7/8 |              — |
| Expanded              |      110 |        95/100 |         79/100 | 75/100 |          10/10 |

Agreement uses the [targets set before the run](../tests/cases.ts). Each distinct case counts once per suite. Repeats count toward stability, latency and usage. No worker ran. These results measure the router's choices and cannot establish task success or subscription savings.

## Expanded suite compared with the previous run

The [previous evaluation](live-evaluation-refined.md) used the same 100 case IDs and targets. Model agreement rose from 86% to 95%, effort agreement from 71% to 79%, and exact matches from 65% to 75%. The 20 core cases included in this suite remained at 17/20. The other 80 went from 48 to 58 matches. The policy was refined using earlier results on these tasks, so this comparison measures performance on a familiar set.

| Target profile | Cases | Previous exact | Current exact |
| -------------- | ----: | -------------: | ------------: |
| Sol Low        |    18 |             18 |            18 |
| Sol Medium     |    18 |             13 |            13 |
| Sol High       |    14 |              6 |             9 |
| Sol Xhigh      |     6 |              6 |             4 |
| Sol Max        |     4 |              4 |             4 |
| Astra Low      |     4 |              0 |             3 |
| Astra Medium   |     8 |              0 |             5 |
| Astra High     |    12 |              5 |             9 |
| Astra Xhigh    |    11 |              9 |             8 |
| Astra Max      |     5 |              4 |             2 |

Sixteen tasks moved onto target. Astra Low and Medium together improved from 0/12 to 8/12. Sol High and Astra High together rose from 11/26 to 18/26.

All six newly missed targets required Xhigh or Max. The router reduced effort on load-tuning, recovery-pt, context-outage and proof-audit. It chose Sol at the target effort for audit and frames. One Xhigh case, compiler-regression, moved onto target. Overall, Xhigh and Max dropped from 23/26 to 18/26. Review these tasks before further tuning, especially the distinction between following a known procedure and independently validating the result.

Across all 100 tasks, all five model misses chose Sol for an Astra target. All 21 effort misses were below target. One task missed both dimensions. Ten repeats reproduced the first selection, including any mistakes.

## Follow-up consistency

The pilot again matched 2/4 targets. Both continuations preserved the actual previous profile. Checkout began at Sol High and continued at Sol High despite an Astra Xhigh target. The unrelated label edit and its repetition both selected Sol Low as intended. A consistent continuation can carry forward an initial error.

The controlled suite used a fresh chat for each case with the same project note. Within a pair, only the seeded recommendation changed.

| Current task                               | Starting from Sol Low | Starting from Astra Xhigh | Expected             |
| ------------------------------------------ | --------------------- | ------------------------- | -------------------- |
| Continue                                   | Sol Low               | Astra Xhigh               | Retain prior profile |
| Repeat elsewhere                           | Sol Low               | Astra Xhigh               | Retain prior profile |
| Narrow to one edit                         | Sol Low               | Sol Low                   | Sol Low              |
| Expand to investigate conflicting evidence | Sol Xhigh             | Astra Xhigh               | Astra Xhigh          |

Pure continuations matched 4/4. Both narrower tasks matched. The one miss occurred when scope expanded from Sol Low. The effort increased correctly, but the model stayed on Sol. A single pair cannot establish whether the hint caused the difference.

## Timing and usage

| Suite                 | API median / p95 | Hook median / p95 | Input tokens | Estimated USD |
| --------------------- | ---------------: | ----------------: | -----------: | ------------: |
| Pilot                 |   398 / 1,644 ms |   546 / 10,905 ms |        2,628 |    $0.0002628 |
| Controlled follow-ups |     237 / 275 ms |      383 / 442 ms |        5,450 |    $0.0005450 |
| Expanded              |     254 / 382 ms |      380 / 497 ms |       64,565 |    $0.0064565 |
| All requests          |     255 / 398 ms |      382 / 546 ms |       72,643 |    $0.0072643 |

The first pilot hook took 10,905 ms. Credential selection and Keychain access accounted for 9,197 ms, the API for 1,644 ms and all remaining work for 64 ms. The timer covers the whole credential function. It cannot identify a specific item, permission prompt or operating system delay. The remaining 121 lookups had a 36 ms median and 58 ms maximum. Earlier runs lacked this timing, so their delays remain unattributed.

Expanded hook median fell from 402 to 380 ms. Subtracting API time per call gave a median of 123 ms outside the API, down from 145 ms. The two runs took place under different conditions. The [offline comparison](hook-latency.md) separately measured the Git optimization. Expanded input tokens rose from 59,395 to 64,565 (8.7%).

Percentiles use nearest rank. Hook time includes the API. Body time includes project discovery, hint reads, credential lookup, API time, checks and writes. Outside-body time includes launch, I/O and exit. The estimate uses the [standard Decisions price](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability) of $0.10 per million uncached input tokens and excludes any regional premium. The billing debit was not checked.
