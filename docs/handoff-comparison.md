# Does a shorter handoff reduce latency?

22 December 2026 · Codex Router 1.4.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

**Keep the current handoff.** It finished sooner in all four pairs. Both versions passed 32/32 checks. We verified the expected worker role, model, effort and completion in all eight turns, with no retries.

| Mean per turn | Current | Compact | Extra time with compact |
| ------------- | ------: | ------: | ----------------------: |
| Team          | 56.39 s | 68.43 s |                 12.03 s |
| Personal      | 38.79 s | 49.51 s |                 10.73 s |
| Both modes    | 47.59 s | 58.97 s |                 11.38 s |

Differences use unrounded times. The compact version started the worker sooner only in the first Personal pair, by 0.41 seconds. That turn still finished 15.95 seconds later.

## Where the time went

Across all eight turns, **81.4% of elapsed time** fell between the first observed worker start and confirmed completion. This interval includes overlapping coordinator work. The longer worker window accounts for 9.45 seconds of the compact version's 11.38-second mean disadvantage. We cannot attribute that difference to instruction length with only two repetitions per mode.

With the current handoff, dispatch averaged 4.50 seconds, the worker window 38.65 seconds and final reporting 4.44 seconds. Even halving dispatch and reporting together would save only 4.47 seconds if the worker window stayed unchanged. Every turn had two completed waits. Waits can overlap worker execution, so subtracting their duration would double-count time.

**Follow-up experiment.** The [mixed workload benchmark](mixed-benchmark.md) kept the coordinator instructions fixed and asked workers to group independent file reads and checks. It compared worker request counts and full-turn time across six matched tasks, including two follow-ups. Neither trial measured individual tool durations.

Estimated Standard credits per turn moved in opposite directions. Team went from 2.259 to 1.970 with the compact variant, while Personal went from 1.971 to 2.147. These include the coordinator and use the [frozen rates](subscription-pilot.md#how-to-reproduce-the-estimate). We did not measure quota or billing.

## What changed

The [earlier Team trial](coordinator-latency.md) found earlier worker starts in both pairs, with mixed results for full-turn time. Here we compared the **current** handoff, including the new instruction to credit only a confirmed returning worker, with a **compact** alternative. The alternative puts the exact spawn arguments first, asks for the original request once with its checks and format, and shortens the wait, verification and reporting instructions. It preserves the retry limit. Several wording changes travel together, so we cannot isolate the effect of length alone.

| Per-turn context | Current characters | Compact characters | Reduction |
| ---------------- | -----------------: | -----------------: | --------: |
| Team             |              1,222 |              1,008 |     17.5% |
| Personal         |              1,741 |              1,272 |     26.9% |

These counts cover just the hook's additional context. Team also has a stable coordinator block in `AGENTS.md`. The two modes have different instruction sources, so compare the variants **within** each mode.

## Protocol

The [runner](../tests/handoff.ts) used fresh disposable, read-only projects. Each turn used a Sol Low coordinator with a fixed Sol Medium worker and allowed one Astra High retry for unresolved complexity. The hook replayed a prepared response. We used ChatGPT subscription capacity with zero Decisions requests. The [pagination task](../tests/coding.ts) required a complete replacement function in a fixed JSON format. A separate JavaScriptCore helper graded each returned function against the same eight cases. These are repeated measurements of one task.

Within each mode we ran the variants in both orders. We alternated modes between pairs and evaluated correctness, full-turn time and dispatch separately. Network conditions, caching, service load and local activity were uncontrolled. Local checks overlapped some runs. The benchmark includes a diagnostic usage hook, which adds work to both variants.

## Measurements

Times are seconds. [Dispatch](evaluation.md#measuring-the-handoff) ends at the first verified worker start. The worker window runs through completion evidence and includes overlapping coordinator work. Reporting ends when the coordinator finishes. Counts are observed model requests and completed waits. Timings exclude setup, server startup, post-turn evidence collection and grading.

| Turn | Mode     | Handoff | Dispatch | Worker window | Reporting | Full turn | Coordinator requests | Worker requests | Waits | Checks |
| ---: | -------- | ------- | -------: | ------------: | --------: | --------: | -------------------: | --------------: | ----: | -----: |
|    1 | Team     | Current |    4.243 |        42.803 |     4.436 |    51.482 |                    4 |               5 |     2 |    8/8 |
|    2 | Team     | Compact |   11.274 |        51.165 |     4.473 |    66.912 |                    5 |               6 |     2 |    8/8 |
|    3 | Personal | Compact |    4.671 |        46.258 |     3.949 |    54.878 |                    4 |               7 |     2 |    8/8 |
|    4 | Personal | Current |    5.078 |        29.203 |     4.646 |    38.927 |                    4 |               5 |     2 |    8/8 |
|    5 | Team     | Compact |    5.200 |        60.296 |     4.447 |    69.943 |                    4 |               6 |     2 |    8/8 |
|    6 | Team     | Current |    3.754 |        53.462 |     4.088 |    61.304 |                    4 |               6 |     2 |    8/8 |
|    7 | Personal | Current |    4.929 |        29.141 |     4.578 |    38.648 |                    4 |               5 |     2 |    8/8 |
|    8 | Personal | Compact |    5.063 |        34.697 |     4.389 |    44.149 |                    4 |               6 |     2 |    8/8 |

No turn had sufficient evidence for the original three-way dispatch split. Each full dispatch, worker window and final reporting interval was available.

## Measurement limits

The live runner required both the submission hook and a matching spawn tool event to break down dispatch. A separate local experiment supplied scripted responses over loopback to Codex CLI 0.179.0. In three attempts it reported the parent hook completion and child start without a separate spawn tool start. This establishes that the event can be absent. It does not explain an individual live turn.

The [updated runner](evaluation.md#measuring-the-handoff) now keeps the submission boundary independently for future runs. The interval after the hook combines coordinator work and worker startup. We tested the new split with synthetic events. We did not backfill times or spend additional turns to recover them.

Replay the [recorded rows](handoff-comparison.jsonl) without credentials, workers or API calls.

```sh
bun --no-env-file tests/handoff.ts --replay < docs/handoff-comparison.jsonl
```
