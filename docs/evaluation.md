# Evaluating Codex Router

[Quick start](../README.md#start) · [Build instructions](reference.md#installation-options) · [Routing calibration](final-calibration.md)

## Offline checks

Run `bun run check` for TypeScript, Oxlint, Oxfmt and offline tests. Run `bun run fmt` to format. Mocked requests exercise all ten routes, invalid answers, escalation, isolated installation, safe removal and metrics. The tests do not spend API credits. A normal networked Bun install can generate a lockfile from the pinned direct dependencies.

## Evaluating routing

Run `bun --no-env-file tests/evaluate.ts --offline` to validate the [synthetic cases](../tests/cases.ts) and see target counts without a key. This checks coverage and request construction. Actual classification quality requires live responses.

### Live evaluation

Codex workers use ChatGPT sign-in. Decisions separately needs an API project key from the organization that owns the credits. Before an explicitly authorized run, check [Credit grants](https://platform.openai.com/settings/organization/billing/credit-grants) for that organization and confirm [current Decisions pricing](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability). The evaluation creates a new checkout, so it uses the default key or `DECISIONS_API_KEY`. To test a project-specific key, use the verification prompt in that project's setup. Never pass a key as an argument.

For the first authorized test, build with `bun run build`, check the shortcut with `zsh scripts/setup.command --link` and run `bun --no-env-file tests/evaluate.ts --live --credits-checked --pilot`. The flags acknowledge a manual balance check. The pilot sends four synthetic turns from one subdirectory in one chat. It checks a checkout failure, a continuation, an unrelated label edit and a Portuguese follow-up. Later hints depend on the actual selections from earlier turns, so read the four rows together.

Omit `--pilot` for the core suite of 20 distinct prompts plus four repeats. Replace it with `--full` for 100 distinct task and context pairs plus one repeat per target profile, up to 110 requests total. Each suite runs the compiled hook in a disposable Git repository, starts no workers and stops on the first failure. The runner removes its temporary project and metrics on exit.

For a separate eight-request test of follow-ups, replace `--pilot` with `--continuity`. The runner seeds a fresh chat for each case with either Sol Low or Astra Xhigh. Each pair uses the same prompt and directory note. Continuations and repetitions should retain their respective profiles. Explicitly narrower or broader tasks should converge on the same target from either starting point. Seeding the hint takes no API request.

The [runner](../tests/evaluate.ts) scores agreement with targets chosen in advance. Read model, effort and exact matches alongside the expected, selected and exact counts per profile. Lower and higher counts refer to effort alone. Repeats measure stability separately. These judgments do not establish which worker would have solved the task fastest or most reliably.

All calls count toward latency and estimated spend. API timing covers fetch through response validation, while hook timing includes process startup, Git and SQLite. Percentiles use nearest rank. The cost estimate uses reported input tokens at the runner’s assumed rate of $0.10 per million input tokens, excluding regional premiums. Check billing for the actual debit.

The evaluation runner uses `hook --timings` to capture numeric milliseconds on stderr. Normal hooks leave diagnostics off. Each row separates project discovery and settings, hint reads and credential lookup. The hook body includes these stages, API time, worker checks and storage. `outsideBodyMs` is the elapsed time around that body, including process startup, input, output and exit. See the [offline latency investigation](hook-latency.md).

## Measuring worker outcomes

The [worker trials](../tests/outcomes.ts) run real Codex turns using ChatGPT subscription capacity. They skip Decisions and the coordinator to compare the same task across profiles. They run only when explicitly requested. Run each command separately.

- `bun --no-env-file tests/outcomes.ts --workers tuning` compares Sol Medium and Sol Xhigh on a synthetic dataset with 16 configurations and three workloads.
- `bun --no-env-file tests/outcomes.ts --workers convergence` compares Astra High, Xhigh and Max with Sol Max on a bounded replica merge audit.
- `bun --no-env-file tests/outcomes.ts --workers diagnosis` compares Sol High, Astra Xhigh and Astra High on finding the cheapest way to identify a fault when a probe can be wrong.
- `bun --no-env-file tests/outcomes.ts --workers schedules` compares Astra Max, Sol Xhigh and Astra Xhigh on checking concurrent executions and finding the fewest constraints needed to make every allowed execution safe.

Tuning and convergence run once per profile. Diagnosis and schedules each run six turns, reversing the profile order for the second pass. The [offline checks](../tests/outcome-keys.ts) recompute both calibration answer keys during `bun run check` without starting workers.

The runner starts an ephemeral read-only app-server session per profile in a disposable Git project. It uses a temporary Codex home with a link to the current file-based ChatGPT login. It checks the provider, model, effort, sandbox and completed turn, rejects reroutes, and requires a successful shell command and reported token usage. A trial times out after three minutes. A verification failure stops the suite. A wrong answer receives a score and the comparison continues.

The JSON lines contain profile, counts, turn duration and token usage. The runner compares structured results against fixed numeric answers in memory. Reported tokens include the cost of the agent's context and tool use. Cached tokens are a subset of input tokens. These counts do not measure subscription quota or establish how much internal reasoning occurred. See the [worker pilot](worker-outcomes.md) and [final calibration](final-calibration.md) for results and limits.

[Codex hooks](https://learn.chatgpt.com/docs/hooks) · [Custom agents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
