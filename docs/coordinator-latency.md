# Coordinator handoff trial

22 December 2026 · Codex Router 1.3.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

**The worker started 1.32 seconds sooner on average with the revised handoff.** All four turns passed the same eight checks. Full-turn time improved in one pair and increased in the other.

## Protocol

We compared the released 1.3.0 handoff and a revised submission hook in Team mode. The revised instructions ask the coordinator to delegate first, pass the task and checks in one message, wait for the worker with a long timeout and check its evidence without repeating completed work. Codex controls the actual tool calls and can return from a wait early.

Each turn ran the [pagination task](../tests/coding.ts) in a fresh read-only project with a Sol Low coordinator and a fixed Sol Medium worker. We used the [coding benchmark](evaluation.md#coding-benchmark) with the same observer and strict grader on both versions. A temporary driver called the routed arm twice per version, reversing the order on the second pair. One Astra High retry was available per turn for complexity. There were no Decisions calls. This trial used ChatGPT subscription capacity.

## Measurements

The [timing definitions](evaluation.md#measuring-the-handoff) use the runner’s observation of worker events. Dispatch includes the hook and worker startup. The worker window includes any overlapping coordinator activity. Final reporting ends with the coordinator’s turn. Times exclude project setup, server startup, post-turn evidence collection and grading.

| Turn | Handoff  | Dispatch | Worker window | Final reporting | Full turn | Coordinator requests | Waits | Checks |
| ---: | -------- | -------: | ------------: | --------------: | --------: | -------------------: | ----: | -----: |
|    1 | Original |  6.398 s |      48.155 s |         4.370 s |  58.923 s |                    5 |     2 |    8/8 |
|    2 | Revised  |  5.246 s |      24.183 s |         4.179 s |  33.608 s |                    4 |     2 |    8/8 |
|    3 | Revised  |  4.325 s |       Unknown |         Unknown |  61.800 s |                    3 |     1 |    8/8 |
|    4 | Original |  5.807 s |      44.835 s |         4.787 s |  55.429 s |                    4 |     2 |    8/8 |

We verified the selected role, model, effort and completion in all four turns. No turn escalated. On turn 3, the worker’s completion evidence arrived after the coordinator finished. The runner verified completion within the grace period but could not split the remaining time between worker activity and final reporting.

## Interpretation

The worker started sooner in both pairs. Mean dispatch fell from 6.10 to 4.79 seconds. The coordinator made nine model requests across the two original runs and seven across the revised runs. Waits fell from four to three.

Mean full-turn time fell from 57.18 to 47.70 seconds, but the revised runs included both the fastest and the slowest turn. Most of the first pair’s difference occurred during the worker window. Two repetitions on one task cannot establish typical savings or isolate the effect of any single instruction. The results cover Team mode with a fixed route. They do not measure automatic selection, Personal mode or long conversations.
