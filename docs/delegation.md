# Delegation verification

On 18 December 2026, Codex CLI 0.179.0 on macOS ran all ten worker profiles successfully in
ordinary sessions. A separate test exposed a worker startup failure in ephemeral sessions.
Requesting a fresh worker context resolved it in the cases tested.

## What ran

The test used two disposable Git projects, isolated Codex homes and ChatGPT sign-in. The local
Codex app server ran the generated Sol Low coordinator and real custom agents with a read-only
sandbox. Only the test hooks were trusted in those homes. The coordinator received ordinary
synthetic tasks without instructions from the user to delegate.

A temporary build called the router CLI with a synthetic credential and replaced fetch inside
that process with fixed Decisions responses. The submission hook, answer validation, profile
checks and retry command ran through the project code. Codex used subscription capacity.
No live Decisions requests were made.

## Worker execution

Each cell represents one ordinary turn using the revised guidance. The child returned the
expected result and the coordinator relayed it. The original guidance also passed one ordinary
turn per profile.

| Model         | low  | medium | high | xhigh | max  |
| ------------- | ---- | ------ | ---- | ----- | ---- |
| gpt-6.2-sol   | Pass | Pass   | Pass | Pass  | Pass |
| gpt-6.3-astra | Pass | Pass   | Pass | Pass  | Pass |

For each turn, the selected role matched the child identified by `SubagentStart` and
`SubagentStop`. A completed `PostModelRequest` for that child showed the expected model.
The child's own turn context recorded the expected reasoning effort. These observations
establish the client setting. They cannot measure the service's internal reasoning work.

One revised test switched from Sol Low to Astra Medium in the same conversation. The second
worker received enough context to transform the first result correctly. No recursive spawns or
extra initial classification requests were observed.

## Ephemeral sessions and escalation

Three ephemeral attempts with the original guidance ended without a worker start. The
coordinator reported delegation failure. Two reported unavailable thread context. After
an isolated trial succeeded, the generated instructions were changed to request
`fork_turns: "none"` and supply the task and relevant history explicitly.

With the revised instructions, all eight ephemeral cases below started the intended worker.
The test checked the spawn arguments, app-server activity, completed model requests, worker
stops and retry command counts. The diagnostic `SubagentStart` hook injected the specified
blocker into the worker only. Each row ran once.

| Scenario                       | Observed behavior                          |
| ------------------------------ | ------------------------------------------ |
| Sol Low, same as parent        | Separate worker completed the task         |
| Astra High                     | Selected worker completed the task         |
| Sol Low reports complexity     | One retry, Astra Medium completed the task |
| Both workers report complexity | One retry, stopped after Astra Medium      |
| Decisions returns stop         | One retry command, no second worker        |
| Missing permission             | No retry                                   |
| Missing information            | No retry                                   |
| Refusal                        | No retry                                   |

## Limits

These runs predate the optional follow-up hints and the instruction to resolve conversational
references before delegation. The [live development session](real-world-validation.md)
exercises the updated handoff instructions across turns with follow-up hints enabled.

These are functional checks on one client version. Delegation and the retry count still depend
on the coordinator following instructions. The sample is too small to estimate a failure rate.
Live classification accuracy, real API access from the retry sandbox, steering during a running
turn, long conversations and other Codex clients remain unverified. Repeat the checks with
synthetic inputs after changes to Codex or the worker instructions. Keep only the observations
needed for verification and discard the temporary homes and projects.
