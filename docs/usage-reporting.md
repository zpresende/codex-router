# Can I tell how many credits routing saved me?

22 December 2026 · Offline analysis of two recorded benchmarks

**Project history can show changes in routing activity and estimated Decisions cost. It cannot establish personal subscription savings.** Even counting every worker token would omit a substantial part of the work. A separate question is how much a direct run would have used.

## What happens if we leave out the coordinator?

We replayed two coding benchmarks with verified worker activity, participant token counts and a direct Astra High run of each task. The table uses mean estimated Standard credits per turn. The last two columns compare with the same direct runs. The worker-only calculation deliberately omits coordination to test the size of that error.

| Recorded benchmark                                                           | Direct | Worker only | Coordinator | Apparent reduction counting workers only | Reduction including coordinator |
| ---------------------------------------------------------------------------- | -----: | ----------: | ----------: | ---------------------------------------: | ------------------------------: |
| [Automatic sessions, 1.2.0 development checkout](session-benchmark.md)       |  1.971 |       1.152 |       0.577 |                                    41.5% |                           12.3% |
| [Fixed-route coding, 1.1.0 development checkout](coding-benchmark-strict.md) |  3.360 |       1.467 |       0.947 |                                    56.3% |                           28.2% |

Each benchmark had six turns per approach. Both approaches passed all checks in each benchmark. No turn escalated. The estimates use the [frozen rate card](subscription-pilot.md#how-to-reproduce-the-estimate). They exclude Decisions charges and do not measure quota depletion or billing.

On the third activity-feed turn, the direct run used an estimated 1.276 credits. The worker alone used 0.891, but the coordinator added 0.387. The combined 1.278 slightly exceeded direct usage. A worker-only comparison even got the direction wrong.

All six automatic selections were Sol High. The same profile produced both increases and decreases in estimated credits versus direct execution. Repricing the routed tokens as Astra would also be misleading. The routed sessions used about four times as many input tokens as the direct sessions, with different cache usage.

## What the CLI can report

Use [`codex-router stats --compare`](reference.md#compare-recorded-usage) to compare adjacent periods in one checkout. Changes can reflect workload, tasks or gaps in recording. No personal data was used in the benchmark analysis.

- Selection history records Decisions latency, the chosen role, source and reported input tokens. It has no Codex model token counts.
- The optional [worker observer](reference.md#worker-activity) collapses multiple requests into one observed child turn. It excludes coordinator requests. Child and parent turns have different identifiers. Counts cannot be paired by time or used to infer how many prompts completed.
- The [benchmark runner](evaluation.md#verifying-worker-completion) can see more because it controls both executions. It checks worker identity, completion and request usage, then reconciles coordinator tokens with independent turn totals. A normal project hook has no equivalent direct run.

A future personal comparison would need separate consent and matched tasks with the same acceptance checks. It would need complete coordinator, worker and retry counts, including cached input, and coverage for missing or duplicate events. A fresh direct run could spend subscription capacity or repeat side effects. The CLI never replays a user’s tasks to produce stats.

## Reproduce the calculation

[Replay both saved coding comparisons offline](evaluation.md#replay-saved-results). In each summary’s `overall` object, divide `routed.coordinatorCredits` by `routed.turns` to get mean coordinator credits. Subtract that from `routed.meanStandardCredits` for the worker-only figure. For each comparison, subtract the ratio of the estimated routed mean to `direct.meanStandardCredits` from one. The table rounds only after calculating each percentage.
