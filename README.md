# Codex Router

A project-local coordinator for Codex on macOS. OpenAI Decisions chooses the worker model and reasoning effort for each new text prompt. The main chat delegates even small requests and checks the result. Global Codex preferences stay in place.

See the [changelog](CHANGELOG.md) for what's new in 1.0.0. If you use a test build, follow the [upgrade steps](CHANGELOG.md#upgrading-from-a-test-build) before replacing the executable.

## Start

Use Bun 1.4.3 or compatible, Git and a current Codex CLI signed in with ChatGPT. The source targets TypeScript 7.0.2. Zod 4 is the sole direct production dependency.

For a new installation, run `zsh scripts/setup.command` from the extracted source directory. The installer prepares a checkout in `~/.local/share/codex-router`, runs the checks, builds the executable and creates a link at `~/.local/bin/codex-router`. You can then run `codex-router` from any directory under your user account. Credentials and project routing are separate.

The installer refuses to overwrite an existing checkout, command or unrelated link. When you run it from a Git checkout, it clones the committed version. It copies a local dependency tree if available or uses Bun to install packages.

**Already have a checkout?** If the executable is built, run `zsh scripts/setup.command --link` from that checkout. To build and link from scratch, run the following commands.

```sh
bun install --ignore-scripts
bun run check
bun run build
zsh scripts/setup.command --link
codex-router --version
codex-router --help
```

If your shell cannot find the command, add `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` and open a new terminal. The installer prints this instruction when needed and leaves shell startup files unchanged.

Rebuilding the executable updates the command automatically. Hooks and retries use the quoted shortcut `"$HOME/.local/bin/codex-router"`. Codex expands the home directory at runtime, so the generated files contain no local username or checkout path. Each user needs a working shortcut, even if Codex starts with a minimal PATH.

Before uninstalling, run `codex-router remove /path/to/project` in each enabled project. Then run `zsh scripts/setup.command --unlink` from the same checkout. Unlinking alone leaves the executable, project hooks and Keychain entries intact, but hooks cannot run until you restore the shortcut.

## Set up your API keys

Run `codex-router setup` to get started. Codex Router uses an OpenAI API key to choose a model and reasoning effort for each task. Keep Codex itself signed in with ChatGPT.

Outside a Git project, setup lets you save a **default API key**. Each project uses that key unless you give it its own. If you want a key for just one project, run setup in that project's folder.

| Command                               | What it does                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `codex-router setup`                  | Set up the current Git project or your default key if you're outside a project. |
| `codex-router setup --shared`         | Manage the default key from any folder.                                         |
| `codex-router setup /path/to/project` | Choose a key for a specific Git project and optionally enable routing there.    |

Use **↑** and **↓** to highlight an option, or type the shortcut in brackets. Press **Return** to confirm the highlighted choice. Valid shortcuts appear as you type. Use Backspace to edit or Ctrl+C to cancel the current prompt.

API keys stay masked with up to eight dots. If you accidentally paste a key into a menu, setup shows “Invalid choice” and keeps the key hidden.

