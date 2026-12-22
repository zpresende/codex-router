# Evaluating Codex Router

[Quick start](../README.md#start) · [Build from source](reference.md#build-from-source) · [Offline checks](#offline-checks) · [Live run sizes](#live-run-sizes)

## Choose a report

| Question                                      | Report                                                                            | What the experiment covers                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| What happens when Decisions picks the worker? | [Automatic routing](session-benchmark.md)                                         | Two three-turn chats compared with direct Astra High, including follow-ups and coordination |
| Does grouping worker checks help?             | [Mixed development workloads](mixed-benchmark.md)                                 | Six matched tasks with worker request counts, timing and estimated credits                  |
| How does a fixed worker compare?              | [Fixed-route coding benchmark](coding-benchmark-strict.md)                        | Three coding tasks with a predetermined Sol Medium worker and no Decisions calls            |
| How quickly does the worker start?            | [Coordinator handoff trial](coordinator-latency.md)                               | Four turns on the same task, comparing dispatch, waits and final reporting                  |
| Does a shorter handoff help?                  | [Team and Personal comparison](handoff-comparison.md)                             | Matched fixed-route turns with current and compact coordinator instructions                 |
| What works in Codex desktop?                  | [Desktop engine checks](desktop.md)                                               | Local hook discovery and two controlled worker turns in the bundled engine                  |
| Can verification be automated?                | [Hook and worker verification](verification.md)                                   | Offline tests of hook state and worktree discovery, plus a review of worker evidence        |
| Can I pick a worker for one prompt?           | [Per-prompt overrides](overrides.md)                                              | Fourteen blocked submissions across the CLI and the bundled desktop engine                  |
| Did the selected workers actually run?        | [Delegation checks](delegation.md) and [five-turn chat](real-world-validation.md) | All ten profiles in controlled trials and a separate live development session               |
| How well do the choices match the targets?    | [Routing calibration](final-calibration.md)                                       | Model and effort agreement on synthetic prompts                                             |
| Which profiles solved the same task?          | [Worker outcomes](worker-outcomes.md)                                             | Direct trials with fixed answer keys                                                        |
| Can history show personal savings?            | [Usage reporting](usage-reporting.md)                                             | How much worker-only estimates miss and what project history can show                       |
| Where does routing time go?                   | [Hook latency](hook-latency.md)                                                   | Startup and local processing costs                                                          |

## Replay saved results

From the repository root with [Bun and dependencies installed](reference.md#build-from-source), run any of these commands offline. They use no API credits or ChatGPT turns.

```sh
# Automatic routing across two development sessions
bun --no-env-file tests/sessions.ts --replay < docs/session-benchmark.jsonl

# Mixed tasks and worker efficiency
bun --no-env-file tests/mixed.ts --replay < docs/mixed-benchmark.jsonl

# Team and Personal coordinator handoffs
bun --no-env-file tests/handoff.ts --replay < docs/handoff-comparison.jsonl

# Fixed-route comparison with the strict JavaScript grader
bun --no-env-file tests/benchmark.ts --replay coding < docs/coding-benchmark-strict.jsonl

# Original four-turn subscription pilot
bun --no-env-file tests/benchmark.ts --offline
```

Replay recalculates summaries from saved measurements. It cannot verify the original execution or grade discarded answers again. Compare correctness and elapsed time alongside [estimated Standard credits](subscription-pilot.md#how-to-reproduce-the-estimate). The estimates use reported token counts and frozen rates. Actual quota consumption and billing can differ. The automatic benchmark reports Decisions API costs separately.

## Offline checks

Run these checks before any new trials. The coding and session fixtures require macOS and Apple Command Line Tools for the JavaScriptCore grader.

```sh
bun run check
bun --no-env-file tests/evaluate.ts --offline
bun --no-env-file tests/benchmark.ts --offline coding
bun --no-env-file tests/sessions.ts --offline
bun --no-env-file tests/mixed.ts --offline
```

`bun run check` runs TypeScript, Oxlint, Oxfmt in check mode and offline tests. The other commands check routing coverage, the 24 fixed-route cases, cumulative session checks and the mixed workload fixtures. Use `bun run fmt` to apply formatting changes.

### GitHub Actions

[CI](https://github.com/zpresende/codex-router/actions/workflows/ci.yml) runs on pull requests, pushes to `main`, tags starting with `v` and manual runs. The README badge tracks pushes to `main`. Both standard macOS runners (Apple Silicon and Intel) install from `bun.lock`, run the offline checks above, build both [macOS packages](reference.md#prepare-macos-release-assets) and test the native installer in a temporary home. The test timeout is 30 seconds per test unless the test sets its own limit.

Tag builds require `v<version>` to match `package.json` and the latest dated changelog entry. After publication, a separate job downloads the four assets from that release. It verifies the checksums, tests both gzip archives and compares the installer with the tagged source and archive digests. It never runs the downloaded installer or executables. This checks consistency, not publisher identity.

The workflow has read-only repository access. It never publishes packages, updates the tap, uploads build artifacts, calls Decisions or runs subscription workers. No API key or Codex login is needed.

## Live run sizes

Each row describes one separate run. Get explicit authorization before spending subscription turns or API credits. For Decisions, confirm [available credits](https://platform.openai.com/settings/organization/billing/credit-grants) for the key's organization first. Use disposable projects and synthetic inputs.

| Experiment                                                | ChatGPT turns | Decisions requests |
| --------------------------------------------------------- | ------------: | -----------------: |
| [Automatic sessions](#live-session-comparison)            |            12 |                  6 |
| [Mixed workloads](#mixed-workloads-and-worker-efficiency) |            18 |                  6 |
| [Routing pilot](#live-evaluation)                         |             0 |                  4 |
| [Follow-up continuity](#live-evaluation)                  |             0 |                  8 |
| [Core classification](#live-evaluation)                   |             0 |                 24 |
| [Full classification](#live-evaluation)                   |             0 |          Up to 110 |
| [Worker tuning](#measuring-worker-outcomes)               |             2 |                  0 |
| [Worker convergence](#measuring-worker-outcomes)          |             4 |                  0 |
| [Worker diagnosis](#measuring-worker-outcomes)            |             6 |                  0 |
| [Worker schedules](#measuring-worker-outcomes)            |             6 |                  0 |
| [Fixed-route pilot](#comparing-subscription-usage)        |             4 |                  0 |
| [Handoff comparison](#comparing-coordinator-handoffs)     |             8 |                  0 |
| [Fixed-route coding](#coding-benchmark)                   |            12 |                  0 |

A routed turn includes coordination and worker activity. The comparison suites allow at most one stronger worker per routed turn for unresolved complexity. An incomplete turn can still consume capacity.

## Mixed workloads and worker efficiency

The [mixed suite](../tests/mixed.ts) compares direct Astra High with two Sol Low coordinator runs per task. One uses the installed Team instructions. The other adds guidance in the disposable project asking the worker to combine independent shell reads and checks when practical. The coordinator can also see this guidance. Neither variant changes the product.

Run `bun --no-env-file tests/mixed.ts --offline` first. The [fixtures](../tests/mixed-cases.ts) cover UI labels, pluralization, CSV quoting, cursor pagination, archived rows and performance analysis. Two follow-ups repeat earlier checks. Each approach faces 51 checks across six turns in four read-only projects.

Obtain explicit approval for **18 ChatGPT subscription turns and six billable Decisions requests** and confirm available credits before running the live command. A routed turn allows one Astra Max retry for unresolved complexity. Stop on missing execution evidence and get a new budget before restarting a partial run.

```sh
bun --no-env-file tests/mixed.ts --workers --credits-checked > mixed-results.jsonl
bun --no-env-file tests/mixed.ts --replay < mixed-results.jsonl
```

The first routed variant for each task calls Decisions. The second runs a fresh worker with the same profile through the submission hook. The order alternates so each variant uses three live selections and three replays. Each follow-up must have the expected previous profile. Direct runs come first on three turns and last on three.

Compare correctness first. Report complete turn time and the separate estimate that adds the matched Decisions latency to each replay. Worker model requests, tokens and estimated Standard credits include retries. The worker window can overlap coordinator activity. Successful command counts cover only events visible to the runner. Missing worker events stay unknown. Neither model request counts nor elapsed time establish how the worker grouped commands.

## Automatic routing across development sessions

The [22 December 2026 run](session-benchmark.md) on the 1.2.0 development checkout passed 73/73 checks per approach. Routing used 12.3% fewer estimated Standard credits and took 47.6 seconds longer per turn on average. All six selections were Sol High.

This comparison asks whether automatic selection and handoffs preserve working behavior as requirements change. The [fixed-route coding benchmark](#coding-benchmark) isolates delegation overhead. This separate experiment includes Decisions latency and allows the selected profile to change every turn.

| Three-turn chat   | First request                          | Follow-up                                          | Final change                                       | Checks per turn |
| ----------------- | -------------------------------------- | -------------------------------------------------- | -------------------------------------------------- | --------------- |
| Activity feed     | Repair pagination with tied timestamps | Hide archived rows unless requested                | Cap page size while retaining cursor behavior      | 8, 12, 16       |
| Rollout dashboard | Resolve replayed deployment events     | Support a new input format and optional tombstones | Filter winning statuses while keeping both formats | 8, 12, 17       |

Run `bun --no-env-file tests/sessions.ts --offline` first. The [frozen cases](../tests/session-cases.ts) use the strict JavaScriptCore grader. Each reference solution must pass every check, and the previous implementation must fail at least one newly required check. The 73 checks per approach include repeated regression cases. Offline checks use no credentials, workers or network.

### Live session comparison

Obtain explicit approval for **12 ChatGPT subscription turns and six billable Decisions requests** and confirm available API credits before running this command. A routed turn may include one additional worker for unresolved complexity. The runner stops on missing evidence. Don't restart a partial run without a new budget.

```sh
bun --no-env-file tests/sessions.ts --workers --credits-checked > session-results.jsonl
```

- Run the activity feed directly with Astra High, then automatically with Sol Low coordinating. Reverse the order for the rollout dashboard. Each approach starts in a fresh disposable project and keeps one ephemeral conversation through its two follow-ups. The shell can read the original fixture. Each answer supplies the complete replacement function body. Earlier changes carry over through the conversation. The runner never writes or executes a candidate in the project.
- A temporary submission hook forwards the event through a private Unix socket to the benchmark process. Only the exact expected synthetic prompt from the current checkout and chat can trigger Decisions once. The normal submission handler uses follow-up hints and empty project notes. The benchmark process holds the Decisions key. Each first selection is live. A complexity retry uses a fixed Astra Max ceiling without a second classification. Astra Max cannot escalate.
- Compare the actual worker model, effort, role, completion and usage with the selection. Each turn must start a fresh worker. Subtract earlier cumulative usage before reconciling coordinator or direct counts against request observations. Include coordinator, worker and any retry in estimated Standard credits. Report estimated Decisions USD separately, with input-token coverage. Actual quota consumption and billing may differ.
- Timings include the submission hook, model requests, tools and delegation. They exclude fixture setup, credential lookup, server startup, grading and any wait for delayed completion evidence. The test hook runs inside the benchmark process, so this does not measure normal CLI cold starts.
- Replay completed measurements with `bun --no-env-file tests/sessions.ts --replay < session-results.jsonl`. Replay checks all 12 rows, their order, available profiles, hint continuity and check counts. It recomputes summaries and suppresses overall savings if any turn failed a check. It cannot independently verify the original execution.

This is a small comparison of cumulative code changes in read-only chats. It does not measure workspace editing, the independent effect of follow-up hints, production retry selection or typical savings across projects.

## Evaluating routing

The [synthetic cases](../tests/cases.ts) have targets chosen in advance. The offline checks cover request construction and target counts. Measuring agreement requires live responses.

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

## Comparing subscription usage

The [four-turn pilot](subscription-pilot.md) uses a fixed Standard rate card and accounts for the coordinator and every worker attempt. [Replay the saved measurements](#replay-saved-results) before running a new comparison. Compare both correctness and latency before interpreting the estimate. The router's normal stats cannot measure quota savings.

Only with explicit authorization, run `bun --no-env-file tests/benchmark.ts --workers` to spend ChatGPT subscription capacity on four new turns. This requires file-based ChatGPT sign-in and was tested with Codex CLI 0.179.0. It uses no Decisions API key. It runs the tuning task in direct, routed, routed, direct order. The baseline uses Astra High. The Sol Low coordinator receives a fixed Sol Medium selection and may request one Astra High retry for unresolved complexity. The runner trusts only the temporary benchmark hooks in a disposable Codex home. Each direct turn has a three-minute timeout and each routed turn has six minutes.

The first four JSON lines contain per-turn measurements. The final line compares mean time and estimated Standard credits per turn. Coordinator credits, retry credits and token counts are totals across each pair. A wrong answer suppresses the savings percentage. Missing execution evidence stops the benchmark. Keep the approved run size fixed even if a turn fails.

### Measuring the handoff

The fixed-route and automatic benchmarks record a `handoff` object on new routed turns. These times use the runner’s clock and describe when it observed events. They include client, tool and network delays. They cannot isolate model inference time.

| Field            | Interval or count                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dispatchMs`     | Turn submission to the first verified worker start. Includes the submission hook and, in automatic sessions, Decisions latency.                           |
| `workerWindowMs` | First start to the first confirmed completion of all required work. Includes follow-up verification, any escalation and overlapping coordinator activity. |
| `finalizeMs`     | Last required completion to the end of the coordinator’s turn.                                                                                            |
| `waits`          | Completed coordinator wait calls before the turn ended, including waits that returned while a worker was still running.                                   |

The three intervals sum to `turnMs`. If completion evidence first arrives after the coordinator finishes, `workerWindowMs` and `finalizeMs` are both `null`. The summary reports `measured` turns with dispatch timing and `complete` turns with all three intervals. Only complete turns contribute to the last two means. Historical rows and direct turns have no handoff measurements.

When the app server reports one completed submission hook in the current parent turn before the first verified worker starts, `handoff.dispatch` breaks `dispatchMs` into two intervals.

| Field          | What the runner observed                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| `submissionMs` | Turn submission through completion of the parent’s submission hook. Includes Decisions in automatic sessions. |
| `afterHookMs`  | From that hook completion to the first verified worker start. Includes coordinator work and worker startup.   |

The two intervals must sum to `dispatchMs`. Missing, duplicate or late hook evidence leaves the split unavailable. The summary’s `handoff.dispatch.measured` counts usable splits and its means use only those turns. Automatic sessions require Decisions latency to fit within the narrowest available interval, in order of preference `submissionMs`, `dispatchMs`, then `turnMs`.

### Comparing coordinator handoffs

Check the fixture and run order with `bun --no-env-file tests/handoff.ts --offline`. The [comparison runner](../tests/handoff.ts) isolates changes to coordinator instructions. It compares the current per-turn handoff with a shorter test-only version. Both use a fixed Sol Low coordinator, Sol Medium worker, one optional Astra High retry for unresolved complexity and the same eight pagination checks.

Only after explicit approval, run `bun --no-env-file tests/handoff.ts --workers` for eight ChatGPT subscription turns. Each uses a fresh disposable read-only project. The pairs alternate between Team and Personal, with the opposite order for the second pair in each mode. The hook replays a fixed response. No Decisions key or API credits are used. Missing execution evidence stops the run.

Save the JSON lines to replay with `bun --no-env-file tests/handoff.ts --replay < results.jsonl`. Replay checks the schedule, profiles, check counts and timing totals and recomputes separate summaries by mode and variant. Compare correctness and full-turn time before attributing any benefit to faster dispatch. Standard credit estimates use the [frozen rates](subscription-pilot.md#how-to-reproduce-the-estimate).

### Verifying worker completion

The runner verifies the worker's resolved model and effort at startup. It then requires a completion event for that worker or a successful coordinator wait that explicitly reports the same worker as completed. Both must belong to the same coordinator thread and turn. A wait can finish while a worker is still running. A follow-up to the same worker requires fresh completion evidence, and an escalation must verify both workers. The token checks still apply to every participant.

When the coordinator finishes, the runner fixes the answer, token totals and elapsed time. If a known worker still lacks completion evidence, the runner listens for up to two more seconds. Unrelated messages cannot extend that deadline. Direct and fully verified turns finish immediately. A closed stream, timeout, interruption or conflicting identity stops the comparison. The error reports the reason without showing identifiers or messages. This check launches no extra turns.

### Coding benchmark

The [22 December 2026 run with strict JavaScript checks](coding-benchmark-strict.md) on the 1.1.0 development checkout verified all 12 turns and passed all 96 checks. With the route fixed, routing used 28.2% fewer estimated Standard credits and took 35.1 seconds longer per turn on average.

Run `bun --no-env-file tests/benchmark.ts --offline coding` to check the fixtures without signing in or starting Codex. The runner verifies that the [reference implementations](../tests/coding-keys.ts) pass all 24 cases and that every starting implementation fails at least one. This requires macOS and Apple Command Line Tools.

Each [task](../tests/coding.ts) supplies a small JavaScript project with a broken or incomplete function, an example caller and a contract. Workers inspect these files in a read-only checkout and return a replacement function body. The eight hidden cases per task stay outside the checkout.

| Task                     | What the tests cover                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| Activity feed pagination | Team filtering, tied timestamps, deleted cursor rows and last-page boundaries             |
| CSV import               | Quoted delimiters, escaped quotes, embedded line breaks, empty fields and malformed input |
| Deployment dashboard     | Replayed and out-of-order webhooks, status conflicts, deletion and recreation             |

The runner compiles a small [JavaScriptCore grader](../tests/coding-grader.c) into a temporary directory. Each case runs in a fresh process with a two-second alarm, no application bindings and no Bun, file or networking APIs exposed to the function. The [checker](../tests/coding-check.js) freezes the input and its nested objects before calling the candidate in strict mode. Only the input reaches the candidate. The checker compares values, array shape and own properties directly against the expected result. The parent receives the outcome through the process exit code. This tests function behavior. It cannot assess broader repository edits, maintainability or test-writing skill.

The [first run](coding-benchmark.md) and [rerun after the completion tracking fix](coding-benchmark-rerun.md) used an earlier grader that compared JSON representations. It could accept a non-finite cursor as `null` or miss an added property on an array. The submitted functions were discarded. Replaying a historical run preserves its original scores.

**Only after authorizing 12 real ChatGPT turns**, run the following command. The coding suite runs separately from the original pilot.

```sh
bun --no-env-file tests/benchmark.ts --workers coding > coding-results.jsonl
```

Each task runs twice per approach in direct, routed, routed, direct order. The suite uses the same fixed profiles, retry rule and [Standard rates](subscription-pilot.md#how-to-reproduce-the-estimate) as the pilot. It makes no Decisions requests. The six routed turns each allow one stronger worker for unresolved complexity. Turn duration excludes grading. Only scores, timing, profile and usage measurements appear in the report.

To recalculate a saved run without using Codex, run `bun --no-env-file tests/benchmark.ts --replay coding < coding-results.jsonl`. Replay checks the order, task labels, profiles, counts and completeness of all 12 rows and recomputes the summary. It cannot verify the original execution from those rows alone.

Compare the per-task results before the aggregate. Overall savings use the ratio of mean estimated credits across all six turns per approach, including coordinator and retry usage. Any failed turn suppresses the savings percentage for that task and the suite. A partial run has no comparison. These fixed routes do not measure how often Decisions would choose Sol Medium or how much subscription quota was actually consumed.

[Back to reports](#choose-a-report) · [Codex hooks](https://learn.chatgpt.com/docs/hooks) · [Custom agents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
