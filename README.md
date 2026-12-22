# Codex Router

**Codex Router automatically picks a model and reasoning effort for each text prompt in OpenAI Codex on macOS.** A small edit can go to Sol and a tricky code review to Astra, all in the same chat.

OpenAI Decisions selects the worker. Your main chat delegates the task and checks the result. [Enable routing for just your checkout or share the setup with your team](#what-changes-in-my-repository) without changing your global Codex settings.

[Quick start](#start) · [Offline demo](#try-the-offline-demo) · [Compatibility](#compatibility) · [Benchmark](#coding-benchmark) · [How it works](#how-routing-works) · [Configuration](#project-settings-and-monitoring) · [Troubleshooting](#troubleshooting) · [Releases](https://github.com/zpresende/codex-router/releases/latest)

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

We compared direct Astra High with a fixed route through a Sol Low coordinator and a Sol Medium worker. Across three JavaScript tasks, the Sol pair used **28.2% fewer estimated Standard credits** and took **35.1 seconds longer per turn** on average.

| Approach                      | Estimated Standard credits per turn | Mean time | Checks passed |
| ----------------------------- | ----------------------------------: | --------: | ------------: |
| Direct · Astra High           |                                3.36 |   27.23 s |         48/48 |
| Routed · Sol Low → Sol Medium |                                2.41 |   62.36 s |         48/48 |

We tested pagination, CSV import and deployment status twice per approach. The 12 turns covered 24 distinct cases. The fixed route excludes Decisions latency and API charges.

The estimates apply [Standard rates](docs/subscription-pilot.md#how-to-reproduce-the-estimate) to reported token counts, including both coordinator and worker usage. We didn't measure billing or how long a ChatGPT subscription quota lasts with automatic routing.

[Results by task and limitations](docs/coding-benchmark-strict.md) · [Per-turn measurements](docs/coding-benchmark-strict.jsonl)

## Compatibility

Use a current **Codex CLI** and sign in with a ChatGPT account that has access to Sol and Astra. Routing requires a trusted Git project, an approved prompt submission hook and custom subagents. Only source builds require [Bun](https://bun.sh/).

| Environment                   | What we've verified                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Codex CLI on macOS            | Tested through the local app server in CLI 0.179.0. [All ten worker profiles ran](docs/delegation.md) and [five live prompts reached the selected workers](docs/real-world-validation.md). |
| Codex desktop app and T3 Code | End-to-end routing in these interfaces is unverified.                                                                                                                                      |
| Apple Silicon                 | Tested a fresh installation and an upgrade from 1.1.0 using the published 1.2.0 installer.                                                                                                 |
| Intel Mac                     | [Native binary available](docs/reference.md#precompiled-macos-installer). Architecture, signature and checksum verified. Execution on Intel hardware is unverified.                        |
| Linux and Windows             | No precompiled releases or verified installation instructions.                                                                                                                             |

### Before you install

- **Cost** — The main chat and workers use your ChatGPT subscription. You also need an [OpenAI API key](https://platform.openai.com/api-keys) for [Decisions](https://developers.openai.com/api/docs/guides/decisions). Each routed prompt makes one API request that can consume [API credits](https://platform.openai.com/settings/organization/billing/credit-grants). A retry adds one more request.
- **Privacy** — Decisions receives your prompt, including pasted text, plus any applicable notes and optional follow-up hint. The router excludes chat transcripts, workspace files and native image attachments from that request. Keep secrets out of prompts and notes.
- **Existing hooks** — Setup [checks your project hooks](docs/reference.md#existing-codex-hooks) before asking for a key. [Codex starts matching command hooks concurrently](https://learn.chatgpt.com/docs/hooks). If you rely on another hook to block sensitive prompts before they leave your machine, leave routing off.

## Start

### 1. Install the CLI

**First time?** Check [compatibility, costs and privacy](#compatibility). **Already installed?** [Update Codex Router](#update-codex-router) without removing routing from your projects.

For a new installation, run this command in Terminal. It downloads and runs the installer from the [latest GitHub release](https://github.com/zpresende/codex-router/releases/latest).

```sh
(installer=$(/usr/bin/curl -qfsSL --proto '=https' https://github.com/zpresende/codex-router/releases/latest/download/install.sh) && /bin/zsh -f -c "$installer")
```

The installer checks the native build's SHA-256 digest and version before installing it at `~/.local/bin/codex-router`. It leaves existing commands, credentials and projects alone. [Inspect or install offline](docs/reference.md#precompiled-macos-installer).

**If the installer says `~/.local/bin` is missing from PATH**, type `y` when prompted to add it to `~/.zshrc` for future terminals. Press **Return** to skip. Either way, run this once to use `codex-router` in your current zsh or bash terminal.

```sh
export PATH="$PATH:$HOME/.local/bin"
```

You can also run `~/.local/bin/codex-router setup` directly in your Git project. [More about PATH](docs/reference.md#using-codex-router-in-your-terminal).

**Prefer to [build from source](docs/reference.md#build-from-source)?** Download **Source code (zip)** from the [release assets](https://github.com/zpresende/codex-router/releases/latest), extract it and run `zsh scripts/setup.command` in the extracted folder with Bun 1.4.3 or compatible.

Check the installation with `codex-router --version`. If you're upgrading from a test build, [remove the old project installations first](CHANGELOG.md#upgrading-from-a-test-build).

### Try the offline demo

After installation, run this from any folder. You can try it before setting up an API key or choosing a Git project.

```sh
codex-router demo
```

Press **Return** to step through a [recorded five-turn chat](docs/real-world-validation.md). Or choose **3** and press **Return** to see Astra Medium find a cache bug. Press **Return** again to see Astra High fix it. Each turn shows the paraphrased prompt, verified worker, result and timing.

Use **↑/↓** to navigate, **a** to replay all five turns or **q** to quit. Confirm with **Return**. The demo uses no API credits or subscription turns and leaves your project unchanged.

<details>
<summary>Inspect a sample Decisions request offline</summary>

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

Setup checks your project first. If only one installation mode works, setup explains why and offers that mode alongside **Leave routing off**. If neither works, setup stops before accessing Keychain. Run `codex-router doctor` to see what needs attention.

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

### 3. Verify your first routed prompt

Once setup shows **Installed** or **Already installed**, run this in the same project.

```sh
codex-router verify
```

The guide checks the local installation and key source. **Finish offline** is the default. The guide never submits a prompt or starts a worker.

1. In Codex, open `/hooks`. Match the `UserPromptSubmit` file and command shown in the terminal. Approve only if you trust them. Start a fresh chat with **Sol Low**.
2. Check your [API credits](https://platform.openai.com/settings/organization/billing/credit-grants). Choose **Show prompt** and copy the entire line into Codex once. Submitting it uses your ChatGPT plan and sends the prompt and applicable project notes to Decisions.
3. After the reply, press **Return** in the terminal. The guide shows the profile selected for that prompt. Open the Codex subagent panel to compare the actual worker, model and effort. Check that the worker finished and returned **42**.

A correct answer alone doesn't establish that a worker ran. [See how verification works and troubleshoot missing results](docs/reference.md#verify-your-first-routed-prompt). History and worker tracking can stay off.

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

Already have `.codex/hooks.json`? **Personal** leaves it alone and uses a new local `.codex/config.toml`. If both files exist, only **Team** can add routing. Team appends a group to the existing JSON and removes just that group when you uninstall. [See how the files work together](docs/reference.md#existing-codex-hooks).

For **Team**, review `git status --short --untracked-files=all` and `git diff` before committing. Each person running the hook needs their own CLI, Decisions key and hook approval. For **Personal**, avoid force-adding the files or cleaning ignored files. [Read about safeguards and switching modes](docs/reference.md#git-and-installation-modes).

### Using Git worktrees

**Check `/hooks` in the linked worktree before sending prompts.** In offline tests, Codex CLI 0.179.0 loaded hooks from the main checkout and skipped hooks installed only in the linked worktree. Use a separate clone if you need independent hook discovery.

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

Run `codex-router history on` to record future selections. After a few prompts, try the interactive report.

```sh
codex-router stats --interactive --days 7
```

The overview shows how often Decisions selected Sol and Astra, average Decisions latency and estimated input cost. **Token coverage** tells you how many selections contributed to that estimate. Use **↑/↓** and **Return** to inspect profiles, recent selections or worker activity. Choose **Time range** to change the period, **Refresh** to pick up new records or **q** to exit.

For a single report, run `codex-router stats`. Run `codex-router history off` to stop recording and keep existing records.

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
| `codex-router demo`                                          | Replay a recorded chat offline without a key               |
| `codex-router setup --shared`                                | Manage the default key from any folder                     |
| `codex-router status`                                        | Check the project files and worker profiles                |
| `codex-router verify`                                        | Check your first routed prompt with guidance from the CLI  |
| `codex-router doctor`                                        | Diagnose local problems and identify the active key source |
| `printf '%s' 'Check the login form' \| codex-router preview` | Inspect the request locally with project settings          |
| `printf '%s' 'Check the login form' \| codex-router route`   | Make one live Decisions request without running a worker   |
| `codex-router history on` or `codex-router history off`      | Start or stop recording routing metrics in this project    |
| `codex-router execution on` or `codex-router execution off`  | Add or remove the optional worker activity hook            |
| `codex-router stats`                                         | Show selections and any observed worker activity           |
| `codex-router stats --interactive`                           | Explore profiles, recent selections and time ranges        |
| `codex-router remove`                                        | Remove routing from this project                           |
| `codex-router key remove`                                    | Forget a project key or the default key in Keychain        |
| `codex-router uninstall --dry-run`                           | Preview removal of the CLI and current project routing     |

## Troubleshooting

Start with `codex-router doctor` in your project. It checks the CLI, Git, routing files and settings, then tells you which key source is active. It never prints the key, changes your setup or spends API credits. [See the checks and JSON output](docs/reference.md#diagnose-routing).

| Symptom                              | What to check                                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `command not found: codex-router`    | Run `~/.local/bin/codex-router --version`, then [set PATH for your shell](docs/reference.md#using-codex-router-in-your-terminal).            |
| Setup didn't offer project routing   | Check your working directory. Run `codex-router setup /path/to/project` to target a specific Git project.                                    |
| Setup reports a project conflict     | Keep existing files intact. Run `codex-router doctor` and [review the recovery options](docs/reference.md#resolve-setup-conflicts).          |
| Setup saved a key but routing is off | Run `codex-router setup` again, keep your saved key and choose an available mode. Approve the hook in Codex.                                 |
| Status looks good but no worker runs | Run `codex-router verify` to check the hook, selection and worker separately.                                                                |
| The wrong key is active              | `DECISIONS_API_KEY` takes priority over the project key, then the default key. Unset the variable to manage Keychain entries.                |
| Routing stops after a file edit      | Run `codex-router status`. Check the [managed file safeguards](docs/reference.md#installation-checks-and-removal) before restoring anything. |

## Update Codex Router

See the [changelog](CHANGELOG.md) for release highlights and upgrade instructions.

**Using the standalone 1.1.0 release?** Follow the [one-time upgrade instructions](docs/reference.md#update-from-the-standalone-110-release). If you built from source, [keep your checkout or switch to the standalone CLI](docs/reference.md#update-the-cli).

Starting with **1.2.0**, run `codex-router update` from any folder to install the latest stable macOS release. To check for a newer version without installing it, use `codex-router update --check`. Updates leave your project files, Keychain entries and routing history alone.

## Remove routing

Run `codex-router remove` at the root of each project you want to disable. Removal preserves saved keys, local history and any settings you edited or reused. Personal mode removes its ignore file.

To reinstall, choose the same mode in `codex-router setup` or run `codex-router init --personal` or `codex-router init --team`. If the router finds previous settings, press Return to **reuse them**, or use the arrow keys to **start with defaults** or **cancel**. Starting fresh saves a private backup in this worktree's Git metadata and prints its path. Copy anything you want to keep before deleting a worktree. [Reinstalling from a script](docs/reference.md#reinstall-with-previous-settings)

### Forget a saved key

Run `codex-router key remove` and choose the project key or the default key. Review the scope and confirm. Removing the project key lets this checkout use the default key if available. Removing the default affects every project that relies on it. [Keychain removal](docs/reference.md#forget-a-saved-key) leaves `DECISIONS_API_KEY` and the key at OpenAI unchanged.

### Uninstall Codex Router

1. Run `codex-router remove` in **each other enabled checkout**, including linked worktrees. Run `codex-router key remove --project` there too if you want to forget that checkout's key. Other checkouts cannot be detected automatically.
2. In your last checkout, run `codex-router uninstall --dry-run` to preview the changes without accessing Keychain.
3. Run `codex-router uninstall`. Choose which keys to forget, review the plan and confirm. The defaults keep all keys and cancel at the final prompt.

Uninstall removes routing in the current checkout and the global binary or shortcut. You can also run it outside Git after disabling all projects. [See what stays on disk and how to finish cleanup](docs/reference.md#uninstall-the-cli).

## Development and evaluation

For an existing source checkout, follow the [build instructions](docs/reference.md#installation-options). Run `bun run check` for type checking, linting, formatting checks and offline tests. Run `bun --no-env-file tests/evaluate.ts --offline` to check case coverage without an API key.

Live evaluation requires authorization and a credit check. The pilot sends 4 requests, the continuity suite 8, the core suite 24 and the full suite up to 110. Separate worker trials use ChatGPT subscription capacity. The [coding benchmark](docs/evaluation.md#coding-benchmark) compares direct and routed execution on three JavaScript tasks. Check its 24 cases offline with `bun --no-env-file tests/benchmark.ts --offline coding`. See the [evaluation guide](docs/evaluation.md) for commands, methodology and limits.

The [automatic session benchmark](docs/evaluation.md#automatic-routing-across-development-sessions) compares two three-turn chats with direct Astra High. Verify its cumulative regression cases offline with `bun --no-env-file tests/sessions.ts --offline`. A live comparison requires separate approval for 12 subscription turns and six Decisions requests plus a credit check.

[Delegation checks](docs/delegation.md) · [Routing calibration](docs/final-calibration.md) · [Live development session](docs/real-world-validation.md) · [Worker trials](docs/worker-outcomes.md) · [Subscription pilot](docs/subscription-pilot.md)

## License

[MIT](LICENSE) © 2026 zpresende
