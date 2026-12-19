# Final routing calibration

19 December 2026 · Codex Router 0.1.0 · Codex CLI 0.179.0 · GPT-6 Luna

The calibrated policy matched both model and effort on **84 of 100 cases**, up from 75. Effort agreement increased from 79 to 94. Model agreement fell from 95 to 90. All ten repeats were stable.

All 12 direct worker turns passed all 96 numeric checks. Astra Xhigh was fastest on average and used the fewest input and output tokens on both tasks. These two examples support keeping Xhigh available for genuinely adaptive work. They do not establish which profile is most reliable.

Keep this measured policy for real-world validation. Focus on established implementation tasks with interacting constraints. The router chose Astra High for eight of the fourteen Sol High targets. The next useful evidence is whether that extra model capacity improves completion, latency or rework on real tasks.

## Direct worker trials

[Per-turn measurements](final-calibration-workers.csv) · [Task definitions and frozen answers](../tests/outcomes.ts) · [Offline answer checks](../tests/outcome-keys.ts)

The two tasks were new to this benchmark. Each used three profiles in the order shown, then in reverse. Every turn started in a fresh read-only Git project under an ephemeral Codex session with ChatGPT sign-in. The runner verified the configured and active model and effort, checked for rerouting, and required a successful shell command, token counts and completion for the same turn. The two suites overlapped in time. Within each suite only one profile ran at a time.

- **Diagnosis** asks for an optimal adaptive sequence of probes when one observation may be wrong. The seven checks include the tied optimal first choices, costs after each first observation, the size of the canonical tree and the best fixed-set cost. The offline solver considers all allowed observations for each fault and minimizes worst-case cost over the remaining probes.
- **Schedules** asks for the smallest set of ordering constraints guaranteeing serializable outcomes. The nine checks include counts across 369,600 interleavings, the first unsafe schedule and the winning constraint mask after two tie-breaks. The offline solver compares outcomes with the 24 serial orders and checks all 4,096 masks.

The score measures numeric answers. It says little about maintainability or performance on an unfamiliar codebase. Each task has only two observations per profile, and the checks within one task are related. Reversing the order helps with order effects, but caching, load, network conditions and sampling can still affect results.

| Task      |     Profile | Checks | Run 1 (s) | Run 2 (s) | Mean (s) |   Input |  Cached | Output |
| --------- | ----------: | -----: | --------: | --------: | -------: | ------: | ------: | -----: |
| Diagnosis |    Sol High |  14/14 |      79.2 |      86.7 |     83.0 | 109,977 |  77,986 |  6,917 |
| Diagnosis | Astra Xhigh |  14/14 |      38.6 |      28.6 |     33.6 |  51,970 |  29,279 |  2,307 |
| Diagnosis |  Astra High |  14/14 |      46.4 |      38.2 |     42.3 |  77,019 |  52,839 |  3,067 |
| Schedules |   Astra Max |  18/18 |      62.7 |     103.3 |     83.0 | 100,680 |  74,743 |  6,248 |
| Schedules |   Sol Xhigh |  18/18 |     112.9 |     118.0 |    115.4 | 140,401 | 105,690 |  9,979 |
| Schedules | Astra Xhigh |  18/18 |      51.4 |      55.2 |     53.3 |  86,550 |  61,855 |  3,827 |

Token columns sum the two turns. Cached input is included in input. The 12 turns reported 566,597 input tokens (402,392 cached) and 32,345 output tokens. Turn time includes shell work and excludes app-server startup. Reported tokens cannot establish subscription quota usage or dollar cost.

Astra Xhigh had the lowest mean time, total input and output on each task. Its mean time was 8.7 seconds below Astra High on diagnosis and 29.7 seconds below Astra Max on schedules. Max took 62.7 and 103.3 seconds on the same task, illustrating the variation within a profile. No profile made a scoring error, so these trials establish no reliability advantage.

## Policy choices

- Astra Xhigh finished both diagnostic turns faster than either High profile and used fewer tokens. The [routing guidance](../src/decision.ts) now explicitly includes designing a sequence of decisions under uncertainty in Xhigh. It keeps a fixed computation under supplied rules eligible for Sol.
- The scheduler has many cases, but all three profiles solved it on the first pass. Max still requires independent verification and accounting for every discrepancy. Deriving an independent reference model points toward Astra. Supplied checking tools can fit Sol.
- The [previous classification evaluation](live-evaluation-continuity.md) had 21 effort misses, all below target. The lower levels now distinguish an isolated answer from a separate justification, and linked routine steps from interacting requirements. Both initial and retry choices share the descriptions.

These are instructions to Decisions. There are no new local overrides, extra API calls per prompt or changes to escalation. The worker trials bypassed Decisions and the coordinator. The classification suite measured recommendations without executing the selected workers.

## Live classification

[Per-request measurements](final-calibration-routing.csv) · [Previous measurements](live-evaluation-continuity.csv) · [Preset targets](../tests/cases.ts)

The compiled hook completed 110 requests in one disposable project. Every recorded recommendation matched the hook output. All case IDs, targets and repeat positions matched the previous expanded suite. The first 100 selections count toward agreement. The final ten measure repeatability. This is a familiar calibration set, so performance on unseen work may differ.

- Exact matches improved on 19 cases and regressed on ten. The 20 core cases moved from 17 to 16 matches. The remaining 80 moved from 58 to 68.
- Xhigh and Max together improved from 18/26 to 24/26. All nine Max targets matched. The remaining two misses selected Astra Xhigh on Sol Xhigh tasks with prescribed procedures.
- All ten model errors chose Astra for a Sol target at the correct effort. The router selected Astra on 50 cases, up from 35 previously, against 40 targets. Eight of the ten model errors came from Sol High. No Sol High target was sent to Max or Xhigh.
- All six effort errors were one level below target with the correct model. They involved a chart, invoice rounding, responsive layout, two design judgments and an explanation of conflicting statistics.

| Target       | Cases | Previous exact | Final exact |
| ------------ | ----: | -------------: | ----------: |
| Sol Low      |    18 |             18 |          18 |
| Sol Medium   |    18 |             13 |          17 |
| Sol High     |    14 |              9 |           4 |
| Sol Xhigh    |     6 |              4 |           4 |
| Sol Max      |     4 |              4 |           4 |
| Astra Low    |     4 |              3 |           4 |
| Astra Medium |     8 |              5 |           6 |
| Astra High   |    12 |              9 |          11 |
| Astra Xhigh  |    11 |              8 |          11 |
| Astra Max    |     5 |              2 |           5 |

## Decisions latency and usage

| Expanded suite | API median / p95 | Hook median / p95 | Input tokens | Estimated USD |
| -------------- | ---------------: | ----------------: | -----------: | ------------: |
| Previous       |     254 / 382 ms |      380 / 497 ms |       64,565 |    $0.0064565 |
| Final          |     270 / 532 ms |      400 / 681 ms |       74,795 |    $0.0074795 |

All 110 requests count toward timing and usage. Percentiles use nearest rank. Hook time includes the API. The first hook took 8,175 ms, including 6,489 ms for credential selection and lookup and 1,579 ms for the API. The remaining credential lookups had a 41 ms median and 66 ms maximum. The timer cannot identify the cause of the first delay. A single run under different conditions cannot isolate the effect of the policy on latency.

Input tokens increased 15.8%. The largest request used 700 tokens. The estimate uses the [standard Decisions price](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability) of $0.10 per million uncached input tokens and excludes regional premiums. The actual billing debit was not checked. Worker subscription usage is separate.
