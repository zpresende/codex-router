# Subscription usage pilot

20 December 2026 · Codex Router 1.1.0 development checkout · Codex CLI 0.179.0 · Bun 1.4.3 · macOS

On one synthetic tuning task, the fixed Sol route used **32.3% fewer estimated Standard credits** than direct Astra High and took **10.8 seconds longer** per turn. Both approaches returned all five required values correctly on both runs. The coordinator accounted for 45.6% of routed credits. Neither turn needed a second worker.

This compares two specific ways to execute the same task. The result cannot predict savings for other tasks or tell us how often Decisions would choose this route. A direct Sol Medium comparison would help isolate the cost of delegation from the effect of switching models.

## Four live turns

| Order | Execution            | Checks | Seconds | Coordinator credits | Worker or direct credits | Total estimated credits |
| ----: | -------------------- | -----: | ------: | ------------------: | -----------------------: | ----------------------: |
|     1 | Direct Astra High    |    5/5 |  19.829 |                   — |                 2.834700 |                2.834700 |
|     2 | Sol Low → Sol Medium |    5/5 |  34.332 |            0.909820 |                 1.089330 |                1.999150 |
|     3 | Sol Low → Sol Medium |    5/5 |  26.899 |            0.828715 |                 0.987855 |                1.816570 |
|     4 | Direct Astra High    |    5/5 |  19.765 |                   — |                 2.801100 |                2.801100 |

Mean estimated credits were 2.81790 direct and 1.90786 routed. Mean times were 19.797 and 30.6155 seconds. The two direct turns used 59,270 input tokens (38,180 cached) and 1,036 output tokens. The routed turns used 248,752 input tokens (193,708 cached) and 2,317 output tokens. More cached input and lower Sol rates explain how routing used more tokens while costing fewer estimated credits.

## How to reproduce the estimate

Run `bun --no-env-file tests/benchmark.ts --offline` to recalculate the comparison from the [per-participant counts](subscription-pilot.json). This takes no credentials. The [runner](../tests/benchmark.ts) uses the [OpenAI Standard credit rates](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business) for Plus, Pro and Business, frozen for this pilot.

| Model         | Uncached input | Cached input | Output |
| ------------- | -------------: | -----------: | -----: |
| GPT-6.2 Sol   |             50 |          2.5 |    250 |
| GPT-6.3 Astra |            200 |           10 |  1,000 |

Rates are credits per million tokens. For each participant, subtract cached input from total input, multiply each category by its rate, sum and divide by one million. Output already includes reasoning tokens. Add the coordinator, original worker and any stronger worker before comparing means. Savings equal one minus the routed mean divided by the direct mean. A negative result indicates higher usage. The runner withholds the percentage if any answer fails.

The client supplied token counts but no usable thread credit estimate. These calculations standardize usage across models. They do not measure quota depletion, a bill or a change to the subscription price. Other speeds, plans and future rates can change the comparison.

## Controls and limits

- Each turn used the [same dataset, prompt and answer key](../tests/outcomes.ts) in a separate disposable Git project with ChatGPT sign-in, an ephemeral session, read-only shell and no shell network access. The order reversed on the second pass. Two observations per approach give limited information about variability.
- Direct turns ran Astra High with delegation disabled. For routed turns, the generated coordinator instructions and worker definitions were installed in the temporary project. The submission hook replayed a Sol Medium selection fixed before testing. One complexity retry to Astra High was available per routed turn. The pilot made **zero Decisions requests**. It excludes live classification latency and API charges.
- The runner checked the active root model and effort, the child's resolved model and effort at startup, and model requests for each participant. A synchronous [PostModelRequest hook](https://learn.chatgpt.com/docs/hooks) counted usage in both approaches. Coordinator totals matched the independent root token counters. Child counts rely on the hook. The score covers the final numeric answer. It does not grade the worker's method or measure internal reasoning.
- Timing spans turn submission through completion, including tool calls, waiting, observer overhead and final reporting. Server startup and project preparation are excluded. The gap cannot be attributed entirely to coordination because the models also differ.
- The [offline tests](../tests/router.test.ts) exercise a simulated escalation and invalid evidence. An actual escalation did not occur in this pilot. See the [evaluation guide](evaluation.md#comparing-subscription-usage) before running another live comparison.
