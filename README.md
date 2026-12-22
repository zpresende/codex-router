# <img src="docs/logo.svg" width="44" height="44" align="center" alt=""> Codex Router

[![Latest release](https://img.shields.io/github/v/release/zpresende/codex-router?color=22685f&label=release)](https://github.com/zpresende/codex-router/releases/latest)
[![CI on main](https://github.com/zpresende/codex-router/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/zpresende/codex-router/actions/workflows/ci.yml)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-385879)](#compatibility)
[![Install with Homebrew](https://img.shields.io/badge/install-Homebrew-895827)](#start)
[![MIT license](https://img.shields.io/github/license/zpresende/codex-router?color=66549b)](LICENSE)

**Go from a quick edit to a code review in the same chat.** Codex Router automatically chooses Sol or Astra and sets the reasoning effort for each text prompt in the Codex CLI on macOS.

[Offline demo](#try-the-offline-demo) · [See it in action](#routing-in-action) · [Live setup](#set-up-live-routing) · [Benchmark](#coding-benchmark) · [FAQ](#frequently-asked-questions) · [Roadmap](ROADMAP.md)

## Start

For a fresh install on Apple Silicon or Intel, use the [Homebrew tap](https://github.com/zpresende/homebrew-tap). Already installed? [Update](docs/reference.md#update-the-cli) or [switch to Homebrew](docs/reference.md#homebrew).

```sh
brew install zpresende/tap/codex-router
codex-router --version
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

Run this anywhere without an API key, Codex login or Git project. The demo makes no requests and changes no files.

```sh
codex-router demo
```

Select **Mixed tasks** with **↑/↓** and press **Return**. Step through five prompts with **Return**, or type **a** and press **Return** to replay the whole chat. [Explore all five scenarios](docs/reference.md#offline-demo).

Want to try your own prompt? Run `codex-router playground` to edit examples and explore profiles offline. In an enabled checkout, you can also [compare your pick with Decisions](docs/reference.md#routing-playground) without running a worker. Each live request requires confirmation and can spend API credits.

[Live routing](#compatibility) uses your ChatGPT plan and a separately billed OpenAI Decisions API key. Installing the CLI leaves routing off.

## Routing in action

Your main chat delegates each task to the selected worker and checks the result. In this [recorded session](docs/real-world-validation.md), Sol handled a small edit. Astra then found and fixed a cache bug.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/routing-demo.png">
  <img src="docs/routing-demo.gif" width="1200" alt="In one chat, Sol Medium limits the history list, Astra Medium finds a cache bug, and Astra High fixes it and adds five passing tests.">
</picture>

Three turns from a five-turn chat with Codex Router 0.1.0. We paraphrased the prompts and verified the workers and results. [View the static demo](docs/routing-demo.png).

In a [separate six-turn benchmark](#coding-benchmark), routing used **12.3% fewer estimated Standard credits** than direct Astra High and took **47.6 seconds longer per turn** on average. Both passed all 73 checks.

## Compatibility

For live routing, use the **Codex CLI on macOS** in a trusted Git project. Sign in with ChatGPT, check that you have access to Sol and Astra, and enable hooks and custom subagents. We tested on Apple Silicon with Codex CLI 0.179.0. [Check Intel and desktop support](docs/reference.md#compatibility).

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

When setup shows **Installed** or **Already installed**, run the guide in the same project.

```sh
codex-router verify
```

Press **Return** to finish offline. For a live check, fix blockers, review warnings and keep the guide open. [Follow the illustrated walkthrough](docs/reference.md#visual-walkthrough).

1. Open Codex in a second terminal in the same checkout. In `/hooks`, match the `UserPromptSubmit` file and command. Approve only if you trust them. Use `/new`, then `/model` to select **Sol Low**.
2. Check your API credits. Choose **Show prompt** in the guide and paste the line into Codex exactly once, without extra spaces or line breaks. Submitting uses your ChatGPT plan and can spend API credits.
3. The guide shows the selected profile automatically. Once Codex finishes, open `/subagents`. Confirm the result in the guide only if the completed worker matches the role, model and effort shown and returned **42**.

A correct answer alone doesn't confirm delegation. [Troubleshoot verification](docs/reference.md#verification-problems).

## Coding benchmark

We ran two three-turn chats on the 1.2.0 development checkout, each once with direct Astra High and once with automatic routing. The tasks covered activity feed pagination and duplicate deployment events. We tested the returned functions in read-only projects, repeating earlier checks after each follow-up.

| Approach                       | Estimated Standard credits per turn | Mean time per turn | Checks passed |
| ------------------------------ | ----------------------------------: | -----------------: | ------------: |
| Direct · Astra High            |                               1.971 |            21.04 s |         73/73 |
| Automatic · Sol Low → Sol High |                               1.729 |            68.68 s |         73/73 |

Sol Low coordinated all six routed turns. We verified that Decisions selected Sol High and that Sol High ran on every turn. Routing used fewer estimated credits on four prompts. Direct Astra High finished faster on all six.

The [credit estimates](docs/subscription-pilot.md#how-to-reproduce-the-estimate) include coordinator and worker usage. The separate API cost estimate was **$0.000473** for six Decisions requests. We didn't measure billing or subscription quota. Two chats with one worker profile can't predict savings on your projects.

[Session results and limitations](docs/session-benchmark.md) · [Per-turn measurements](docs/session-benchmark.jsonl) · [Separate fixed-route benchmark](docs/coding-benchmark-strict.md)

## Frequently asked questions

### What changes in my repository?

**Personal** leaves `AGENTS.md` untouched and keeps generated files out of normal Git staging. Teammates can keep working without installing the router.

**Team** adds instructions to `AGENTS.md` and creates changes for review. Everyone using the shared hook needs the CLI, API access and hook approval. Neither mode changes global Codex settings.

Preview the files with `codex-router init --personal --dry-run` or `codex-router init --team --dry-run`. In [linked worktrees](docs/reference.md#worktrees-and-branch-switches), check `/hooks` carefully. Codex may load hooks from the main checkout.

### What if routing fails?

If Decisions times out, refuses or returns an invalid choice, the hook blocks the prompt. Run `codex-router doctor` in the project for offline diagnostics. If routing is installed but no worker runs, try `codex-router verify`. [Find your symptom](docs/reference.md#troubleshooting).

### Can I see which workers ran?

For a specific task, open `/subagents` in Codex and check the worker, model, effort and result. For a checkout-wide view, run [`codex-router activity --watch`](docs/reference.md#watch-routing-activity) in another terminal. It shows recent prompt selections, Decisions latency and separate worker observations.

Recording is off by default. Use `codex-router history on` for selections and optionally [`codex-router execution on`](docs/reference.md#worker-activity) for worker observations. Review the new hook in `/hooks` and start a fresh chat. In Team mode, review both changes before sharing them in Git.

### How much am I saving?

Run `codex-router stats --compare` to compare this checkout’s last seven days with the previous seven. It shows recorded activity and estimated Decisions costs. [Personal subscription savings are unknown](docs/usage-reporting.md). History has neither the coordinator and worker token counts nor a direct run of your tasks.

### How do I update?

For Homebrew, run `brew upgrade codex-router`. For standalone versions 1.2.0 and later, run `codex-router update`. [See all upgrade options](docs/reference.md#update-the-cli).

### How do I turn it off?

For a break, run `codex-router pause` in the project. The hook asks the main chat to handle new prompts directly and skips Decisions. Run `codex-router resume` to route again. The [pause applies only to this checkout](docs/reference.md#pause-and-resume-routing), even in Team mode.

To uninstall routing from the checkout, run `codex-router remove` at the project root. It keeps keys, history and edited or reused settings. You can [forget a key](docs/reference.md#forget-a-saved-key) separately.

To remove the CLI, follow the [uninstall guide](docs/reference.md#uninstall-the-cli). If you only tried the demo with Homebrew, you can run `brew uninstall codex-router` directly.

## Documentation

- [Command reference](docs/reference.md) · [Key management](docs/reference.md#set-up-your-api-keys) · [Git and installation modes](docs/reference.md#git-and-installation-modes)
- [How routing works](docs/reference.md#what-happens-on-a-turn) · [Model and effort selection](docs/reference.md#routing-policy) · [Project settings and monitoring](docs/reference.md#project-settings-and-monitoring)
- [Offline tests](docs/evaluation.md#offline-checks) · [Benchmark results and replay](docs/evaluation.md) · [Live test sizes and requirements](docs/evaluation.md#live-run-sizes) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © 2026 zpresende
