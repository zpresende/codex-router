# <img src="docs/logo.svg" width="44" height="44" align="center" alt=""> Codex Router

[![Latest release](https://img.shields.io/github/v/release/zpresende/codex-router?color=22685f&label=release)](https://github.com/zpresende/codex-router/releases/latest)
[![CI on main](https://github.com/zpresende/codex-router/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/zpresende/codex-router/actions/workflows/ci.yml)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-385879)](#compatibility)
[![Install with Homebrew](https://img.shields.io/badge/install-Homebrew-895827)](#start)
[![MIT license](https://img.shields.io/github/license/zpresende/codex-router?color=66549b)](LICENSE)

**Let Codex choose the model and reasoning effort for each prompt.** Stay in one Codex CLI chat on macOS. Sol can handle a routine edit, then Astra can investigate a difficult bug. Your main chat delegates the task and checks the result.

**When to use it** · If you usually keep Astra High selected, automatic routing can reduce estimated credit use. In [two small benchmarks](#coding-benchmark) it used **12.3%** and **30.0%** fewer estimated Standard credits. Direct Astra High finished faster on every task. For quick replies, stick with direct execution or [pause routing](#how-do-i-turn-it-off).

[Offline demo](#try-the-offline-demo) · [See it in action](#routing-in-action) · [Live setup](#set-up-live-routing) · [Benchmark](#coding-benchmark) · [FAQ](#frequently-asked-questions) · [Roadmap](ROADMAP.md)

## Start

Try it offline without a key or a Git project. Live routing needs a ChatGPT plan and a separately billed Decisions API key. Installation leaves routing off.

For a fresh install on Apple Silicon or Intel, use the [Homebrew tap](https://github.com/zpresende/homebrew-tap). Already installed? [Update](docs/reference.md#update-the-cli) or [switch to Homebrew](docs/reference.md#homebrew).

```sh
brew install zpresende/tap/codex-router
codex-router demo
```

<details>
<summary>Install without Homebrew</summary>

This command downloads and runs the installer from the [latest GitHub release](https://github.com/zpresende/codex-router/releases/latest). The installer checks the binary's checksum and version before placing it at `~/.local/bin/codex-router`.

```sh
(installer=$(/usr/bin/curl -qfsSL --proto '=https' https://github.com/zpresende/codex-router/releases/latest/download/install.sh) && /bin/zsh -f -c "$installer")
```

If `~/.local/bin` is missing from PATH, the installer may offer to add it to `~/.zshrc` for future terminals. Whether you accept or skip, add it to your **current** zsh or bash terminal too.

```sh
export PATH="$PATH:$HOME/.local/bin"
```

[Inspect the installer or install offline](docs/reference.md#precompiled-macos-installer) · [Build from source](docs/reference.md#build-from-source)

</details>

### Try the offline demo

Choose **Mixed tasks** to see a chat switch between Sol and Astra. Press **Return** to step through turns or type **a** and press **Return** to replay the chat. [Explore the scenarios](docs/reference.md#offline-demo).

Run `codex-router` for the interactive menu or `codex-router playground` to compare profiles. Examples have fixed targets. Custom prompts stay local until you explicitly approve a live Decisions request in an enabled checkout.

## Routing in action

A simple wording change became a follow-up about counts, pluralization and compatibility. Decisions selected Sol Medium for the first turn and Sol High for the follow-up. Sol Low coordinated both.

![Upload labels replay. Sol Medium passed six checks in 32.30 seconds. Sol High passed twelve checks in 42.29 seconds.](docs/upload-demo.svg)

Replay **Upload labels** in the demo. These are paraphrased prompts from the [1.4.0 development benchmark](docs/mixed-benchmark.md). Both turns used live Decisions and real workers in a read-only project.

<details>
<summary>Watch Sol and Astra switch tasks in the original five-turn chat</summary>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/routing-demo.png">
  <img src="docs/routing-demo.gif" width="1200" alt="Sol Medium limits history, Astra Medium finds a cache bug, then Astra High fixes it and adds tests.">
</picture>

Three turns from the [0.1.0 recording](docs/real-world-validation.md) with paraphrased prompts. [View the static demo](docs/routing-demo.png).

</details>

## Compatibility

For live routing, use the **Codex CLI on macOS** in a trusted Git project. Sign in with ChatGPT, check that you have access to Sol and Astra, and enable hooks and custom subagents. Run `codex-router check` inside the project to check local prerequisites without reading keys. We tested on Apple Silicon with Codex CLI 0.179.0. [Check Intel and desktop support](docs/reference.md#compatibility).

## Set up live routing

- **Cost** — Codex uses your ChatGPT plan. [OpenAI Decisions](https://developers.openai.com/api/docs/guides/decisions) needs a separately billed API key. Each routed prompt makes one request, plus one for a retry. At 1,000 uncached input tokens each, 1,000 requests cost [about $0.10](docs/reference.md#costs-and-spending-limits).
- **Privacy** — [Decisions receives](docs/reference.md#what-decisions-receives) your prompt, including pasted text, applicable project notes and an optional follow-up hint. The router excludes chat transcripts, workspace files and native image attachments. Keep secrets out of prompts and notes.
- **Existing hooks** — [Matching hooks can run concurrently](docs/reference.md#existing-codex-hooks). If another hook must screen prompts before transmission, leave routing off.

Run setup **inside the Git project where you want routing**. It checks for conflicts before reading credentials. With Homebrew, run it even if your team already enabled routing so Codex can [find the CLI](docs/reference.md#homebrew).

```sh
codex-router setup
```

Keep a saved key or [create a restricted key](https://platform.openai.com/api-keys) in the API project with your credits. Choose **Restricted → Model capabilities → Decisions → Request** (`POST /v1/decisions`). Leave all other permissions at **None**. If available, set a small [monthly hard limit](docs/reference.md#costs-and-spending-limits). Paste the key only into the masked terminal prompt.

Setup has two steps in a new checkout. First choose a key, then decide whether to enable routing. Use **↑/↓** to select an option and **Return** to confirm. For a first try, choose the following options when prompted.

| Prompt          | Choose                   | What happens                                                                                                                                         |
| --------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Key scope       | **This project only**    | Saves the key in macOS Keychain for this checkout. Choose **Set as default** to reuse it across projects on this Mac.                                |
| Test your key   | **Skip test**            | Saves the key offline. Check [available credits](https://platform.openai.com/settings/organization/billing/credit-grants) before authorizing a test. |
| Enable routing? | **Enable Personal mode** | Keeps routing files local to this checkout. Choose **Enable Team mode** to [share them through Git](#what-changes-in-my-repository).                 |

**Routing stays off by default.** Pressing **Return** on **Leave routing off** keeps your key choice and skips hook installation. To enable Personal mode later, run `codex-router init --personal` at the project root. If Personal is unavailable, [check for conflicts](docs/reference.md#resolve-setup-conflicts).

### Verify your first routed prompt

Choose **Start verification** at the end of setup, or open the guide later in the same project.

```sh
codex-router verify
```

Press **Return** to finish offline. For a live check, fix blockers, review warnings and keep the guide open. [Follow the illustrated walkthrough](docs/reference.md#visual-walkthrough).

1. Open Codex in a second terminal in the same checkout. In `/hooks`, match the `UserPromptSubmit` file and command. Approve only if you trust them. Use `/new`, then `/model` to select **Sol Low**.
2. Check your API credits. Choose **Show prompt** in the guide and paste the line into Codex exactly once, without extra spaces or line breaks. Submitting uses your ChatGPT plan and can spend API credits.
3. The guide shows the selected profile automatically. Once Codex finishes, open `/subagents`. Confirm the result in the guide only if the completed worker matches the role, model and effort shown and returned **42**.

A correct answer alone doesn't confirm delegation. [Troubleshoot verification](docs/reference.md#verification-problems).

## Coding benchmark

Each benchmark compared six routed turns with the same six tasks run directly using Astra High. Both approaches passed every check. The table shows the change with routing relative to direct execution.

| Development checkout                                 | Estimated Standard credits | Extra time per turn | Checks per approach |
| ---------------------------------------------------- | -------------------------: | ------------------: | ------------------: |
| [1.4.0 · Mixed workloads](docs/mixed-benchmark.md)   |                30.0% fewer |              31.4 s |               51/51 |
| [1.2.0 · Coding sessions](docs/session-benchmark.md) |                12.3% fewer |              47.6 s |               73/73 |

**Mixed workloads** included label edits, CSV parsing, pagination and performance analysis. Three selections were live and three replayed matching profiles with real workers. The time estimate adds the matched Decisions latency to replays. **Coding sessions** used live Decisions for two three-turn chats. Sol High handled all six turns.

[Estimates](docs/subscription-pilot.md#how-to-reproduce-the-estimate) include coordination and worker usage. Decisions API costs are separate. These small read-only trials measure neither personal quota nor billing and cannot predict savings on your projects.

## Frequently asked questions

### What changes in my repository?

**Personal** leaves `AGENTS.md` untouched and keeps generated files out of normal Git staging. Teammates can keep working without installing the router.

**Team** adds instructions to `AGENTS.md` and creates changes for review. Everyone using the shared hook needs the CLI, API access and hook approval. Neither mode changes global Codex settings.

Preview the files with `codex-router init --personal --dry-run` or `codex-router init --team --dry-run`. In [linked worktrees](docs/reference.md#worktrees-and-branch-switches), check `/hooks` carefully. Codex may load hooks from the main checkout.

### What if routing fails?

If Decisions times out, refuses or returns an invalid choice, the hook blocks the prompt. Run `codex-router doctor` in the project for offline diagnostics. If routing is installed but no worker runs, try `codex-router verify`. [Find your symptom](docs/reference.md#troubleshooting).

### Can I see which workers ran?

For a specific task, open `/subagents` in Codex and check the worker, model, effort and result. For a checkout-wide view, run [`codex-router activity --watch`](docs/reference.md#watch-routing-activity) in another terminal. It shows recent prompt selections, Decisions latency and separate worker observations.

Recording is off by default. Run `codex-router` and choose **Configure tracking** in the project dashboard, or use `codex-router history on` for selections and optionally [`codex-router execution on`](docs/reference.md#worker-activity) for worker observations. Review the new hook in `/hooks` and start a fresh chat. In Team mode, review both changes before sharing them in Git.

### How much am I saving?

Run `codex-router stats --compare` to compare this checkout’s last seven days with the previous seven. It shows recorded activity and estimated Decisions costs. [Personal subscription savings are unknown](docs/usage-reporting.md). History has neither the coordinator and worker token counts nor a direct run of your tasks.

### How do I update?

For Homebrew, run `brew upgrade codex-router`. For standalone versions 1.2.0 and later, run `codex-router update`. [See all upgrade options](docs/reference.md#update-the-cli).

### How do I turn it off?

For a break, run `codex-router pause` in the project. The hook asks the main chat to handle new prompts directly and skips Decisions. Run `codex-router resume` to route again. The [pause applies only to this checkout](docs/reference.md#pause-and-resume-routing), even in Team mode.

To uninstall routing from the checkout, run `codex-router remove` at the project root. It keeps keys, history and edited or reused settings. You can [forget a key](docs/reference.md#forget-a-saved-key) separately.

To remove the CLI, follow the [uninstall guide](docs/reference.md#uninstall-the-cli). If you only tried the demo with Homebrew, you can run `brew uninstall codex-router` directly.

## Documentation

[Get help or report a problem](SUPPORT.md) · [Roadmap](ROADMAP.md)

- [Command reference](docs/reference.md) · [Key management](docs/reference.md#set-up-your-api-keys) · [Git and installation modes](docs/reference.md#git-and-installation-modes)
- [How routing works](docs/reference.md#what-happens-on-a-turn) · [Model and effort selection](docs/reference.md#routing-policy) · [Project settings and monitoring](docs/reference.md#project-settings-and-monitoring)
- [Offline tests](docs/evaluation.md#offline-checks) · [Benchmark results and replay](docs/evaluation.md) · [Live test sizes and requirements](docs/evaluation.md#live-run-sizes) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © 2026 zpresende
