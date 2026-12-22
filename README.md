# Codex Router

**Go from a small edit to an in-depth code review in one Codex chat without switching models by hand.** On macOS, Codex Router uses OpenAI Decisions to pick a model (Sol or Astra) and reasoning effort for each text prompt in the Codex CLI. Your main chat delegates the task to that worker and checks the result.

In [two short coding sessions](#coding-benchmark), automatic routing used **12.3% fewer estimated Standard credits** than direct Astra High and took **47.6 seconds longer per turn** on average. Both approaches passed all 73 checks. If you prioritize fast replies or prefer to choose the model yourself, use Codex directly.

[Quick start](#start) · [Offline demo](#try-the-offline-demo) · [Compatibility](#compatibility) · [FAQ](#frequently-asked-questions) · [Documentation](#documentation) · [Releases](https://github.com/zpresende/codex-router/releases/latest)

## Routing in action

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/routing-demo.png">
  <img src="docs/routing-demo.gif" width="1200" alt="In one chat, Sol Medium limits the history list, Astra Medium finds a cache bug, and Astra High fixes it and adds five passing tests.">
</picture>

This replay shows three tasks from a [five-turn chat](docs/real-world-validation.md) with Codex Router 0.1.0. We paraphrased the prompts and verified the workers and results. [View the static demo](docs/routing-demo.png).

## Coding benchmark

We ran two three-turn chats on the 1.2.0 development checkout, each once with direct Astra High and once with automatic routing. The tasks covered activity feed pagination and duplicate deployment events. We tested the returned functions in read-only projects, repeating earlier checks after each follow-up.

| Approach                       | Estimated Standard credits per turn | Mean time per turn | Checks passed |
| ------------------------------ | ----------------------------------: | -----------------: | ------------: |
| Direct · Astra High            |                               1.971 |            21.04 s |         73/73 |
| Automatic · Sol Low → Sol High |                               1.729 |            68.68 s |         73/73 |

Sol Low coordinated all six routed turns. We verified that Decisions selected Sol High and that Sol High ran on every turn. Routing used fewer estimated credits on four prompts. Direct Astra High finished faster on all six.

The [credit estimates](docs/subscription-pilot.md#how-to-reproduce-the-estimate) include coordinator and worker usage. The separate API cost estimate was **$0.000473** for six Decisions requests. We didn't measure billing or subscription quota. Two chats with one worker profile can't predict savings on your projects.

[Session results and limitations](docs/session-benchmark.md) · [Per-turn measurements](docs/session-benchmark.jsonl) · [Separate fixed-route benchmark](docs/coding-benchmark-strict.md)

## Compatibility

For live routing on **macOS**, use the **Codex CLI** in a trusted Git project. Sign in with a ChatGPT account that has access to Sol and Astra. Enable hooks and custom subagents. You can [try the offline demo](#try-the-offline-demo) without a project, Codex login or API key.

We tested on Apple Silicon with Codex CLI 0.179.0. The [Codex engine bundled with ChatGPT desktop](docs/desktop.md) also ran Team and Personal workers in controlled tests. The desktop interface still needs end-to-end verification. [See platform support](docs/reference.md#compatibility).

### Before you install

- **Cost** — Codex uses your ChatGPT subscription. The [Decisions API](https://developers.openai.com/api/docs/guides/decisions) requires a key and is billed separately. Each routed prompt makes one request, plus one for a retry. At 1,000 uncached input tokens per request, 1,000 requests cost [about $0.10](docs/reference.md#costs-and-spending-limits).
- **Privacy** — Decisions receives your prompt, including pasted text, applicable project notes and an optional follow-up hint. The router excludes chat transcripts, workspace files and native image attachments. Keep secrets out of prompts and notes.
- **Existing hooks** — Matching hooks can run concurrently. If another hook must screen prompts before transmission, leave routing off. [Review hook compatibility](docs/reference.md#existing-codex-hooks).

## Start

### 1. Install the CLI

**Homebrew (recommended)**

For a fresh install on Apple Silicon or Intel, use the [Codex Router tap](https://github.com/zpresende/homebrew-tap). If you already have Codex Router, [update your current installation](docs/reference.md#update-the-cli) or [review how to switch to Homebrew](docs/reference.md#homebrew) first.

```sh
brew install zpresende/tap/codex-router
codex-router --version
```

To update a Homebrew installation later, run `brew upgrade codex-router`.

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

```sh
codex-router demo
```

Choose a scenario with **↑/↓** and press **Return**. Follow a five-turn chat, compare direct and routed coding sessions, or explore worker retries and a simulated access error. Press **Return** to step through it or **a** then **Return** to replay it all.

The [offline demo](docs/reference.md#offline-demo) makes no requests, uses no subscription turns and changes no files.

### 2. Choose a project and a key

Run setup **inside the Git project where you want routing**. It checks for conflicts before reading credentials.

```sh
codex-router setup
```

For Homebrew installs, setup also creates the [shortcut used by Codex hooks](docs/reference.md#homebrew). Run it even if your team already enabled routing.

Keep a saved key or [create a restricted key](https://platform.openai.com/api-keys) in the API project with your credits. Choose **Restricted → Model capabilities → Decisions → Request** (`POST /v1/decisions`). Leave all other permissions at **None**. If available, set a small [monthly hard limit](docs/reference.md#costs-and-spending-limits). Paste the key only into the masked terminal prompt.

Key scope controls where you use a key on your Mac. Routing mode controls which files Git can share. Your key stays private in either mode. For a first try, use **↑/↓** and **Return** to choose the following settings.

1. **This project only** saves a new key in macOS Keychain for this checkout. Choose **Set as default** to reuse it across projects.
2. **Skip test** saves the key offline. Check [available credits](https://platform.openai.com/settings/organization/billing/credit-grants) before authorizing an optional test request.
3. **Personal** enables routing locally. Routing stays off by default, even after you save a key. [Compare Personal and Team](#what-changes-in-my-repository). If a mode is missing, [check for conflicts](docs/reference.md#resolve-setup-conflicts).

### 3. Verify your first routed prompt

Once setup shows **Installed** or **Already installed**, start the guide in the same project.

```sh
codex-router verify
```

[Follow the illustrated walkthrough](docs/reference.md#visual-walkthrough) or press **Return** to finish offline. Fix blockers and review warnings before trying a live turn. Keep the guide open.

1. Open Codex in a second terminal in the same checkout. In `/hooks`, match the `UserPromptSubmit` file and command. Approve only if you trust them. Use `/new`, then `/model` to select **Sol Low**.
2. Check your API credits. Choose **Show prompt** in the guide and paste the entire line into Codex once. Submitting uses your ChatGPT plan and can spend API credits.
3. After the reply, press **Return** in the guide. Open `/subagents` in Codex and compare the completed worker, model and effort with the selection. The answer should be **42**.

A correct answer alone doesn't confirm delegation. [Troubleshoot verification](docs/reference.md#verification-problems).

## Frequently asked questions

### What changes in my repository?

**Personal** leaves `AGENTS.md` untouched and keeps generated files out of normal Git staging. Teammates can keep working without installing the router.

**Team** adds instructions to `AGENTS.md` and creates changes for review. Everyone using the shared hook needs the CLI, API access and hook approval. Neither mode changes global Codex settings.

Preview the files with `codex-router init --personal --dry-run` or `codex-router init --team --dry-run`. In [linked worktrees](docs/reference.md#worktrees-and-branch-switches), check `/hooks` carefully. Codex may load hooks from the main checkout.

### What if routing fails?

If Decisions times out, refuses or returns an invalid choice, the hook blocks the prompt. Run `codex-router doctor` in the project for offline diagnostics. If routing is installed but no worker runs, try `codex-router verify`. [Find your symptom](docs/reference.md#troubleshooting).

### Can I see which workers ran?

History is off by default. Run `codex-router history on` to record future selections, then `codex-router stats --interactive` to explore them. In Team mode, committing this setting enables history for teammates too. [Worker activity](docs/reference.md#worker-activity) requires a separate hook. Check Codex itself for the actual effort and task result.

### How much am I saving?

Run `codex-router stats --compare` to compare this checkout’s last seven days with the previous seven. It shows recorded activity and estimated Decisions costs. [Personal subscription savings are unknown](docs/usage-reporting.md). History has neither the coordinator and worker token counts nor a direct run of your tasks.

### How do I turn it off?

Run `codex-router remove` at the project root. It keeps keys, history and edited or reused settings. You can [forget a key](docs/reference.md#forget-a-saved-key) separately.

To remove the CLI, follow the [uninstall guide](docs/reference.md#uninstall-the-cli). If you only tried the demo with Homebrew, you can run `brew uninstall codex-router` directly.

## Documentation

- [Command reference](docs/reference.md) · [Key management](docs/reference.md#set-up-your-api-keys) · [Git and installation modes](docs/reference.md#git-and-installation-modes)
- [How routing works](docs/reference.md#what-happens-on-a-turn) · [Model and effort selection](docs/reference.md#routing-policy) · [Project settings and monitoring](docs/reference.md#project-settings-and-monitoring)
- [Offline tests](docs/evaluation.md#offline-checks) · [Benchmark results and replay](docs/evaluation.md) · [Live test sizes and requirements](docs/evaluation.md#live-run-sizes) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © 2026 zpresende