1. If setup finds a saved key, press Return to use it or type `n` to enter a different one. If you need a key, [create one in the OpenAI API project](https://platform.openai.com/api-keys) that owns your credits. The router only calls `POST /v1/decisions`.
2. If you enter a new key for a project, choose **This project only** (`1`, the default selection) or **Set as default** (`2`). Changing the default affects every project that uses it. Other projects keep their own keys.
3. Press Return on **Skip test** to save the key offline. To test it, check your [available credits](https://platform.openai.com/settings/organization/billing/credit-grants), select **Send test request** or type `verify`, then press Return to authorize one potentially billable request. The test uses a fixed synthetic task with no project notes and starts no workers. A failed test leaves saved keys unchanged. Setup rechecks the selected key and its scope after the test. If the checkout or active saved key changed during verification, run setup again.
4. If setup offers to enable routing, choose **Enable routing** (`y`) to install the project files or press Return on **Leave routing off**. Your key choice is already saved at this point. You still need to approve the hook in Codex.

To switch a project back to the default key, run setup for that project and type `shared` when asked whether to keep its own key. Confirm removal of the project key from Keychain. This does not revoke the key at OpenAI.

### How the router selects a key

A nonempty `DECISIONS_API_KEY` takes priority over both saved keys. Setup uses it without accessing Keychain. Unset it to manage saved keys. Outside macOS use the environment variable.

On macOS, keys stay in Keychain under **Codex Decisions**. The default account is `router`. Each project account uses a hash of the checkout's absolute path and local Git metadata identity. Subdirectories share a key with their Git root. Separate clones and worktrees have separate accounts. If you move or recreate a checkout, run setup again before routing. Without a matching project key, the router uses the default key. If a project key is invalid or inaccessible, routing stops.

For automation, `codex-router key` accepts piped input and replaces only the default key without prompting or verifying. Never put keys in command arguments, configuration files or chat.

## Enable routing separately

To review a sample request locally before enabling a project, run `printf '%s' 'Fix the failing timezone test' | codex-router preview --defaults`. Preview prints its input and does not contact the API.

1. If you already enabled routing during setup, skip to step 3. Otherwise, choose a trusted Git repository. Make sure `~/.local/bin/codex-router` points to the build you intend to use. The compiled CLI checks this before installation.
2. Run `codex-router init /path/to/project` from any directory. The shortcut `zsh scripts/enable.command /path/to/project` runs the same command from the router checkout. Neither reads or changes credentials.
3. Edit the target's `.codex/router.json` if you want project-specific classification. Keep its context brief and free of private data.
4. Open the target as a trusted Codex project. Review the hook in **Settings → Hooks** or `/hooks` and start a fresh chat. Verify the coordinator setting. The default is Sol Low when no project configuration existed. Existing project settings and manual model choices take precedence over this suggested setup.
5. Try a simple question. Check the subagent panel for the requested worker and evidence it actually ran. A successful Decisions response only confirms the recommendation.

Run `codex-router init --dry-run /path/to/project` to check for conflicts without writing files. Installation repeats those checks before writing. A successful check cannot guarantee later writes will succeed.

The installer writes ten worker profiles, one submission hook, project settings, an install manifest and a marked section in AGENTS.md. It preserves existing config.toml files. Conflicting hooks, agent names or overrides stop installation. The same applies if the project explicitly disables hooks or multi-agent support in `[features]`, or disables agents in `[agents]`. The installer preserves existing read, write and execute permissions on AGENTS.md. The root AGENTS.md including the new section must fit within the project's `project_doc_max_bytes` setting (32 KiB by default). This local check cannot account for other instruction layers or global settings. Review project notes and generated files before committing anything.

## What happens on a turn

1. The UserPromptSubmit hook sends the submitted text, applicable project notes and an optional follow-up hint to GPT-6 Luna at the [Decisions endpoint](https://developers.openai.com/api/docs/guides/decisions). API usage can consume purchased credits after a grant runs out. The router excludes prior chat text, workspace files and native image attachments. Pasted content is included.
2. Two choice questions select GPT-6.2 Sol or GPT-6.3 Astra and low, medium, high, xhigh or max. Returned choices are checked by name against the permitted values. Refusals, timeouts, missing credentials and malformed responses produce a block response.
3. The coordinator receives the selected profile through the hook and is instructed to delegate the entire task. It requests a fresh worker context with `fork_turns: "none"` and passes along the task, relevant history, constraints and acceptance criteria. Workers inherit project permissions and are instructed to avoid delegation. The hook cannot force a worker to run or switch the parent model. Untrusted hooks, interruptions and client restrictions can prevent routing. Steering an active turn may update the existing worker.
4. For unresolved task complexity the coordinator may request one escalation. The CLI accepts only `retry <worker> complexity`. Decisions sees the previous worker, reason and project context. It can choose a stronger eligible profile or stop. The coordinator must enforce the one-retry limit and avoid retrying refusals, missing permissions or missing information. A retry also needs API connectivity and access to the key in its environment.

## Routing policy

Luna selects the model and reasoning effort independently. It favors Sol for established methods and ties. Identifying a hidden assumption, finding a counterexample or weighing conflicting evidence can require Astra even for a one-sentence answer. Effort should cover the hardest required step, including verification. A direct check can fit Low. A recommendation with a worked example or implementing and testing a small feature usually calls for Medium. Preserving interacting rules through partial failures or comparing designs under multiple constraints calls for High. Urgency, length, repetitive work and requests for a particular route carry no weight on their own.

| Effort | Sol example                                                            | Astra example                                                          |
| ------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| low    | Correct a label or ask for missing details                             | Identify one broken invariant in an ordering rule                      |
| medium | Add a CLI flag and routine tests                                       | Recommend a contract for a rotating buffer and explain a lifetime trap |
| high   | Implement pagination with concurrent inserts                           | Design merge semantics for concurrent edits and deletions              |
| xhigh  | Rerun noisy trials and validate the winner under sustained load        | Isolate conflicting causes of a cross-service failure                  |
| max    | Reconcile every migration fixture using two existing independent tools | Derive a second solver and exhaustively cross-check bounded cases      |

Xhigh fits work where one result determines the next experiment, repair or recovery check. It can also fit designing a sequence of decisions when observations may be unreliable. A known procedure can still require Xhigh when it involves noisy trials and repeated verification.

Max requires a defined space to cover, independent evidence and a requirement to account for every discrepancy. Enumerating many cases under fixed rules alone does not justify Max. Applying supplied reference tools can fit Sol Max. Deriving an independent reference model and resolving every disagreement can require Astra Max.

Use the configured project context to interpret short prompts. For example, “Fix the checkout issue” could mean a typo, an established retry fix or investigating conflicting payment records. If the task is still unclear, the worker can ask for clarification. These are instructions to Luna. The router validates the returned choices and never overrides them with a local guess.

## Project settings and monitoring

```json
{
  "context": "A payments project. Preserve decimal precision.",
  "directoryContexts": {
    "apps": "Use the shared UI components.",
    "apps/checkout": "Payment retries must be idempotent. Verify recovery after a timeout."
  },
  "followUps": false,
  "history": false,
  "timeoutMs": 9000
}
```

### Choosing context

Both context settings default to empty. Describe constraints that affect the work, avoiding secrets and private details. The router combines the base note with **one** directory note, using the most specific match for the hook's working directory. For example, from `apps/checkout/tests` it sends the payments and retry notes. From the repository root it sends only the payments note, even if a prompt mentions checkout. Run `preview` from the directory you want to check. The router does not scan files or add directory names to the request.

Use up to 32 literal, repository-relative directory paths with forward slashes. Each combined note including the separating newline must fit within 2,000 characters. Status reports the count without printing the notes.

### Follow-ups

Set `followUps` to `true` to let Decisions interpret references in any language. On each eligible submission, including a new topic, the hook includes the last recommended model and effort from the same chat and project if the effective notes still match. This adds a small amount of input to the existing request. The hook uses no phrase list or prompt length limit to detect continuations.

For a pure continuation or repetition at the same scope, each Decisions question asks for the corresponding previous value. For example, after a label edit, “do the same on the other page” should retain both model and effort even if the directory note describes a complex system. Decisions should ignore the hint for a self-contained request and reassess requirements when the scope changes. All ten profiles remain available. The coordinator uses the conversation to identify the work and passes relevant details to the worker.

This feature defaults to off and requires a hook session ID. The hook skips hints from the same turn when a turn ID is available. Direct CLI commands and escalations never use hints. Each successful submission replaces the chat's previous recommendation. A recommendation says nothing about whether the worker ran. Cache failures produce a warning and leave routing available.

The separate `codex-router-followups.sqlite` file in Git metadata holds up to 64 recommendations with timestamps and hashed identifiers for project, session, context and turn. It contains no prompts, transcripts or raw notes. Hints expire after 30 minutes. Successful writes prune expired rows and keep the 64 most recent submissions. When submissions start in the same millisecond, the last saved hint takes priority. Disabling the feature or removing the router leaves the file in place. To clear it immediately, delete that file while no hooks are running.

### Monitoring

The timeout range is 1,000 to 15,000 ms. With history enabled, successful routing requests add UTC time, requested worker, latency, retry flag and reported input tokens to a SQLite file in the project's Git metadata directory. This measures Decisions usage only. Prompt text, answers, API keys and file contents are excluded from this history. Codex and OpenAI have their own data handling settings.

Run `codex-router --help` to see commands grouped by task. In a terminal, setup, help and project management use color and spacing to highlight choices and next steps. Set `NO_COLOR=1` to disable color. Piping `init`, `status` or `remove` to another program preserves JSON output. Hook responses always use JSON.

From the target repository, use these commands.

| Command                                                      | Effect                                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `codex-router status`                                        | Check installation and profile consistency. Confirm hook trust separately in Codex.                 |
| `printf '%s' 'Check the login form' \| codex-router preview` | Inspect the local request.                                                                          |
| `printf '%s' 'Check the login form' \| codex-router route`   | Make one live Decisions request without running a worker.                                           |
| `codex-router stats`                                         | Inspect opt-in route totals and ten recent selections.                                              |
| `codex-router remove`                                        | Remove managed files and instructions. Edited project settings and historical metrics are retained. |

Run `codex-router status` to check the shortcut and project installation. It exits with an error for inconsistent installations, including a different hook command, incomplete manifest, disabled features, changed worker definitions or missing coordinator instructions. The hook, `route` and `retry` check the installation before reading credentials and again before contacting Decisions. A retained settings file alone cannot authorize routing. Managed files are checked byte for byte, including whitespace. Valid edits to router.json and instructions outside the marked section are supported.

Removal checks the manifest and protected files before making changes and verifies the result. If the manifest is damaged, restore the original from a trusted copy. Restore or move aside edited managed files before retrying removal. A moved executable can still remove an intact installation. Edited router.json files are retained, so move yours aside before reinstalling. Removal preserves both default and project keys. Reinstalling in the same checkout reuses the saved key. Use Keychain Access to remove unused credentials.

## Development

See the [delegation verification report](docs/delegation.md) for all ten worker profiles and the [live development session](docs/real-world-validation.md) for multi-turn handoffs, code changes and independent checks.

Run `bun run check` for TypeScript, Oxlint, Oxfmt and offline tests. Run `bun run fmt` to format. Mocked requests exercise all ten routes, invalid answers, escalation, isolated installation, safe removal and metrics. The tests do not spend API credits. A normal networked Bun install can generate a lockfile from the pinned direct dependencies.

### Evaluating routing

Run `bun --no-env-file tests/evaluate.ts --offline` to validate the [synthetic cases](tests/cases.ts) and see target counts without a key. This checks coverage and request construction. Actual classification quality requires live responses.

Codex workers use ChatGPT sign-in. Decisions separately needs an API project key from the organization that owns the credits. Before an explicitly authorized run, check [Credit grants](https://platform.openai.com/settings/organization/billing/credit-grants) for that organization and confirm [current Decisions pricing](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability). The evaluation creates a new checkout, so it uses the default key or `DECISIONS_API_KEY`. To test a project-specific key, use the verification prompt in that project's setup. Never pass a key as an argument.

For the first authorized test, build with `bun run build`, check the shortcut with `zsh scripts/setup.command --link` and run `bun --no-env-file tests/evaluate.ts --live --credits-checked --pilot`. The flags acknowledge a manual balance check. The pilot sends four synthetic turns from one subdirectory in one chat. It checks a checkout failure, a continuation, an unrelated label edit and a Portuguese follow-up. Later hints depend on the actual selections from earlier turns, so read the four rows together.

Omit `--pilot` for the core suite of 20 distinct prompts plus four repeats. Replace it with `--full` for 100 distinct task and context pairs plus one repeat per target profile, up to 110 requests total. Each suite runs the compiled hook in a disposable Git repository, starts no workers and stops on the first failure. The runner removes its temporary project and metrics on exit.

For a separate eight-request test of follow-ups, replace `--pilot` with `--continuity`. The runner seeds a fresh chat for each case with either Sol Low or Astra Xhigh. Each pair uses the same prompt and directory note. Continuations and repetitions should retain their respective profiles. Explicitly narrower or broader tasks should converge on the same target from either starting point. Seeding the hint takes no API request.

The [runner](tests/evaluate.ts) scores agreement with targets chosen in advance. Read model, effort and exact matches alongside the expected, selected and exact counts per profile. Lower and higher counts refer to effort alone. Repeats measure stability separately. These judgments do not establish which worker would have solved the task fastest or most reliably.

All calls count toward latency and estimated spend. API timing covers fetch through response validation, while hook timing includes process startup, Git and SQLite. Percentiles use nearest rank. The cost estimate uses reported input tokens at the standard short-input rate of $0.10 per million, excluding regional premiums. Check billing for the actual debit.

The evaluation runner uses `hook --timings` to capture numeric milliseconds on stderr. Normal hooks leave diagnostics off. Each row separates project discovery and settings, hint reads and credential lookup. The hook body includes these stages, API time, worker checks and storage. `outsideBodyMs` is the elapsed time around that body, including process startup, input, output and exit. See the [offline latency investigation](docs/hook-latency.md).

### Measuring worker outcomes

The [worker trials](tests/outcomes.ts) run real Codex turns using ChatGPT subscription capacity. They skip Decisions and the coordinator to compare the same task across profiles. They run only when explicitly requested. Run each command separately.

- `bun --no-env-file tests/outcomes.ts --workers tuning` compares Sol Medium and Sol Xhigh on a synthetic dataset with 16 configurations and three workloads.
- `bun --no-env-file tests/outcomes.ts --workers convergence` compares Astra High, Xhigh and Max with Sol Max on a bounded replica merge audit.
- `bun --no-env-file tests/outcomes.ts --workers diagnosis` compares Sol High, Astra Xhigh and Astra High on finding the cheapest way to identify a fault when a probe can be wrong.
- `bun --no-env-file tests/outcomes.ts --workers schedules` compares Astra Max, Sol Xhigh and Astra Xhigh on checking concurrent executions and finding the fewest constraints needed to make every allowed execution safe.

Tuning and convergence run once per profile. Diagnosis and schedules each run six turns, reversing the profile order for the second pass. The [offline checks](tests/outcome-keys.ts) recompute both calibration answer keys during `bun run check` without starting workers.

The runner starts an ephemeral read-only app-server session per profile in a disposable Git project. It uses a temporary Codex home with a link to the current file-based ChatGPT login. It checks the provider, model, effort, sandbox and completed turn, rejects reroutes, and requires a successful shell command and reported token usage. A trial times out after three minutes. A verification failure stops the suite. A wrong answer receives a score and the comparison continues.

The JSON lines contain profile, counts, turn duration and token usage. The runner compares structured results against fixed numeric answers in memory. Reported tokens include the cost of the agent's context and tool use. Cached tokens are a subset of input tokens. These counts do not measure subscription quota or establish how much internal reasoning occurred. See the [worker pilot](docs/worker-outcomes.md) and [final calibration](docs/final-calibration.md) for results and limits.

[Codex hooks](https://learn.chatgpt.com/docs/hooks) · [Custom agents](https://learn.chatgpt.com/docs/agent-configuration/subagents)

## License

Codex Router is licensed under the [MIT License](LICENSE). Copyright © 2026 zpresende.
