# Automatic routing across two development sessions

22 December 2026 · Codex Router 1.2.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

**Both approaches passed 73/73 checks across six turns each.** Automatic routing used 12.3% fewer estimated Standard credits and took 47.6 seconds longer per turn on average. Direct Astra High finished faster on all six matched prompts. Routing used fewer estimated credits on four of the six.

## Results

Each row shows mean credits and elapsed seconds per turn, including coordination. The combined reduction compares the overall means. Decisions API costs are separate.

| Session           | Direct credits | Routed credits | Estimated reduction | Direct seconds | Routed seconds |
| ----------------- | -------------: | -------------: | ------------------: | -------------: | -------------: |
| Activity feed     |          2.015 |          1.617 |               19.7% |          20.88 |          63.02 |
| Rollout dashboard |          1.926 |          1.841 |                4.4% |          21.19 |          74.34 |
| **Overall**       |      **1.971** |      **1.729** |           **12.3%** |      **21.04** |      **68.68** |

The difference between sessions matters. The final dashboard change added a status filter while preserving two input formats and deletion rules. It took 100.50 seconds and an estimated 1.925 credits with routing, compared with 23.82 seconds and 1.450 credits directly. That one turn erased most of the dashboard's earlier credit advantage.

- **Worker execution.** Decisions selected Sol High on all six submissions. Each fresh worker matched the selected role, model and effort and completed without escalation. All four follow-ups received the preceding profile as a hint.
- **Subscription usage.** The direct runs made 19 model requests and used an estimated 11.824 Standard credits. Routed runs made 26 Sol Low coordinator requests and 35 worker requests, totaling an estimated 10.375 credits. Coordination accounted for 3.460 credits, or 33.4% of the routed estimate. The [frozen Standard rates](subscription-pilot.md#how-to-reproduce-the-estimate) provide a comparison. Actual quota consumption and billing were not measured.
- **Decisions usage.** All six requests reported input counts, totaling 4,730 tokens. Estimated uncached cost was $0.000473. The API took 5.531 seconds combined, about 1.3% of the 412.085 seconds of routed turn time. The median was 325 ms. Most of the time difference occurred outside classification.

## Scope and reproducibility

The [session protocol](evaluation.md#automatic-routing-across-development-sessions) ran each three-turn chat once per approach in a fresh read-only project, reversing the order for the second task. The [checks](../tests/session-cases.ts) include earlier cases repeated after each change. These were cumulative function replacements in conversation. The run did not test writing to a working tree, switching profiles, or retrying failed work. With only two chats and one selected profile, the result cannot establish typical savings or whether a cheaper worker would have passed.

Timing includes hook execution, model calls, tools, waiting and the final reply. It excludes server startup, credential lookup including the macOS permission prompt, and grading. The benchmark ran the submission handler in the runner process.

Replay the [measurements](session-benchmark.jsonl) without using Codex or Decisions.

```sh
bun --no-env-file tests/sessions.ts --replay < docs/session-benchmark.jsonl
```

Replay reproduced the saved summary exactly. It verifies the recorded counts and ordering. The original execution checks ran live, and the runner discarded the submitted functions.
