# Codex Router

**Codex Router picks a model and reasoning effort for each prompt.** Stay in one chat while Codex delegates the work and checks the result. Enable routing per Git project on macOS and keep your global Codex settings.

[Quick start](#start) · [Benchmark](#coding-benchmark) · [Releases](https://github.com/zpresende/codex-router/releases/latest) · [Configuration](#project-settings-and-monitoring) · [Troubleshooting](#troubleshooting) · [Changelog](CHANGELOG.md)

## Routing in action

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/routing-demo.png">
  <img src="docs/routing-demo.gif" width="1200" alt="In one chat, Sol Medium limits the history list, Astra Medium finds a cache bug, and Astra High fixes it and adds five passing tests.">
</picture>

This animated replay uses paraphrased prompts from a [five-turn development session](docs/real-world-validation.md) with Codex Router 0.1.0. We verified which workers ran and checked their results. The routing hook took a median of **592 ms** across all five turns, excluding worker execution.

<details>
<summary>Read the three tasks and results</summary>

| Task                                       | Worker that ran    | Result                                                              |
| ------------------------------------------ | ------------------ | ------------------------------------------------------------------- |
| Limit the number of recent history entries | **Sol** · Medium   | Limited the list and kept all 53 records in the totals              |
| Review the cache for simultaneous writes   | **Astra** · Medium | Found that equal timestamps could cause the newest entry to be lost |
| Fix the bug and add regression tests       | **Astra** · High   | Fixed the tie-breaker and passed five tests with 77 assertions      |

[View the static demo](docs/routing-demo.png)

</details>

## Coding benchmark

Across three JavaScript tasks, routing used **28.2% fewer estimated Standard credits** and took **35.1 seconds longer per turn** on average. Both approaches passed every check.

| Approach                      | Estimated Standard credits per turn | Mean time | Checks passed |
| ----------------------------- | ----------------------------------: | --------: | ------------: |
| Direct · Astra High           |                                3.36 |   27.23 s |         48/48 |
| Routed · Sol Low → Sol Medium |                                2.41 |   62.36 s |         48/48 |

We tested pagination, CSV import and deployment status twice per approach. The 12 turns covered 24 distinct cases. We fixed the route in advance, so the comparison excludes Decisions latency and API charges.

The estimates apply [Standard rates](docs/subscription-pilot.md#how-to-reproduce-the-estimate) to reported token counts, including both the Sol Low coordinator and the Sol Medium worker. We didn't measure actual subscription quota or billing.

[Results by task and limitations](docs/coding-benchmark-strict.md) · [Per-turn measurements](docs/coding-benchmark-strict.jsonl)

## Before you install

- **Requirements** — Use macOS on Apple Silicon or Intel, Git and a current Codex CLI. Sign in to Codex with ChatGPT and enable hooks and subagents. Only source builds require [Bun](https://bun.sh/).
- **Cost** — The main chat and workers use your ChatGPT subscription. You also need an [OpenAI API key](https://platform.openai.com/api-keys) for [Decisions](https://developers.openai.com/api/docs/guides/decisions). Each routed prompt makes one API request that can consume [API credits](https://platform.openai.com/settings/organization/billing/credit-grants). A retry adds one more request.
- **Privacy** — Decisions receives your prompt, including pasted text, plus any applicable notes and optional follow-up hint. The router excludes chat transcripts, workspace files and native image attachments from that request. Keep secrets out of prompts and notes.

## Start

### 1. Install the CLI

**Already installed?** [Update Codex Router](#update-codex-router) without removing routing from your projects.

For a new installation, run this command in Terminal. It downloads and runs the installer from the [latest GitHub release](https://github.com/zpresende/codex-router/releases/latest).

```sh
(installer=$(/usr/bin/curl -qfsSL --proto '=https' https://github.com/zpresende/codex-router/releases/latest/download/install.sh) && /bin/zsh -f -c "$installer")
```

The installer selects the native build, checks its SHA-256 digest and version, and installs it at `~/.local/bin/codex-router`. It leaves existing commands, shell startup files, credentials and projects alone. [Inspect or install offline](docs/reference.md#precompiled-macos-installer).

**Prefer to [build from source](docs/reference.md#build-from-source)?** Download **Source code (zip)** from the [release assets](https://github.com/zpresende/codex-router/releases/latest), extract it and run `zsh scripts/setup.command` in the extracted folder with Bun 1.4.3 or compatible.

Check the installation with `codex-router --version`. If the installer prints a PATH instruction, follow it and open a new terminal or use `~/.local/bin/codex-router` directly. If you're upgrading from a test build, [remove the old project installations first](CHANGELOG.md#upgrading-from-a-test-build).

<details>
<summary>Try it offline without an API key</summary>

```sh
printf '%s' 'Fix the failing timezone test' | codex-router preview --defaults
```

This prints the request that would go to Decisions, including your input. Use sample text. Preview makes no API call and returns no model recommendation.

</details>

### 2. Choose a project and a key

Open a terminal in the **Git project where you want routing**. For a shared repository, first [review the files setup will change](#what-changes-in-my-repository).

```sh
codex-router setup
```

If setup finds a saved key, press **Return** to keep it or choose **Enter a new key**. To create a dedicated key for personal use, follow these steps.

1. Open [OpenAI API keys](https://platform.openai.com/api-keys), select the organization and API project with your credits, and click **Create new secret key**. Choose **You** as the owner and name it `Codex Router`.
2. Under **Permissions**, select **Restricted**. Expand **Model capabilities** and set **Decisions** to **Request** (`POST /v1/decisions`). Leave every other permission at **None**, including **Responses** and **List models**.
3. If available, choose **Monthly spend limit → Set hard limit**. For a personal trial, consider **$1 per month** if the dashboard accepts it. Enforcement can lag. [See the cost example](docs/reference.md#costs-and-spending-limits).
4. Click **Create secret key** and paste it into the masked terminal prompt. Keep keys out of chat, files and command arguments.

Use **↑** and **↓** to select an option and **Return** to confirm.

| Setup asks                | What to choose                                                                                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where to save a new key   | **This project only** keeps it specific to this checkout. **Set as default** lets other projects use it. Both use macOS Keychain.                                                                             |
| Whether to test the key   | **Skip test** saves it offline. Check your [credits](https://platform.openai.com/settings/organization/billing/credit-grants) before choosing **Send test request** for one potentially billable sample task. |
| Whether to enable routing | Choose **Personal** to keep routing local or **Team** to prepare changes for review. **Leave routing off** is the default.                                                                                    |

Setup ends with a summary of the key source, key test and routing status. If you leave routing off, the summary shows how to enable it later. Running setup again checks an existing installation and leaves its files alone.

Setup outside Git only manages the default key. Key scope and installation mode are independent. You can use a default key with Personal routing or a project key with Team routing.

**What might it cost?** At the [standard Decisions rate](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability), 1,000 requests averaging 1,000 uncached input tokens each cost about **$0.10**. Longer prompts and project notes increase input. Check [API usage](https://platform.openai.com/usage) after your first few sessions.

### 3. Approve the hook and try a prompt

After installing routing, look for **Installed** or **Already installed** and ten workers in the setup summary. You can run `codex-router doctor` for an offline check or `codex-router status` to see the project settings again.

```text
Mode              Personal · Local to this checkout
Settings          "/path/to/project/.git/codex-router-settings.json"
Workers           10
Route updates     On
History           Off
Execution hook    Off
Follow-ups        Off
Project note      Off
Directory notes   0

✓  Routing is installed.
→  Check /hooks in Codex
→  Use codex-router history on to record local metrics.
```

1. Open the project in Codex. If you trust it, review and approve the hook under **Settings → Hooks** or `/hooks`.
2. Start a fresh chat. Check that the main chat uses **Sol Low**. Existing project settings and manual model choices take precedence.
3. Try a simple request such as “Which command runs the tests in this repository?” This sends a live Decisions request.
4. The coordinator is asked to mention the selected profile, such as **Sol Low**, in its first progress update. Open the subagent panel to confirm which model and effort actually ran and what it completed.

## What changes in my repository?

**Working in a shared repository by yourself? Choose Personal.** Your teammates can keep using the repository without installing Codex Router. If you already have a key, run these commands at the repository root to preview the files and then enable routing.

```sh
codex-router init --personal --dry-run
codex-router init --personal
codex-router status
```

| Mode     | Command                                           | What Git sees                                                                                                                 |
| -------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Personal | `codex-router init --personal`                    | Leaves `AGENTS.md` untouched. A local `.codex/.gitignore` keeps the generated files out of normal `git status` and `git add`. |
| Team     | `codex-router init --team` or `codex-router init` | Adds a marked section to `AGENTS.md` and creates project files for review. Status warns if Git ignores any of them.           |

Both modes add ten worker profiles, a hook and a manifest under `.codex/`. They preserve existing `.codex/config.toml` files. Neither stages nor commits anything. Add `--dry-run` to either command for a file list and conflict check.

For **Team**, review `git status --short --untracked-files=all` and `git diff` before committing. Each person running the hook needs their own CLI, Decisions key and hook approval. For **Personal**, avoid force-adding the files or cleaning ignored files. [Read about safeguards and switching modes](docs/reference.md#git-and-installation-modes).

### Using Git worktrees

Run `codex-router init --personal` at the root of each worktree where you want routing. Personal settings live in that worktree's Git metadata and survive branch switches. Team settings live in `.codex/router.json` and follow the branch. A worktree that already contains a committed Team installation needs no new installation.

Each worktree has separate history, follow-up hints and project key selection. You can share the default key. Run `codex-router status` in the worktree to see its active settings path. [Learn how to switch branches safely](docs/reference.md#worktrees-and-branch-switches).

## How routing works

```text
Your prompt
    ↓
GPT-6 Luna chooses a model and reasoning effort
    ↓
The main chat delegates to one of 10 workers
    ↓
The worker executes the task
    ↓
The main chat checks the result and replies
```

In a single request, Luna chooses between GPT-6.2 Sol and GPT-6.3 Astra and independently selects Low, Medium, High, Xhigh or Max effort. A straightforward task can still need substantial verification. A short question can require Astra to uncover a hidden assumption.

If the task proves too complex, the main chat can request one stronger worker. Its instructions prohibit retries after a refusal or when information or permission is missing. See the [routing policy and examples](docs/reference.md#routing-policy).

If Decisions times out, refuses or returns an invalid choice, the hook blocks the prompt and reports the problem. It never silently picks another worker.

## Project settings and monitoring

Edit the file shown under **Settings** by `codex-router status`. For example, a checkout team could use the following settings.

```json
{
  "context": "Preserve decimal precision in payment calculations.",
  "directoryContexts": {
    "apps/checkout": "Payment retries must be idempotent."
  },
  "followUps": false,
  "showRoute": true,
  "history": false,
  "timeoutMs": 9000
}
```

- **Context** starts empty. Decisions receives the project note and the most specific directory note matching your working directory. Use `preview` to check what will be sent.
- **Follow-ups** can reuse the previous model and effort as a hint for 30 minutes in the same chat with matching notes.
- **Route updates** are on by default. Set `showRoute` to `false` to skip the selection announcement.
- **History** is off by default. It records local routing metrics without prompts, answers or keys.

### Review routing usage

Run `codex-router history on` to start recording future selections. After a few prompts, run `codex-router stats --days 7` to see which profiles were selected, how long Decisions took and the estimated cost of reported input tokens. Run `codex-router history off` to stop recording and keep existing records.

Both history commands edit the active settings file. In Team mode, committing that change shares the setting. The records stay in your checkout. The report cannot measure ChatGPT subscription savings. [Read the report guide](docs/reference.md#monitoring).

### See which workers ran

Selections show what Decisions recommended. To also see which worker roles completed model requests, enable the optional execution hook in an installed project.

```sh
codex-router history on
codex-router execution on
```

Review the changed hooks in Codex under `/hooks`, then start a fresh chat. After a routed prompt, run `codex-router stats`. **Worker activity** shows the worker role alongside the model Codex reported. Effort is the role's preset. Check the subagent panel for actual effort and task results.

Tracking stays off by default. In Team mode, review the hook and manifest changes before sharing. Run `codex-router execution off` to remove the observer and keep previous records. [How worker activity is counted](docs/reference.md#worker-activity)

[Settings and storage](docs/reference.md#project-settings-and-monitoring) · [API key management](docs/reference.md#set-up-your-api-keys) · [Installation options](docs/reference.md#installation-options)

## Common commands

Run these in the target project. Use `codex-router --help` for the full list.

| Command                                                      | Purpose                                                    |
| ------------------------------------------------------------ | ---------------------------------------------------------- |
| `codex-router setup --shared`                                | Manage the default key from any folder                     |
| `codex-router status`                                        | Check the project files and worker profiles                |
| `codex-router doctor`                                        | Diagnose local problems and identify the active key source |
| `printf '%s' 'Check the login form' \| codex-router preview` | Inspect the request locally with project settings          |
| `printf '%s' 'Check the login form' \| codex-router route`   | Make one live Decisions request without running a worker   |
| `codex-router history on` or `codex-router history off`      | Start or stop recording routing metrics in this project    |
| `codex-router execution on` or `codex-router execution off`  | Add or remove the optional worker activity hook            |
| `codex-router stats`                                         | Show selections and any observed worker activity           |
| `codex-router remove`                                        | Remove routing from this project                           |

## Troubleshooting

Start with `codex-router doctor` in your project. It checks the CLI, Git, routing files and settings, then tells you which key source is active. It never prints the key, changes your setup or spends API credits. [See the checks and JSON output](docs/reference.md#diagnose-routing).

| Symptom                              | What to check                                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `command not found: codex-router`    | Add `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` and open a new terminal.                                                            |
| Setup didn't offer project routing   | Check your working directory. Run `codex-router setup /path/to/project` to target a specific Git project.                                    |
| Setup saved a key but routing is off | Run `codex-router init --personal` for local use or `codex-router init --team` for sharing. Approve the hook in Codex.                       |
| Status looks good but no worker runs | Check project trust, hook approval and subagent support. Start a fresh chat.                                                                 |
| The wrong key is active              | `DECISIONS_API_KEY` takes priority over the project key, then the default key. Unset the variable to manage Keychain entries.                |
| Routing stops after a file edit      | Run `codex-router status`. Check the [managed file safeguards](docs/reference.md#installation-checks-and-removal) before restoring anything. |

## Update Codex Router

**Using the standalone 1.1.0 release?** Follow the [one-time upgrade instructions](docs/reference.md#update-from-the-standalone-110-release). If you built from source, [keep your checkout or switch to the standalone CLI](docs/reference.md#update-the-cli).

Starting with **1.2.0**, run `codex-router update` from any folder to install the latest stable macOS release. To check for a newer version without installing it, use `codex-router update --check`. Updates leave your project files, Keychain entries and routing history alone.

## Remove routing

Run `codex-router remove` at the root of each project you want to disable. Removal preserves saved keys, local history and any settings you edited or reused. Personal mode removes its ignore file.

To reinstall, choose the same mode in `codex-router setup` or run `codex-router init --personal` or `codex-router init --team`. If the router finds previous settings, press Return to **reuse them**, or use the arrow keys to **start with defaults** or **cancel**. Starting fresh saves a private backup in this worktree's Git metadata and prints its path. Copy anything you want to keep before deleting a worktree. [Reinstalling from a script](docs/reference.md#reinstall-with-previous-settings)

After removing routing from **all** projects, remove the CLI according to how you installed it.

- **Precompiled binary** — Check `ls -l ~/.local/bin/codex-router` and remove the standalone file with `rm -i ~/.local/bin/codex-router`.
- **Source installation** — Run `zsh "$HOME/.local/share/codex-router/scripts/setup.command" --unlink`. For a development checkout, run its own `scripts/setup.command --unlink`. Unlinking leaves the checkout and keys in place.

## Development and evaluation

For an existing source checkout, follow the [build instructions](docs/reference.md#installation-options). Run `bun run check` for type checking, linting, formatting checks and offline tests. Run `bun --no-env-file tests/evaluate.ts --offline` to check case coverage without an API key.

Live evaluation requires authorization and a credit check. The pilot sends 4 requests, the continuity suite 8, the core suite 24 and the full suite up to 110. Separate worker trials use ChatGPT subscription capacity. The [coding benchmark](docs/evaluation.md#coding-benchmark) compares direct and routed execution on three JavaScript tasks. Check its 24 cases offline with `bun --no-env-file tests/benchmark.ts --offline coding`. See the [evaluation guide](docs/evaluation.md) for commands, methodology and limits.

[Delegation checks](docs/delegation.md) · [Routing calibration](docs/final-calibration.md) · [Live development session](docs/real-world-validation.md) · [Worker trials](docs/worker-outcomes.md) · [Subscription pilot](docs/subscription-pilot.md)

## License

[MIT](LICENSE) © 2026 zpresende
