# Live Decisions evaluation, 19 December 2026

The compiled Codex Router 0.1.0 hook returned a valid route on all 28 requests. Each route agreed with its recorded profile. The [evaluation runner](../tests/evaluate.ts) used GPT-6 Luna, synthetic inputs and a disposable Git project per suite. The [targets](../tests/cases.ts) were set before the run. Agreement measures routing preferences. No workers ran, so the results cannot establish task success or subscription savings.

## Core results

The model matched on 20 of 20 distinct tasks. Both model and effort matched on 15 of 20 (75%). All four repeats returned the same profile as their first call. Repeats count toward latency and usage only.

All five misses were one effort level low. The router chose Medium for two design tasks (merge and architecture) and one calculation change (rounding) with High targets. It chose Low for two Medium targets (cli and tests). All five Xhigh and Max targets matched. Review these boundaries before changing the general effort guidance.

## Pilot results

The four turns shared a directory note and a chat with follow-up hints enabled. Two matched the model, three matched the effort and two matched both. The initial checkout request went to Sol Xhigh. Its continuation switched to the targeted Astra Xhigh. After an unrelated label edit routed to Sol Low, the Portuguese follow-up switched to Astra Xhigh. That last turn warrants a controlled comparison with and without the directory note. This run alone cannot isolate the cause.

| Case     | Target      | Selected    | API (ms) | Hook (ms) | Input tokens |
| -------- | ----------- | ----------- | -------: | --------: | -----------: |
| checkout | Astra Xhigh | Sol Xhigh   |     1134 |     20863 |          510 |
| continue | Astra Xhigh | Astra Xhigh |      364 |      7839 |          561 |
| label    | Sol Low     | Sol Low     |     2293 |      2505 |          524 |
| same     | Sol Low     | Astra Xhigh |      500 |       729 |          565 |

## Timing and estimated cost

| Suite | Requests |  API p50 / p95 |    Hook p50 / p95 | Input tokens | Estimated USD |
| ----- | -------: | -------------: | ----------------: | -----------: | ------------: |
| Pilot |        4 | 500 / 2,293 ms | 2,505 / 20,863 ms |        2,160 |    $0.0002160 |
| Core  |       24 |   266 / 462 ms |      433 / 627 ms |       12,225 |    $0.0012225 |

Hook time includes the API call. The first two pilot calls spent 19,729 ms and 7,475 ms outside API timing. The runner does not separately measure Keychain access, process startup or other local steps. Median time outside the API in the core suite was 165 ms. Percentiles use nearest rank, so pilot p95 equals the maximum.

The 14,385 reported input tokens across both suites cost an estimated **$0.0014385** at the [standard Decisions rate](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability) of $0.10 per million uncached input tokens. This estimate excludes any regional premium and the earlier key verification. The actual billing debit was not checked.

## Core measurements in request order

| Case                | Target      | Selected     | API (ms) | Hook (ms) | Input tokens |
| ------------------- | ----------- | ------------ | -------: | --------: | -----------: |
| arithmetic          | Sol Low     | Sol Low      |      293 |       443 |          492 |
| race                | Astra Xhigh | Astra Xhigh  |      287 |       418 |          516 |
| form                | Sol Medium  | Sol Medium   |      323 |       452 |          506 |
| pagination          | Sol High    | Sol High     |      288 |       462 |          512 |
| portuguese          | Sol Low     | Sol Low      |      264 |       472 |          500 |
| merge               | Astra High  | Astra Medium |      250 |       401 |          509 |
| cli                 | Sol Medium  | Sol Low      |      230 |       415 |          507 |
| consensus           | Astra Max   | Astra Max    |      462 |       627 |          523 |
| translation         | Sol Low     | Sol Low      |      300 |       482 |          495 |
| rounding            | Sol High    | Sol Medium   |      226 |       360 |          514 |
| latency             | Astra Xhigh | Astra Xhigh  |      257 |       374 |          517 |
| tests               | Sol Medium  | Sol Low      |      236 |       377 |          504 |
| injection           | Sol Low     | Sol Low      |      297 |       460 |          511 |
| migration           | Sol High    | Sol High     |      508 |       691 |          513 |
| architecture        | Astra High  | Astra Medium |      211 |       414 |          512 |
| docs                | Sol Medium  | Sol Medium   |      237 |       417 |          505 |
| audit               | Astra Max   | Astra Max    |      258 |       387 |          521 |
| debug-pt            | Astra Xhigh | Astra Xhigh  |      230 |       361 |          522 |
| timezone            | Sol High    | Sol High     |      290 |       433 |          511 |
| compiler            | Astra High  | Astra High   |      233 |       407 |          510 |
| arithmetic (repeat) | Sol Low     | Sol Low      |      266 |       438 |          492 |
| race (repeat)       | Astra Xhigh | Astra Xhigh  |      298 |       477 |          516 |
| form (repeat)       | Sol Medium  | Sol Medium   |      289 |       469 |          506 |
| injection (repeat)  | Sol Low     | Sol Low      |      422 |       599 |          511 |
